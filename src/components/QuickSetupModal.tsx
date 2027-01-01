import { useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  MAX_BANK_ACCOUNTS,
  POPULAR_TURKISH_BANKS,
  type AccountType,
} from '../lib/constants.ts';
import { parseTurkishAmountInput } from '../lib/format.ts';
import type { BankAccountDTO, FinanceStateDTO, NavSection } from '../lib/types.ts';

interface NewAccountDraft {
  tempId: string;
  bank: string;
  accountType: AccountType;
  openingBalance: string;
}

interface QuickSetupModalProps {
  open: boolean;
  state: FinanceStateDTO;
  year: number;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
  onCompleteSetup: (payload: {
    accounts: Array<{ id: number; openingBalance: number }>;
    newAccounts: Array<{
      bank: string;
      name: string;
      accountType: AccountType;
      openingBalance: number;
    }>;
    monthlySalary: number | null;
    plannedMonthlyTransfer: number;
    goToBudget?: boolean;
  }) => Promise<void>;
}

export function QuickSetupModal({
  open,
  state,
  year,
  onClose,
  onNavigate,
  onCompleteSetup,
}: QuickSetupModalProps) {
  const activeAccounts = state.accounts.filter((a) => a.isActive);

  const [balanceDrafts, setBalanceDrafts] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const acc of activeAccounts) {
      map[acc.id] = acc.openingBalance === 0 ? '' : String(acc.openingBalance).replace('.', ',');
    }
    return map;
  });
  const [newAccountDrafts, setNewAccountDrafts] = useState<NewAccountDraft[]>([]);
  const [salaryInput, setSalaryInput] = useState<string>('');
  const [transferInput, setTransferInput] = useState<string>(
    state.profile.plannedMonthlyTransfer > 0
      ? String(state.profile.plannedMonthlyTransfer).replace('.', ',')
      : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const totalDraftCount = state.accounts.length + newAccountDrafts.length;
  const remainingSlots = Math.max(0, MAX_BANK_ACCOUNTS - totalDraftCount);

  const addDraftAccount = () => {
    if (remainingSlots <= 0) return;
    setNewAccountDrafts((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bank: '',
        accountType: 'checking',
        openingBalance: '',
      },
    ]);
  };

  const updateDraft = (tempId: string, patch: Partial<NewAccountDraft>) => {
    setNewAccountDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const removeDraft = (tempId: string) => {
    setNewAccountDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const submit = async (goToBudget: boolean) => {
    setError(null);
    const parsedAccounts: Array<{ id: number; openingBalance: number }> = [];

    for (const acc of activeAccounts) {
      const raw = (balanceDrafts[acc.id] ?? '').trim();
      if (!raw) {
        parsedAccounts.push({ id: acc.id, openingBalance: 0 });
        continue;
      }
      const val = parseTurkishAmountInput(raw);
      if (!Number.isFinite(val)) {
        setError(`"${acc.name}" için geçerli bir bakiye girin (ör. 15000 veya -12000).`);
        return;
      }
      parsedAccounts.push({ id: acc.id, openingBalance: val });
    }

    const parsedNewAccounts: Array<{
      bank: string;
      name: string;
      accountType: AccountType;
      openingBalance: number;
    }> = [];

    for (let i = 0; i < newAccountDrafts.length; i++) {
      const draft = newAccountDrafts[i];
      const bankName = draft.bank.trim();
      if (!bankName) {
        setError(`Eklediğiniz ${i + 1}. yeni hesap için banka adını girin.`);
        return;
      }
      const rawBal = draft.openingBalance.trim();
      const bal = rawBal ? parseTurkishAmountInput(rawBal) : 0;
      if (!Number.isFinite(bal)) {
        setError(`"${bankName}" için geçerli bir bakiye girin.`);
        return;
      }
      const suffix =
        draft.accountType === 'credit_card'
          ? 'Kredi Kartı'
          : ACCOUNT_TYPE_LABELS[draft.accountType];
      parsedNewAccounts.push({
        bank: bankName,
        name: `${bankName} – ${suffix}`,
        accountType: draft.accountType,
        openingBalance: bal,
      });
    }

    let monthlySalary: number | null = null;
    if (salaryInput.trim()) {
      const parsed = parseTurkishAmountInput(salaryInput);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError('Geçerli bir aylık net maaş tutarı girin.');
        return;
      }
      monthlySalary = parsed;
    }

    let plannedMonthlyTransfer = 0;
    if (transferInput.trim()) {
      const parsed = parseTurkishAmountInput(transferInput);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError('Geçerli bir aylık transfer tutarı girin.');
        return;
      }
      plannedMonthlyTransfer = parsed;
    }

    setSaving(true);
    try {
      await onCompleteSetup({
        accounts: parsedAccounts,
        newAccounts: parsedNewAccounts,
        monthlySalary,
        plannedMonthlyTransfer,
        goToBudget,
      });
      setNewAccountDrafts([]);
      onClose();
      if (goToBudget) {
        onNavigate('budget');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kurulum kaydedilemedi. Tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı başlangıç kurulumu"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl fx-modal-surface p-5 sm:p-7 pb-safe fx-enter">
        <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#38BDF8]" />
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-display font-semibold text-white">
                {year} Bütçe Kurulumu
              </h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                İlk 4 hesabınız hazır; isterseniz 8 hesaba kadar kendi bankanızı ekleyebilirsiniz.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-5">
          {/* 1. Opening Balances (First 4 + Optional extras up to 8) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-white">
                1. Hesap ve Kart Bakiyeleri ({totalDraftCount} / {MAX_BANK_ACCOUNTS})
              </label>
              <span className="text-[10px] text-[#64748B]">Borç / ek hesap için eksi (-) yazın</span>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              {activeAccounts.map((acc: BankAccountDTO) => (
                <div key={acc.id} className="rounded-2xl fx-well p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E2E8F0] truncate">{acc.bank}</span>
                    <span className="text-[10px] text-[#64748B] shrink-0">
                      {acc.accountType === 'credit_card'
                        ? 'Kredi Kartı'
                        : ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={balanceDrafts[acc.id] ?? ''}
                    onChange={(e) =>
                      setBalanceDrafts((prev) => ({ ...prev, [acc.id]: e.target.value }))
                    }
                    className="w-full min-h-[40px] px-3 rounded-xl fx-input text-sm font-mono tabular-nums text-right"
                  />
                </div>
              ))}
            </div>

            {/* Extra user-added accounts (slots 5–8) */}
            {newAccountDrafts.length > 0 && (
              <div className="space-y-2.5 pt-1">
                {newAccountDrafts.map((draft, idx) => (
                  <div
                    key={draft.tempId}
                    className="rounded-2xl border border-sky-400/20 bg-sky-500/[0.04] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#38BDF8]">
                        Yeni Hesap #{state.accounts.length + idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeDraft(draft.tempId)}
                        className="text-[#64748B] hover:text-rose-400 transition-colors"
                        aria-label="Yeni hesabı kaldır"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        list="quick-setup-banks"
                        placeholder="Banka adı (ör. Akbank)"
                        value={draft.bank}
                        onChange={(e) => updateDraft(draft.tempId, { bank: e.target.value })}
                        className="w-full min-h-[38px] px-3 rounded-xl fx-input text-xs"
                      />
                      <select
                        value={draft.accountType}
                        onChange={(e) =>
                          updateDraft(draft.tempId, {
                            accountType: e.target.value as AccountType,
                          })
                        }
                        className="w-full min-h-[38px] px-3 rounded-xl fx-input text-xs"
                      >
                        {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                          <option key={t} value={t} className="bg-[#0B1018]">
                            {ACCOUNT_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Bakiye (0,00)"
                        value={draft.openingBalance}
                        onChange={(e) =>
                          updateDraft(draft.tempId, { openingBalance: e.target.value })
                        }
                        className="w-full min-h-[38px] px-3 rounded-xl fx-input text-xs font-mono tabular-nums text-right"
                      />
                    </div>
                  </div>
                ))}
                <datalist id="quick-setup-banks">
                  {POPULAR_TURKISH_BANKS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
            )}

            {remainingSlots > 0 && (
              <button
                type="button"
                onClick={addDraftAccount}
                className="w-full min-h-[42px] px-4 rounded-2xl border border-dashed border-white/[0.16] bg-white/[0.02] hover:bg-white/[0.05] hover:border-sky-400/45 text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center justify-center gap-2 transition-all"
              >
                <Plus className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>
                  Başka Banka / Kredi Kartı Ekle ({remainingSlots} alan kaldı)
                </span>
              </button>
            )}
          </div>

          {/* 2. Monthly Net Salary */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white">
              2. Aylık Net Maaş / Düzenli Gelir (TRY)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Örn. 85000"
              value={salaryInput}
              onChange={(e) => setSalaryInput(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-xl fx-input text-base font-mono tabular-nums"
            />
            <p className="text-[11px] text-[#64748B]">
              Girerseniz {year} yılının 12 ayına uygulanır. Sonradan prim ekleyebilir veya ayları tek tek güncelleyebilirsiniz.
            </p>
          </div>

          {/* 3. Optional planned transfer */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white">
              3. Aylık Planlanan Transfer (Opsiyonel)
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0 (boş bırakılabilir)"
              value={transferInput}
              onChange={(e) => setTransferInput(e.target.value)}
              className="w-full min-h-[44px] px-4 rounded-xl fx-input text-sm font-mono tabular-nums"
            />
            <p className="text-[11px] text-[#64748B]">
              Başka bir hesabınıza her ay düzenli aktarım yapıyorsanız projeksiyona eklemek için girin.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              disabled={saving}
              onClick={() => submit(false)}
              className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Kaydet ve Panele Dön
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => submit(true)}
              className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <span>{saving ? 'Kaydediliyor...' : 'Kaydet ve Bütçeyi Gir'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
