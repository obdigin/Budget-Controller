import { fromKurus, toKurus } from './accounting.ts';
import { TURKISH_MONTHS, TURKISH_MONTHS_SHORT } from './constants.ts';
import { currentIstanbulPeriod } from './format.ts';
import type { FinanceStateDTO } from './types.ts';

export type SavingCategoryKey = 'gambling' | 'alcohol' | 'smoking';

export interface BudgetLineItem {
  key: string;
  label: string;
  categoryName?: string;
  plannedAmount: number;
  actualAmount: number;
  remainingAmount: number;
  spentPercent: number;
  sharePercent: number;
  isTransfer?: boolean;
  savingOptionKey?: SavingCategoryKey;
  savingMonthlyAmount?: number;
}

export interface SavingSuggestion {
  key: SavingCategoryKey;
  title: string;
  fromAmount: number;
  toAmount: number;
  monthlySaving: number;
  annualSaving: number;
  categoryName: string;
}

const DISCRETIONARY_META: Array<{
  key: SavingCategoryKey;
  title: string;
  categoryName: string;
}> = [
  { key: 'gambling', title: 'Şans oyunları', categoryName: 'Kumar' },
  { key: 'alcohol', title: 'Alkol', categoryName: 'Alkol' },
  { key: 'smoking', title: 'Sigara', categoryName: 'Sigara' },
];

const DONUT_PALETTE = ['#2563EB', '#38BDF8', '#10B981', '#F59E0B', '#A855F7'];

export interface ProjectionMonthRow {
  month: number;
  name: string;
  shortName: string;
  plannedIncome: number;
  actualIncome: number;
  effectiveIncome: number;
  plannedExpense: number;
  actualExpense: number;
  effectiveExpense: number;
  endBalance: number;
  hasActualData: boolean;
}

export interface YearProjectionResult {
  year: number;
  primaryAccountId: number | null;
  primaryAccountName: string;
  openingBalance: number;
  currentLiveBalance: number;
  annualIncome: number;
  annualExpense: number;
  annualSurplus: number;
  yearEndBalance: number;
  monthlyPlannedBase: number;
  monthlySavingApplied: number;
  monthlyBudgetEffective: number;
  monthlyActualTotal: number;
  monthlyRemainingTotal: number;
  monthlySpentPercent: number;
  savingSuggestions: SavingSuggestion[];
  budgetLines: BudgetLineItem[];
  donutData: Array<{ name: string; value: number; percent: number; color: string }>;
  chartData: Array<{ label: string; balance: number; month: number }>;
  months: ProjectionMonthRow[];
  hasAnyTransactionsInYear: boolean;
  actualTransactionsCount: number;
  hasConfiguredBudgets: boolean;
  hasConfiguredIncome: boolean;
}

function computeSuggestedCut(budgetedAmount: number): number {
  if (budgetedAmount <= 0) return 0;
  // Suggest ~25% reduction rounded cleanly to nearest 100 TL when possible
  if (budgetedAmount >= 800) {
    const raw = Math.round((budgetedAmount * 0.25) / 100) * 100;
    return Math.min(budgetedAmount, Math.max(100, raw));
  }
  const small = Math.round(budgetedAmount * 0.25);
  return Math.min(budgetedAmount, Math.max(1, small));
}

export function buildYearProjection(
  state: FinanceStateDTO,
  year: number,
  selectedMonth: number,
  activeSavings: Set<SavingCategoryKey>,
  mode: 'live_plus_plan' | 'plan_only'
): YearProjectionResult {
  const activeAccounts = state.accounts.filter((a) => a.isActive);
  const primaryAccount =
    activeAccounts.find((a) => a.accountType === 'checking') ??
    activeAccounts[0] ??
    state.accounts[0] ??
    null;

  const openingBalance = primaryAccount ? primaryAccount.openingBalance : 0;
  const currentLiveBalance = primaryAccount ? primaryAccount.currentBalance : 0;

  const parentExpenseCategories = state.categories.filter(
    (c) => c.type === 'expense' && c.parentId === null
  );
  const categoriesById = new Map(state.categories.map((c) => [c.id, c]));

  // Map persisted income plans for this year (strictly from DB, zero hardcoded defaults)
  const incomePlanMap = new Map<number, number>();
  for (const p of state.incomePlans) {
    if (p.year === year) incomePlanMap.set(p.month, p.plannedAmount);
  }
  const hasConfiguredIncome = Array.from(incomePlanMap.values()).some((v) => v > 0);

  // Monthly budget targets for selected month (strictly from DB)
  const budgetTargetByCatId = new Map<number, number>();
  for (const b of state.budgets) {
    if (b.year === year && b.month === selectedMonth) {
      budgetTargetByCatId.set(b.categoryId, b.targetAmount);
    }
  }
  const hasConfiguredBudgets = state.budgets.some((b) => b.year === year && b.targetAmount > 0);

  const plannedTransfer = Math.max(0, state.profile.plannedMonthlyTransfer || 0);

  // Build dynamic saving suggestions ONLY for discretionary categories the user actually budgeted > 0
  const savingSuggestions: SavingSuggestion[] = [];
  for (const item of DISCRETIONARY_META) {
    const cat = parentExpenseCategories.find((c) => c.name === item.categoryName);
    if (!cat) continue;
    const budgeted = budgetTargetByCatId.get(cat.id) ?? 0;
    if (budgeted <= 0) continue;
    const monthlySaving = computeSuggestedCut(budgeted);
    if (monthlySaving <= 0) continue;
    savingSuggestions.push({
      key: item.key,
      title: item.title,
      categoryName: item.categoryName,
      fromAmount: budgeted,
      toAmount: Math.max(0, fromKurus(toKurus(budgeted) - toKurus(monthlySaving))),
      monthlySaving,
      annualSaving: fromKurus(toKurus(monthlySaving) * 12),
    });
  }

  // Active savings deduction only applies to currently available dynamic suggestions
  let monthlySavingAppliedK = 0;
  for (const key of activeSavings) {
    const s = savingSuggestions.find((x) => x.key === key);
    if (s) monthlySavingAppliedK += toKurus(s.monthlySaving);
  }

  // Actual spending per parent category for selected month across ALL user accounts
  const monthPrefix = `${year}-${String(selectedMonth).padStart(2, '0')}`;
  const actualByCatIdK = new Map<number, number>();
  let actualTransferOutK = 0;
  let actualTransactionsCount = 0;

  for (const tx of state.transactions) {
    if (tx.transactionDate.startsWith(`${year}-`)) actualTransactionsCount++;
    if (!tx.transactionDate.startsWith(monthPrefix)) continue;
    const k = toKurus(tx.amount);
    if (tx.type === 'expense' || tx.type === 'interest') {
      if (tx.categoryId !== null) {
        const cat = categoriesById.get(tx.categoryId);
        const targetId = cat?.parentId ?? tx.categoryId;
        actualByCatIdK.set(targetId, (actualByCatIdK.get(targetId) ?? 0) + k);
      }
    } else if (tx.type === 'refund') {
      if (tx.categoryId !== null) {
        const cat = categoriesById.get(tx.categoryId);
        const targetId = cat?.parentId ?? tx.categoryId;
        actualByCatIdK.set(targetId, (actualByCatIdK.get(targetId) ?? 0) - k);
      }
    } else if (tx.type === 'transfer' && primaryAccount && tx.accountId === primaryAccount.id) {
      actualTransferOutK += k;
    }
  }

  // Build budget lines strictly from user's real categories
  const rawLines: Array<{
    key: string;
    label: string;
    categoryName?: string;
    plannedAmount: number;
    actualAmount: number;
    isTransfer?: boolean;
    savingOptionKey?: SavingCategoryKey;
    savingMonthlyAmount?: number;
  }> = [];

  for (const cat of parentExpenseCategories) {
    const basePlanned = budgetTargetByCatId.get(cat.id) ?? 0;
    const suggestion = savingSuggestions.find((s) => s.categoryName === cat.name);
    const isSaved = suggestion && activeSavings.has(suggestion.key);
    const effectivePlanned = isSaved ? suggestion.toAmount : basePlanned;
    const actualAmt = Math.max(0, fromKurus(actualByCatIdK.get(cat.id) ?? 0));

    rawLines.push({
      key: `cat_${cat.id}`,
      label: cat.name,
      categoryName: cat.name,
      plannedAmount: effectivePlanned,
      actualAmount: actualAmt,
      savingOptionKey: suggestion?.key,
      savingMonthlyAmount: suggestion?.monthlySaving,
    });
  }

  // Include transfer line only if the user configured a planned monthly transfer or made transfers from primary account
  if (plannedTransfer > 0 || actualTransferOutK > 0) {
    rawLines.push({
      key: 'planned_transfer',
      label: 'Planlanan transfer',
      plannedAmount: plannedTransfer,
      actualAmount: fromKurus(actualTransferOutK),
      isTransfer: true,
    });
  }

  // Sort: budgeted/active lines first (highest budget then highest actual), then unbudgeted alphabetically
  rawLines.sort((a, b) => {
    const aHas = a.plannedAmount > 0 || a.actualAmount > 0 ? 1 : 0;
    const bHas = b.plannedAmount > 0 || b.actualAmount > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;
    if (b.plannedAmount !== a.plannedAmount) return b.plannedAmount - a.plannedAmount;
    if (b.actualAmount !== a.actualAmount) return b.actualAmount - a.actualAmount;
    return a.label.localeCompare(b.label, 'tr-TR');
  });

  // Base monthly planned total from DB targets + planned transfer
  let monthlyPlannedBaseK = toKurus(plannedTransfer);
  for (const cat of parentExpenseCategories) {
    const val = budgetTargetByCatId.get(cat.id);
    if (val !== undefined && val > 0) {
      monthlyPlannedBaseK += toKurus(val);
    }
  }
  const monthlyBudgetEffectiveK = Math.max(0, monthlyPlannedBaseK - monthlySavingAppliedK);
  const totalForShares = fromKurus(monthlyBudgetEffectiveK) || 1;

  const budgetLines: BudgetLineItem[] = rawLines.map((l) => {
    const plannedK = toKurus(l.plannedAmount);
    const actualK = toKurus(l.actualAmount);
    const remainingK = plannedK - actualK;
    const spentPct =
      plannedK > 0 ? Math.round((actualK / plannedK) * 1000) / 10 : actualK > 0 ? 100 : 0;
    return {
      ...l,
      remainingAmount: fromKurus(remainingK),
      spentPercent: spentPct,
      sharePercent:
        monthlyBudgetEffectiveK > 0 ? Math.round((l.plannedAmount / totalForShares) * 1000) / 10 : 0,
    };
  });

  const monthlyActualTotalK = budgetLines.reduce((acc, l) => acc + toKurus(l.actualAmount), 0);
  const monthlyRemainingTotalK = monthlyBudgetEffectiveK - monthlyActualTotalK;
  const monthlySpentPercent =
    monthlyBudgetEffectiveK > 0
      ? Math.round((monthlyActualTotalK / monthlyBudgetEffectiveK) * 1000) / 10
      : 0;

  // Dynamic donut chart: top 5 budgeted categories (or actual if no budget set) + Diğer
  const usePlannedForDonut = monthlyBudgetEffectiveK > 0;
  const donutCandidates = budgetLines
    .map((l) => ({
      name: l.label,
      value: usePlannedForDonut ? l.plannedAmount : l.actualAmount,
    }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);

  const donutTotal = donutCandidates.reduce((s, d) => s + toKurus(d.value), 0);
  const donutTotalNum = fromKurus(donutTotal) || 1;
  const topFive = donutCandidates.slice(0, 5);
  const restSumK = donutCandidates.slice(5).reduce((s, d) => s + toKurus(d.value), 0);

  const donutData = [
    ...topFive.map((d, idx) => ({
      name: d.name,
      value: d.value,
      percent: (d.value / donutTotalNum) * 100,
      color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
    })),
    ...(restSumK > 0
      ? [
          {
            name: 'Diğer',
            value: fromKurus(restSumK),
            percent: (fromKurus(restSumK) / donutTotalNum) * 100,
            color: '#64748B',
          },
        ]
      : []),
  ];

  // Month-by-month cash flow projection for 12 months
  let runningBalanceK = toKurus(openingBalance);
  let annualIncomeK = 0;
  let annualExpenseK = 0;

  const months: ProjectionMonthRow[] = [];
  const chartData: Array<{ label: string; balance: number; month: number }> = [
    { label: 'Başl.', balance: fromKurus(runningBalanceK), month: 0 },
  ];

  for (let m = 1; m <= 12; m++) {
    const prefix = `${year}-${String(m).padStart(2, '0')}`;
    const plannedIncome = incomePlanMap.get(m) ?? 0;

    // Month-specific DB budget sum if defined; otherwise fall back to selected month's effective budget
    const monthBudgetRows = state.budgets.filter((b) => b.year === year && b.month === m);
    const monthPlannedOutflowK =
      monthBudgetRows.length > 0
        ? Math.max(
            0,
            monthBudgetRows.reduce((s, r) => s + toKurus(r.targetAmount), 0) +
              toKurus(plannedTransfer) -
              monthlySavingAppliedK
          )
        : monthlyBudgetEffectiveK;

    let actualIncomeK = 0;
    let actualExpenseK = 0;
    let monthHasTx = false;

    for (const tx of state.transactions) {
      if (!tx.transactionDate.startsWith(prefix)) continue;
      monthHasTx = true;
      const amtK = toKurus(tx.amount);
      if (tx.type === 'income') {
        if (!primaryAccount || tx.accountId === primaryAccount.id) {
          actualIncomeK += amtK;
        }
      } else if (tx.type === 'expense' || tx.type === 'interest' || tx.type === 'debt_principal') {
        actualExpenseK += amtK;
      } else if (tx.type === 'refund') {
        actualExpenseK -= amtK;
      } else if (tx.type === 'transfer') {
        if (primaryAccount && tx.accountId === primaryAccount.id) {
          actualExpenseK += amtK;
        } else if (primaryAccount && tx.toAccountId === primaryAccount.id) {
          actualIncomeK += amtK;
        }
      } else if (tx.type === 'debt_draw') {
        if (primaryAccount && tx.accountId === primaryAccount.id) {
          actualIncomeK += amtK;
        }
      }
    }

    let effectiveIncomeK = toKurus(plannedIncome);
    let effectiveExpenseK = monthPlannedOutflowK;

    if (mode === 'live_plus_plan') {
      const now = currentIstanbulPeriod();
      const isClosedMonth = year < now.year || (year === now.year && m < now.month);

      if (isClosedMonth && monthHasTx) {
        effectiveIncomeK = actualIncomeK;
        effectiveExpenseK = actualExpenseK;
      } else {
        if (actualIncomeK > 0) {
          effectiveIncomeK = actualIncomeK;
        }
        if (actualExpenseK > monthPlannedOutflowK) {
          effectiveExpenseK = actualExpenseK;
        }
      }
    }

    runningBalanceK += effectiveIncomeK - effectiveExpenseK;
    annualIncomeK += effectiveIncomeK;
    annualExpenseK += effectiveExpenseK;

    months.push({
      month: m,
      name: TURKISH_MONTHS[m - 1],
      shortName: TURKISH_MONTHS_SHORT[m - 1],
      plannedIncome,
      actualIncome: fromKurus(actualIncomeK),
      effectiveIncome: fromKurus(effectiveIncomeK),
      plannedExpense: fromKurus(monthPlannedOutflowK),
      actualExpense: Math.max(0, fromKurus(actualExpenseK)),
      effectiveExpense: fromKurus(effectiveExpenseK),
      endBalance: fromKurus(runningBalanceK),
      hasActualData: monthHasTx,
    });

    chartData.push({
      label: TURKISH_MONTHS_SHORT[m - 1],
      balance: fromKurus(runningBalanceK),
      month: m,
    });
  }

  return {
    year,
    primaryAccountId: primaryAccount?.id ?? null,
    primaryAccountName: primaryAccount?.name ?? 'Ana Hesap',
    openingBalance,
    currentLiveBalance,
    annualIncome: fromKurus(annualIncomeK),
    annualExpense: fromKurus(annualExpenseK),
    annualSurplus: fromKurus(annualIncomeK - annualExpenseK),
    yearEndBalance: fromKurus(runningBalanceK),
    monthlyPlannedBase: fromKurus(monthlyPlannedBaseK),
    monthlySavingApplied: fromKurus(monthlySavingAppliedK),
    monthlyBudgetEffective: fromKurus(monthlyBudgetEffectiveK),
    monthlyActualTotal: fromKurus(monthlyActualTotalK),
    monthlyRemainingTotal: fromKurus(monthlyRemainingTotalK),
    monthlySpentPercent,
    savingSuggestions,
    budgetLines,
    donutData,
    chartData,
    months,
    hasAnyTransactionsInYear: actualTransactionsCount > 0,
    actualTransactionsCount,
    hasConfiguredBudgets,
    hasConfiguredIncome,
  };
}
