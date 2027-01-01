import {
  computeAccountBalances,
  computeDebtPositions,
  computePeriodFlow,
  fromKurus,
  toKurus,
} from './accounting.ts';
import { formatMonthLabel, periodBounds, shiftPeriod } from './format.ts';
import type { BudgetItemDTO, FinanceStateDTO, MonthlySeriesPoint } from './types.ts';

function toLedgerAccounts(state: FinanceStateDTO) {
  return state.accounts.map((a) => ({
    ...a,
    openingBalance: String(a.openingBalance),
    creditLimit: a.creditLimit !== null ? String(a.creditLimit) : null,
  }));
}

function toLedgerTransactions(state: FinanceStateDTO) {
  return state.transactions.map((t) => ({
    ...t,
    amount: String(t.amount),
  }));
}

function toLedgerDebts(state: FinanceStateDTO) {
  return state.debts.map((d) => ({
    ...d,
    initialPrincipal: String(d.initialPrincipal),
    monthlyInterestRate: String(d.monthlyInterestRate),
    plannedMonthlyPayment: String(d.plannedMonthlyPayment),
  }));
}

export function buildBudgetSummary(
  state: FinanceStateDTO,
  year: number,
  month: number
): {
  items: BudgetItemDTO[];
  totalTarget: number;
  totalSpent: number;
  totalRemaining: number;
  overallPercent: number;
  exceededCount: number;
  warningCount: number;
} {
  const flow = computePeriodFlow(toLedgerTransactions(state), year, month);
  const expenseParents = state.categories.filter(
    (c) => c.type === 'expense' && c.parentId === null
  );

  const budgetMap = new Map<number, number>();
  for (const b of state.budgets) {
    if (b.year === year && b.month === month) {
      budgetMap.set(b.categoryId, b.targetAmount);
    }
  }

  let totalTargetK = 0;
  let totalSpentK = 0;
  let exceededCount = 0;
  let warningCount = 0;

  const items: BudgetItemDTO[] = expenseParents.map((cat) => {
    const target = budgetMap.get(cat.id) ?? 0;
    const spent = Math.max(0, flow.categoryNetSpending.get(cat.id) ?? 0);
    const targetK = toKurus(target);
    const spentK = toKurus(spent);
    const remainingK = targetK - spentK;
    const deviationK = spentK - targetK;
    const pct = targetK > 0 ? (spentK / targetK) * 100 : 0;

    let status: BudgetItemDTO['status'] = 'unbudgeted';
    if (targetK > 0) {
      if (spentK > targetK) {
        status = 'exceeded';
        exceededCount++;
      } else if (pct >= 80) {
        status = 'warning';
        warningCount++;
      } else {
        status = 'ok';
      }
    }

    totalTargetK += targetK;
    totalSpentK += spentK;

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      targetAmount: target,
      actualSpent: spent,
      remaining: fromKurus(remainingK),
      deviation: fromKurus(deviationK),
      percentageConsumed: Math.round(pct * 10) / 10,
      status,
    };
  });

  return {
    items,
    totalTarget: fromKurus(totalTargetK),
    totalSpent: fromKurus(totalSpentK),
    totalRemaining: fromKurus(totalTargetK - totalSpentK),
    overallPercent: totalTargetK > 0 ? Math.round((totalSpentK / totalTargetK) * 1000) / 10 : 0,
    exceededCount,
    warningCount,
  };
}

export function buildMonthlySeries(
  state: FinanceStateDTO,
  anchorYear: number,
  anchorMonth: number,
  count = 6
): MonthlySeriesPoint[] {
  const ledgerAcc = toLedgerAccounts(state);
  const ledgerTx = toLedgerTransactions(state);
  const ledgerDebts = toLedgerDebts(state);

  const series: MonthlySeriesPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const { year, month } = shiftPeriod(anchorYear, anchorMonth, -i);
    const { end } = periodBounds(year, month);
    const flow = computePeriodFlow(ledgerTx, year, month);
    const accBalances = computeAccountBalances(ledgerAcc, ledgerTx, end);
    const debtPos = computeDebtPositions(ledgerDebts, ledgerTx, end);

    let bankTotalK = 0;
    for (const acc of state.accounts) {
      if (!acc.isActive) continue;
      bankTotalK += toKurus(accBalances.get(acc.id)?.current ?? 0);
    }

    let debtTotalK = 0;
    for (const d of state.debts) {
      if (!d.isActive) continue;
      debtTotalK += toKurus(debtPos.get(d.id)?.remainingPrincipal ?? 0);
    }

    const savingsRate = flow.income > 0 ? ((flow.income - flow.totalExpenses) / flow.income) * 100 : 0;

    series.push({
      periodKey: `${year}-${String(month).padStart(2, '0')}`,
      year,
      month,
      label: formatMonthLabel(year, month, true),
      income: flow.income,
      expenses: flow.totalExpenses,
      interestExpenses: flow.interestExpenses,
      netCashFlow: flow.netCashFlow,
      debtBalance: fromKurus(debtTotalK),
      bankBalance: fromKurus(bankTotalK),
      savingsRate: Math.round(savingsRate * 10) / 10,
    });
  }
  return series;
}

export function buildAnnualSeries(state: FinanceStateDTO, year: number): MonthlySeriesPoint[] {
  return buildMonthlySeries(state, year, 12, 12);
}

export function buildDashboardSnapshot(state: FinanceStateDTO, year: number, month: number) {
  const ledgerTx = toLedgerTransactions(state);
  const current = computePeriodFlow(ledgerTx, year, month);
  const prevPeriod = shiftPeriod(year, month, -1);
  const previous = computePeriodFlow(ledgerTx, prevPeriod.year, prevPeriod.month);
  const budget = buildBudgetSummary(state, year, month);

  const activeAccounts = state.accounts.filter((a) => a.isActive);
  const activeDebts = state.debts.filter((d) => d.isActive);

  const totalBankBalance = fromKurus(
    activeAccounts.reduce((acc, a) => acc + toKurus(a.currentBalance), 0)
  );
  const totalDebt = fromKurus(
    activeDebts.reduce((acc, d) => acc + toKurus(d.remainingPrincipal), 0)
  );
  const netFinancialPosition = fromKurus(toKurus(totalBankBalance) - toKurus(totalDebt));

  const parentCategories = state.categories.filter((c) => c.type === 'expense' && c.parentId === null);
  const categoryDistribution = parentCategories
    .map((c) => ({
      categoryId: c.id,
      name: c.name,
      color: c.color,
      value: Math.max(0, current.categoryNetSpending.get(c.id) ?? 0),
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  return {
    current,
    previous,
    prevPeriod,
    budget,
    totalBankBalance,
    totalDebt,
    netFinancialPosition,
    categoryDistribution,
    series6m: buildMonthlySeries(state, year, month, 6),
    unconfirmedAccountsCount: state.accounts.filter((a) => a.isActive && !a.openingBalanceConfirmed).length,
  };
}
