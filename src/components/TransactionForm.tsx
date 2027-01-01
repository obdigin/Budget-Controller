import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  MAX_BANK_ACCOUNTS,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LIST,
  type TransactionType,
} from '../lib/constants.ts';
import {
  generateIdempotencyKey,
  parseTurkishAmountInput,
  todayIstanbulISO,
} from '../lib/format.ts';
import type { FinanceStateDTO, TransactionDTO } from '../lib/types.ts';

interface TransactionFormProps {
  state: FinanceStateDTO;
  initialMode?: 'quick' | 'detailed';
  initialType?: TransactionType;
  initialDebtId?: number | null;
  initialAccountId?: number | null;
  editingTransaction?: TransactionDTO | null;
  onSubmitSuccess: (message: string) => void;
  onCancel?: () => void;
  onSave: (payload: {
    id?: number;
    idempotencyKey?: string;
    type: TransactionType;
    amount: number;
    transactionDate: string;
    accountId: number;
    toAccountId?: number | null;
    categoryId?: number | null;
    subcategoryId?: number | null;
    debtId?: number | null;
    originalTransactionId?: number | null;
    description?: string | null;
    notes?: string | null;
    entryMode: 'quick' | 'detailed';
  }) => Promise<void>;
}

export function TransactionForm({
  state,
  initialMode = 'quick',
  initialType = 'expense',
  initialDebtId = null,
  initialAccountId = null,
  editingTransaction = null,
  onSubmitSuccess,
  onCancel,
  onSave,
}: TransactionFormProps) {
  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => a.isActive || a.id === editingTransaction?.accountId),
    [state.accounts, editingTransaction]
  );

  const defaultAccount = useMemo(() => {
    if (editingTransaction) return editingTransaction.accountId;
    if (initialAccountId && activeAccounts.some((a) => a.id === initialAccountId)) {
      return initialAccountId;
    }
    if (
      state.profile.defaultAccountId &&
      activeAccounts.some((a) => a.id === state.profile.defaultAccountId)
    ) {
      return state.profile.defaultAccountId;
    }
    return activeAccounts[0]?.id ?? 0;
  }, [activeAccounts, editingTransaction, initialAccountId, state.profile.defaultAccountId]);

  const [entryMode, setEntryMode] = useState<'quick' | 'detailed'>(
    editingTransaction ? editingTransaction.entryMode : initialMode
  );
  const [type, setType] = useState<TransactionType>(editingTransaction?.type ?? initialType);
  const [amountInput, setAmountInput] = useState<string>(
    editingTransaction ? editingTransaction.amount.toFixed(2).replace('.', ',') : ''
  );
  const [date, setDate] = useState<string>(
    editingTransaction?.transactionDate ?? todayIstanbulISO()
  );
  const [accountId, setAccountId] = useState<number>(defaultAccount);
  const [toAccountId, setToAccountId] = useState<number>(
    editingTransaction?.toAccountId ??
      activeAccounts.find((a) => a.id !== defaultAccount)?.id ??
      0
  );
  const [categoryId, setCategoryId] = useState<number>(editingTransaction?.categoryId ?? 0);
  const [subcategoryId, setSubcategoryId] = useState<number>(
    editingTransaction?.subcategoryId ?? 0
  );
  const [debtId, setDebtId] = useState<number>(editingTransaction?.debtId ?? initialDebtId ?? 0);
  const [description, setDescription] = useState<string>(editingTransaction?.description ?? '');
  const [notes, setNotes] = useState<string>(editingTransaction?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingTransaction) {
      setAccountId(defaultAccount);
    }
  }, [defaultAccount, editingTransaction]);

  useEffect(() => {
    if (type === 'transfer' && toAccountId === accountId) {
      const other = activeAccounts.find((a) => a.id !== accountId);
      setToAccountId(other?.id ?? 0);
    }
  }, [type, accountId, toAccountId, activeAccounts]);

  const categoryType: 'expense' | 'income' | null =
    type === 'income'
      ? 'income'
      : type === 'expense' || type === 'interest' || type === 'refund'
        ? 'expense'
        : null;

  const parentCategories = useMemo(
    () =>
      categoryType
        ? state.categories.filter((c) => c.type === categoryType && c.parentId === null)
        : [],
    [state.categories, categoryType]
  );

  const subcategories = useMemo(
    () =>
      categoryId
        ? state.categories.filter((c) => c.parentId === categoryId)
        : [],
    [state.categories, categoryId]
  );

  useEffect(() => {
    if (!categoryType || editingTransaction) return;
    if (parentCategories.some((c) => c.id === categoryId)) return;
    if (type === 'interest') {
      const interestCat = parentCategories.find((c) => c.name === 'Banka Faizleri');
      setCategoryId(interestCat?.id ?? parentCategories[0]?.id ?? 0);
    } else {
      setCategoryId(parentCategories[0]?.id ?? 0);
    }
    setSubcategoryId(0);
  }, [type, categoryType, parentCategories, categoryId, editingTransaction]);

  const activeDebts = useMemo(
    () => state.debts.filter((d) => d.isActive || d.id === editingTransaction?.debtId),
    [state.debts, editingTransaction]
  );

  const needsDebt = type === 'debt_principal' || type === 'interest' || type === 'debt_draw';
  const typeMeta = TRANSACTION_TYPES[type];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const parsedAmount = parseTurkishAmountInput(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Lütfen sıfırdan büyük geçerli bir tutar girin (ör. 450,50).');
      amountRef.current?.focus();
      return;
    }
    if (!accountId) {
      setError('Lütfen bir banka hesabı seçin.');
      return;
    }
    if (type === 'transfer') {
      if (!toAccountId) {
        setError('Transfer için hedef hesap seçilmelidir.');
        return;
      }
      if (toAccountId === accountId) {
        setError('Kaynak ve hedef hesap aynı olamaz.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSave({
        id: editingTransaction?.id,
        idempotencyKey: editingTransaction ? undefined : idempotencyKeyRef.current,
        type,
        amount: parsedAmount,
        transactionDate: date,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        categoryId: categoryType ? (categoryId || null) : null,
        subcategoryId: categoryType && subcategoryId ? subcategoryId : null,
        debtId: needsDebt && debtId ? debtId : null,
        description: description.trim() || null,
        notes: notes.trim() || null,
        entryMode,
      });

      if (!editingTransaction) {
        idempotencyKeyRef.current = generateIdempotencyKey();
        setAmountInput('');
        setDescription('');
        setNotes('');
        amountRef.current?.focus();
      }
      onSubmitSuccess(
        editingTransaction
          ? 'İşlem güncellendi ve tüm bakiyeler yeniden hesaplandı.'
          : 'İşlem kaydedildi ve finansal özet güncellenendi.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem kaydedilemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Entry Mode Segmented Control */}
      <div className="flex items-center gap-1 p-1 rounded-xl fx-well">
        <button
          type="button"
          onClick={() => setEntryMode('quick')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
            entryMode === 'quick'
              ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
              : 'text-[#64748B] hover:text-[#E2E8F0]'
          }`}
        >
          Hızlı Giriş
        </button>
        <button
          type="button"
          onClick={() => setEntryMode('detailed')}
          className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
            entryMode === 'detailed'
              ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
              : 'text-[#64748B] hover:text-[#E2E8F0]'
          }`}
        >
          Detaylı Giriş
        </button>
      </div>

      {/* Transaction Type Selector */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-[#94A3B8]">İşlem Türü</label>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {TRANSACTION_TYPE_LIST.map((item) => {
            const active = type === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setType(item.value)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-medium text-left transition-all border whitespace-nowrap truncate ${
                  active
                    ? 'bg-white/[0.09] border-[#38BDF8]/60 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'bg-white/[0.02] border-white/[0.07] text-[#94A3B8] hover:text-white hover:border-white/[0.15]'
                }`}
                title={item.label}
              >
                <span className={`mr-1.5 font-mono ${active ? item.color : 'text-[#64748B]'}`}>
                  {item.sign}
                </span>
                {item.shortLabel}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[#64748B]">{typeMeta.description}</p>
      </div>

      {/* Amount Input (Hero numeric field) */}
      <div className="space-y-1.5">
        <label htmlFor="tx-amount" className="block text-xs font-medium text-[#94A3B8]">
          Tutar (TRY)
        </label>
        <div className="relative">
          <input
            ref={amountRef}
            id="tx-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            required
            className="w-full min-h-[60px] px-4 pr-14 rounded-2xl fx-input text-2xl sm:text-3xl font-mono font-semibold tabular-nums"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono font-medium text-[#64748B]">
            TRY
          </span>
        </div>
      </div>

      {/* Account Selection */}
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#94A3B8]">
            {type === 'transfer'
              ? 'Kaynak Hesap'
              : type === 'income' || type === 'refund' || type === 'debt_draw'
                ? 'Alıcı Banka Hesabı'
                : 'Ödeme Yapılan Hesap'}
          </label>
          {activeAccounts.length <= MAX_BANK_ACCOUNTS ? (
            <div className="grid grid-cols-2 gap-2.5">
              {activeAccounts.map((acc) => {
                const active = accountId === acc.id;
                const isCard = acc.accountType === 'credit_card';
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setAccountId(acc.id)}
                    className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border text-left transition-all ${
                      active
                        ? 'bg-white/[0.09] border-[#38BDF8]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                        : 'bg-white/[0.02] border-white/[0.07] text-[#94A3B8] hover:text-white hover:border-white/[0.15]'
                    }`}
                  >
                    <p className="text-xs font-semibold truncate">{acc.bank}</p>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        active ? 'text-[#38BDF8]' : 'text-[#64748B]'
                      }`}
                    >
                      {acc.name.includes('–')
                        ? acc.name.split('–')[1].trim()
                        : isCard
                          ? 'Kredi Kartı'
                          : ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <select
              id="tx-account"
              value={accountId}
              onChange={(e) => setAccountId(Number(e.target.value))}
              className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id} className="bg-[#0B1018]">
                  {acc.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {type === 'transfer' && (
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#94A3B8]">
              Hedef Hesap
            </label>
            {activeAccounts.length <= MAX_BANK_ACCOUNTS ? (
              <div className="grid grid-cols-2 gap-2.5">
                {activeAccounts
                  .filter((acc) => acc.id !== accountId)
                  .map((acc) => {
                    const active = toAccountId === acc.id;
                    const isCard = acc.accountType === 'credit_card';
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setToAccountId(acc.id)}
                        className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border text-left transition-all ${
                          active
                            ? 'bg-white/[0.09] border-[#38BDF8]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                            : 'bg-white/[0.02] border-white/[0.07] text-[#94A3B8] hover:text-white hover:border-white/[0.15]'
                        }`}
                      >
                        <p className="text-xs font-semibold truncate">{acc.bank}</p>
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            active ? 'text-[#38BDF8]' : 'text-[#64748B]'
                          }`}
                        >
                          {acc.name.includes('–')
                            ? acc.name.split('–')[1].trim()
                            : isCard
                              ? 'Kredi Kartı'
                              : ACCOUNT_TYPE_LABELS[acc.accountType]}
                        </p>
                      </button>
                    );
                  })}
              </div>
            ) : (
              <select
                id="tx-to-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(Number(e.target.value))}
                className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
              >
                <option value={0} className="bg-[#0B1018]">Hesap seçin...</option>
                {activeAccounts
                  .filter((acc) => acc.id !== accountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id} className="bg-[#0B1018]">
                      {acc.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Category & Subcategory */}
      {categoryType && (
        <div
          className={`grid gap-4 ${
            entryMode === 'detailed' && subcategories.length > 0 ? 'sm:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          <div className="space-y-1.5">
            <label htmlFor="tx-category" className="block text-xs font-medium text-[#94A3B8]">
              Kategori
            </label>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(Number(e.target.value));
                setSubcategoryId(0);
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
            >
              <option value={0} className="bg-[#0B1018]">Kategori seçilmedi</option>
              {parentCategories.map((cat) => (
                <option key={cat.id} value={cat.id} className="bg-[#0B1018]">
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {entryMode === 'detailed' && subcategories.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="tx-subcategory" className="block text-xs font-medium text-[#94A3B8]">
                Alt Kategori (Opsiyonel)
              </label>
              <select
                id="tx-subcategory"
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(Number(e.target.value))}
                className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
              >
                <option value={0} className="bg-[#0B1018]">Seçilmedi</option>
                {subcategories.map((sub) => (
                  <option key={sub.id} value={sub.id} className="bg-[#0B1018]">
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Debt selector for debt-related transaction types */}
      {needsDebt && (
        <div className="space-y-1.5">
          <label htmlFor="tx-debt" className="block text-xs font-medium text-[#94A3B8]">
            İlgili Borç Kalemi {type === 'interest' ? '(Opsiyonel)' : ''}
          </label>
          <select
            id="tx-debt"
            value={debtId}
            onChange={(e) => setDebtId(Number(e.target.value))}
            className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
          >
            <option value={0} className="bg-[#0B1018]">
              {activeDebts.length === 0 ? 'Önce Borçlar sekmesinden borç ekleyin' : 'Borç seçilmedi'}
            </option>
            {activeDebts.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#0B1018]">
                {d.name} ({d.institution})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Detailed fields */}
      {entryMode === 'detailed' && (
        <div className="space-y-4 pt-3 border-t border-white/[0.07]">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tx-date" className="block text-xs font-medium text-[#94A3B8]">
                İşlem Tarihi
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tx-desc" className="block text-xs font-medium text-[#94A3B8]">
                Açıklama (Opsiyonel)
              </label>
              <input
                id="tx-desc"
                type="text"
                maxLength={240}
                placeholder="Örn. Market alışverişi"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl fx-input text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tx-notes" className="block text-xs font-medium text-[#94A3B8]">
              Notlar (Opsiyonel)
            </label>
            <textarea
              id="tx-notes"
              rows={2}
              maxLength={1000}
              placeholder="İsteğe bağlı ek not..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl fx-input text-sm resize-none"
            />
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-[48px] px-5 rounded-xl text-xs font-medium fx-btn-ghost whitespace-nowrap"
          >
            Vazgeç
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 sm:flex-initial min-h-[48px] px-7 rounded-xl fx-btn-primary text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Kaydediliyor...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{editingTransaction ? 'Değişiklikleri Kaydet' : 'Kaydet'}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
