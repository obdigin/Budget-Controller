import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { QuickSetupModal } from './QuickSetupModal.tsx';
import { buildYearProjection, type SavingCategoryKey } from '../lib/projection.ts';
import {
  ACCOUNT_TYPE_LABELS,
  MAX_BANK_ACCOUNTS,
  TRANSACTION_TYPES,
  type AccountType,
} from '../lib/constants.ts';
import {
  formatDateTR,
  formatMonthLabel,
  formatPercent,
  formatSignedTRY,
  formatTRY,
  parseTurkishAmountInput,
} from '../lib/format.ts';
import type { FinanceStateDTO, NavSection, TransactionDTO } from '../lib/types.ts';

interface DashboardViewProps {
  state: FinanceStateDTO;
  year: number;
  month: number;
  onNavigate: (section: NavSection) => void;
  onOpenQuickEntry: () => void;
  onEditTransaction: (tx: TransactionDTO) => void;
  onSaveIncomePlan: (year: number, month: number, plannedAmount: number) => Promise<void>;
  onSaveIncomePlansBatch: (
    year: number,
    items: Array<{ month: number; plannedAmount: number }>
  ) => Promise<void>;
  onCompleteQuickSetup: (payload: {
    accounts: Array<{ id: number; openingBalance: number }>;
    newAccounts: Array<{
      bank: string;
      name: string;
      accountType: AccountType;
      openingBalance: number;
    }>;
    monthlySalary: number | null;
    plannedMonthlyTransfer: number;
    year: number;
  }) => Promise<void>;
}

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(10, 14, 22, 0.94)',
  border: '1px solid rgba(255, 255, 255, 0.12)',
  borderRadius: '12px',
  color: '#F1F5F9',
  fontSize: '12px',
  boxShadow: '0 20px 44px -12px rgba(0, 0, 0, 0.85)',
  backdropFilter: 'blur(12px)',
};

function getBankCardClass(bank: string): string {
  const normalized = bank.toLocaleLowerCase('tr-TR');
  if (normalized.includes('yapı') || normalized.includes('yapi')) return 'fx-bank-card-yk';
  if (normalized.includes('iş') || normalized.includes('is ')) return 'fx-bank-card-ib';
  return 'fx-bank-card-default';
}

export function DashboardView({
  state,
  year,
  month,
  onNavigate,
  onOpenQuickEntry,
  onEditTransaction,
  onSaveIncomePlan,
  onSaveIncomePlansBatch,
  onCompleteQuickSetup,
}: DashboardViewProps) {
  const [projectionMode, setProjectionMode] = useState<'live_plus_plan' | 'plan_only'>('live_plus_plan');
  const [activeSavings, setActiveSavings] = useState<Set<SavingCategoryKey>>(() => new Set());
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);

  // Quick single-month salary plan editor modal
  const [editingMonth, setEditingMonth] = useState<{ month: number; name: string; value: string } | null>(null);
  const [savingSalary, setSavingSalary] = useState(false);

  // Annual salary / prim modal
  const [annualModalOpen, setAnnualModalOpen] = useState(false);
  const [annualTab, setAnnualTab] = useState<'bonus' | 'months'>('bonus');
  const [bonusMonth, setBonusMonth] = useState<number>(month);
  const [bonusAmountInput, setBonusAmountInput] = useState<string>('');
  const [monthDrafts, setMonthDrafts] = useState<Record<number, string>>({});
  const [savingAnnual, setSavingAnnual] = useState(false);
  const [annualError, setAnnualError] = useState<string | null>(null);

  const proj = useMemo(
    () => buildYearProjection(state, year, month, activeSavings, projectionMode),
    [state, year, month, activeSavings, projectionMode]
  );

  const accountsById = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a])),
    [state.accounts]
  );
  const categoriesById = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const toggleSaving = (key: SavingCategoryKey) => {
    setActiveSavings((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const latestSix = state.transactions.slice(0, 6);
  const activeAccounts = state.accounts.filter((a) => a.isActive);

  // Gradient stop offset for zero line on primary balance projection chart
  const { minBal, maxBal, zeroOffset } = useMemo(() => {
    const vals = proj.chartData.map((d) => d.balance);
    const min = Math.min(...vals, -10000);
    const max = Math.max(...vals, 10000);
    const span = max - min || 1;
    const offset = Math.max(0, Math.min(1, max / span));
    return { minBal: min, maxBal: max, zeroOffset: offset };
  }, [proj.chartData]);

  const handleSaveSalaryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMonth) return;
    const parsed = parseTurkishAmountInput(editingMonth.value);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSavingSalary(true);
    try {
      await onSaveIncomePlan(year, editingMonth.month, parsed);
      setEditingMonth(null);
    } finally {
      setSavingSalary(false);
    }
  };

  const openAnnualSalaryModal = (tab: 'bonus' | 'months' = 'bonus') => {
    const nextDrafts: Record<number, string> = {};
    for (const m of proj.months) {
      nextDrafts[m.month] = m.plannedIncome.toFixed(2).replace('.', ',');
    }
    setMonthDrafts(nextDrafts);
    setBonusMonth(month);
    setBonusAmountInput('');
    setAnnualTab(tab);
    setAnnualError(null);
    setAnnualModalOpen(true);
  };

  const handleSaveBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnualError(null);
    const bonus = parseTurkishAmountInput(bonusAmountInput);
    if (!Number.isFinite(bonus) || bonus === 0) {
      setAnnualError('Geçerli bir prim veya ek gelir tutarı girin (ör. 25.000).');
      return;
    }
    const targetMonthRow = proj.months.find((m) => m.month === bonusMonth);
    const currentPlanned = targetMonthRow?.plannedIncome ?? 0;
    const nextPlanned = Math.max(0, Math.round((currentPlanned + bonus) * 100) / 100);
    setSavingAnnual(true);
    try {
      await onSaveIncomePlan(year, bonusMonth, nextPlanned);
      setAnnualModalOpen(false);
    } catch (err) {
      setAnnualError(err instanceof Error ? err.message : 'Kaydedilemedi.');
    } finally {
      setSavingAnnual(false);
    }
  };

  const handleSaveAllMonths = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnualError(null);
    const items: Array<{ month: number; plannedAmount: number }> = [];
    for (let m = 1; m <= 12; m++) {
      const parsed = parseTurkishAmountInput(monthDrafts[m] ?? '0');
      if (!Number.isFinite(parsed) || parsed < 0) {
        setAnnualError(`${m}. ay için geçersiz tutar.`);
        return;
      }
      items.push({ month: m, plannedAmount: parsed });
    }
    setSavingAnnual(true);
    try {
      await onSaveIncomePlansBatch(year, items);
      setAnnualModalOpen(false);
    } catch (err) {
      setAnnualError(err instanceof Error ? err.message : 'Yıllık maaş planı kaydedilemedi.');
    } finally {
      setSavingAnnual(false);
    }
  };

  const annualDraftTotal = useMemo(() => {
    let sum = 0;
    for (let m = 1; m <= 12; m++) {
      const val = parseTurkishAmountInput(monthDrafts[m] ?? '0');
      if (Number.isFinite(val) && val > 0) sum += val;
    }
    return sum;
  }, [monthDrafts]);

  const bonusParsed = parseTurkishAmountInput(bonusAmountInput);
  const bonusValid = Number.isFinite(bonusParsed) && bonusParsed !== 0;
  const bonusTargetMonth = proj.months.find((m) => m.month === bonusMonth);

  const totalDebt = state.debts
    .filter((d) => d.isActive)
    .reduce((s, d) => s + d.remainingPrincipal, 0);

  const isPositiveEnd = proj.yearEndBalance >= 0;
  const needsSetup =
    !state.profile.onboardingCompleted ||
    (!proj.hasConfiguredIncome &&
      !proj.hasConfiguredBudgets &&
      state.transactions.length === 0 &&
      state.accounts.every((a) => !a.openingBalanceConfirmed));

  const allSuggestionsAnnualK = proj.savingSuggestions.reduce((s, x) => s + x.annualSaving, 0);
  const allSuggestionsMonthly = proj.savingSuggestions.reduce((s, x) => s + x.monthlySaving, 0);

  return (
    <div className="space-y-5">
      {/* First-Time Blank-Slate Quick Setup Banner */}
      {needsSetup && (
        <section className="rounded-3xl border border-sky-400/25 bg-gradient-to-r from-sky-500/[0.12] via-[#0B1220]/90 to-emerald-500/[0.08] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#38BDF8]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-display font-semibold text-white">
                Hoş geldiniz! Kendi bütçe verilerinizi girin
              </h2>
              <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed max-w-2xl">
                Tüm başlangıç verileri sıfırlandı. Mevcut hesap bakiyelerinizi, aylık net gelirinizi ve kategori bütçelerinizi girerek tüm grafikleri anında size özel çalıştırabilirsiniz.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setQuickSetupOpen(true)}
              className="min-h-[42px] px-5 rounded-xl fx-btn-primary text-xs whitespace-nowrap"
            >
              Hızlı Kurulumu Başlat
            </button>
            <button
              type="button"
              onClick={() => onNavigate('budget')}
              className="min-h-[42px] px-4 rounded-xl fx-btn-ghost text-xs font-medium whitespace-nowrap"
            >
              Bütçe Belirle
            </button>
          </div>
        </section>
      )}

      {/* Top Obsidian Bento Hero: Primary Projection Anchor | 4 Titanium Account Cards */}
      <section className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div
          className={`lg:col-span-7 rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-6 ${
            isPositiveEnd ? 'fx-hero-positive' : 'fx-hero-negative'
          }`}
        >
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <Target className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <span className="font-medium text-[#E2E8F0]">{year} Bütçe Projeksiyonu</span>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline truncate">{proj.primaryAccountName}</span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl fx-well shrink-0">
              <button
                type="button"
                onClick={() => setProjectionMode('live_plus_plan')}
                className={`min-h-[30px] px-3 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap ${
                  projectionMode === 'live_plus_plan'
                    ? 'bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                Gerçek + Plan
              </button>
              <button
                type="button"
                onClick={() => setProjectionMode('plan_only')}
                className={`min-h-[30px] px-3 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap ${
                  projectionMode === 'plan_only'
                    ? 'bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                Orijinal Plan
              </button>
            </div>
          </div>

          {/* Focal Hero Metric */}
          <div className="space-y-2">
            <p className={`text-xs font-medium ${isPositiveEnd ? 'text-emerald-300' : 'text-rose-300'}`}>
              {year} Yıl Sonu Tahmini Bakiye
            </p>
            <p
              className={`font-display text-4xl sm:text-5xl font-semibold tracking-[-0.03em] tabular-nums leading-none ${
                isPositiveEnd ? 'text-white' : 'text-rose-200'
              }`}
            >
              {formatSignedTRY(proj.yearEndBalance)}
            </p>
            <p className="text-xs text-[#94A3B8] pt-1">
              {activeSavings.size > 0
                ? `${activeSavings.size} tasarruf önerisi simüle ediliyor · `
                : 'Güncel planla · '}
              Güncel {proj.primaryAccountName}:{' '}
              <span className="font-mono tabular-nums text-[#E2E8F0]">
                {formatTRY(proj.currentLiveBalance)}
              </span>
            </p>
          </div>

          {/* Single-elevation inline KPI strip separated only by hairline */}
          <div className="pt-5 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => openAnnualSalaryModal('bonus')}
              className="text-left group focus:outline-none"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] group-hover:text-[#38BDF8] transition-colors">
                <span className="truncate">Yıllık Net Maaş</span>
                <Pencil className="w-3 h-3 shrink-0 opacity-70" />
              </div>
              <p className="mt-1.5 text-sm sm:text-base font-mono font-semibold tabular-nums text-white truncate">
                {formatTRY(proj.annualIncome, true)}
              </p>
              <p className="text-[10px] text-[#38BDF8] mt-0.5 truncate">Prim / güncelle</p>
            </button>

            <div>
              <p className="text-[11px] text-[#94A3B8] truncate">Yıllık Harcama</p>
              <p className="mt-1.5 text-sm sm:text-base font-mono font-semibold tabular-nums text-[#E2E8F0] truncate">
                {formatTRY(proj.annualExpense, true)}
              </p>
              <p className="text-[10px] text-[#64748B] font-mono mt-0.5 truncate">
                {formatTRY(proj.monthlyBudgetEffective, true)} × 12
              </p>
            </div>

            <div>
              <p className="text-[11px] text-[#94A3B8] truncate">Nakit Fazlası</p>
              <p
                className={`mt-1.5 text-sm sm:text-base font-mono font-semibold tabular-nums truncate ${
                  proj.annualSurplus >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatSignedTRY(proj.annualSurplus)}
              </p>
              <p className="text-[10px] text-[#64748B] mt-0.5 truncate">Gelir − Gider</p>
            </div>

            <div>
              <p className="text-[11px] text-[#94A3B8] truncate">Başlangıç</p>
              <p
                className={`mt-1.5 text-sm sm:text-base font-mono font-semibold tabular-nums truncate ${
                  proj.openingBalance < 0 ? 'text-rose-400' : 'text-[#E2E8F0]'
                }`}
              >
                {formatTRY(proj.openingBalance, true)}
              </p>
              <p className="text-[10px] text-[#64748B] mt-0.5 truncate">Ek hesap açılış</p>
            </div>
          </div>
        </div>

        {/* Right: 2×2 Titanium Live Account Cards (first 4 stay clean beside hero) */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-3 sm:gap-3.5 content-stretch">
          {activeAccounts.slice(0, 4).map((acc) => {
            const cardTone = getBankCardClass(acc.bank);
            const isCard = acc.accountType === 'credit_card';
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => onNavigate('accounts')}
                className={`${cardTone} rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[124px] transition-all hover:border-white/[0.22] hover:-translate-y-0.5 group`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{acc.bank}</p>
                    <p className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                      {isCard ? 'Kredi Kartı' : ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-white transition-colors shrink-0" />
                </div>

                <div className="pt-4">
                  <p
                    className={`text-base sm:text-lg font-mono font-semibold tabular-nums tracking-tight truncate ${
                      acc.currentBalance < 0 ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {formatTRY(acc.currentBalance)}
                  </p>
                  {acc.creditLimit !== null && acc.creditLimit > 0 && (
                    <p className="text-[10px] font-mono text-[#64748B] mt-0.5 truncate">
                      Limit: {formatTRY(acc.creditLimit, true)}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Extra Accounts Strip (Accounts 5–8) + Compact Add Slot */}
      {(activeAccounts.length > 4 || state.accounts.length < MAX_BANK_ACCOUNTS) && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          {activeAccounts.slice(4, MAX_BANK_ACCOUNTS).map((acc) => {
            const cardTone = getBankCardClass(acc.bank);
            const isCard = acc.accountType === 'credit_card';
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => onNavigate('accounts')}
                className={`${cardTone} rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[112px] transition-all hover:border-white/[0.22] hover:-translate-y-0.5 group`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{acc.bank}</p>
                    <p className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                      {isCard ? 'Kredi Kartı' : ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-white transition-colors shrink-0" />
                </div>

                <div className="pt-3">
                  <p
                    className={`text-base sm:text-lg font-mono font-semibold tabular-nums tracking-tight truncate ${
                      acc.currentBalance < 0 ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {formatTRY(acc.currentBalance)}
                  </p>
                  {acc.creditLimit !== null && acc.creditLimit > 0 && (
                    <p className="text-[10px] font-mono text-[#64748B] mt-0.5 truncate">
                      Limit: {formatTRY(acc.creditLimit, true)}
                    </p>
                  )}
                </div>
              </button>
            );
          })}

          {state.accounts.length < MAX_BANK_ACCOUNTS && (
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="rounded-3xl border border-dashed border-white/[0.15] bg-white/[0.015] hover:bg-white/[0.04] hover:border-sky-400/45 p-4 sm:p-5 min-h-[112px] flex flex-col items-start justify-between text-left transition-all group"
            >
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#CBD5E1] group-hover:text-white transition-colors">
                  Banka / Kart Ekle
                </span>
                <span className="w-7 h-7 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center text-[#38BDF8] shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] pt-2">
                {state.accounts.length} / {MAX_BANK_ACCOUNTS} hesap tanımlı
              </p>
            </button>
          )}
        </section>
      )}

      {/* Main Layout Grid: Left Monthly Budget vs Actual Table | Right Chart + Monthly Table + Donut */}
      <section className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: Aylık Harcama Bütçesi (Bütçe / Harcanan / Kalan / %) */}
        <div className="lg:col-span-5 fx-panel rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-white">
                Aylık Harcama Bütçesi
              </h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {formatMonthLabel(year, month)} · Bütçe, harcanan, kalan ve oran
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('budget')}
              className="text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap transition-colors"
            >
              Düzenle
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="border-b border-white/[0.06] text-[11px] text-[#64748B]">
                <tr>
                  <th className="py-2.5 pl-4 pr-2 text-left font-medium">Kalem</th>
                  <th className="py-2.5 px-1.5 text-right font-medium">Bütçe</th>
                  <th className="py-2.5 px-1.5 text-right font-medium">Harcanan</th>
                  <th className="py-2.5 px-1.5 text-right font-medium">Kalan</th>
                  <th className="py-2.5 pl-1.5 pr-4 text-right font-medium">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.045]">
                {proj.budgetLines.map((line) => {
                  const isSaved = line.savingOptionKey && activeSavings.has(line.savingOptionKey);
                  const over = line.remainingAmount < 0;
                  const warn = !over && line.plannedAmount > 0 && line.spentPercent >= 80;
                  const barPct =
                    line.plannedAmount > 0
                      ? Math.min(100, line.spentPercent)
                      : line.actualAmount > 0
                        ? 100
                        : 0;
                  const barColor = over
                    ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.5)]'
                    : warn
                      ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                      : 'bg-[#38BDF8]';
                  return (
                    <tr key={line.key} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-2.5 pl-4 pr-2 min-w-[125px]">
                        <p className={`font-medium leading-tight ${isSaved ? 'text-emerald-300' : 'text-[#E2E8F0]'}`}>
                          {line.label}
                        </p>
                        <div className="mt-1.5 h-[3px] rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                        {formatTRY(line.plannedAmount, true)}
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-[#F1F5F9] whitespace-nowrap">
                        {formatTRY(line.actualAmount, true)}
                      </td>
                      <td
                        className={`py-2.5 px-1.5 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                          over
                            ? 'text-rose-400'
                            : line.remainingAmount > 0
                              ? 'text-emerald-400'
                              : 'text-[#475569]'
                        }`}
                      >
                        {formatTRY(line.remainingAmount, true)}
                      </td>
                      <td
                        className={`py-2.5 pl-1.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          over
                            ? 'text-rose-400 font-semibold'
                            : warn
                              ? 'text-amber-400'
                              : 'text-[#94A3B8]'
                        }`}
                      >
                        {line.plannedAmount > 0
                          ? formatPercent(line.spentPercent)
                          : line.actualAmount > 0
                            ? 'Limit yok'
                            : '%0,0'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-white/[0.03] border-t border-white/[0.09]">
                <tr>
                  <td className="py-3.5 pl-4 pr-2 text-xs font-semibold text-white">
                    Toplam
                  </td>
                  <td className="py-3.5 px-1.5 text-right font-mono text-xs font-bold tabular-nums text-[#CBD5E1] whitespace-nowrap">
                    {formatTRY(proj.monthlyBudgetEffective, true)}
                  </td>
                  <td className="py-3.5 px-1.5 text-right font-mono text-xs font-bold tabular-nums text-white whitespace-nowrap">
                    {formatTRY(proj.monthlyActualTotal, true)}
                  </td>
                  <td
                    className={`py-3.5 px-1.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                      proj.monthlyRemainingTotal < 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {formatTRY(proj.monthlyRemainingTotal, true)}
                  </td>
                  <td
                    className={`py-3.5 pl-1.5 pr-4 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                      proj.monthlySpentPercent > 100
                        ? 'text-rose-400'
                        : proj.monthlySpentPercent >= 80
                          ? 'text-amber-400'
                          : 'text-[#38BDF8]'
                    }`}
                  >
                    {formatPercent(proj.monthlySpentPercent)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Right: Projection Chart + Monthly Table + Donut & Insights */}
        <div className="lg:col-span-7 space-y-5">
          {/* Primary Account Balance Projection Chart (Monthly) */}
          <div className="fx-panel rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-display font-semibold text-white">
                  {proj.primaryAccountName} Bakiye Projeksiyonu
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  {projectionMode === 'live_plus_plan'
                    ? 'Gerçekleşen işlemleriniz + kalan aylar için planlanan bütçe'
                    : `Sadece ${year} planlanan gelir ve bütçe hedefleri`}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                Aralık:{' '}
                <strong className={proj.yearEndBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatSignedTRY(proj.yearEndBalance)}
                </strong>
              </span>
            </div>

            <div className="h-[268px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={proj.chartData} margin={{ top: 14, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="balanceFillSplit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={0} stopColor="#34D399" stopOpacity={0.34} />
                      <stop offset={zeroOffset} stopColor="#34D399" stopOpacity={0.03} />
                      <stop offset={zeroOffset} stopColor="#FB7185" stopOpacity={0.04} />
                      <stop offset={1} stopColor="#FB7185" stopOpacity={0.3} />
                    </linearGradient>
                    <filter id="obsidianLineGlow" x="-10%" y="-20%" width="120%" height="140%">
                      <feGaussianBlur stdDeviation="2.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[Math.floor(minBal / 25000) * 25000, Math.ceil(maxBal / 25000) * 25000]}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(v) => `${Math.round(v / 1000)}b`}
                  />
                  <ReferenceLine y={0} stroke="rgba(255,255,255,0.22)" strokeDasharray="4 4" />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(value: unknown) => [formatSignedTRY(Number(value ?? 0)), 'Ay Sonu Bakiye']}
                  />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    stroke="#38BDF8"
                    strokeWidth={2.5}
                    fill="url(#balanceFillSplit)"
                    filter="url(#obsidianLineGlow)"
                    dot={{ r: 3.5, fill: '#05070B', stroke: '#38BDF8', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#F8FAFC', stroke: '#38BDF8', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Table & Side Donut + Insights */}
          <div className="grid xl:grid-cols-12 gap-5 items-start">
            {/* Ay Ay Gelir – Gider – Bakiye Tablosu */}
            <div className="xl:col-span-7 fx-panel rounded-3xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-semibold text-white">
                  Ay Ay Gelir – Gider – Bakiye
                </h3>
                <span className="text-[11px] text-[#64748B]">Düzenlemek için tıklayın</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="border-b border-white/[0.06] text-[11px] text-[#64748B]">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2 text-left font-medium">Ay</th>
                      <th className="py-2.5 px-2 text-right font-medium">Net Maaş</th>
                      <th className="py-2.5 px-2 text-right font-medium">Gider</th>
                      <th className="py-2.5 pl-2 pr-4 text-right font-medium">Ay Sonu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.045]">
                    {proj.months.map((m) => (
                      <tr
                        key={m.month}
                        onClick={() =>
                          setEditingMonth({
                            month: m.month,
                            name: m.name,
                            value: m.plannedIncome.toFixed(2).replace('.', ','),
                          })
                        }
                        className="hover:bg-white/[0.04] cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-2 font-medium text-[#E2E8F0] whitespace-nowrap">
                          {m.name}
                          {m.hasActualData && (
                            <span className="ml-1.5 text-[10px] text-[#38BDF8]">· canlı</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                          {formatTRY(m.effectiveIncome)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                          {formatTRY(m.effectiveExpense, true)}
                        </td>
                        <td
                          className={`py-2.5 pl-2 pr-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            m.endBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatSignedTRY(m.endBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Stack: Donut + Conclusion + Critical Notes */}
            <div className="xl:col-span-5 space-y-4">
              {/* Budget Distribution Donut with Centered Readout */}
              <div className="fx-panel rounded-3xl p-5">
                <h3 className="text-sm font-display font-semibold text-white">Bütçe Dağılımı</h3>
                <p className="text-[11px] text-[#64748B] mt-0.5 mb-3">Aylık planlanan pay</p>

                {proj.donutData.length === 0 ? (
                  <div className="h-[168px] flex flex-col items-center justify-center text-center px-4 gap-2">
                    <p className="text-xs text-[#94A3B8]">
                      Henüz bütçe hedefi veya harcama girilmedi.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('budget')}
                      className="text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC]"
                    >
                      Bütçe hedeflerini gir
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="relative h-[168px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={proj.donutData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={52}
                            outerRadius={72}
                            paddingAngle={3}
                            cornerRadius={4}
                            stroke="none"
                          >
                            {proj.donutData.map((d) => (
                              <Cell key={d.name} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={CHART_TOOLTIP_STYLE}
                            formatter={(v: unknown) => formatTRY(Number(v ?? 0), true)}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-[10px] text-[#64748B]">Toplam</span>
                        <span className="text-sm font-mono font-semibold tabular-nums text-white mt-0.5">
                          {formatTRY(proj.monthlyBudgetEffective || proj.monthlyActualTotal, true)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5 pt-3 border-t border-white/[0.06]">
                      {proj.donutData.map((d) => (
                        <div key={d.name} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#CBD5E1] truncate flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-[3px] shrink-0"
                              style={{ backgroundColor: d.color }}
                            />
                            <span className="truncate">{d.name}</span>
                          </span>
                          <span className="font-mono tabular-nums text-[#94A3B8] shrink-0">
                            {formatPercent(d.percent)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Dynamic Conclusion + Notes combined cleanly */}
              <div
                className={`rounded-3xl border p-5 space-y-3 ${
                  !proj.hasConfiguredIncome && !proj.hasConfiguredBudgets && !proj.hasAnyTransactionsInYear
                    ? 'bg-sky-500/[0.06] border-sky-400/20'
                    : isPositiveEnd
                      ? 'bg-emerald-500/[0.07] border-emerald-400/20'
                      : 'bg-rose-500/[0.07] border-rose-400/20'
                }`}
              >
                <div className="flex items-center gap-2">
                  {!proj.hasConfiguredIncome && !proj.hasConfiguredBudgets && !proj.hasAnyTransactionsInYear ? (
                    <Sparkles className="w-4 h-4 text-[#38BDF8] shrink-0" />
                  ) : isPositiveEnd ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <h4 className="text-sm font-display font-semibold text-white">Özet ve Kritik Notlar</h4>
                </div>
                {!proj.hasConfiguredIncome && !proj.hasConfiguredBudgets && !proj.hasAnyTransactionsInYear ? (
                  <>
                    <p className="text-xs leading-relaxed text-[#CBD5E1]">
                      Projeksiyonu görebilmek için önce hesap bakiyelerinizi, aylık net gelirinizi ve kategori bütçelerinizi girin.
                    </p>
                    <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#94A3B8] pt-2 border-t border-white/[0.07]">
                      <li>Hızlı kurulumdan açılış bakiyenizi ve maaşınızı ekleyebilirsiniz.</li>
                      <li>Bütçe sekmesinden her kategori için aylık limit tanımlayabilirsiniz.</li>
                      <li>Girdiğiniz tüm işlemler bu ekrandaki grafikleri canlı günceller.</li>
                    </ul>
                  </>
                ) : (
                  <>
                    <p className="text-xs leading-relaxed text-[#CBD5E1]">
                      {isPositiveEnd ? (
                        <>
                          Güncel planla {year} yılını yaklaşık{' '}
                          <strong className="font-mono text-emerald-400">
                            {formatTRY(proj.yearEndBalance)} artıda
                          </strong>{' '}
                          kapatıyorsun.
                        </>
                      ) : (
                        <>
                          Güncel planla {year} yıl sonunda{' '}
                          <strong className="font-mono text-rose-400">
                            {formatTRY(Math.abs(proj.yearEndBalance))} ekside
                          </strong>{' '}
                          kalıyorsun.
                        </>
                      )}
                    </p>
                    <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#94A3B8] pt-2 border-t border-white/[0.07]">
                      <li>
                        {isPositiveEnd && proj.yearEndBalance < 20000
                          ? `Artı bakiye marjı dar (≈ ${formatTRY(proj.yearEndBalance, true)}).`
                          : isPositiveEnd
                            ? `Güvenlik marjı güçlendi (≈ ${formatTRY(proj.yearEndBalance, true)}).`
                            : 'Bütçede açık var; gider kısıtlaması veya ek gelir gerekiyor.'}
                      </li>
                      <li>
                        Faiz artışı veya beklenmedik kart harcamaları sonucu tekrar eksiye çevirebilir.
                      </li>
                      <li>
                        Aylık {formatTRY(proj.monthlyBudgetEffective, true)} limitine sadık kalmak kritik.
                      </li>
                    </ul>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Savings Suggestions Simulator (only renders when user budgeted discretionary categories) */}
      {proj.savingSuggestions.length > 0 && (
        <section className="fx-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-white">
                Tasarruf Senaryosu Simülatörü
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Bütçenize göre önerilen %25 kesinti adımlarını işaretleyip yıl sonu etkisini görün.
              </p>
            </div>
            {activeSavings.size > 0 && (
              <button
                type="button"
                onClick={() => setActiveSavings(new Set())}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] self-start sm:self-center transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Sıfırla
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {proj.savingSuggestions.map((s) => {
              const active = activeSavings.has(s.key);
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleSaving(s.key)}
                  className={`p-4 rounded-2xl border text-left transition-all ${
                    active
                      ? 'bg-emerald-500/[0.1] border-emerald-400/40 shadow-[inset_0_1px_0_rgba(167,243,208,0.16)]'
                      : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">{s.title}</p>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        active
                          ? 'bg-emerald-400 border-emerald-400 text-[#05070B]'
                          : 'border-white/20'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-mono tabular-nums text-[#38BDF8]">
                    {formatTRY(s.fromAmount, true)} → {formatTRY(s.toAmount, true)}
                  </p>
                  <p className="mt-1.5 text-[11px] font-mono tabular-nums text-[#64748B]">
                    Aylık {formatTRY(s.monthlySaving, true)} · Yıllık {formatTRY(s.annualSaving, true)}
                  </p>
                </button>
              );
            })}

            <div className="p-4 rounded-2xl fx-bank-card-yk flex flex-col justify-between">
              <p className="text-xs font-medium text-[#38BDF8]">
                {activeSavings.size === proj.savingSuggestions.length
                  ? `${proj.savingSuggestions.length} Adım Uygulandı`
                  : activeSavings.size > 0
                    ? `${activeSavings.size} Seçili Adım`
                    : 'Tüm Önerilerle Tahmin'}
              </p>
              <div className="mt-3 space-y-1 font-mono tabular-nums">
                <p className="text-[11px] text-[#94A3B8]">
                  Aylık gider:{' '}
                  <strong className="text-white">
                    {formatTRY(
                      activeSavings.size > 0
                        ? proj.monthlyBudgetEffective
                        : Math.max(0, proj.monthlyPlannedBase - allSuggestionsMonthly),
                      true
                    )}
                  </strong>
                </p>
                <p className="text-emerald-400 text-base font-semibold">
                  {formatSignedTRY(
                    activeSavings.size > 0
                      ? proj.yearEndBalance
                      : proj.yearEndBalance + allSuggestionsAnnualK
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Latest Transactions & Quick Debt Summary */}
      <section className="fx-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-semibold text-white">Son İşlemler</h3>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              Aktif borç modülü toplamı:{' '}
              <span className="font-mono tabular-nums text-[#CBD5E1]">{formatTRY(totalDebt)}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenQuickEntry}
              className="min-h-[36px] px-4 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              İşlem Ekle
            </button>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap transition-colors"
            >
              Tüm Geçmiş
            </button>
          </div>
        </div>

        {latestSix.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm text-[#94A3B8]">
              Henüz işlem girilmedi. İlk gelirinizi veya giderinizi eklediğinizde tüm grafikler canlı güncellenir.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {latestSix.map((tx) => {
              const meta = TRANSACTION_TYPES[tx.type];
              const acc = accountsById.get(tx.accountId);
              const cat = tx.categoryId ? categoriesById.get(tx.categoryId) : null;
              const isInflow = tx.type === 'income' || tx.type === 'refund' || tx.type === 'debt_draw';
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-full px-5 py-3.5 text-left hover:bg-white/[0.035] transition-colors flex items-center justify-between gap-4 group"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {tx.description || cat?.name || meta.label}
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5 truncate">
                      {formatDateTR(tx.transactionDate)} · {meta.shortLabel} · {acc?.name ?? ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-sm font-mono font-semibold tabular-nums ${
                        tx.type === 'transfer'
                          ? 'text-sky-400'
                          : isInflow
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {tx.type === 'transfer' ? '' : isInflow ? '+' : '-'}
                      {formatTRY(tx.amount)}
                    </span>
                    <Pencil className="w-3.5 h-3.5 text-[#475569] group-hover:text-[#CBD5E1] transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Monthly Salary Plan Modal */}
      {editingMonth && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center fx-modal-backdrop p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl fx-modal-surface p-6 fx-enter">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
              <h3 className="text-base font-display font-semibold text-white">
                {editingMonth.name} {year} Planlanan Net Maaş
              </h3>
              <button
                type="button"
                onClick={() => setEditingMonth(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSalaryModal} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">
                  Net Maaş Tutarı (TRY)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={editingMonth.value}
                  onChange={(e) => setEditingMonth({ ...editingMonth, value: e.target.value })}
                  className="w-full min-h-[50px] px-4 rounded-xl fx-input text-lg font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMonth(null)}
                  className="min-h-[42px] px-4 rounded-xl fx-btn-ghost text-xs font-medium"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={savingSalary}
                  className="min-h-[42px] px-5 rounded-xl fx-btn-primary text-xs disabled:opacity-60"
                >
                  {savingSalary ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Annual Net Salary & Bonus / Prim Editor Modal */}
      {annualModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl fx-modal-surface p-5 sm:p-6 pb-safe fx-enter">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
              <div>
                <h3 className="text-base sm:text-lg font-display font-semibold text-white">
                  {year} Net Maaş ve Prim Güncelle
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Değişiklikler yıl sonu bakiye projeksiyonuna anında yansır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnnualModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl fx-well mb-4">
              <button
                type="button"
                onClick={() => setAnnualTab('bonus')}
                className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  annualTab === 'bonus'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-[#64748B] hover:text-[#E2E8F0]'
                }`}
              >
                Prim / Ek Gelir Ekle
              </button>
              <button
                type="button"
                onClick={() => setAnnualTab('months')}
                className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  annualTab === 'months'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-[#64748B] hover:text-[#E2E8F0]'
                }`}
              >
                12 Aylık Planı Düzenle
              </button>
            </div>

            {annualTab === 'bonus' ? (
              <form onSubmit={handleSaveBonus} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">
                    Prim / Ek Gelirin Yattığı Ay
                  </label>
                  <select
                    value={bonusMonth}
                    onChange={(e) => setBonusMonth(Number(e.target.value))}
                    className="w-full min-h-[46px] px-3.5 rounded-xl fx-input text-sm"
                  >
                    {proj.months.map((m) => (
                      <option key={m.month} value={m.month} className="bg-[#0B1018]">
                        {m.name} {year} (Mevcut: {formatTRY(m.plannedIncome)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">
                    Eklenecek Tutar (TRY) — eksi değerle azaltabilirsiniz
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Örn. 25000"
                    value={bonusAmountInput}
                    onChange={(e) => setBonusAmountInput(e.target.value)}
                    className="w-full min-h-[52px] px-4 rounded-xl fx-input text-xl font-mono font-semibold tabular-nums"
                  />
                </div>

                {bonusValid && bonusTargetMonth && (
                  <div className="rounded-2xl fx-well p-4 space-y-1.5 text-xs font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">{bonusTargetMonth.name} yeni tutar:</span>
                      <span className="text-white">
                        {formatTRY(Math.max(0, bonusTargetMonth.plannedIncome + bonusParsed))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">Yeni yıllık net maaş:</span>
                      <span className="text-emerald-400 font-semibold">
                        {formatTRY(Math.max(0, proj.annualIncome + bonusParsed))}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#94A3B8]">Yeni yıl sonu tahmini:</span>
                      <span className="text-[#38BDF8] font-semibold">
                        {formatSignedTRY(proj.yearEndBalance + bonusParsed)}
                      </span>
                    </div>
                  </div>
                )}

                {annualError && (
                  <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                    {annualError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAnnualModalOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={savingAnnual}
                    className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs disabled:opacity-60"
                  >
                    {savingAnnual ? 'Kaydediliyor...' : 'Yıllık Plana Ekle'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveAllMonths} className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 max-h-[50vh] overflow-y-auto pr-1">
                  {proj.months.map((m) => (
                    <div key={m.month} className="space-y-1">
                      <label className="block text-[11px] text-[#94A3B8]">{m.name}</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={monthDrafts[m.month] ?? ''}
                        onChange={(e) =>
                          setMonthDrafts((prev) => ({ ...prev, [m.month]: e.target.value }))
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl fx-input text-right text-xs font-mono tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div className="rounded-xl fx-well px-3.5 py-2.5 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[#94A3B8]">Yeni Yıllık Toplam:</span>
                  <span className="text-emerald-400 font-semibold">
                    {formatTRY(annualDraftTotal)}
                  </span>
                </div>

                {annualError && (
                  <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                    {annualError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAnnualModalOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={savingAnnual}
                    className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs disabled:opacity-60"
                  >
                    {savingAnnual ? 'Kaydediliyor...' : 'Tüm Yılı Kaydet'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      <QuickSetupModal
        open={quickSetupOpen}
        state={state}
        year={year}
        onClose={() => setQuickSetupOpen(false)}
        onNavigate={onNavigate}
        onCompleteSetup={(payload) =>
          onCompleteQuickSetup({
            accounts: payload.accounts,
            newAccounts: payload.newAccounts,
            monthlySalary: payload.monthlySalary,
            plannedMonthlyTransfer: payload.plannedMonthlyTransfer,
            year,
          })
        }
      />
    </div>
  );
}
