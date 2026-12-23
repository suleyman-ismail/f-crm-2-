/**
 * Client-side AutoCAD DWG & DXF parser powered by lazy-loaded LibreDWG WebAssembly.
 * Privacy-first: customer CAD drawings never leave the user's browser or Google Drive.
 * Security-first: escapes CAD text entities and sanitizes generated SVG via a strict DOM allowlist.
 */

import type { DwgDatabase, LibreDwgEx } from '@mlightcad/libredwg-web';

export type CadTheme = 'dark' | 'light';

export interface CadLayerInfo {
  name: string;
  entityCount: number;
}

export interface ParsedCadDocument {
  format: 'DWG' | 'DXF';
  fileName: string;
  version: string;
  totalEntities: number;
  layers: CadLayerInfo[];
  renderSvg: (visibleLayers: Set<string>, theme: CadTheme) => string;
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'defs',
  'g',
  'path',
  'line',
  'polyline',
  'polygon',
  'circle',
  'ellipse',
  'rect',
  'text',
  'tspan',
  'use',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'xmlns',
  'xmlns:xlink',
  'version',
  'viewbox',
  'preserveaspectratio',
  'width',
  'height',
  'id',
  'transform',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'font-size',
  'font-family',
  'text-anchor',
  'dominant-baseline',
  'vector-effect',
]);

const LOCAL_FRAGMENT_REF = /^#[A-Za-z0-9_.:-]+$/;

let cachedLibreDwg: Promise<LibreDwgEx> | null = null;

async function getLibreDwgInstance(wasmDir?: string): Promise<LibreDwgEx> {
  if (!cachedLibreDwg) {
    cachedLibreDwg = (async () => {
      const mod = await import('@mlightcad/libredwg-web');
      return wasmDir ? mod.LibreDwg.create(wasmDir) : mod.LibreDwg.create();
    })().catch((err) => {
      cachedLibreDwg = null;
      throw err;
    });
  }
  return cachedLibreDwg;
}

export function isCadFileName(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'dwg' || ext === 'dxf';
}

export function escapeXmlText(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeDatabaseStrings(db: DwgDatabase): void {
  const sanitizeEntity = (entity: Record<string, unknown>) => {
    if (typeof entity.text === 'string') {
      entity.text = escapeXmlText(entity.text);
    }
    if (Array.isArray(entity.cells)) {
      for (const cell of entity.cells as Array<Record<string, unknown>>) {
        if (typeof cell?.text === 'string') {
          cell.text = escapeXmlText(cell.text);
        }
      }
    }
  };

  if (Array.isArray(db.entities)) {
    for (const ent of db.entities) {
      sanitizeEntity(ent as unknown as Record<string, unknown>);
    }
  }
  const blockEntries = db.tables?.BLOCK_RECORD?.entries;
  if (Array.isArray(blockEntries)) {
    for (const blk of blockEntries) {
      if (Array.isArray(blk.entities)) {
        for (const ent of blk.entities) {
          sanitizeEntity(ent as unknown as Record<string, unknown>);
        }
      }
    }
  }
}

function adaptColorForTheme(value: string, theme: CadTheme): string {
  const norm = value.trim().toLowerCase().replace(/\s+/g, '');
  const isPureBlack = norm === '#000' || norm === '#000000' || norm === 'black' || norm === 'rgb(0,0,0)';
  const isPureWhite = norm === '#fff' || norm === '#ffffff' || norm === 'white' || norm === 'rgb(255,255,255)';

  if (theme === 'dark' && isPureBlack) return '#F4F4F5';
  if (theme === 'light' && isPureWhite) return '#111827';
  return value;
}

function serializeAttrValue(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Parses and rebuilds an SVG string through a strict static tag/attribute allowlist.
 * Guarantees zero script execution, zero event handlers, zero foreignObject, and zero external URLs.
 */
export function sanitizeCadSvg(rawSvg: string, theme: CadTheme): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('CAD чертежът не можа да бъде преобразуван във валидно векторно изображение.');
  }

  // Ensure valid non-zero viewBox with modest padding so strokes on border don't clip
  const rawVb = root.getAttribute('viewBox') ?? '';
  const vbParts = rawVb.trim().split(/[\s,]+/).map(Number);
  let normalizedViewBox = '0 0 100 100';
  if (vbParts.length === 4 && vbParts.every((n) => Number.isFinite(n))) {
    const [vx, vy, vw, vh] = vbParts;
    const safeW = vw > 0 ? vw : 100;
    const safeH = vh > 0 ? vh : 100;
    const padX = safeW * 0.04;
    const padY = safeH * 0.04;
    normalizedViewBox = `${vx - padX} ${vy - padY} ${safeW + padX * 2} ${safeH + padY * 2}`;
  }

  const walk = (node: Node, isRoot: boolean): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeXmlText(node.textContent ?? '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as Element;
    const tag = el.localName.toLowerCase();
    if (!ALLOWED_SVG_TAGS.has(tag)) return '';

    const attrs: string[] = [];
    if (isRoot) {
      attrs.push('xmlns="http://www.w3.org/2000/svg"');
      attrs.push('xmlns:xlink="http://www.w3.org/1999/xlink"');
      attrs.push(`viewBox="${serializeAttrValue(normalizedViewBox)}"`);
      attrs.push('preserveAspectRatio="xMidYMid meet"');
      attrs.push('width="100%"');
      attrs.push('height="100%"');
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name;
      const lower = name.toLowerCase();
      if (isRoot && (lower === 'viewbox' || lower === 'width' || lower === 'height' || lower === 'xmlns' || lower === 'xmlns:xlink' || lower === 'preserveaspectratio')) {
        continue;
      }
      if (lower.startsWith('on')) continue;

      if (lower === 'href' || lower === 'xlink:href') {
        if (tag === 'use' && LOCAL_FRAGMENT_REF.test(attr.value.trim())) {
          attrs.push(`${name}="${serializeAttrValue(attr.value.trim())}"`);
        }
        continue;
      }

      if (!ALLOWED_SVG_ATTRS.has(lower)) continue;

      let value = attr.value;
      if (lower === 'stroke' || lower === 'fill') {
        // Reject url(...) references to avoid external resource loads or CSS attacks
        if (/url\s*\(/i.test(value)) continue;
        value = adaptColorForTheme(value, theme);
      }
      if (lower === 'stroke-width' && value.endsWith('%')) {
        // Use clean screen-space crisp CAD hairlines via non-scaling-stroke
        value = '1.25';
      }
      attrs.push(`${name}="${serializeAttrValue(value)}"`);
    }

    // Apply non-scaling-stroke on geometric primitives so CAD hairlines stay legible at any zoom level
    if (
      tag === 'line' ||
      tag === 'path' ||
      tag === 'polyline' ||
      tag === 'polygon' ||
      tag === 'circle' ||
      tag === 'ellipse' ||
      tag === 'rect'
    ) {
      attrs.push('vector-effect="non-scaling-stroke"');
    }

    if (tag === 'text') {
      const hasFill = Array.from(el.attributes).some((a) => a.name.toLowerCase() === 'fill');
      if (!hasFill) {
        attrs.push(`fill="${theme === 'dark' ? '#E4E4E7' : '#111827'}"`);
      }
      attrs.push('stroke="none"');
    }

    const children = Array.from(el.childNodes)
      .map((child) => walk(child, false))
      .join('');

    const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
    if (!children && tag !== 'svg' && tag !== 'g' && tag !== 'defs') {
      return `<${tag}${attrStr} />`;
    }
    return `<${tag}${attrStr}>${children}</${tag}>`;
  };

  return walk(root, true);
}

/**
 * Parses a binary `.dwg` or ASCII/binary `.dxf` buffer into an interactive CAD document handle.
 */
export async function parseCadBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  wasmDir?: string,
): Promise<ParsedCadDocument> {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? 'dwg';
  const format: 'DWG' | 'DXF' = ext === 'dxf' ? 'DXF' : 'DWG';

  const mod = await import('@mlightcad/libredwg-web');
  const libredwg = await getLibreDwgInstance(wasmDir);
  const fileType = format === 'DXF' ? mod.Dwg_File_Type.DXF : mod.Dwg_File_Type.DWG;

  const dwgPtr = libredwg.dwg_read_data(buffer, fileType);
  if (!dwgPtr) {
    throw new Error(
      `${fileName} не можа да бъде прочетен. Файлът може да е повреден или в неподдържана CAD версия.`,
    );
  }

  let db: DwgDatabase;
  let version: string = format;
  try {
    const rawVer = libredwg.dwg_get_version_type(dwgPtr);
    if (rawVer) {
      if (typeof rawVer === 'string') {
        version = rawVer;
      } else {
        version = rawVer.description || rawVer.hdr || rawVer.type || format;
      }
    }
    db = libredwg.convert(dwgPtr);
  } finally {
    libredwg.dwg_free(dwgPtr);
  }

  escapeDatabaseStrings(db);

  // Collect layers & entity counts from Model Space
  const layerCounts = new Map<string, number>();
  const declaredLayers = db.tables?.LAYER?.entries ?? [];
  for (const l of declaredLayers) {
    if (l.name) layerCounts.set(l.name, 0);
  }

  const allEntities = db.entities ?? [];
  for (const ent of allEntities) {
    const lname = ent.layer || '0';
    layerCounts.set(lname, (layerCounts.get(lname) ?? 0) + 1);
  }

  const layers: CadLayerInfo[] = Array.from(layerCounts.entries())
    .filter(([, count]) => count > 0 || layerCounts.size <= 12)
    .map(([name, entityCount]) => ({ name, entityCount }))
    .sort((a, b) => b.entityCount - a.entityCount || a.name.localeCompare(b.name));

  // Snapshot original model-space entity arrays so layer filtering is lossless and repeatable
  const originalEntities = [...allEntities];
  const modelBlock = db.tables?.BLOCK_RECORD?.entries?.find((b) =>
    /^\*?model_space$/i.test(b.name || ''),
  );
  const originalModelEntities = modelBlock?.entities ? [...modelBlock.entities] : null;

  const renderSvg = (visibleLayers: Set<string>, theme: CadTheme): string => {
    const filterFn = (ent: { layer?: string }) => visibleLayers.has(ent.layer || '0');
    db.entities = originalEntities.filter(filterFn);
    if (modelBlock && originalModelEntities) {
      modelBlock.entities = originalModelEntities.filter(filterFn);
    }

    const rawSvg = libredwg.dwg_to_svg(db);
    return sanitizeCadSvg(rawSvg, theme);
  };

  return {
    format,
    fileName,
    version,
    totalEntities: originalEntities.length,
    layers: layers.length > 0 ? layers : [{ name: '0', entityCount: originalEntities.length }],
    renderSvg,
  };
}
