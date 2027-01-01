import { useState } from 'react';
import { Check, CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ConfirmModal } from './ConfirmModal.tsx';
import {
  ACCOUNT_TYPE_LABELS,
  MAX_BANK_ACCOUNTS,
  POPULAR_TURKISH_BANKS,
  type AccountType,
} from '../lib/constants.ts';
import {
  formatDateTR,
  formatTRY,
  parseTurkishAmountInput,
  todayIstanbulISO,
} from '../lib/format.ts';
import type { BankAccountDTO, FinanceStateDTO } from '../lib/types.ts';

interface AccountsViewProps {
  state: FinanceStateDTO;
  onCreateAccount: (payload: {
    name: string;
    bank: string;
    accountType: AccountType;
    openingBalance: number;
    openingBalanceConfirmed: boolean;
    openingDate?: string;
    creditLimit?: number | null;
  }) => Promise<void>;
  onUpdateAccount: (
    id: number,
    payload: {
      name: string;
      bank: string;
      accountType: AccountType;
      openingBalance: number;
      openingBalanceConfirmed: boolean;
      openingDate?: string;
      creditLimit?: number | null;
      isActive?: boolean;
    }
  ) => Promise<void>;
  onDeleteAccount: (id: number) => Promise<void>;
}

function getBankCardClass(bank: string): string {
  const normalized = bank.toLocaleLowerCase('tr-TR');
  if (normalized.includes('yapı') || normalized.includes('yapi')) return 'fx-bank-card-yk';
  if (normalized.includes('iş') || normalized.includes('is ')) return 'fx-bank-card-ib';
  return 'fx-bank-card-default';
}

export function AccountsView({
  state,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
}: AccountsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccountDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BankAccountDTO | null>(null);

  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('checking');
  const [openingInput, setOpeningInput] = useState('0,00');
  const [openingDate, setOpeningDate] = useState(todayIstanbulISO());
  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [confirmed, setConfirmed] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setBank('');
    setAccountType('checking');
    setOpeningInput('0,00');
    setOpeningDate(todayIstanbulISO());
    setCreditLimitInput('');
    setConfirmed(true);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: BankAccountDTO) => {
    setEditing(acc);
    setName(acc.name);
    setBank(acc.bank);
    setAccountType(acc.accountType);
    setOpeningInput(acc.openingBalance.toFixed(2).replace('.', ','));
    setOpeningDate(acc.openingDate);
    setCreditLimitInput(acc.creditLimit !== null ? acc.creditLimit.toFixed(2).replace('.', ',') : '');
    setConfirmed(true);
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const openingBalance = parseTurkishAmountInput(openingInput);
    if (!Number.isFinite(openingBalance)) {
      setError('Geçerli bir açılış bakiyesi girin.');
      return;
    }
    const creditLimit =
      creditLimitInput.trim() === '' ? null : parseTurkishAmountInput(creditLimitInput);
    if (creditLimit !== null && (!Number.isFinite(creditLimit) || creditLimit < 0)) {
      setError('Kredi limiti geçersiz.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await onUpdateAccount(editing.id, {
          name: name.trim(),
          bank: bank.trim(),
          accountType,
          openingBalance,
          openingBalanceConfirmed: confirmed,
          openingDate,
          creditLimit,
          isActive: editing.isActive,
        });
      } else {
        await onCreateAccount({
          name: name.trim(),
          bank: bank.trim(),
          accountType,
          openingBalance,
          openingBalanceConfirmed: confirmed,
          openingDate,
          creditLimit,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hesap kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const totalBalance = state.accounts
    .filter((a) => a.isActive)
    .reduce((sum, a) => sum + a.currentBalance, 0);
  const canAddMore = state.accounts.length < MAX_BANK_ACCOUNTS;
  const remainingSlots = Math.max(0, MAX_BANK_ACCOUNTS - state.accounts.length);

  return (
    <div className="space-y-6">
      <div
        className={`rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          totalBalance >= 0 ? 'fx-hero-positive' : 'fx-hero-negative'
        }`}
      >
        <div>
          <p className="text-xs text-[#94A3B8]">
            Toplam Hesap Bakiyesi (Aktif) · {state.accounts.length} / {MAX_BANK_ACCOUNTS} Hesap
          </p>
          <p
            className={`mt-1.5 font-display text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums ${
              totalBalance < 0 ? 'text-rose-200' : 'text-white'
            }`}
          >
            {formatTRY(totalBalance)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {canAddMore
              ? `İlk 4 hesap hazırdır; kendi bankalarınızdan ${remainingSlots} hesap daha ekleyebilirsiniz.`
              : `Maksimum ${MAX_BANK_ACCOUNTS} hesap limitine ulaşıldı.`}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={!canAddMore}
          className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap self-start sm:self-center disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          {canAddMore ? 'Yeni Hesap Ekle' : `${MAX_BANK_ACCOUNTS} / ${MAX_BANK_ACCOUNTS} Limit Dolu`}
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {state.accounts.map((acc) => (
          <div
            key={acc.id}
            className={`${getBankCardClass(acc.bank)} rounded-3xl p-6 flex flex-col justify-between gap-5 transition-all hover:border-white/[0.2]`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-display font-semibold text-white truncate">{acc.name}</h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  {acc.bank} · {ACCOUNT_TYPE_LABELS[acc.accountType]}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(acc)}
                  title="Düzenle / Açılış Onayla"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.08] transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(acc)}
                  title="Sil"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <p className="text-[11px] text-[#64748B]">Güncel Hesaplanmış Bakiye</p>
              <p
                className={`mt-1 text-2xl sm:text-3xl font-mono font-semibold tabular-nums tracking-tight ${
                  acc.currentBalance < 0 ? 'text-rose-300' : 'text-white'
                }`}
              >
                {formatTRY(acc.currentBalance)}
              </p>
            </div>

            <div className="pt-4 border-t border-white/[0.08] grid grid-cols-3 gap-2 text-xs">
              <div>
                <p className="text-[#64748B] truncate">Açılış ({formatDateTR(acc.openingDate)})</p>
                <p className="mt-1 font-mono tabular-nums text-[#CBD5E1] truncate">
                  {formatTRY(acc.openingBalance)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Girişler</p>
                <p className="mt-1 font-mono tabular-nums text-emerald-400 truncate">
                  +{formatTRY(acc.inflows)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Çıkışlar</p>
                <p className="mt-1 font-mono tabular-nums text-rose-400 truncate">
                  -{formatTRY(acc.outflows)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.06] text-xs">
              {acc.openingBalanceConfirmed ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Açılış bakiyesi onaylı
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openEdit(acc)}
                  className="text-amber-400 hover:text-amber-300 font-medium underline underline-offset-2"
                >
                  Açılış bakiyesini şimdi onayla
                </button>
              )}
              {acc.creditLimit !== null && (
                <span className="font-mono text-[#94A3B8]">
                  Limit: {formatTRY(acc.creditLimit, true)}
                </span>
              )}
            </div>
          </div>
        ))}

        {canAddMore && (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-3xl border border-dashed border-white/[0.16] bg-white/[0.015] hover:bg-white/[0.04] hover:border-sky-400/45 p-6 min-h-[210px] flex flex-col items-center justify-center text-center gap-2.5 transition-all group"
          >
            <span className="w-11 h-11 rounded-2xl bg-sky-500/12 border border-sky-400/25 flex items-center justify-center text-[#38BDF8] group-hover:scale-105 transition-transform">
              <Plus className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-display font-semibold text-white">
                Yeni Banka veya Kredi Kartı Ekle
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                {remainingSlots} boş alan kaldı (toplam {MAX_BANK_ACCOUNTS} hesaba kadar)
              </p>
            </div>
          </button>
        )}
      </div>

      {/* Add/Edit Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl fx-modal-surface p-6 pb-safe fx-enter">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
              <h3 className="text-lg font-display font-semibold text-white">
                {editing ? 'Hesabı Düzenle ve Onayla' : 'Yeni Banka Hesabı'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">Hesap Adı</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn. Yapı Kredi – Maaş Hesabı"
                  className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">Hızlı Banka Seçimi</label>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_TURKISH_BANKS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setBank(preset);
                        if (!name.trim()) {
                          const suffix =
                            accountType === 'credit_card'
                              ? 'Kredi Kartı'
                              : ACCOUNT_TYPE_LABELS[accountType];
                          setName(`${preset} – ${suffix}`);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors ${
                        bank === preset
                          ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                          : 'bg-white/[0.02] border-white/[0.08] text-[#94A3B8] hover:text-white hover:border-white/[0.16]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Banka</label>
                  <input
                    type="text"
                    required
                    value={bank}
                    onChange={(e) => setBank(e.target.value)}
                    placeholder="Örn. Garanti BBVA"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Hesap Türü</label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as AccountType)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                  >
                    {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                      <option key={t} value={t} className="bg-[#0B1018]">
                        {ACCOUNT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">
                    Açılış Bakiyesi (TRY)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={openingInput}
                    onChange={(e) => setOpeningInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Açılış Tarihi</label>
                  <input
                    type="date"
                    required
                    value={openingDate}
                    onChange={(e) => setOpeningDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">
                  Kredi / KMH Limiti (Opsiyonel, TRY)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={creditLimitInput}
                  onChange={(e) => setCreditLimitInput(e.target.value)}
                  placeholder="İsteğe bağlı"
                  className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono tabular-nums"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#CBD5E1] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#38BDF8]"
                />
                <span>
                  Bu açılış bakiyesinin gerçek banka hesap bakiyem olduğunu manuel olarak onaylıyorum.
                </span>
              </label>

              {error && (
                <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Kaydediliyor...' : 'Kaydet'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Banka Hesabını Sil"
        description={
          pendingDelete
            ? `"${pendingDelete.name}" hesabını silmek istediğinize emin misiniz? Bu hesaba bağlı işlem varsa silme engellenir.`
            : ''
        }
        confirmLabel="Hesabı Sil"
        onConfirm={async () => {
          if (!pendingDelete) return;
          await onDeleteAccount(pendingDelete.id);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
