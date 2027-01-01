import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  currency: text('currency').notNull().default('TRY'),
  timezone: text('timezone').notNull().default('Europe/Istanbul'),
  defaultAccountId: integer('default_account_id'),
  plannedMonthlyTransfer: numeric('planned_monthly_transfer', { precision: 14, scale: 2 })
    .notNull()
    .default('0.00'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    bank: text('bank').notNull(),
    accountType: text('account_type').notNull().default('checking'),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    openingBalanceConfirmed: boolean('opening_balance_confirmed').notNull().default(false),
    openingDate: text('opening_date').notNull(),
    creditLimit: numeric('credit_limit', { precision: 14, scale: 2 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_bank_accounts_user').on(table.userId)]
);

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(), // 'expense' | 'income'
    parentId: integer('parent_id'),
    isDefault: boolean('is_default').notNull().default(false),
    color: text('color').notNull().default('#64748B'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_categories_user_type').on(table.userId, table.type)]
);

export const debts = pgTable(
  'debts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    institution: text('institution').notNull(),
    debtType: text('debt_type').notNull().default('kmh'), // 'kmh' | 'credit_card' | 'loan' | 'other'
    initialPrincipal: numeric('initial_principal', { precision: 14, scale: 2 }).notNull().default('0.00'),
    principalConfirmed: boolean('principal_confirmed').notNull().default(false),
    monthlyInterestRate: numeric('monthly_interest_rate', { precision: 8, scale: 4 }).notNull().default('0.0000'),
    plannedMonthlyPayment: numeric('planned_monthly_payment', { precision: 14, scale: 2 }).notNull().default('0.00'),
    paymentDueDay: integer('payment_due_day'),
    linkedAccountId: integer('linked_account_id').references(() => bankAccounts.id, {
      onDelete: 'set null',
    }),
    startDate: text('start_date').notNull(),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_debts_user').on(table.userId)]
);

export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    idempotencyKey: text('idempotency_key'),
    type: text('type').notNull(), // 'expense' | 'income' | 'transfer' | 'debt_principal' | 'interest' | 'refund' | 'debt_draw'
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'restrict' })
      .notNull(),
    toAccountId: integer('to_account_id').references(() => bankAccounts.id, {
      onDelete: 'restrict',
    }),
    categoryId: integer('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    subcategoryId: integer('subcategory_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    debtId: integer('debt_id').references(() => debts.id, {
      onDelete: 'set null',
    }),
    originalTransactionId: integer('original_transaction_id'),
    description: text('description'),
    notes: text('notes'),
    entryMode: text('entry_mode').notNull().default('quick'), // 'quick' | 'detailed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_transactions_user_date').on(table.userId, table.transactionDate),
    index('idx_transactions_account').on(table.accountId),
    uniqueIndex('uq_transactions_user_idempotency').on(table.userId, table.idempotencyKey),
  ]
);

export const transactionAuditLogs = pgTable(
  'transaction_audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    transactionId: integer('transaction_id'),
    action: text('action').notNull(), // 'created' | 'updated' | 'deleted'
    previousSnapshot: jsonb('previous_snapshot'),
    newSnapshot: jsonb('new_snapshot'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_audit_logs_user_tx').on(table.userId, table.transactionId)]
);

export const debtPayments = pgTable(
  'debt_payments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    debtId: integer('debt_id')
      .references(() => debts.id, { onDelete: 'cascade' })
      .notNull(),
    transactionId: integer('transaction_id')
      .references(() => transactions.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    paymentDate: text('payment_date').notNull(),
    kind: text('kind').notNull(), // 'principal' | 'interest' | 'draw'
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_debt_payments_debt').on(table.debtId)]
);

export const monthlyBudgets = pgTable(
  'monthly_budgets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => categories.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    targetAmount: numeric('target_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_monthly_budgets_user_cat_period').on(
      table.userId,
      table.categoryId,
      table.year,
      table.month
    ),
  ]
);

export const accountBalanceSnapshots = pgTable(
  'account_balance_snapshots',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    snapshotDate: text('snapshot_date').notNull(),
    balance: numeric('balance', { precision: 14, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_account_snapshots_date').on(table.accountId, table.snapshotDate),
  ]
);

export const monthlyIncomePlans = pgTable(
  'monthly_income_plans',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    plannedAmount: numeric('planned_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_monthly_income_plans_user_period').on(table.userId, table.year, table.month),
  ]
);

export const profilesRelations = relations(profiles, ({ many }) => ({
  bankAccounts: many(bankAccounts),
  categories: many(categories),
  transactions: many(transactions),
  debts: many(debts),
  monthlyBudgets: many(monthlyBudgets),
  monthlyIncomePlans: many(monthlyIncomePlans),
}));
