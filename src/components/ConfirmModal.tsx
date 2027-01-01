import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Onayla',
  cancelLabel = 'Vazgeç',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center fx-modal-backdrop p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl fx-modal-surface p-6 fx-enter">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg font-display font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-[36px] min-w-[36px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[#94A3B8]">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl text-xs font-medium fx-btn-ghost whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`min-h-[44px] px-5 rounded-xl text-xs font-semibold text-white transition-all whitespace-nowrap disabled:opacity-60 ${
              danger
                ? 'bg-rose-600 hover:bg-rose-500 shadow-[0_8px_20px_-8px_rgba(244,63,94,0.6)]'
                : 'fx-btn-primary'
            }`}
          >
            {loading ? 'İşleniyor...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
