import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildAnnualSeries } from '../lib/analytics.ts';
import { fromKurus, toKurus } from '../lib/accounting.ts';
import { TRANSACTION_TYPE_LIST, type TransactionType } from '../lib/constants.ts';
import { exportTransactionsCSV, exportTransactionsXLSX } from '../lib/export.ts';
import { formatPercent, formatSignedTRY, formatTRY } from '../lib/format.ts';
import type { FinanceStateDTO } from '../lib/types.ts';

interface ReportsViewProps {
  state: FinanceStateDTO;
  year: number;
  month: number;
}

const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(10, 14, 22, 0.94)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '12px',
  fontSize: '12px',
};

export function ReportsView({ state, year }: ReportsViewProps) {
  const [dateFrom, setDateFrom] = useState(`${year}-01-01`);
  const [dateTo, setDateTo] = useState(`${year}-12-31`);
  const [accountFilter, setAccountFilter] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState(0);
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');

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

  const filteredTx = useMemo(() => {
    return state.transactions.filter((tx) => {
      if (dateFrom && tx.transactionDate < dateFrom) return false;
      if (dateTo && tx.transactionDate > dateTo) return false;
      if (accountFilter && tx.accountId !== accountFilter && tx.toAccountId !== accountFilter) {
        return false;
      }
      if (categoryFilter && tx.categoryId !== categoryFilter && tx.subcategoryId !== categoryFilter) {
        return false;
      }
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      return true;
    });
  }, [state.transactions, dateFrom, dateTo, accountFilter, categoryFilter, typeFilter]);

  const statement = useMemo(() => {
    let incomeK = 0;
    let expenseK = 0;
    let interestK = 0;
    let refundK = 0;
    let principalK = 0;
    let drawK = 0;
    let transferK = 0;
    const catTotals = new Map<number, number>();

    for (const tx of filteredTx) {
      const k = toKurus(tx.amount);
      switch (tx.type) {
        case 'income':
          incomeK += k;
          break;
        case 'expense':
          expenseK += k;
          if (tx.categoryId) catTotals.set(tx.categoryId, (catTotals.get(tx.categoryId) ?? 0) + k);
          break;
        case 'interest':
          interestK += k;
          if (tx.categoryId) catTotals.set(tx.categoryId, (catTotals.get(tx.categoryId) ?? 0) + k);
          break;
        case 'refund':
          refundK += k;
          if (tx.categoryId) catTotals.set(tx.categoryId, (catTotals.get(tx.categoryId) ?? 0) - k);
          break;
        case 'debt_principal':
          principalK += k;
          break;
        case 'debt_draw':
          drawK += k;
          break;
        case 'transfer':
          transferK += k;
          break;
      }
    }

    const totalExpensesK = expenseK + interestK - refundK;
    const netCashK = incomeK - totalExpensesK;
    const savingsRate = incomeK > 0 ? (netCashK / incomeK) * 100 : 0;

    const categoryRows = Array.from(catTotals.entries())
      .map(([catId, kurus]) => ({
        categoryId: catId,
        name: categoriesById.get(catId)?.name ?? 'Kategorisiz',
        color: categoriesById.get(catId)?.color ?? '#64748B',
        amount: fromKurus(kurus),
      }))
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    return {
      income: fromKurus(incomeK),
      grossExpenses: fromKurus(expenseK),
      interestExpenses: fromKurus(interestK),
      refunds: fromKurus(refundK),
      totalExpenses: fromKurus(totalExpensesK),
      netCashFlow: fromKurus(netCashK),
      debtPrincipalPaid: fromKurus(principalK),
      debtDrawn: fromKurus(drawK),
      transferVolume: fromKurus(transferK),
      savingsRate,
      categoryRows,
    };
  }, [filteredTx, categoriesById]);

  const annualSeries = useMemo(() => buildAnnualSeries(state, year), [state, year]);

  const handleExportCSV = () => {
    exportTransactionsCSV(
      filteredTx,
      accountsById,
      categoriesById,
      debtsById,
      `velo-${dateFrom || 'tum'}-${dateTo || 'tum'}.csv`
    );
  };

  const handleExportXLSX = () => {
    const summaryRows = [
      { Kalem: 'Toplam Gelir', 'Tutar (TRY)': statement.income },
      { Kalem: 'Brüt Gider', 'Tutar (TRY)': statement.grossExpenses },
      { Kalem: 'Faiz Gideri', 'Tutar (TRY)': statement.interestExpenses },
      { Kalem: 'İadeler (-)', 'Tutar (TRY)': statement.refunds },
      { Kalem: 'Net Toplam Gider', 'Tutar (TRY)': statement.totalExpenses },
      { Kalem: 'Net Nakit Akışı', 'Tutar (TRY)': statement.netCashFlow },
      { Kalem: 'Borç Anapara Ödemesi', 'Tutar (TRY)': statement.debtPrincipalPaid },
      { Kalem: 'Borç Kullanımı', 'Tutar (TRY)': statement.debtDrawn },
      { Kalem: 'Hesaplar Arası Transfer Hacmi', 'Tutar (TRY)': statement.transferVolume },
      { Kalem: 'Tasarruf Oranı (%)', 'Tutar (TRY)': Number(statement.savingsRate.toFixed(1)) },
    ];
    exportTransactionsXLSX(
      filteredTx,
      accountsById,
      categoriesById,
      debtsById,
      summaryRows,
      `velo-rapor-${year}.xlsx`
    );
  };

  return (
    <div className="space-y-6">
      {/* Filters & Export Toolbar */}
      <div className="fx-panel rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">Finansal Rapor Filtreleri</h2>
            <p className="text-xs text-[#64748B] mt-0.5">{filteredTx.length} kayıt raporlanıyor</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="min-h-[40px] px-4 rounded-xl fx-btn-ghost text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV İndir
            </button>
            <button
              type="button"
              onClick={handleExportXLSX}
              className="min-h-[40px] px-4 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel (.xlsx)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Başlangıç"
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs font-mono"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Bitiş"
            className="min-h-[40px] px-3 rounded-xl fx-input text-xs font-mono"
          />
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
        </div>
      </div>

      {/* Period Financial Statement */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Dönem Geliri</p>
          <p className="mt-2 text-lg sm:text-xl font-mono font-semibold tabular-nums text-emerald-400">
            {formatTRY(statement.income)}
          </p>
        </div>
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Net Gider (Faiz Dahil)</p>
          <p className="mt-2 text-lg sm:text-xl font-mono font-semibold tabular-nums text-rose-400">
            {formatTRY(statement.totalExpenses)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Faiz: {formatTRY(statement.interestExpenses, true)} · İade: {formatTRY(statement.refunds, true)}
          </p>
        </div>
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Tasarruf Kapasitesi</p>
          <p
            className={`mt-2 text-lg sm:text-xl font-mono font-semibold tabular-nums ${
              statement.netCashFlow < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatSignedTRY(statement.netCashFlow)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Oran: {formatPercent(statement.savingsRate)}
          </p>
        </div>
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Anapara / Transfer</p>
          <p className="mt-2 text-lg sm:text-xl font-mono font-semibold tabular-nums text-sky-400">
            {formatTRY(statement.debtPrincipalPaid)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Transfer hacmi: {formatTRY(statement.transferVolume, true)}
          </p>
        </div>
      </section>

      {/* Annual Income vs Expense & Bank Balance History */}
      <section className="grid lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="fx-panel rounded-3xl p-5 sm:p-6">
          <h3 className="text-sm font-display font-semibold text-white">{year} Yıllık Gelir / Gider Raporu</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Aylara göre net operasyonel performans</p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={annualSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} axisLine={{ stroke: 'rgba(255,255,255,0.08)' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}b` : String(v))} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: unknown, n: unknown) => [formatTRY(Number(v ?? 0)), n === 'income' ? 'Gelir' : 'Gider']} />
                <Bar dataKey="income" fill="#34D399" radius={[5, 5, 0, 0]} />
                <Bar dataKey="expenses" fill="#FB7185" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="fx-panel rounded-3xl p-5 sm:p-6">
          <h3 className="text-sm font-display font-semibold text-white">Banka Bakiyesi ve Borç Tarihçesi ({year})</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Ay sonu bakiye gelişimi</p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={annualSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} axisLine={{ stroke: 'rgba(255,255,255,0.08)' }} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}b` : String(v))} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: unknown, n: unknown) => [formatTRY(Number(v ?? 0)), n === 'bankBalance' ? 'Banka Bakiyesi' : 'Toplam Borç']} />
                <Line type="monotone" dataKey="bankBalance" stroke="#38BDF8" strokeWidth={2.5} dot={{ r: 3, fill: '#05070B', stroke: '#38BDF8', strokeWidth: 2 }} />
                <Line type="monotone" dataKey="debtBalance" stroke="#FB7185" strokeWidth={2.5} dot={{ r: 3, fill: '#05070B', stroke: '#FB7185', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Category Analysis Table */}
      <section className="fx-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06]">
          <h3 className="text-sm font-display font-semibold text-white">Kategori Bazlı Harcama Analizi</h3>
        </div>
        {statement.categoryRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#94A3B8]">
            Seçili filtrelerde gider kaydı bulunmuyor.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {statement.categoryRows.map((row) => {
              const share = statement.totalExpenses > 0 ? (row.amount / statement.totalExpenses) * 100 : 0;
              return (
                <div key={row.categoryId} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: row.color }} />
                    <span className="text-sm text-white truncate">{row.name}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 font-mono text-sm tabular-nums">
                    <span className="text-xs text-[#64748B]">{formatPercent(share)}</span>
                    <span className="text-white font-medium">{formatTRY(row.amount)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
