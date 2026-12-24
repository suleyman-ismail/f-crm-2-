import { useEffect, useRef, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react';
import { X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/Dialog/Dialog';
import { lockBodyScroll } from '@/domain/bodyScrollLock';
import { cn } from '@/lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-xl',
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const releaseScrollLock = lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handleBackdropWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    if (e.target instanceof Node && panel.contains(e.target)) return;
    panel.scrollBy({ top: e.deltaY, left: e.deltaX });
  };

  return (
    <Dialog
      modal={false}
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPortal>
        <div
          className="fcrm-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
          onClick={onClose}
          onWheel={handleBackdropWheel}
        >
          <DialogContent
            ref={panelRef}
            aria-modal="true"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
            onOpenAutoFocus={(e) => {
              // Avoid unexpectedly pulling mobile keyboards open on dialog open
              e.preventDefault();
            }}
            className={cn(maxWidthClass)}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-zinc-200 bg-white/95 px-5 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
              <div className="min-w-0">
                <DialogTitle>{title}</DialogTitle>
                {subtitle ? (
                  <DialogDescription>{subtitle}</DialogDescription>
                ) : (
                  <DialogDescription className="sr-only">{title}</DialogDescription>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Затвори прозореца"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5">{children}</div>
          </DialogContent>
        </div>
      </DialogPortal>
    </Dialog>
  );
}
