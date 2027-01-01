import { authFetch } from './firebase.ts';
import type { AccountType, DebtType, TransactionType } from './constants.ts';
import type { FinanceStateDTO } from './types.ts';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? 'Beklenmeyen bir hata oluştu.');
  }
  return data as T;
}

export const api = {
  async fetchState(): Promise<FinanceStateDTO> {
    const res = await authFetch('/api/state');
    return parseJson<FinanceStateDTO>(res);
  },

  async updateProfile(payload: {
    displayName?: string | null;
    defaultAccountId?: number | null;
    plannedMonthlyTransfer?: number;
    onboardingCompleted?: boolean;
  }) {
    const res = await authFetch('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async createTransaction(payload: {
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
  }) {
    const res = await authFetch('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async updateTransaction(
    id: number,
    payload: {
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
    }
  ) {
    const res = await authFetch(`/api/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteTransaction(id: number) {
    const res = await authFetch(`/api/transactions/${id}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async createAccount(payload: {
    name: string;
    bank: string;
    accountType: AccountType;
    openingBalance: number;
    openingBalanceConfirmed: boolean;
    openingDate?: string;
    creditLimit?: number | null;
  }) {
    const res = await authFetch('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async updateAccount(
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
  ) {
    const res = await authFetch(`/api/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteAccount(id: number) {
    const res = await authFetch(`/api/accounts/${id}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async createCategory(payload: {
    name: string;
    type: 'expense' | 'income';
    parentId?: number | null;
    color?: string;
  }) {
    const res = await authFetch('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async updateCategory(id: number, payload: { name: string; color?: string }) {
    const res = await authFetch(`/api/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteCategory(id: number) {
    const res = await authFetch(`/api/categories/${id}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async createDebt(payload: {
    name: string;
    institution: string;
    debtType: DebtType;
    initialPrincipal: number;
    principalConfirmed: boolean;
    monthlyInterestRate: number;
    plannedMonthlyPayment: number;
    paymentDueDay?: number | null;
    linkedAccountId?: number | null;
    startDate?: string;
    notes?: string | null;
  }) {
    const res = await authFetch('/api/debts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async updateDebt(
    id: number,
    payload: {
      name: string;
      institution: string;
      debtType: DebtType;
      initialPrincipal: number;
      principalConfirmed: boolean;
      monthlyInterestRate: number;
      plannedMonthlyPayment: number;
      paymentDueDay?: number | null;
      linkedAccountId?: number | null;
      startDate?: string;
      notes?: string | null;
      isActive?: boolean;
    }
  ) {
    const res = await authFetch(`/api/debts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteDebt(id: number) {
    const res = await authFetch(`/api/debts/${id}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async saveBudget(payload: {
    categoryId: number;
    year: number;
    month: number;
    targetAmount: number;
  }) {
    const res = await authFetch('/api/budgets', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async copyBudgets(payload: {
    fromYear: number;
    fromMonth: number;
    toYear: number;
    toMonth: number;
  }) {
    const res = await authFetch('/api/budgets/copy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async saveIncomePlan(payload: {
    year: number;
    month: number;
    plannedAmount: number;
  }) {
    const res = await authFetch('/api/income-plans', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async saveIncomePlansBatch(payload: {
    year: number;
    items: Array<{ month: number; plannedAmount: number }>;
  }) {
    const res = await authFetch('/api/income-plans/batch', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },
};
