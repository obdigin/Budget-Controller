import { X } from 'lucide-react';
import { TransactionForm } from './TransactionForm.tsx';
import type { TransactionType } from '../lib/constants.ts';
import type { FinanceStateDTO, TransactionDTO } from '../lib/types.ts';

interface QuickEntrySheetProps {
  open: boolean;
  state: FinanceStateDTO;
  initialType?: TransactionType;
  initialDebtId?: number | null;
  initialAccountId?: number | null;
  editingTransaction?: TransactionDTO | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onSave: Parameters<typeof TransactionForm>[0]['onSave'];
}

export function QuickEntrySheet({
  open,
  state,
  initialType,
  initialDebtId,
  initialAccountId,
  editingTransaction,
  onClose,
  onSuccess,
  onSave,
}: QuickEntrySheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl fx-modal-surface p-5 sm:p-6 pb-safe fx-enter">
        <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-lg font-display font-semibold text-white">
              {editingTransaction ? 'İşlemi Düzenle' : 'Yeni İşlem'}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {editingTransaction
                ? 'Güncelleme sonrası eski etki geri alınır ve yeni bakiye hesaplanır.'
                : 'Kaydedildiği anda tüm bakiyeler ve raporlar güncellenir.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition-colors"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <TransactionForm
          state={state}
          initialMode="quick"
          initialType={initialType}
          initialDebtId={initialDebtId}
          initialAccountId={initialAccountId}
          editingTransaction={editingTransaction}
          onSave={onSave}
          onCancel={onClose}
          onSubmitSuccess={(msg) => {
            onSuccess(msg);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
