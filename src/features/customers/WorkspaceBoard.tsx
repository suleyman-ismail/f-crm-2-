import { lazy, Suspense, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Pin,
  PinOff,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { CARD_COLORS, KADNAR_CATALOGS_2026 } from '@/domain/constants';
import { isCadFileName } from '@/domain/cadParser';
import { compressImageFileIfNeeded } from '@/domain/imageCompress';
import { buildWhatsAppUrl, formatFileSize } from '@/domain/pricing';
import { canWrite } from '@/domain/permissions';
import { crmApi } from '@/data/apiClient';
import { ColorPicker } from '@/components/ui/ColorPicker/ColorPicker';
import { Modal } from '@/components/ui/Modal/Modal';
import { useCrmStore } from '@/store/useCrmStore';
import type { CardColor, Customer, WorkspaceBucket, WorkspaceItem } from '@/types/crm';

const CadViewer = lazy(() =>
  import('@/components/ui/CadViewer/CadViewer').then((m) => ({ default: m.CadViewer })),
);

interface WorkspaceBoardProps {
  customer: Customer;
  bucket: WorkspaceBucket;
  onEmailWorkspaceItem?: (itemId: string) => void;
}

export function WorkspaceBoard({
  customer,
  bucket,
  onEmailWorkspaceItem,
}: WorkspaceBoardProps) {
  const user = useCrmStore((s) => s.user);
  const users = useCrmStore((s) => s.users);
  const allItems = useCrmStore((s) => s.workspaceItems);
  const allComments = useCrmStore((s) => s.itemComments);
  const saveWorkspaceItem = useCrmStore((s) => s.saveWorkspaceItem);
  const uploadWorkspaceFile = useCrmStore((s) => s.uploadWorkspaceFile);
  const deleteWorkspaceItem = useCrmStore((s) => s.deleteWorkspaceItem);
  const addItemComment = useCrmStore((s) => s.addItemComment);
  const deleteItemComment = useCrmStore((s) => s.deleteItemComment);
  const pushToast = useCrmStore((s) => s.pushToast);

  const writable = canWrite(user);

  const items = useMemo(() => {
    const filtered = allItems.filter((w) => w.customerId === customer.id && w.bucket === bucket);
    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [allItems, customer.id, bucket]);

  const pinnedItems = items.filter((i) => i.pinned);
  const regularItems = items.filter((i) => !i.pinned);

  // Quick Note / Card Composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState<CardColor>('white');
  const [pinned, setPinned] = useState(false);
  const [driveLink, setDriveLink] = useState('');
  const [uploading, setUploading] = useState(false);

  // Comment Bubble Modal
  const [bubbleItemId, setBubbleItemId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');

  // Compact expandable note rows (default collapsed)
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setExpandedNotes({});
  }, [customer.id, bucket]);

  // File & CAD preview modal
  const [previewItem, setPreviewItem] = useState<WorkspaceItem | null>(null);
  const [previewBuffer, setPreviewBuffer] = useState<ArrayBuffer | null>(null);
  const [previewFromCache, setPreviewFromCache] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const previewIsCad = previewItem
    ? isCadFileName(previewItem.fileName || previewItem.title)
    : false;

  useEffect(() => {
    let cancelled = false;
    let createdUrl = '';

    if (!previewItem) {
      setPreviewBuffer(null);
      setPreviewFromCache(false);
      setPreviewBlobUrl('');
      setPreviewLoading(false);
      setPreviewError('');
      return;
    }

    setPreviewLoading(true);
    setPreviewError('');
    setPreviewBuffer(null);
    setPreviewFromCache(false);
    setPreviewBlobUrl('');

    crmApi
      .getWorkspaceFileBytes(previewItem)
      .then((res) => {
        if (cancelled) return;
        if (res?.buffer) {
          setPreviewBuffer(res.buffer);
          setPreviewFromCache(res.fromCache);
          if (!isCadFileName(previewItem.fileName || previewItem.title)) {
            const blob = new Blob([res.buffer], {
              type: previewItem.mimeType || 'application/octet-stream',
            });
            createdUrl = URL.createObjectURL(blob);
            setPreviewBlobUrl(createdUrl);
          }
        } else if (previewItem.previewDataUrl) {
          setPreviewFromCache(true);
          setPreviewBlobUrl(previewItem.previewDataUrl);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewError(err instanceof Error ? err.message : 'Файлът не можа да бъде зареден.');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewItem]);

  const handleCadLocalFallback = async (file: File) => {
    const buf = await file.arrayBuffer();
    setPreviewError('');
    setPreviewBuffer(buf);
  };

  const bubbleItem = items.find((i) => i.id === bubbleItemId) ?? null;
  const bubbleComments = allComments.filter((c) => c.itemId === bubbleItemId);

  const resetComposer = () => {
    setEditingId(undefined);
    setTitle('');
    setContent('');
    setColor('white');
    setPinned(false);
    setDriveLink('');
    setComposerOpen(false);
  };

  const openEditCard = (item: WorkspaceItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setColor(item.color);
    setPinned(item.pinned);
    setDriveLink(item.driveUrl);
    setComposerOpen(true);
  };

  const handleSaveCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveWorkspaceItem({
      id: editingId,
      customerId: customer.id,
      bucket,
      title: title.trim(),
      content: content.trim(),
      color,
      pinned,
      fileName: '',
      mimeType: '',
      fileSize: 0,
      driveFileId: '',
      driveUrl: driveLink.trim(),
      versionLabel: '',
    });
    resetComposer();
  };

  const ALLOWED_EXTENSIONS = new Set([
    'pdf',
    'dwg',
    'dxf',
    'png',
    'jpg',
    'jpeg',
    'webp',
    'xlsx',
    'xls',
    'csv',
    'doc',
    'docx',
    'zip',
  ]);
  const RASTER_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  const isRasterImage = (mimeType: string, fileName: string) =>
    !isCadFileName(fileName) && RASTER_IMAGE_MIMES.has(mimeType.toLowerCase().split(';')[0].trim());
  const BLOCKED_MIMES = new Set([
    'text/html',
    'application/xhtml+xml',
    'image/svg+xml',
    'application/javascript',
    'text/javascript',
  ]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0 || bucket === 'note') return;
    setUploading(true);
    try {
      for (const file of files) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
        const mime = (file.type || 'application/octet-stream').toLowerCase().split(';')[0].trim();
        if (!ext || !ALLOWED_EXTENSIONS.has(ext) || BLOCKED_MIMES.has(mime)) {
          pushToast(
            'error',
            `${file.name} е от неподдържан или блокиран от съображения за сигурност тип файл.`,
          );
          continue;
        }
        if (file.size > 25 * 1024 * 1024) {
          pushToast('error', `${file.name} надвишава лимита от 25 MB. Можете да го добавите като връзка към Drive.`);
          continue;
        }
        const optimized = await compressImageFileIfNeeded(file);
        const uploadFile = optimized.file;
        const finalMime = (optimized.mimeType || 'application/octet-stream')
          .toLowerCase()
          .split(';')[0]
          .trim();

        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(new Error('Файлът не можа да бъде прочетен'));
          reader.readAsDataURL(uploadFile);
        });
        const base64Data = dataUrl.split(',')[1] ?? '';
        await uploadWorkspaceFile({
          customerId: customer.id,
          bucket,
          title: optimized.fileName,
          content: optimized.compressed
            ? `Автоматично оптимизиран (${formatFileSize(optimized.originalSize)} → ${formatFileSize(optimized.finalSize)})`
            : '',
          color: bucket === 'our_doc' ? 'amber' : 'ice',
          pinned: false,
          fileName: optimized.fileName,
          mimeType: finalMime,
          fileSize: optimized.finalSize,
          base64Data,
          previewDataUrl:
            isRasterImage(finalMime, optimized.fileName) || finalMime === 'application/pdf'
              ? dataUrl
              : undefined,
        });
        if (optimized.compressed) {
          pushToast(
            'info',
            `${file.name} е компресиран: ${formatFileSize(optimized.originalSize)} → ${formatFileSize(optimized.finalSize)}`,
          );
        }
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Файлът не можа да бъде качен.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleQuickTogglePin = async (item: WorkspaceItem) => {
    await saveWorkspaceItem({ ...item, pinned: !item.pinned });
  };

  const handleQuickColor = async (item: WorkspaceItem, nextColor: CardColor) => {
    await saveWorkspaceItem({ ...item, color: nextColor });
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!bubbleItem || !commentText.trim()) return;
    await addItemComment(bubbleItem.id, customer.id, commentText.trim());
    setCommentText('');
  };

  const renderFileIcon = (item: WorkspaceItem) => {
    const ext = item.fileName.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'dwg' || ext === 'dxf') {
      return <FileCode2 className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />;
    }
    if (isRasterImage(item.mimeType, item.fileName || item.title)) {
      return <ImageIcon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />;
    }
    return <FileText className="h-5 w-5 text-[#F37321]" />;
  };

  const renderCard = (item: WorkspaceItem) => {
    const colorMeta = CARD_COLORS[item.color] ?? CARD_COLORS.white;
    const commentsCount = allComments.filter((c) => c.itemId === item.id).length;
    const author = users.find((u) => u.id === item.createdBy);
    const isFile = Boolean(item.fileName || item.driveUrl);
    const isCad = isCadFileName(item.fileName || item.title);
    const canPreview = isCad || Boolean(item.previewDataUrl) || Boolean(item.fileName);

    // Compact collapsible row layout for plain note cards
    if (bucket === 'note' && !isFile) {
      const isOpen = Boolean(expandedNotes[item.id]);
      const snippet = (item.content || '').replace(/\s+/g, ' ').trim();
      const notePanelId = `note-panel-${item.id}`;
      return (
        <article
          key={item.id}
          className={`transition ${colorMeta.bgClass} ${colorMeta.borderClass} border-s-4`}
        >
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={notePanelId}
            onClick={() =>
              setExpandedNotes((prev) => ({
                ...prev,
                [item.id]: !isOpen,
              }))
            }
            className="flex w-full items-center gap-2 px-3 py-2.5 text-start transition hover:bg-black/[0.02] focus-visible:outline-2 focus-visible:outline-[#F37321] sm:px-4 dark:hover:bg-white/[0.03]"
          >
            {item.pinned && (
              <Pin className="h-3.5 w-3.5 shrink-0 text-[#F37321]" aria-hidden="true" />
            )}
            <span className="shrink-0 text-xs font-bold text-zinc-900 sm:text-[13px] dark:text-white">
              {item.title}
            </span>
            {snippet && !isOpen && (
              <span className="min-w-0 flex-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
                — {snippet}
              </span>
            )}
            {(!snippet || isOpen) && <span className="flex-1" />}
            {author && (
              <span className="hidden shrink-0 text-[11px] font-medium text-zinc-500 sm:inline dark:text-zinc-400">
                {author.fullName.split(' ')[0]}
              </span>
            )}
            {commentsCount > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#111827] px-1.5 py-0.5 text-[10px] font-bold text-[#F37321]">
                <MessageSquarePlus className="h-3 w-3" aria-hidden="true" />
                <span>{commentsCount}</span>
              </span>
            )}
            <span className="shrink-0 text-zinc-400 dark:text-zinc-500">
              {isOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {isOpen && (
            <div
              id={notePanelId}
              className="space-y-3 border-t border-black/5 px-3 pt-2.5 pb-3 sm:px-4 dark:border-white/10"
            >
              {item.content && (
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {item.content}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {writable ? (
                  <ColorPicker
                    size="sm"
                    value={item.color}
                    onChange={(c) => void handleQuickColor(item, c)}
                  />
                ) : (
                  <span />
                )}

                <div className="flex flex-wrap items-center gap-1">
                  {writable && (
                    <button
                      type="button"
                      onClick={() => void handleQuickTogglePin(item)}
                      aria-label={item.pinned ? 'Откачи отгоре' : 'Закачи отгоре'}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                        item.pinned
                          ? 'bg-[#F37321] text-[#111827]'
                          : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10'
                      }`}
                    >
                      {item.pinned ? (
                        <PinOff className="h-3.5 w-3.5" />
                      ) : (
                        <Pin className="h-3.5 w-3.5" />
                      )}
                      <span>{item.pinned ? 'Откачи' : 'Закачи'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setBubbleItemId(item.id)}
                    aria-label={`Коментари за ${item.title} (${commentsCount})`}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition ${
                      commentsCount > 0
                        ? 'bg-[#111827] text-[#F37321]'
                        : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10'
                    }`}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>{commentsCount > 0 ? commentsCount : 'Коментирай'}</span>
                  </button>

                  {writable && (
                    <button
                      type="button"
                      onClick={() => openEditCard(item)}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                    >
                      Редактирай
                    </button>
                  )}

                  {writable && (
                    <button
                      type="button"
                      onClick={() => void deleteWorkspaceItem(item.id)}
                      aria-label={`Изтрий картата ${item.title}`}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </article>
      );
    }

    return (
      <article
        key={item.id}
        className={`group flex flex-col justify-between rounded-2xl border p-4 shadow-xs transition hover:shadow-md ${colorMeta.bgClass} ${colorMeta.borderClass}`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              {isFile && <div className="mt-0.5 shrink-0">{renderFileIcon(item)}</div>}
              <div className="min-w-0">
                <h3 className="break-words text-sm font-bold text-zinc-900 dark:text-white">
                  {item.title}
                </h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {item.versionLabel && (
                    <span className="rounded bg-[#111827] px-1.5 py-0.5 font-bold text-[#F37321]">
                      {item.versionLabel}
                    </span>
                  )}
                  {item.fileSize > 0 && <span>{formatFileSize(item.fileSize)}</span>}
                  {author && <span>· {author.fullName.split(' ')[0]}</span>}
                </div>
              </div>
            </div>

            {writable && (
              <button
                type="button"
                onClick={() => void handleQuickTogglePin(item)}
                aria-label={item.pinned ? 'Откачи отгоре' : 'Закачи отгоре'}
                title={item.pinned ? 'Откачи отгоре' : 'Закачи отгоре'}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                  item.pinned
                    ? 'bg-[#F37321] text-[#111827]'
                    : 'text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10'
                }`}
              >
                {item.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </button>
            )}
          </div>

          {item.previewDataUrl && isRasterImage(item.mimeType, item.fileName || item.title) && (
            <button
              type="button"
              onClick={() => setPreviewItem(item)}
              aria-label={`Увеличи изображението ${item.title}`}
              className="mt-2.5 block w-full overflow-hidden rounded-xl border border-black/10"
            >
              <img
                src={item.previewDataUrl}
                alt={item.title}
                className="max-h-40 w-full object-cover"
              />
            </button>
          )}

          {item.content && (
            <p className="mt-2.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
              {item.content}
            </p>
          )}

          {(item.driveUrl || canPreview) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {canPreview && (
                <button
                  type="button"
                  onClick={() => setPreviewItem(item)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    isCad
                      ? 'bg-[#111827] text-[#F37321] hover:bg-zinc-800'
                      : 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {isCad ? 'Прегледай DWG / CAD' : 'Преглед / Изтегли'}
                </button>
              )}
              {item.driveUrl && (
                <a
                  href={item.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <ExternalLink className="h-3 w-3" />
                  Отвори в Drive
                </a>
              )}
              {onEmailWorkspaceItem && item.driveFileId && (
                <button
                  type="button"
                  onClick={() => onEmailWorkspaceItem(item.id)}
                  aria-label={`Изпрати файла ${item.title || item.fileName} по имейл`}
                  className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-950 transition hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200"
                >
                  <Mail className="h-3 w-3 text-[#F37321]" />
                  Изпрати по имейл
                </button>
              )}
            </div>
          )}
        </div>

        {/* Card Footer: Color Swatches + Comment Bubble + Edit/Delete */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5 dark:border-white/10">
          {writable ? (
            <ColorPicker
              size="sm"
              value={item.color}
              onChange={(c) => void handleQuickColor(item, c)}
            />
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1">
            {/* Belge / Not Yorum Baloncuğu */}
            <button
              type="button"
              onClick={() => setBubbleItemId(item.id)}
              aria-label={`Коментари за ${item.title} (${commentsCount})`}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition ${
                commentsCount > 0
                  ? 'bg-[#111827] text-[#F37321]'
                  : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10'
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>{commentsCount > 0 ? commentsCount : 'Коментирай'}</span>
            </button>

            {writable && !isFile && (
              <button
                type="button"
                onClick={() => openEditCard(item)}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                Редактирай
              </button>
            )}

            {writable && (
              <button
                type="button"
                onClick={() => void deleteWorkspaceItem(item.id)}
                aria-label={`Изтрий картата ${item.title}`}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  const bucketHeading =
    bucket === 'note'
      ? 'Бележки за клиента'
      : bucket === 'client_file'
        ? 'Проекти и файлове от клиента (PDF, DWG, DXF, изображения)'
        : 'Подготвени от нас предварителни оферти и документи';

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-white">{bucketHeading}</h2>
          <p className="text-[11px] text-zinc-500">
            Можете да оцветявате картите, да ги закачате отгоре и да оставяте коментари към всеки документ.
          </p>
        </div>

        {writable && (
          <div className="flex flex-wrap items-center gap-2">
            {bucket !== 'note' && (
              <label className="kcrm-orange-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs">
                <Upload className="h-4 w-4" />
                {uploading ? 'Качване...' : 'Качи PDF / DWG / файл'}
                <input
                  type="file"
                  multiple
                  accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.doc,.docx,.csv,.zip"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => {
                resetComposer();
                setComposerOpen(true);
              }}
              className={
                bucket === 'note'
                  ? 'kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs'
                  : 'inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }
            >
              <Plus className="h-4 w-4" />
              {bucket === 'note' ? 'Нова бележка' : 'Добави Drive връзка / карта'}
            </button>
          </div>
        )}
      </div>

      {/* Inline Card Composer */}
      {composerOpen && (
        <form
          onSubmit={handleSaveCard}
          className={`space-y-3 rounded-2xl border p-4 shadow-sm ${CARD_COLORS[color].bgClass} ${CARD_COLORS[color].borderClass}`}
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              bucket === 'note'
                ? 'Заглавие на бележката (напр. Клиентът иска покрив RAL 7016)...'
                : 'Заглавие на документа (напр. Архитектурен DWG проект v1)...'
            }
            className="w-full bg-transparent text-sm font-bold text-zinc-900 placeholder:text-zinc-500 focus:outline-none dark:text-white"
          />
          <textarea
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Напишете бележка или описание..."
            className="w-full resize-none bg-transparent text-xs text-zinc-800 placeholder:text-zinc-500 focus:outline-none dark:text-zinc-200"
          />
          {bucket !== 'note' && (
            <input
              type="url"
              value={driveLink}
              onChange={(e) => setDriveLink(e.target.value)}
              placeholder="По избор връзка към Google Drive или голям CAD файл (https://...)"
              className="w-full rounded-xl border border-zinc-300 bg-white/80 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <ColorPicker value={color} onChange={setColor} />
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="accent-[#F37321]"
                />
                Закачи отгоре
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetComposer}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-black/5 dark:text-zinc-300"
              >
                Отказ
              </button>
              <button type="submit" className="kcrm-orange-btn rounded-xl px-4 py-1.5 text-xs">
                Запази
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Pinned Cards Section */}
      {pinnedItems.length > 0 && (
        <section className="space-y-2">
          <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            <Pin className="h-3.5 w-3.5 text-[#F37321]" /> Закачени отгоре
          </p>
          {bucket === 'note' ? (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs divide-y divide-zinc-200/80 dark:border-zinc-800 dark:bg-zinc-900 dark:divide-zinc-800">
              {pinnedItems.map(renderCard)}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pinnedItems.map(renderCard)}
            </div>
          )}
        </section>
      )}

      {/* Regular Cards Section */}
      {regularItems.length > 0 ? (
        <section className="space-y-2">
          {pinnedItems.length > 0 && (
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Други
            </p>
          )}
          {bucket === 'note' ? (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs divide-y divide-zinc-200/80 dark:border-zinc-800 dark:bg-zinc-900 dark:divide-zinc-800">
              {regularItems.map(renderCard)}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {regularItems.map(renderCard)}
            </div>
          )}
        </section>
      ) : (
        pinnedItems.length === 0 && (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 py-10 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50">
            В този раздел все още няма записи. Отгоре можете да добавите нова карта или да качите PDF/DWG.
          </div>
        )
      )}

      {/* Kadnar 2026 Catalog Quick Share Strip inside "Teklif & Belgelerimiz" */}
      {bucket === 'our_doc' && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#F37321]" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
              Каталози Flexi Home 2026 — Споделяне с един клик
            </h3>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {KADNAR_CATALOGS_2026.map((cat) => (
              <div
                key={cat.id}
                className="flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                    {cat.title}
                  </p>
                  <p className="truncate text-[11px] text-zinc-500">{cat.subtitle}</p>
                </div>
                {Boolean(customer.phone.trim()) && (
                  <a
                    href={buildWhatsAppUrl(customer.phone, cat.whatsappTextEn)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Сподели каталога ${cat.title} по WhatsApp`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Изпрати
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Comment Bubble Modal (Her belgeye/karta baloncuk notu) */}
      <Modal
        open={Boolean(bubbleItem)}
        onClose={() => setBubbleItemId(null)}
        title={`Коментари — ${bubbleItem?.title ?? ''}`}
        subtitle="Оставете вътрешни бележки за екипа към този документ или карта."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="max-h-72 space-y-2.5 overflow-y-auto pe-1">
            {bubbleComments.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                Към този документ все още няма коментари.
              </p>
            ) : (
              bubbleComments.map((c) => {
                const author = users.find((u) => u.id === c.authorId);
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl rounded-tl-sm border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-800/60 dark:bg-amber-950/30"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-zinc-900 dark:text-white">
                        {author?.fullName ?? 'Член на екипа'}
                      </span>
                      <div className="flex items-center gap-2 text-zinc-500">
                        <span>
                          {new Date(c.createdAt).toLocaleString('bg-BG', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {writable && (
                          <button
                            type="button"
                            onClick={() => void deleteItemComment(c.id)}
                            aria-label="Изтрий коментара"
                            className="text-zinc-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-800 dark:text-zinc-200">
                      {c.body}
                    </p>
                  </div>
                );
              })
            )}
          </div>

          {writable && (
            <form onSubmit={handleAddComment} className="flex items-center gap-2">
              <input
                type="text"
                required
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Напишете коментар за този документ..."
                className="flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
              <button
                type="submit"
                aria-label="Изпрати коментар"
                className="kcrm-orange-btn inline-flex h-9 w-9 items-center justify-center rounded-xl"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </Modal>

      {/* File & CAD (DWG / DXF) Preview Modal */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title ?? 'Преглед на документ'}
        subtitle={
          previewIsCad
            ? previewFromCache
              ? 'Вграден DWG / DXF преглед · Отворен мигновено от кеша на устройството'
              : 'Вграден DWG / DXF преглед на чертежи'
            : previewFromCache && previewItem?.fileName
              ? `${previewItem.fileName} · Отворен от кеша на устройството`
              : previewItem?.fileName || undefined
        }
        maxWidthClass={previewIsCad ? 'max-w-5xl' : 'max-w-3xl'}
      >
        {previewItem && previewIsCad ? (
          <Suspense
            fallback={
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-zinc-500">
                <Loader2 className="h-6 w-6 animate-spin text-[#F37321]" />
                <span>Подготовка на CAD прегледа...</span>
              </div>
            }
          >
            <CadViewer
              fileName={previewItem.fileName || `${previewItem.title}.dwg`}
              buffer={previewBuffer}
              driveUrl={previewItem.driveUrl}
              loadingFile={previewLoading}
              loadError={previewError}
              onSelectLocalFallback={(file) => void handleCadLocalFallback(file)}
            />
          </Suspense>
        ) : previewItem ? (
          <div className="space-y-3">
            {previewLoading ? (
              <p className="py-12 text-center text-xs text-zinc-500">Документът се зарежда...</p>
            ) : previewError ? (
              <p className="py-8 text-center text-xs font-semibold text-rose-600">{previewError}</p>
            ) : previewBlobUrl && isRasterImage(previewItem.mimeType, previewItem.fileName || previewItem.title) ? (
              <img
                src={previewBlobUrl}
                alt={previewItem.title}
                className="mx-auto max-h-[65vh] rounded-xl object-contain"
              />
            ) : previewBlobUrl && previewItem.mimeType === 'application/pdf' ? (
              <iframe
                src={previewBlobUrl}
                title={previewItem.title}
                className="h-[65vh] w-full rounded-xl border border-zinc-200 dark:border-zinc-800"
              />
            ) : (
              <p className="py-8 text-center text-xs text-zinc-500">
                Няма директен преглед за този тип файл; можете да го изтеглите отдолу или да го отворите в Drive.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {previewItem.driveUrl && (
                <a
                  href={previewItem.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Отвори в Drive
                </a>
              )}
              {previewBlobUrl && (
                <a
                  href={previewBlobUrl}
                  download={previewItem.fileName || `${previewItem.title}.pdf`}
                  className="kcrm-orange-btn rounded-xl px-4 py-2 text-xs"
                >
                  Изтегли файла
                </a>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
