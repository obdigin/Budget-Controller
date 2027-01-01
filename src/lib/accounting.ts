import type { TransactionType } from './constants.ts';

/**
 * All accounting math operates on integer kuruş (1 TRY = 100 kuruş)
 * to eliminate IEEE-754 floating-point drift.
 */
export function toKurus(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromKurus(kurus: number): number {
  return Math.round(kurus) / 100;
}

export function toDecimalString(kurus: number): string {
  return fromKurus(kurus).toFixed(2);
}

export interface LedgerAccount {
  id: number;
  name: string;
  bank: string;
  accountType: string;
  openingBalance: string;
  openingBalanceConfirmed: boolean;
  openingDate: string;
  creditLimit: string | null;
  isActive: boolean;
}

export interface LedgerTransaction {
  id: number;
  type: TransactionType;
  amount: string;
  transactionDate: string;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  subcategoryId: number | null;
  debtId: number | null;
  description: string | null;
  notes: string | null;
  entryMode: string;
  createdAt?: string | Date;
}

export interface LedgerDebt {
  id: number;
  name: string;
  institution: string;
  debtType: string;
  initialPrincipal: string;
  principalConfirmed: boolean;
  monthlyInterestRate: string;
  plannedMonthlyPayment: string;
  paymentDueDay: number | null;
  linkedAccountId: number | null;
  startDate: string;
  notes: string | null;
  isActive: boolean;
}

export interface AccountBalanceImpact {
  accountId: number;
  deltaKurus: number;
}

/**
 * Returns exact balance delta for each affected bank account for a single transaction.
 */
export function getAccountDeltas(tx: Pick<LedgerTransaction, 'type' | 'amount' | 'accountId' | 'toAccountId'>): AccountBalanceImpact[] {
  const amt = toKurus(tx.amount);
  switch (tx.type) {
    case 'income':
    case 'refund':
    case 'debt_draw':
      return [{ accountId: tx.accountId, deltaKurus: amt }];
    case 'expense':
    case 'debt_principal':
    case 'interest':
      return [{ accountId: tx.accountId, deltaKurus: -amt }];
    case 'transfer':
      if (!tx.toAccountId || tx.toAccountId === tx.accountId) return [];
      return [
        { accountId: tx.accountId, deltaKurus: -amt },
        { accountId: tx.toAccountId, deltaKurus: amt },
      ];
    default:
      return [];
  }
}

/**
 * Computes account balances as of an optional cutoff date (inclusive, YYYY-MM-DD).
 * Returns balance plus breakdown (inflows, outflows) for full auditability.
 */
export function computeAccountBalances(
  accounts: LedgerAccount[],
  transactions: LedgerTransaction[],
  asOfDate?: string
): Map<number, { opening: number; inflows: number; outflows: number; current: number }> {
  const map = new Map<number, { openingKurus: number; inflowKurus: number; outflowKurus: number }>();

  for (const acc of accounts) {
    map.set(acc.id, {
      openingKurus: toKurus(acc.openingBalance),
      inflowKurus: 0,
      outflowKurus: 0,
    });
  }

  for (const tx of transactions) {
    if (asOfDate && tx.transactionDate > asOfDate) continue;
    const deltas = getAccountDeltas(tx);
    for (const d of deltas) {
      const entry = map.get(d.accountId);
      if (!entry) continue;
      if (d.deltaKurus >= 0) {
        entry.inflowKurus += d.deltaKurus;
      } else {
        entry.outflowKurus += Math.abs(d.deltaKurus);
      }
    }
  }

  const result = new Map<number, { opening: number; inflows: number; outflows: number; current: number }>();
  for (const [id, entry] of map.entries()) {
    result.set(id, {
      opening: fromKurus(entry.openingKurus),
      inflows: fromKurus(entry.inflowKurus),
      outflows: fromKurus(entry.outflowKurus),
      current: fromKurus(entry.openingKurus + entry.inflowKurus - entry.outflowKurus),
    });
  }
  return result;
}

/**
 * Computes monthly income, operating expense, interest expense, refunds,
 * net cash flow, principal repayments, and borrowing.
 * Transfers and debt principal repayments are NEVER double-counted as income/expense.
 */
export function computePeriodFlow(
  transactions: LedgerTransaction[],
  year: number,
  month: number
): {
  income: number;
  grossExpenses: number;
  interestExpenses: number;
  refunds: number;
  totalExpenses: number;
  netCashFlow: number;
  debtPrincipalPaid: number;
  debtDrawn: number;
  transferVolume: number;
  categoryNetSpending: Map<number, number>;
} {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  let incomeKurus = 0;
  let grossExpenseKurus = 0;
  let interestKurus = 0;
  let refundKurus = 0;
  let principalPaidKurus = 0;
  let debtDrawnKurus = 0;
  let transferKurus = 0;
  const catMap = new Map<number, number>();

  for (const tx of transactions) {
    if (!tx.transactionDate.startsWith(prefix)) continue;
    const amt = toKurus(tx.amount);
    switch (tx.type) {
      case 'income':
        incomeKurus += amt;
        break;
      case 'expense':
        grossExpenseKurus += amt;
        if (tx.categoryId) {
          catMap.set(tx.categoryId, (catMap.get(tx.categoryId) ?? 0) + amt);
        }
        break;
      case 'interest':
        interestKurus += amt;
        if (tx.categoryId) {
          catMap.set(tx.categoryId, (catMap.get(tx.categoryId) ?? 0) + amt);
        }
        break;
      case 'refund':
        refundKurus += amt;
        if (tx.categoryId) {
          catMap.set(tx.categoryId, (catMap.get(tx.categoryId) ?? 0) - amt);
        }
        break;
      case 'debt_principal':
        principalPaidKurus += amt;
        break;
      case 'debt_draw':
        debtDrawnKurus += amt;
        break;
      case 'transfer':
        transferKurus += amt;
        break;
    }
  }

  // Total effective monthly expense = operating expenses + interest expenses - refunds
  const totalExpenseKurus = grossExpenseKurus + interestKurus - refundKurus;
  const netCashFlowKurus = incomeKurus - totalExpenseKurus;

  const categoryNetSpending = new Map<number, number>();
  for (const [catId, k] of catMap.entries()) {
    categoryNetSpending.set(catId, fromKurus(k));
  }

  return {
    income: fromKurus(incomeKurus),
    grossExpenses: fromKurus(grossExpenseKurus),
    interestExpenses: fromKurus(interestKurus),
    refunds: fromKurus(refundKurus),
    totalExpenses: fromKurus(totalExpenseKurus),
    netCashFlow: fromKurus(netCashFlowKurus),
    debtPrincipalPaid: fromKurus(principalPaidKurus),
    debtDrawn: fromKurus(debtDrawnKurus),
    transferVolume: fromKurus(transferKurus),
    categoryNetSpending,
  };
}

/**
 * Computes actual remaining principal and cumulative interest paid for each debt
 * strictly from initialPrincipal + debt_draw - debt_principal transactions.
 */
export function computeDebtPositions(
  debts: LedgerDebt[],
  transactions: LedgerTransaction[],
  asOfDate?: string
): Map<
  number,
  {
    initialPrincipal: number;
    totalDrawn: number;
    totalPrincipalPaid: number;
    totalInterestPaid: number;
    remainingPrincipal: number;
    estimatedNextMonthInterest: number;
  }
> {
  const state = new Map<
    number,
    {
      initialKurus: number;
      drawnKurus: number;
      principalPaidKurus: number;
      interestPaidKurus: number;
      monthlyRate: number;
    }
  >();

  for (const d of debts) {
    state.set(d.id, {
      initialKurus: toKurus(d.initialPrincipal),
      drawnKurus: 0,
      principalPaidKurus: 0,
      interestPaidKurus: 0,
      monthlyRate: Number(d.monthlyInterestRate ?? 0),
    });
  }

  for (const tx of transactions) {
    if (!tx.debtId) continue;
    if (asOfDate && tx.transactionDate > asOfDate) continue;
    const entry = state.get(tx.debtId);
    if (!entry) continue;
    const amt = toKurus(tx.amount);
    if (tx.type === 'debt_principal') entry.principalPaidKurus += amt;
    else if (tx.type === 'debt_draw') entry.drawnKurus += amt;
    else if (tx.type === 'interest') entry.interestPaidKurus += amt;
  }

  const out = new Map<
    number,
    {
      initialPrincipal: number;
      totalDrawn: number;
      totalPrincipalPaid: number;
      totalInterestPaid: number;
      remainingPrincipal: number;
      estimatedNextMonthInterest: number;
    }
  >();

  for (const [id, entry] of state.entries()) {
    const remainingKurus = Math.max(
      0,
      entry.initialKurus + entry.drawnKurus - entry.principalPaidKurus
    );
    const estInterestKurus = Math.round(remainingKurus * (entry.monthlyRate / 100));
    out.set(id, {
      initialPrincipal: fromKurus(entry.initialKurus),
      totalDrawn: fromKurus(entry.drawnKurus),
      totalPrincipalPaid: fromKurus(entry.principalPaidKurus),
      totalInterestPaid: fromKurus(entry.interestPaidKurus),
      remainingPrincipal: fromKurus(remainingKurus),
      estimatedNextMonthInterest: fromKurus(estInterestKurus),
    });
  }

  return out;
}

export interface PayoffSchedulePoint {
  monthIndex: number;
  label: string;
  projectedBalance: number;
  interestPortion: number;
  principalPortion: number;
  cumulativeInterest: number;
}

export interface PayoffProjection {
  status: 'paid_off' | 'payable' | 'insufficient_payment' | 'no_plan';
  monthsToPayoff: number | null;
  estimatedPayoffDate: string | null; // YYYY-MM-DD
  totalProjectedInterest: number;
  totalProjectedPayment: number;
  monthlyInterestNow: number;
  schedule: PayoffSchedulePoint[];
}

/**
 * Projects debt payoff using current principal, monthly interest rate (%), and planned monthly payment.
 * Clearly distinguishes non-converging plans where payment <= monthly interest.
 */
export function calculatePayoffProjection(
  remainingPrincipal: number,
  monthlyInterestRatePercent: number,
  plannedMonthlyPayment: number,
  startYear: number,
  startMonth: number,
  maxMonths = 120
): PayoffProjection {
  const balanceStart = toKurus(remainingPrincipal);
  const r = Math.max(0, Number(monthlyInterestRatePercent || 0)) / 100;
  const payment = toKurus(plannedMonthlyPayment);
  const monthlyInterestNow = Math.round(balanceStart * r);

  if (balanceStart <= 0) {
    return {
      status: 'paid_off',
      monthsToPayoff: 0,
      estimatedPayoffDate: null,
      totalProjectedInterest: 0,
      totalProjectedPayment: 0,
      monthlyInterestNow: 0,
      schedule: [],
    };
  }

  if (payment <= 0) {
    return {
      status: 'no_plan',
      monthsToPayoff: null,
      estimatedPayoffDate: null,
      totalProjectedInterest: 0,
      totalProjectedPayment: 0,
      monthlyInterestNow: fromKurus(monthlyInterestNow),
      schedule: [],
    };
  }

  if (payment <= monthlyInterestNow && r > 0) {
    return {
      status: 'insufficient_payment',
      monthsToPayoff: null,
      estimatedPayoffDate: null,
      totalProjectedInterest: 0,
      totalProjectedPayment: 0,
      monthlyInterestNow: fromKurus(monthlyInterestNow),
      schedule: [],
    };
  }

  let balance = balanceStart;
  let cumInterest = 0;
  let totalPaid = 0;
  const schedule: PayoffSchedulePoint[] = [];

  for (let m = 1; m <= maxMonths && balance > 0; m++) {
    const interest = Math.round(balance * r);
    const needed = balance + interest;
    const actualPay = Math.min(payment, needed);
    const principalPart = actualPay - interest;
    balance = Math.max(0, balance - principalPart);
    cumInterest += interest;
    totalPaid += actualPay;

    const totalMonths = startYear * 12 + (startMonth - 1) + m;
    const py = Math.floor(totalMonths / 12);
    const pm = (totalMonths % 12) + 1;
    schedule.push({
      monthIndex: m,
      label: `${String(pm).padStart(2, '0')}.${py}`,
      projectedBalance: fromKurus(balance),
      interestPortion: fromKurus(interest),
      principalPortion: fromKurus(principalPart),
      cumulativeInterest: fromKurus(cumInterest),
    });
  }

  if (balance > 0) {
    return {
      status: 'insufficient_payment',
      monthsToPayoff: null,
      estimatedPayoffDate: null,
      totalProjectedInterest: fromKurus(cumInterest),
      totalProjectedPayment: fromKurus(totalPaid),
      monthlyInterestNow: fromKurus(monthlyInterestNow),
      schedule: schedule.slice(0, 24),
    };
  }

  const endTotalMonths = startYear * 12 + (startMonth - 1) + schedule.length;
  const endY = Math.floor(endTotalMonths / 12);
  const endM = (endTotalMonths % 12) + 1;

  return {
    status: 'payable',
    monthsToPayoff: schedule.length,
    estimatedPayoffDate: `${endY}-${String(endM).padStart(2, '0')}-01`,
    totalProjectedInterest: fromKurus(cumInterest),
    totalProjectedPayment: fromKurus(totalPaid),
    monthlyInterestNow: fromKurus(monthlyInterestNow),
    schedule,
  };
}
