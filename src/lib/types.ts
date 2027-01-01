import type { AccountType, DebtType, TransactionType } from './constants.ts';
import type { PayoffProjection } from './accounting.ts';

export interface ProfileDTO {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  currency: string;
  timezone: string;
  defaultAccountId: number | null;
  plannedMonthlyTransfer: number;
  onboardingCompleted: boolean;
}

export interface BankAccountDTO {
  id: number;
  name: string;
  bank: string;
  accountType: AccountType;
  openingBalance: number;
  openingBalanceConfirmed: boolean;
  openingDate: string;
  creditLimit: number | null;
  isActive: boolean;
  inflows: number;
  outflows: number;
  currentBalance: number;
}

export interface CategoryDTO {
  id: number;
  name: string;
  type: 'expense' | 'income';
  parentId: number | null;
  isDefault: boolean;
  color: string;
  sortOrder: number;
}

export interface DebtDTO {
  id: number;
  name: string;
  institution: string;
  debtType: DebtType;
  initialPrincipal: number;
  principalConfirmed: boolean;
  monthlyInterestRate: number;
  plannedMonthlyPayment: number;
  paymentDueDay: number | null;
  linkedAccountId: number | null;
  startDate: string;
  notes: string | null;
  isActive: boolean;
  totalDrawn: number;
  totalPrincipalPaid: number;
  totalInterestPaid: number;
  remainingPrincipal: number;
  estimatedNextMonthInterest: number;
  payoff: PayoffProjection;
}

export interface TransactionDTO {
  id: number;
  type: TransactionType;
  amount: number;
  transactionDate: string;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  subcategoryId: number | null;
  debtId: number | null;
  originalTransactionId: number | null;
  description: string | null;
  notes: string | null;
  entryMode: 'quick' | 'detailed';
  createdAt: string;
  updatedAt: string;
}

export interface BudgetItemDTO {
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  targetAmount: number;
  actualSpent: number;
  remaining: number;
  deviation: number;
  percentageConsumed: number;
  status: 'ok' | 'warning' | 'exceeded' | 'unbudgeted';
}

export interface AuditLogDTO {
  id: number;
  transactionId: number | null;
  action: 'created' | 'updated' | 'deleted';
  previousSnapshot: Record<string, unknown> | null;
  newSnapshot: Record<string, unknown> | null;
  createdAt: string;
}

export interface MonthlySeriesPoint {
  periodKey: string;
  year: number;
  month: number;
  label: string;
  income: number;
  expenses: number;
  interestExpenses: number;
  netCashFlow: number;
  debtBalance: number;
  bankBalance: number;
  savingsRate: number;
}

export interface FinanceStateDTO {
  profile: ProfileDTO;
  accounts: BankAccountDTO[];
  categories: CategoryDTO[];
  debts: DebtDTO[];
  transactions: TransactionDTO[];
  budgets: Array<{
    id: number;
    categoryId: number;
    year: number;
    month: number;
    targetAmount: number;
  }>;
  incomePlans: Array<{
    id: number;
    year: number;
    month: number;
    plannedAmount: number;
  }>;
  auditLogs: AuditLogDTO[];
}

export type NavSection =
  | 'dashboard'
  | 'new_transaction'
  | 'history'
  | 'budget'
  | 'accounts'
  | 'debts'
  | 'reports'
  | 'settings';
