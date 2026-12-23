import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Maximize2,
  Moon,
  Sun,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { parseCadBuffer, type CadTheme, type ParsedCadDocument } from '@/domain/cadParser';

interface CadViewerProps {
  fileName: string;
  buffer: ArrayBuffer | null;
  driveUrl?: string;
  loadingFile?: boolean;
  loadError?: string;
  onSelectLocalFallback?: (file: File) => void;
}

export function CadViewer({
  fileName,
  buffer,
  driveUrl,
  loadingFile = false,
  loadError = '',
  onSelectLocalFallback,
}: CadViewerProps) {
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [doc, setDoc] = useState<ParsedCadDocument | null>(null);
  const [theme, setTheme] = useState<CadTheme>('dark');
  const [layersOpen, setLayersOpen] = useState(false);
  const [visibleLayers, setVisibleLayers] = useState<Set<string>>(new Set());

  // Pan & Zoom state
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const svgMountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!buffer) {
      setDoc(null);
      setParseError('');
      return;
    }
    setParsing(true);
    setParseError('');
    setScale(1);
    setOffset({ x: 0, y: 0 });

    parseCadBuffer(buffer, fileName)
      .then((parsed) => {
        if (cancelled) return;
        setDoc(parsed);
        setVisibleLayers(new Set(parsed.layers.map((l) => l.name)));
      })
      .catch((err) => {
        if (cancelled) return;
        setDoc(null);
        setParseError(
          err instanceof Error ? err.message : 'Възникна грешка при визуализиране на DWG/DXF файла.',
        );
      })
      .finally(() => {
        if (!cancelled) setParsing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buffer, fileName]);

  const sanitizedSvgMarkup = useMemo(() => {
    if (!doc) return '';
    try {
      return doc.renderSvg(visibleLayers, theme);
    } catch {
      return '';
    }
  }, [doc, visibleLayers, theme]);

  // Mount strictly sanitized SVG DOM node safely without dangerouslySetInnerHTML
  useEffect(() => {
    const container = svgMountRef.current;
    if (!container) return;
    if (!sanitizedSvgMarkup) {
      container.replaceChildren();
      return;
    }
    const parsed = new DOMParser().parseFromString(sanitizedSvgMarkup, 'image/svg+xml');
    const svgEl = parsed.documentElement;
    if (svgEl && svgEl.tagName.toLowerCase() === 'svg') {
      const imported = document.importNode(svgEl, true);
      container.replaceChildren(imported);
    } else {
      container.replaceChildren();
    }
  }, [sanitizedSvgMarkup]);

  const handleResetView = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleZoomBy = useCallback((factor: number) => {
    setScale((prev) => Math.max(0.25, Math.min(25, Number((prev * factor).toFixed(3)))));
  }, []);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    handleZoomBy(factor);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartScaleRef.current = scale;
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;

    if (pointersRef.current.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      setOffset((o) => ({ x: o.x + dx, y: o.y + dy }));
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / pinchStartDistRef.current;
      setScale(Math.max(0.25, Math.min(25, Number((pinchStartScaleRef.current * ratio).toFixed(3)))));
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const toggleLayer = (layerName: string) => {
    setVisibleLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layerName)) next.delete(layerName);
      else next.add(layerName);
      return next;
    });
  };

  const handleDownloadOriginal = () => {
    if (!buffer) return;
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleLocalFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onSelectLocalFallback) {
      onSelectLocalFallback(file);
    }
    e.target.value = '';
  };

  const effectiveError = loadError || parseError;

  return (
    <div className="space-y-3">
      {/* CAD Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => handleZoomBy(1.3)}
            aria-label="Приближи"
            title="Приближи"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomBy(1 / 1.3)}
            aria-label="Отдалечи"
            title="Отдалечи"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            aria-label="Побери чертежа на екрана"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Побери ({Math.round(scale * 100)}%)</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Премини към светъл изглед на чертежа' : 'Премини към тъмен CAD изглед'}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-[#F37321]" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{theme === 'dark' ? 'Светъл чертеж' : 'Тъмен CAD'}</span>
          </button>
          {doc && (
            <button
              type="button"
              onClick={() => setLayersOpen((v) => !v)}
              aria-label="Отвори или затвори CAD слоевете"
              className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                layersOpen
                  ? 'bg-[#111827] text-[#F37321]'
                  : 'border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Слоеве ({visibleLayers.size}/{doc.layers.length})</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {buffer && (
            <button
              type="button"
              onClick={handleDownloadOriginal}
              className="kcrm-orange-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Изтегли
            </button>
          )}
          {driveUrl && (
            <a
              href={driveUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Drive
            </a>
          )}
        </div>
      </div>

      {/* Main Viewport + Optional Layers Panel */}
      <div className="relative flex flex-col gap-3 lg:flex-row">
        <div
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative h-[58vh] min-h-[320px] flex-1 touch-none overflow-hidden rounded-2xl border select-none ${
            theme === 'dark'
              ? 'border-zinc-700 bg-[#121418]'
              : 'border-zinc-300 bg-white'
          }`}
        >
          {(loadingFile || parsing) && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/50 text-white backdrop-blur-[1px]">
              <Loader2 className="h-8 w-8 animate-spin text-[#F37321]" />
              <p className="text-xs font-bold">
                {loadingFile ? 'Изтегляне на файла...' : 'Отваряне на DWG / DXF чертеж...'}
              </p>
              <p className="text-[11px] text-zinc-300">
                Чертежът се обработва само на вашето устройство; не се изпраща към външен сървър.
              </p>
            </div>
          )}

          {!loadingFile && !parsing && effectiveError && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle className="h-9 w-9 text-[#F37321]" />
              <p className="max-w-md text-sm font-bold text-white dark:text-white">
                {theme === 'light' ? (
                  <span className="text-zinc-900">{effectiveError}</span>
                ) : (
                  effectiveError
                )}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {buffer && (
                  <button
                    type="button"
                    onClick={handleDownloadOriginal}
                    className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                  >
                    <Download className="h-4 w-4" />
                    Изтегли оригиналния файл
                  </button>
                )}
                {onSelectLocalFallback && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-500 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800">
                    <Upload className="h-4 w-4" />
                    Избери DWG / DXF от устройството
                    <input
                      type="file"
                      accept=".dwg,.dxf"
                      onChange={handleLocalFilePick}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {!loadingFile && !parsing && !effectiveError && !buffer && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-zinc-300">
              <p className="max-w-md text-xs">
                Този запис съдържа само външна връзка. За директен преглед изберете DWG/DXF файла от устройството си или го отворете през Drive.
              </p>
              {onSelectLocalFallback && (
                <label className="kcrm-orange-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs">
                  <Upload className="h-4 w-4" />
                  Отвори DWG / DXF файл
                  <input
                    type="file"
                    accept=".dwg,.dxf"
                    onChange={handleLocalFilePick}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          )}

          {/* Interactive Pan/Zoom SVG Stage */}
          <div
            ref={svgMountRef}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              transformOrigin: 'center center',
            }}
            className="h-full w-full cursor-grab active:cursor-grabbing p-4"
          />
        </div>

        {/* Layers Drawer */}
        {layersOpen && doc && (
          <aside className="max-h-[58vh] w-full overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 lg:w-60 space-y-2">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2 dark:border-zinc-800">
              <span className="text-xs font-bold text-zinc-900 dark:text-white">CAD слоеве</span>
              <div className="flex gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setVisibleLayers(new Set(doc.layers.map((l) => l.name)))}
                  className="kcrm-orange-text font-semibold hover:underline"
                >
                  Всички
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLayers(new Set())}
                  className="font-semibold text-zinc-500 hover:underline"
                >
                  Скрий
                </button>
              </div>
            </div>
            <div className="space-y-1">
              {doc.layers.map((layer) => (
                <label
                  key={layer.name}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={visibleLayers.has(layer.name)}
                      onChange={() => toggleLayer(layer.name)}
                      className="accent-[#F37321]"
                    />
                    <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                      {layer.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-[10px] text-zinc-500">{layer.entityCount}</span>
                </label>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Footer Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span>
          {doc
            ? `${doc.format} (${doc.version}) · ${doc.totalEntities} обекта · ${doc.layers.length} слоя`
            : fileName}
        </span>
        <span>Плъзнете за преместване · Използвайте колелцето или два пръста за мащабиране</span>
      </div>
    </div>
  );
}
