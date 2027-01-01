import { useMemo, useState } from 'react';
import { History, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { ConfirmModal } from './ConfirmModal.tsx';
import { TRANSACTION_TYPES, TRANSACTION_TYPE_LIST, type TransactionType } from '../lib/constants.ts';
import { formatDateTR, formatDateTimeTR, formatTRY } from '../lib/format.ts';
import type { FinanceStateDTO, TransactionDTO } from '../lib/types.ts';

interface HistoryViewProps {
  state: FinanceStateDTO;
  onOpenQuickEntry: () => void;
  onEditTransaction: (tx: TransactionDTO) => void;
  onDeleteTransaction: (txId: number) => Promise<void>;
}

export function HistoryView({
  state,
  onOpenQuickEntry,
  onEditTransaction,
  onDeleteTransaction,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');
  const [accountFilter, setAccountFilter] = useState<number>(0);
  const [categoryFilter, setCategoryFilter] = useState<number>(0);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [pendingDelete, setPendingDelete] = useState<TransactionDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [auditTxId, setAuditTxId] = useState<number | null>(null);

  const accountsById = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a])),
    [state.accounts]
  );
  const categoriesById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );
  const debtsById = useMemo(
    () => new Map(state.debts.map((d) => [d.id, d])),
    [state.debts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return state.transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (accountFilter && tx.accountId !== accountFilter && tx.toAccountId !== accountFilter) {
        return false;
      }
      if (categoryFilter && tx.categoryId !== categoryFilter && tx.subcategoryId !== categoryFilter) {
        return false;
      }
      if (dateFrom && tx.transactionDate < dateFrom) return false;
      if (dateTo && tx.transactionDate > dateTo) return false;

      if (q) {
        const cat = tx.categoryId ? categoriesById.get(tx.categoryId)?.name ?? '' : '';
        const acc = accountsById.get(tx.accountId)?.name ?? '';
        const toAcc = tx.toAccountId ? accountsById.get(tx.toAccountId)?.name ?? '' : '';
        const debt = tx.debtId ? debtsById.get(tx.debtId)?.name ?? '' : '';
        const meta = TRANSACTION_TYPES[tx.type]?.label ?? '';
        const hay = `${tx.description ?? ''} ${tx.notes ?? ''} ${cat} ${acc} ${toAcc} ${debt} ${meta} ${tx.amount}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    state.transactions,
    search,
    typeFilter,
    accountFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    categoriesById,
    accountsById,
    debtsById,
  ]);

  const txAuditLogs = useMemo(() => {
    if (!auditTxId) return [];
    return state.auditLogs.filter((l) => l.transactionId === auditTxId);
  }, [auditTxId, state.auditLogs]);

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setAccountFilter(0);
    setCategoryFilter(0);
    setDateFrom('');
    setDateTo('');
  };

  const hasFilters = Boolean(search || typeFilter !== 'all' || accountFilter || categoryFilter || dateFrom || dateTo);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteTransaction(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="fx-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Açıklama, kategori, hesap veya tutar ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl fx-input text-sm"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium whitespace-nowrap"
            >
              Filtreleri Temizle
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'all')}
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs"
          >
            <option value="all" className="bg-[#0B1018]">Tüm Türler</option>
            {TRANSACTION_TYPE_LIST.map((t) => (
              <option key={t.value} value={t.value} className="bg-[#0B1018]">
                {t.label}
              </option>
            ))}
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(Number(e.target.value))}
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs"
          >
            <option value={0} className="bg-[#0B1018]">Tüm Hesaplar</option>
            {state.accounts.map((a) => (
              <option key={a.id} value={a.id} className="bg-[#0B1018]">
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(Number(e.target.value))}
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs"
          >
            <option value={0} className="bg-[#0B1018]">Tüm Kategoriler</option>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id} className="bg-[#0B1018]">
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Başlangıç Tarihi"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs font-mono"
          />

          <input
            type="date"
            aria-label="Bitiş Tarihi"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs font-mono"
          />
        </div>
      </div>

      {/* Ledger Table / Mobile Rows */}
      <div className="fx-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#94A3B8]">
            {filtered.length} işlem gösteriliyor
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-[#94A3B8]">
              {hasFilters ? 'Filtrelere uyan işlem bulunamadı.' : 'Henüz hiç işlem girilmemiş.'}
            </p>
            {!hasFilters && (
              <button
                type="button"
                onClick={onOpenQuickEntry}
                className="mt-4 min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Yeni İşlem Ekle
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="hidden md:table-header-group border-b border-white/[0.06] text-[11px] font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 pl-5 pr-3">Tarih</th>
                  <th className="py-3 px-3">İşlem / Açıklama</th>
                  <th className="py-3 px-3">Kategori</th>
                  <th className="py-3 px-3">Hesap</th>
                  <th className="py-3 px-3 text-right">Tutar</th>
                  <th className="py-3 pl-3 pr-5 text-right">Eylemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((tx) => {
                  const meta = TRANSACTION_TYPES[tx.type];
                  const acc = accountsById.get(tx.accountId);
                  const toAcc = tx.toAccountId ? accountsById.get(tx.toAccountId) : null;
                  const cat = tx.categoryId ? categoriesById.get(tx.categoryId) : null;
                  const sub = tx.subcategoryId ? categoriesById.get(tx.subcategoryId) : null;
                  const debt = tx.debtId ? debtsById.get(tx.debtId) : null;
                  const isInflow =
                    tx.type === 'income' || tx.type === 'refund' || tx.type === 'debt_draw';
                  const amountColor =
                    tx.type === 'transfer'
                      ? 'text-sky-400'
                      : tx.type === 'interest'
                        ? 'text-amber-400'
                        : isInflow
                          ? 'text-emerald-400'
                          : 'text-rose-400';

                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="hidden md:table-cell py-3.5 pl-5 pr-3 text-xs font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                        {formatDateTR(tx.transactionDate)}
                      </td>
                      <td className="py-3.5 px-4 md:px-3">
                        <p className="text-sm font-medium text-white">
                          {tx.description || cat?.name || meta.label}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          <span className="md:hidden font-mono">{formatDateTR(tx.transactionDate)} · </span>
                          {meta.shortLabel}
                          {debt ? ` · ${debt.name}` : ''}
                          {tx.notes ? ` · ${tx.notes}` : ''}
                        </p>
                        <p className="md:hidden text-xs text-[#64748B] mt-0.5">
                          {toAcc ? `${acc?.name ?? ''} → ${toAcc.name}` : (acc?.name ?? '')}
                        </p>
                      </td>
                      <td className="hidden md:table-cell py-3.5 px-3 text-xs text-[#CBD5E1] whitespace-nowrap">
                        {cat ? (sub ? `${cat.name} / ${sub.name}` : cat.name) : '-'}
                      </td>
                      <td className="hidden md:table-cell py-3.5 px-3 text-xs text-[#94A3B8] max-w-[220px] truncate">
                        {toAcc ? `${acc?.name ?? ''} → ${toAcc.name}` : (acc?.name ?? '-')}
                      </td>
                      <td className={`py-3.5 px-3 text-right text-sm font-mono font-semibold tabular-nums whitespace-nowrap ${amountColor}`}>
                        {tx.type === 'transfer' ? '' : isInflow ? '+' : '-'}
                        {formatTRY(tx.amount)}
                      </td>
                      <td className="py-3.5 pl-1 pr-3 md:pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setAuditTxId(tx.id)}
                            title="Denetim Geçmişi"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#64748B] hover:text-[#38BDF8] hover:bg-white/[0.06] transition-colors"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            title="Düzenle"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#64748B] hover:text-white hover:bg-white/[0.06] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(tx)}
                            title="Sil"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#64748B] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="İşlemi Sil"
        description={
          pendingDelete
            ? `${formatDateTR(pendingDelete.transactionDate)} tarihli ${formatTRY(pendingDelete.amount)} tutarındaki "${TRANSACTION_TYPES[pendingDelete.type].label}" işlemi kalıcı olarak silinecek ve tüm hesap/borç bakiyeleri yeniden hesaplanacaktır. Denetim kaydı korunur.`
            : ''
        }
        confirmLabel="Evet, Sil"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      {/* Per-transaction Audit History Modal */}
      {auditTxId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center fx-modal-backdrop p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[80vh] overflow-y-auto rounded-3xl fx-modal-surface p-6 fx-enter">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
              <h3 className="text-base font-display font-semibold text-white">
                İşlem Denetim Geçmişi (#{auditTxId})
              </h3>
              <button
                type="button"
                onClick={() => setAuditTxId(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {txAuditLogs.length === 0 ? (
              <p className="text-sm text-[#94A3B8]">Bu işlem için kayıtlı değişiklik geçmişi yok.</p>
            ) : (
              <div className="space-y-3">
                {txAuditLogs.map((log) => (
                  <div key={log.id} className="rounded-xl fx-well p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[#E2E8F0] font-medium">
                      <span>
                        {log.action === 'created'
                          ? 'Oluşturuldu'
                          : log.action === 'updated'
                            ? 'Güncellendi'
                            : 'Silindi'}
                      </span>
                      <span className="font-mono text-[#64748B]">{formatDateTimeTR(log.createdAt)}</span>
                    </div>
                    {log.newSnapshot && (
                      <p className="mt-2 font-mono text-[#94A3B8]">
                        Tutar: {formatTRY(Number(log.newSnapshot['amount'] ?? 0))} · Tarih:{' '}
                        {formatDateTR(String(log.newSnapshot['transactionDate'] ?? ''))}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
