import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isCadFileName, parseCadBuffer, sanitizeCadSvg } from '@/domain/cadParser';

const MINIMAL_ARCHITECTURAL_DXF = [
  '0',
  'SECTION',
  '2',
  'HEADER',
  '9',
  '$ACADVER',
  '1',
  'AC1015',
  '0',
  'ENDSEC',
  '0',
  'SECTION',
  '2',
  'TABLES',
  '0',
  'TABLE',
  '2',
  'LAYER',
  '70',
  '2',
  '0',
  'LAYER',
  '2',
  'WALLS',
  '70',
  '0',
  '62',
  '7',
  '6',
  'CONTINUOUS',
  '0',
  'LAYER',
  '2',
  'DOORS',
  '70',
  '0',
  '62',
  '3',
  '6',
  'CONTINUOUS',
  '0',
  'ENDTAB',
  '0',
  'ENDSEC',
  '0',
  'SECTION',
  '2',
  'ENTITIES',
  '0',
  'LINE',
  '8',
  'WALLS',
  '10',
  '0.0',
  '20',
  '0.0',
  '11',
  '1200.0',
  '21',
  '0.0',
  '0',
  'LINE',
  '8',
  'WALLS',
  '10',
  '1200.0',
  '20',
  '0.0',
  '11',
  '1200.0',
  '21',
  '800.0',
  '0',
  'CIRCLE',
  '8',
  'DOORS',
  '10',
  '600.0',
  '20',
  '400.0',
  '40',
  '90.0',
  '0',
  'ENDSEC',
  '0',
  'EOF',
].join('\n');

describe('CAD (DWG / DXF) Parser & SVG XSS Sanitizer', () => {
  it('identifies DWG and DXF file names case-insensitively', () => {
    expect(isCadFileName('Kadnar_Plan.dwg')).toBe(true);
    expect(isCadFileName('FLOORPLAN.DWG')).toBe(true);
    expect(isCadFileName('section.dxf')).toBe(true);
    expect(isCadFileName('quote.pdf')).toBe(false);
    expect(isCadFileName('photo.png')).toBe(false);
  });

  it('strips scripts, event handlers, foreignObject and external URLs from CAD SVG', () => {
    const malicious = `
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100" onload="alert(1)">
        <script>window.__xss = true;</script>
        <foreignObject><div>evil</div></foreignObject>
        <g stroke="#000000" onclick="alert(2)">
          <line x1="0" y1="0" x2="100" y2="100" stroke="#000000" />
          <use href="https://evil.example/payload.svg#x" />
          <use xlink:href="javascript:alert(3)" />
          <use href="#safe_block_1" />
          <rect x="0" y="0" width="10" height="10" fill="url(https://evil.example/a)" />
        </g>
      </svg>
    `;
    const darkSafe = sanitizeCadSvg(malicious, 'dark');
    expect(darkSafe).not.toContain('<script');
    expect(darkSafe).not.toContain('onload');
    expect(darkSafe).not.toContain('onclick');
    expect(darkSafe).not.toContain('foreignObject');
    expect(darkSafe).not.toContain('javascript:');
    expect(darkSafe).not.toContain('evil.example');
    expect(darkSafe).toContain('href="#safe_block_1"');
    expect(darkSafe).toContain('stroke="#F4F4F5"');
    expect(darkSafe).toContain('vector-effect="non-scaling-stroke"');

    const lightSafe = sanitizeCadSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><line x1="0" y1="0" x2="50" y2="50" stroke="#ffffff" /></svg>',
      'light',
    );
    expect(lightSafe).toContain('stroke="#111827"');
  });

  it('parses real DXF geometry via LibreDWG WASM, lists layers, and filters layers cleanly', async () => {
    const wasmDir = path.resolve(__dirname, '../../../node_modules/@mlightcad/libredwg-web/wasm');
    const bytes = new TextEncoder().encode(MINIMAL_ARCHITECTURAL_DXF);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

    const parsed = await parseCadBuffer(buffer, 'Kadnar_Prefab_Plan.dxf', wasmDir);
    expect(parsed.format).toBe('DXF');
    expect(parsed.version).not.toContain('[object');
    expect(parsed.totalEntities).toBeGreaterThanOrEqual(3);
    const layerNames = parsed.layers.map((l) => l.name);
    expect(layerNames).toContain('WALLS');
    expect(layerNames).toContain('DOORS');

    const allSvg = parsed.renderSvg(new Set(layerNames), 'dark');
    expect(allSvg).toContain('<svg');
    expect(allSvg).toContain('<line');
    expect(allSvg).toContain('<circle');

    const wallsOnlySvg = parsed.renderSvg(new Set(['WALLS']), 'light');
    expect(wallsOnlySvg).toContain('<line');
    expect(wallsOnlySvg).not.toContain('<circle');
  });
});
