import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accountBalanceSnapshots,
  bankAccounts,
  categories,
  debtPayments,
  debts,
  monthlyBudgets,
  monthlyIncomePlans,
  profiles,
  transactionAuditLogs,
  transactions,
} from './schema.ts';
import {
  calculatePayoffProjection,
  computeAccountBalances,
  computeDebtPositions,
  fromKurus,
  toDecimalString,
  toKurus,
} from '../lib/accounting.ts';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_INITIAL_ACCOUNTS,
  type AccountType,
  type DebtType,
  type TransactionType,
} from '../lib/constants.ts';
import { currentIstanbulPeriod, todayIstanbulISO } from '../lib/format.ts';
import type {
  AuditLogDTO,
  BankAccountDTO,
  CategoryDTO,
  DebtDTO,
  FinanceStateDTO,
  TransactionDTO,
} from '../lib/types.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Veritabanı işlemi gerçekleştirilemedi. Lütfen tekrar deneyin.', {
    cause: error,
  });
}

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Ensures the authenticated user has a profile plus structural default accounts
 * and categories. NEVER creates fake transactions or assumed balances.
 */
export async function getOrCreateProfileAndDefaults(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(profiles)
        .values({
          uid,
          email,
          displayName: displayName ?? null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: {
            email,
            displayName: displayName ?? undefined,
            updatedAt: new Date(),
          },
        })
        .returning();

      const profile = inserted[0];
      const today = todayIstanbulISO();

      const existingAccounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profile.id));

      if (existingAccounts.length === 0) {
        const createdAccounts = await tx
          .insert(bankAccounts)
          .values(
            DEFAULT_INITIAL_ACCOUNTS.map((a) => ({
              userId: profile.id,
              name: a.name,
              bank: a.bank,
              accountType: a.accountType,
              openingBalance: '0.00',
              openingBalanceConfirmed: false,
              openingDate: today,
              isActive: true,
            }))
          )
          .returning();

        if (createdAccounts[0]) {
          await tx
            .update(profiles)
            .set({ defaultAccountId: createdAccounts[0].id })
            .where(eq(profiles.id, profile.id));
          profile.defaultAccountId = createdAccounts[0].id;
        }
      }

      const existingCategories = await tx
        .select()
        .from(categories)
        .where(eq(categories.userId, profile.id));

      if (existingCategories.length === 0) {
        const expenseRows = DEFAULT_EXPENSE_CATEGORIES.map((c, idx) => ({
          userId: profile.id,
          name: c.name,
          type: 'expense' as const,
          parentId: null,
          isDefault: true,
          color: c.color,
          sortOrder: idx + 1,
        }));
        const incomeRows = DEFAULT_INCOME_CATEGORIES.map((c, idx) => ({
          userId: profile.id,
          name: c.name,
          type: 'income' as const,
          parentId: null,
          isDefault: true,
          color: c.color,
          sortOrder: idx + 1,
        }));
        await tx.insert(categories).values([...expenseRows, ...incomeRows]);
      }

      return profile;
    });
  } catch (error) {
    wrapDbError('getOrCreateProfileAndDefaults', error);
  }
}

async function syncAccountSnapshots(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number,
  affectedAccountIds: number[],
  snapshotDate: string
) {
  const uniqueIds = Array.from(new Set(affectedAccountIds.filter((id) => Number.isInteger(id))));
  if (uniqueIds.length === 0) return;

  const userAccounts = await tx
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, userId));
  const userTx = await tx
    .select()
    .from(transactions)
    .where(eq(transactions.userId, userId));

  const balances = computeAccountBalances(
    userAccounts,
    userTx.map((t) => ({
      ...t,
      type: t.type as TransactionType,
    })),
    snapshotDate
  );

  for (const accId of uniqueIds) {
    const b = balances.get(accId);
    if (!b) continue;
    await tx
      .insert(accountBalanceSnapshots)
      .values({
        userId,
        accountId: accId,
        snapshotDate,
        balance: toDecimalString(toKurus(b.current)),
      })
      .onConflictDoUpdate({
        target: [accountBalanceSnapshots.accountId, accountBalanceSnapshots.snapshotDate],
        set: {
          balance: toDecimalString(toKurus(b.current)),
        },
      });
  }
}

export async function getFinanceState(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<FinanceStateDTO> {
  const profile = await getOrCreateProfileAndDefaults(uid, email, displayName);
  try {
    const [accountRows, categoryRows, debtRows, txRows, budgetRows, incomePlanRows, auditRows] = await Promise.all([
      db
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profile.id))
        .orderBy(asc(bankAccounts.id)),
      db
        .select()
        .from(categories)
        .where(eq(categories.userId, profile.id))
        .orderBy(asc(categories.type), asc(categories.sortOrder), asc(categories.name)),
      db
        .select()
        .from(debts)
        .where(eq(debts.userId, profile.id))
        .orderBy(asc(debts.id)),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.userId, profile.id))
        .orderBy(desc(transactions.transactionDate), desc(transactions.id)),
      db
        .select()
        .from(monthlyBudgets)
        .where(eq(monthlyBudgets.userId, profile.id)),
      db
        .select()
        .from(monthlyIncomePlans)
        .where(eq(monthlyIncomePlans.userId, profile.id)),
      db
        .select()
        .from(transactionAuditLogs)
        .where(eq(transactionAuditLogs.userId, profile.id))
        .orderBy(desc(transactionAuditLogs.createdAt))
        .limit(100),
    ]);

    const typedTx = txRows.map((t) => ({
      ...t,
      type: t.type as TransactionType,
    }));

    const accountBalances = computeAccountBalances(accountRows, typedTx);
    const debtPositions = computeDebtPositions(debtRows, typedTx);
    const { year: curYear, month: curMonth } = currentIstanbulPeriod();

    const accountsDto: BankAccountDTO[] = accountRows.map((a) => {
      const b = accountBalances.get(a.id) ?? {
        opening: Number(a.openingBalance),
        inflows: 0,
        outflows: 0,
        current: Number(a.openingBalance),
      };
      return {
        id: a.id,
        name: a.name,
        bank: a.bank,
        accountType: a.accountType as AccountType,
        openingBalance: Number(a.openingBalance),
        openingBalanceConfirmed: a.openingBalanceConfirmed,
        openingDate: a.openingDate,
        creditLimit: a.creditLimit !== null ? Number(a.creditLimit) : null,
        isActive: a.isActive,
        inflows: b.inflows,
        outflows: b.outflows,
        currentBalance: b.current,
      };
    });

    const categoriesDto: CategoryDTO[] = categoryRows.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type as 'expense' | 'income',
      parentId: c.parentId,
      isDefault: c.isDefault,
      color: c.color,
      sortOrder: c.sortOrder,
    }));

    const debtsDto: DebtDTO[] = debtRows.map((d) => {
      const pos = debtPositions.get(d.id) ?? {
        initialPrincipal: Number(d.initialPrincipal),
        totalDrawn: 0,
        totalPrincipalPaid: 0,
        totalInterestPaid: 0,
        remainingPrincipal: Number(d.initialPrincipal),
        estimatedNextMonthInterest: 0,
      };
      const payoff = calculatePayoffProjection(
        pos.remainingPrincipal,
        Number(d.monthlyInterestRate),
        Number(d.plannedMonthlyPayment),
        curYear,
        curMonth
      );
      return {
        id: d.id,
        name: d.name,
        institution: d.institution,
        debtType: d.debtType as DebtType,
        initialPrincipal: Number(d.initialPrincipal),
        principalConfirmed: d.principalConfirmed,
        monthlyInterestRate: Number(d.monthlyInterestRate),
        plannedMonthlyPayment: Number(d.plannedMonthlyPayment),
        paymentDueDay: d.paymentDueDay,
        linkedAccountId: d.linkedAccountId,
        startDate: d.startDate,
        notes: d.notes,
        isActive: d.isActive,
        totalDrawn: pos.totalDrawn,
        totalPrincipalPaid: pos.totalPrincipalPaid,
        totalInterestPaid: pos.totalInterestPaid,
        remainingPrincipal: pos.remainingPrincipal,
        estimatedNextMonthInterest: pos.estimatedNextMonthInterest,
        payoff,
      };
    });

    const txDto: TransactionDTO[] = txRows.map((t) => ({
      id: t.id,
      type: t.type as TransactionType,
      amount: Number(t.amount),
      transactionDate: t.transactionDate,
      accountId: t.accountId,
      toAccountId: t.toAccountId,
      categoryId: t.categoryId,
      subcategoryId: t.subcategoryId,
      debtId: t.debtId,
      originalTransactionId: t.originalTransactionId,
      description: t.description,
      notes: t.notes,
      entryMode: (t.entryMode === 'detailed' ? 'detailed' : 'quick'),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));

    const auditDto: AuditLogDTO[] = auditRows.map((l) => ({
      id: l.id,
      transactionId: l.transactionId,
      action: l.action as 'created' | 'updated' | 'deleted',
      previousSnapshot: (l.previousSnapshot as Record<string, unknown> | null) ?? null,
      newSnapshot: (l.newSnapshot as Record<string, unknown> | null) ?? null,
      createdAt: l.createdAt.toISOString(),
    }));

    return {
      profile: {
        id: profile.id,
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        currency: profile.currency,
        timezone: profile.timezone,
        defaultAccountId: profile.defaultAccountId,
        plannedMonthlyTransfer: Number(profile.plannedMonthlyTransfer ?? 0),
        onboardingCompleted: profile.onboardingCompleted,
      },
      accounts: accountsDto,
      categories: categoriesDto,
      debts: debtsDto,
      transactions: txDto,
      budgets: budgetRows.map((b) => ({
        id: b.id,
        categoryId: b.categoryId,
        year: b.year,
        month: b.month,
        targetAmount: Number(b.targetAmount),
      })),
      incomePlans: incomePlanRows.map((p) => ({
        id: p.id,
        year: p.year,
        month: p.month,
        plannedAmount: Number(p.plannedAmount),
      })),
      auditLogs: auditDto,
    };
  } catch (error) {
    wrapDbError('getFinanceState', error);
  }
}

export interface CreateTransactionInput {
  idempotencyKey?: string | null;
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
  entryMode?: 'quick' | 'detailed';
}

export async function createTransactionAtomic(userId: number, input: CreateTransactionInput) {
  const amountKurus = toKurus(input.amount);
  if (amountKurus <= 0) {
    throw new AppError(400, 'Tutar sıfırdan büyük olmalıdır.');
  }
  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new AppError(400, 'Transfer için hedef hesap seçilmelidir.');
    }
    if (input.toAccountId === input.accountId) {
      throw new AppError(400, 'Kaynak ve hedef hesap aynı olamaz.');
    }
  }

  try {
    return await db.transaction(async (tx) => {
      // Idempotency protection: prevent accidental duplicate submissions
      if (input.idempotencyKey) {
        const existing = await tx
          .select()
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.idempotencyKey, input.idempotencyKey)
            )
          )
          .limit(1);
        if (existing[0]) {
          return { transaction: existing[0], duplicate: true };
        }
      }

      // Verify ownership of account(s), category, debt
      const [srcAcc] = await tx
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, input.accountId), eq(bankAccounts.userId, userId)))
        .limit(1);
      if (!srcAcc) throw new AppError(404, 'Seçilen banka hesabı bulunamadı.');

      if (input.type === 'transfer' && input.toAccountId) {
        const [dstAcc] = await tx
          .select()
          .from(bankAccounts)
          .where(and(eq(bankAccounts.id, input.toAccountId), eq(bankAccounts.userId, userId)))
          .limit(1);
        if (!dstAcc) throw new AppError(404, 'Seçilen hedef banka hesabı bulunamadı.');
      }

      let resolvedCategoryId = input.categoryId ?? null;
      if (resolvedCategoryId) {
        const [cat] = await tx
          .select()
          .from(categories)
          .where(and(eq(categories.id, resolvedCategoryId), eq(categories.userId, userId)))
          .limit(1);
        if (!cat) throw new AppError(404, 'Seçilen kategori bulunamadı.');
      } else if (input.type === 'interest') {
        // Default interest transactions to "Banka Faizleri" category so budgets reconcile
        const [interestCat] = await tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.userId, userId),
              eq(categories.name, 'Banka Faizleri'),
              eq(categories.type, 'expense')
            )
          )
          .limit(1);
        if (interestCat) resolvedCategoryId = interestCat.id;
      }

      if (input.subcategoryId) {
        const [sub] = await tx
          .select()
          .from(categories)
          .where(and(eq(categories.id, input.subcategoryId), eq(categories.userId, userId)))
          .limit(1);
        if (!sub) throw new AppError(404, 'Seçilen alt kategori bulunamadı.');
      }

      if (input.debtId) {
        const [debtRow] = await tx
          .select()
          .from(debts)
          .where(and(eq(debts.id, input.debtId), eq(debts.userId, userId)))
          .limit(1);
        if (!debtRow) throw new AppError(404, 'Seçilen borç kalemi bulunamadı.');
      }

      const [created] = await tx
        .insert(transactions)
        .values({
          userId,
          idempotencyKey: input.idempotencyKey ?? null,
          type: input.type,
          amount: toDecimalString(amountKurus),
          transactionDate: input.transactionDate,
          accountId: input.accountId,
          toAccountId: input.type === 'transfer' ? (input.toAccountId ?? null) : null,
          categoryId:
            input.type === 'transfer' || input.type === 'debt_principal' || input.type === 'debt_draw'
              ? null
              : resolvedCategoryId,
          subcategoryId:
            input.type === 'transfer' || input.type === 'debt_principal' || input.type === 'debt_draw'
              ? null
              : (input.subcategoryId ?? null),
          debtId:
            input.type === 'debt_principal' || input.type === 'interest' || input.type === 'debt_draw'
              ? (input.debtId ?? null)
              : null,
          originalTransactionId: input.type === 'refund' ? (input.originalTransactionId ?? null) : null,
          description: input.description?.trim() || null,
          notes: input.notes?.trim() || null,
          entryMode: input.entryMode ?? 'quick',
        })
        .returning();

      // Sync debt_payments record for audit separation of principal vs interest vs draw
      if (
        created.debtId &&
        (created.type === 'debt_principal' || created.type === 'interest' || created.type === 'debt_draw')
      ) {
        const kind =
          created.type === 'debt_principal'
            ? 'principal'
            : created.type === 'interest'
              ? 'interest'
              : 'draw';
        await tx.insert(debtPayments).values({
          userId,
          debtId: created.debtId,
          transactionId: created.id,
          paymentDate: created.transactionDate,
          kind,
          amount: created.amount,
        });
      }

      await tx.insert(transactionAuditLogs).values({
        userId,
        transactionId: created.id,
        action: 'created',
        previousSnapshot: null,
        newSnapshot: created as unknown as Record<string, unknown>,
      });

      const affectedAccounts = [created.accountId];
      if (created.toAccountId) affectedAccounts.push(created.toAccountId);
      await syncAccountSnapshots(tx, userId, affectedAccounts, created.transactionDate);

      return { transaction: created, duplicate: false };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    wrapDbError('createTransactionAtomic', error);
  }
}

export async function updateTransactionAtomic(
  userId: number,
  txId: number,
  input: Omit<CreateTransactionInput, 'idempotencyKey'>
) {
  const amountKurus = toKurus(input.amount);
  if (amountKurus <= 0) {
    throw new AppError(400, 'Tutar sıfırdan büyük olmalıdır.');
  }
  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new AppError(400, 'Transfer için hedef hesap seçilmelidir.');
    }
    if (input.toAccountId === input.accountId) {
      throw new AppError(400, 'Kaynak ve hedef hesap aynı olamaz.');
    }
  }

  try {
    return await db.transaction(async (tx) => {
      const [previous] = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, txId), eq(transactions.userId, userId)))
        .limit(1);
      if (!previous) throw new AppError(404, 'Güncellenecek işlem bulunamadı.');

      const [srcAcc] = await tx
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, input.accountId), eq(bankAccounts.userId, userId)))
        .limit(1);
      if (!srcAcc) throw new AppError(404, 'Seçilen banka hesabı bulunamadı.');

      if (input.type === 'transfer' && input.toAccountId) {
        const [dstAcc] = await tx
          .select()
          .from(bankAccounts)
          .where(and(eq(bankAccounts.id, input.toAccountId), eq(bankAccounts.userId, userId)))
          .limit(1);
        if (!dstAcc) throw new AppError(404, 'Seçilen hedef banka hesabı bulunamadı.');
      }

      if (input.debtId) {
        const [debtRow] = await tx
          .select()
          .from(debts)
          .where(and(eq(debts.id, input.debtId), eq(debts.userId, userId)))
          .limit(1);
        if (!debtRow) throw new AppError(404, 'Seçilen borç kalemi bulunamadı.');
      }

      const [updated] = await tx
        .update(transactions)
        .set({
          type: input.type,
          amount: toDecimalString(amountKurus),
          transactionDate: input.transactionDate,
          accountId: input.accountId,
          toAccountId: input.type === 'transfer' ? (input.toAccountId ?? null) : null,
          categoryId:
            input.type === 'transfer' || input.type === 'debt_principal' || input.type === 'debt_draw'
              ? null
              : (input.categoryId ?? null),
          subcategoryId:
            input.type === 'transfer' || input.type === 'debt_principal' || input.type === 'debt_draw'
              ? null
              : (input.subcategoryId ?? null),
          debtId:
            input.type === 'debt_principal' || input.type === 'interest' || input.type === 'debt_draw'
              ? (input.debtId ?? null)
              : null,
          originalTransactionId: input.type === 'refund' ? (input.originalTransactionId ?? null) : null,
          description: input.description?.trim() || null,
          notes: input.notes?.trim() || null,
          entryMode: input.entryMode ?? previous.entryMode,
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, txId), eq(transactions.userId, userId)))
        .returning();

      // Replace debt_payments link cleanly so edits never leave stale principal/interest rows
      await tx
        .delete(debtPayments)
        .where(and(eq(debtPayments.transactionId, txId), eq(debtPayments.userId, userId)));

      if (
        updated.debtId &&
        (updated.type === 'debt_principal' || updated.type === 'interest' || updated.type === 'debt_draw')
      ) {
        const kind =
          updated.type === 'debt_principal'
            ? 'principal'
            : updated.type === 'interest'
              ? 'interest'
              : 'draw';
        await tx.insert(debtPayments).values({
          userId,
          debtId: updated.debtId,
          transactionId: updated.id,
          paymentDate: updated.transactionDate,
          kind,
          amount: updated.amount,
        });
      }

      await tx.insert(transactionAuditLogs).values({
        userId,
        transactionId: updated.id,
        action: 'updated',
        previousSnapshot: previous as unknown as Record<string, unknown>,
        newSnapshot: updated as unknown as Record<string, unknown>,
      });

      const affected = [
        previous.accountId,
        updated.accountId,
        ...(previous.toAccountId ? [previous.toAccountId] : []),
        ...(updated.toAccountId ? [updated.toAccountId] : []),
      ];
      await syncAccountSnapshots(tx, userId, affected, previous.transactionDate);
      if (updated.transactionDate !== previous.transactionDate) {
        await syncAccountSnapshots(tx, userId, affected, updated.transactionDate);
      }

      return updated;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    wrapDbError('updateTransactionAtomic', error);
  }
}

export async function deleteTransactionAtomic(userId: number, txId: number) {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, txId), eq(transactions.userId, userId)))
        .limit(1);
      if (!existing) throw new AppError(404, 'Silinecek işlem bulunamadı.');

      await tx.insert(transactionAuditLogs).values({
        userId,
        transactionId: existing.id,
        action: 'deleted',
        previousSnapshot: existing as unknown as Record<string, unknown>,
        newSnapshot: null,
      });

      // debt_payments cascades automatically on transaction deletion
      await tx
        .delete(transactions)
        .where(and(eq(transactions.id, txId), eq(transactions.userId, userId)));

      const affected = [existing.accountId];
      if (existing.toAccountId) affected.push(existing.toAccountId);
      await syncAccountSnapshots(tx, userId, affected, existing.transactionDate);

      return { deletedId: existing.id };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    wrapDbError('deleteTransactionAtomic', error);
  }
}

export async function upsertMonthlyBudget(
  userId: number,
  categoryId: number,
  year: number,
  month: number,
  targetAmount: number
) {
  const amtKurus = Math.max(0, toKurus(targetAmount));
  try {
    const [cat] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
      .limit(1);
    if (!cat) throw new AppError(404, 'Kategori bulunamadı.');

    const [row] = await db
      .insert(monthlyBudgets)
      .values({
        userId,
        categoryId,
        year,
        month,
        targetAmount: toDecimalString(amtKurus),
      })
      .onConflictDoUpdate({
        target: [
          monthlyBudgets.userId,
          monthlyBudgets.categoryId,
          monthlyBudgets.year,
          monthlyBudgets.month,
        ],
        set: {
          targetAmount: toDecimalString(amtKurus),
          updatedAt: new Date(),
        },
      })
      .returning();

    return {
      ...row,
      targetAmount: fromKurus(amtKurus),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    wrapDbError('upsertMonthlyBudget', error);
  }
}

export async function upsertMonthlyIncomePlan(
  userId: number,
  year: number,
  month: number,
  plannedAmount: number
) {
  const amtKurus = Math.max(0, toKurus(plannedAmount));
  try {
    const [row] = await db
      .insert(monthlyIncomePlans)
      .values({
        userId,
        year,
        month,
        plannedAmount: toDecimalString(amtKurus),
      })
      .onConflictDoUpdate({
        target: [monthlyIncomePlans.userId, monthlyIncomePlans.year, monthlyIncomePlans.month],
        set: {
          plannedAmount: toDecimalString(amtKurus),
          updatedAt: new Date(),
        },
      })
      .returning();

    return {
      ...row,
      plannedAmount: fromKurus(amtKurus),
    };
  } catch (error) {
    wrapDbError('upsertMonthlyIncomePlan', error);
  }
}

export async function upsertMonthlyIncomePlansBatch(
  userId: number,
  year: number,
  items: Array<{ month: number; plannedAmount: number }>
) {
  try {
    return await db.transaction(async (tx) => {
      const results = [];
      for (const item of items) {
        const amtKurus = Math.max(0, toKurus(item.plannedAmount));
        const [row] = await tx
          .insert(monthlyIncomePlans)
          .values({
            userId,
            year,
            month: item.month,
            plannedAmount: toDecimalString(amtKurus),
          })
          .onConflictDoUpdate({
            target: [monthlyIncomePlans.userId, monthlyIncomePlans.year, monthlyIncomePlans.month],
            set: {
              plannedAmount: toDecimalString(amtKurus),
              updatedAt: new Date(),
            },
          })
          .returning();
        results.push({ ...row, plannedAmount: fromKurus(amtKurus) });
      }
      return results;
    });
  } catch (error) {
    wrapDbError('upsertMonthlyIncomePlansBatch', error);
  }
}
