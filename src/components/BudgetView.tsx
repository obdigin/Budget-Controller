import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildAnnualSeries, buildBudgetSummary } from '../lib/analytics.ts';
import {
  formatMonthLabel,
  formatPercent,
  formatSignedTRY,
  formatTRY,
  parseTurkishAmountInput,
  shiftPeriod,
} from '../lib/format.ts';
import type { FinanceStateDTO } from '../lib/types.ts';

interface BudgetViewProps {
  state: FinanceStateDTO;
  year: number;
  month: number;
  onSaveBudget: (payload: {
    categoryId: number;
    year: number;
    month: number;
    targetAmount: number;
  }) => Promise<void>;
  onCopyPreviousMonth: (fromYear: number, fromMonth: number, toYear: number, toMonth: number) => Promise<void>;
}

export function BudgetView({
  state,
  year,
  month,
  onSaveBudget,
  onCopyPreviousMonth,
}: BudgetViewProps) {
  const summary = useMemo(() => buildBudgetSummary(state, year, month), [state, year, month]);
  const annualSeries = useMemo(() => buildAnnualSeries(state, year), [state, year]);
  const prevPeriod = shiftPeriod(year, month, -1);

  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    const next: Record<number, string> = {};
    for (const item of summary.items) {
      next[item.categoryId] = item.targetAmount > 0 ? item.targetAmount.toFixed(2).replace('.', ',') : '';
    }
    setDrafts(next);
  }, [summary.items, year, month]);

  const handleSaveRow = async (categoryId: number) => {
    const raw = drafts[categoryId] ?? '';
    const parsed = raw.trim() === '' ? 0 : parseTurkishAmountInput(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSavingId(categoryId);
    try {
      await onSaveBudget({ categoryId, year, month, targetAmount: parsed });
    } finally {
      setSavingId(null);
    }
  };

  const handleCopy = async () => {
    setCopying(true);
    try {
      await onCopyPreviousMonth(prevPeriod.year, prevPeriod.month, year, month);
    } finally {
      setCopying(false);
    }
  };

  const annualBudgetTotal = useMemo(() => {
    let sum = 0;
    for (const b of state.budgets) {
      if (b.year === year) sum += b.targetAmount;
    }
    return sum;
  }, [state.budgets, year]);

  const annualActualTotal = useMemo(
    () => annualSeries.reduce((acc, m) => acc + m.expenses, 0),
    [annualSeries]
  );

  return (
    <div className="space-y-6">
      {/* Top Budget Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Toplam Hedef Bütçe</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-white">
            {formatTRY(summary.totalTarget)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">{formatMonthLabel(year, month)}</p>
        </div>

        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Gerçekleşen Harcama</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-rose-400">
            {formatTRY(summary.totalSpent)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">İadeler düşülmüş net tutar</p>
        </div>

        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Kalan Bütçe</p>
          <p
            className={`mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums ${
              summary.totalRemaining < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatTRY(summary.totalRemaining)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Tüketim: {formatPercent(summary.overallPercent)}
          </p>
        </div>

        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Yıllık Kıyas ({year})</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-white">
            {formatTRY(annualActualTotal, true)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Yıllık hedef: {formatTRY(annualBudgetTotal, true)}
          </p>
        </div>
      </section>

      {/* Warning banner */}
      {summary.exceededCount > 0 && (
        <div className="rounded-2xl bg-rose-500/[0.08] border border-rose-400/25 p-4 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <p className="text-sm text-rose-200">
            {summary.exceededCount} kategoride aylık bütçe hedefi aşıldı.
            {summary.warningCount > 0 ? ` Ayrıca ${summary.warningCount} kategori %80 sınırının üzerinde.` : ''}
          </p>
        </div>
      )}

      {/* Editable Category Budget Targets */}
      <section className="fx-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">
              Kategori Bazlı Aylık Hedefler — {formatMonthLabel(year, month)}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Hedef tutarını düzenleyip kaydedin; gerçek harcama her işlemden sonra otomatik yenilenir.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            disabled={copying}
            className="min-h-[40px] px-4 rounded-xl fx-btn-ghost text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center disabled:opacity-60"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{formatMonthLabel(prevPeriod.year, prevPeriod.month)} Hedeflerini Kopyala</span>
          </button>
        </div>

        <div className="divide-y divide-white/[0.05]">
          {summary.items.map((item) => {
            const statusLabel =
              item.status === 'exceeded'
                ? 'Limit aşıldı'
                : item.status === 'warning'
                  ? 'Dikkat (%80+)'
                  : item.status === 'ok'
                    ? 'Normal'
                    : 'Hedef yok';
            const statusColor =
              item.status === 'exceeded'
                ? 'text-rose-400'
                : item.status === 'warning'
                  ? 'text-amber-400'
                  : item.status === 'ok'
                    ? 'text-emerald-400'
                    : 'text-[#64748B]';
            const barColor =
              item.status === 'exceeded'
                ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.45)]'
                : item.status === 'warning'
                  ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.4)]'
                  : item.status === 'ok'
                    ? 'bg-emerald-400'
                    : 'bg-white/10';

            return (
              <div key={item.categoryId} className="px-5 py-4 space-y-2.5 hover:bg-white/[0.02] transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: item.categoryColor }}
                      />
                      <span className="text-sm font-medium text-white truncate">
                        {item.categoryName}
                      </span>
                      <span className="text-xs text-[#475569]" aria-hidden="true">·</span>
                      <span className={`text-xs font-medium whitespace-nowrap ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-mono tabular-nums text-[#64748B]">
                      Harcanan: <span className="text-[#E2E8F0]">{formatTRY(item.actualSpent)}</span>
                      {' · '}
                      Kalan:{' '}
                      <span className={item.remaining < 0 ? 'text-rose-400' : 'text-emerald-400'}>
                        {item.targetAmount > 0 ? formatTRY(item.remaining) : '-'}
                      </span>
                      {' · '}
                      Sapma:{' '}
                      <span className={item.deviation > 0 ? 'text-rose-400' : 'text-[#94A3B8]'}>
                        {item.targetAmount > 0 ? formatSignedTRY(item.deviation) : '-'}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`${item.categoryName} hedef bütçe`}
                      placeholder="0,00"
                      value={drafts[item.categoryId] ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [item.categoryId]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveRow(item.categoryId);
                      }}
                      className="w-36 min-h-[40px] px-3 rounded-xl fx-input text-right text-sm font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveRow(item.categoryId)}
                      disabled={savingId === item.categoryId}
                      className="min-h-[40px] px-3.5 rounded-xl fx-btn-ghost text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Kaydet</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{
                        width: `${item.targetAmount > 0 ? Math.min(100, item.percentageConsumed) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="w-14 text-right text-[11px] font-mono tabular-nums text-[#94A3B8]">
                    {item.targetAmount > 0 ? formatPercent(item.percentageConsumed) : '-'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Annual Comparison Chart */}
      <section className="fx-panel rounded-3xl p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-sm font-display font-semibold text-white">{year} Yılı Aylık Harcama Karşılaştırması</h2>
          <p className="text-xs text-[#64748B] mt-0.5">Gerçekleşen net giderler (aylara göre)</p>
        </div>
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={annualSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="budgetBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#0284C7" stopOpacity={0.45} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#64748B', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
                tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}b` : String(v))}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(10, 14, 22, 0.94)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
                formatter={(value: unknown) => [formatTRY(Number(value ?? 0)), 'Aylık Gider']}
              />
              <Bar dataKey="expenses" fill="url(#budgetBarGrad)" radius={[6, 6, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
