import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { db } from './src/db/index.ts';
import {
  bankAccounts,
  categories,
  debts,
  monthlyBudgets,
  profiles,
  transactions,
} from './src/db/schema.ts';
import {
  AppError,
  createTransactionAtomic,
  deleteTransactionAtomic,
  getFinanceState,
  getOrCreateProfileAndDefaults,
  updateTransactionAtomic,
  upsertMonthlyBudget,
  upsertMonthlyIncomePlan,
  upsertMonthlyIncomePlansBatch,
} from './src/db/service.ts';
import { toDecimalString, toKurus } from './src/lib/accounting.ts';
import { todayIstanbulISO } from './src/lib/format.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const txTypeEnum = z.enum([
  'expense',
  'income',
  'transfer',
  'debt_principal',
  'interest',
  'refund',
  'debt_draw',
]);

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const transactionBodySchema = z.object({
  idempotencyKey: z.string().max(120).optional().nullable(),
  type: txTypeEnum,
  amount: z.number().finite().positive('Tutar sıfırdan büyük olmalıdır.'),
  transactionDate: z.string().regex(isoDateRegex, 'Geçersiz tarih formatı.'),
  accountId: z.number().int().positive(),
  toAccountId: z.number().int().positive().optional().nullable(),
  categoryId: z.number().int().positive().optional().nullable(),
  subcategoryId: z.number().int().positive().optional().nullable(),
  debtId: z.number().int().positive().optional().nullable(),
  originalTransactionId: z.number().int().positive().optional().nullable(),
  description: z.string().max(240).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  entryMode: z.enum(['quick', 'detailed']).optional(),
});

const accountBodySchema = z.object({
  name: z.string().trim().min(1, 'Hesap adı zorunludur.').max(120),
  bank: z.string().trim().min(1, 'Banka adı zorunludur.').max(80),
  accountType: z.enum(['checking', 'savings', 'credit_card', 'cash', 'overdraft']),
  openingBalance: z.number().finite(),
  openingBalanceConfirmed: z.boolean().optional(),
  openingDate: z.string().regex(isoDateRegex).optional(),
  creditLimit: z.number().finite().nonnegative().optional().nullable(),
  isActive: z.boolean().optional(),
});

const categoryBodySchema = z.object({
  name: z.string().trim().min(1, 'Kategori adı zorunludur.').max(80),
  type: z.enum(['expense', 'income']),
  parentId: z.number().int().positive().optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const debtBodySchema = z.object({
  name: z.string().trim().min(1, 'Borç adı zorunludur.').max(120),
  institution: z.string().trim().min(1, 'Kurum / banka zorunludur.').max(80),
  debtType: z.enum(['kmh', 'credit_card', 'loan', 'other']),
  initialPrincipal: z.number().finite().nonnegative(),
  principalConfirmed: z.boolean().optional(),
  monthlyInterestRate: z.number().finite().min(0).max(100),
  plannedMonthlyPayment: z.number().finite().min(0),
  paymentDueDay: z.number().int().min(1).max(31).optional().nullable(),
  linkedAccountId: z.number().int().positive().optional().nullable(),
  startDate: z.string().regex(isoDateRegex).optional(),
  notes: z.string().max(1000).optional().nullable(),
  isActive: z.boolean().optional(),
});

const budgetBodySchema = z.object({
  categoryId: z.number().int().positive(),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  targetAmount: z.number().finite().min(0),
});

function handleError(res: express.Response, error: unknown, fallbackMessage: string) {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message ?? 'Geçersiz veri gönderildi.' });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({
    error: error instanceof Error ? error.message : fallbackMessage,
  });
}

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Geçersiz kayıt kimliği.');
  }
  return id;
}

async function resolveProfile(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = (req.user!.name as string | undefined) ?? null;
  return getOrCreateProfileAndDefaults(uid, email, displayName);
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Full real-time financial state
app.get('/api/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const state = await getFinanceState(
      req.user!.uid,
      req.user!.email ?? '',
      (req.user!.name as string | undefined) ?? null
    );
    res.json(state);
  } catch (error) {
    handleError(res, error, 'Finansal veriler yüklenemedi.');
  }
});

// Update profile preferences
app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const schema = z.object({
      displayName: z.string().trim().max(120).optional().nullable(),
      defaultAccountId: z.number().int().positive().optional().nullable(),
      plannedMonthlyTransfer: z.number().finite().min(0).optional(),
      onboardingCompleted: z.boolean().optional(),
    });
    const parsed = schema.parse(req.body);
    if (parsed.defaultAccountId) {
      const [acc] = await db
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, parsed.defaultAccountId), eq(bankAccounts.userId, profile.id)))
        .limit(1);
      if (!acc) throw new AppError(404, 'Varsayılan hesap bulunamadı.');
    }
    const [updated] = await db
      .update(profiles)
      .set({
        displayName: parsed.displayName !== undefined ? parsed.displayName : profile.displayName,
        defaultAccountId:
          parsed.defaultAccountId !== undefined ? parsed.defaultAccountId : profile.defaultAccountId,
        plannedMonthlyTransfer:
          parsed.plannedMonthlyTransfer !== undefined
            ? toDecimalString(toKurus(parsed.plannedMonthlyTransfer))
            : profile.plannedMonthlyTransfer,
        onboardingCompleted:
          parsed.onboardingCompleted !== undefined
            ? parsed.onboardingCompleted
            : profile.onboardingCompleted,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, profile.id))
      .returning();
    res.json({ profile: updated });
  } catch (error) {
    handleError(res, error, 'Profil güncellenemedi.');
  }
});

// Transactions CRUD
app.post('/api/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = transactionBodySchema.parse(req.body);
    const result = await createTransactionAtomic(profile.id, parsed);
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (error) {
    handleError(res, error, 'İşlem kaydedilemedi.');
  }
});

app.put('/api/transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const parsed = transactionBodySchema.parse(req.body);
    const updated = await updateTransactionAtomic(profile.id, id, parsed);
    res.json({ transaction: updated });
  } catch (error) {
    handleError(res, error, 'İşlem güncellenemedi.');
  }
});

app.delete('/api/transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const result = await deleteTransactionAtomic(profile.id, id);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'İşlem silinemedi.');
  }
});

// Bank Accounts CRUD
app.post('/api/accounts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const existingAccounts = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, profile.id));
    if (existingAccounts.length >= 8) {
      throw new AppError(400, 'En fazla 8 banka hesabı veya kredi kartı ekleyebilirsiniz.');
    }
    const parsed = accountBodySchema.parse(req.body);
    const [created] = await db
      .insert(bankAccounts)
      .values({
        userId: profile.id,
        name: parsed.name,
        bank: parsed.bank,
        accountType: parsed.accountType,
        openingBalance: toDecimalString(toKurus(parsed.openingBalance)),
        openingBalanceConfirmed: parsed.openingBalanceConfirmed ?? true,
        openingDate: parsed.openingDate ?? todayIstanbulISO(),
        creditLimit:
          parsed.creditLimit !== undefined && parsed.creditLimit !== null
            ? toDecimalString(toKurus(parsed.creditLimit))
            : null,
        isActive: parsed.isActive ?? true,
      })
      .returning();
    res.status(201).json({ account: created });
  } catch (error) {
    handleError(res, error, 'Banka hesabı oluşturulamadı.');
  }
});

app.put('/api/accounts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const parsed = accountBodySchema.parse(req.body);
    const [existing] = await db
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, profile.id)))
      .limit(1);
    if (!existing) throw new AppError(404, 'Banka hesabı bulunamadı.');

    const [updated] = await db
      .update(bankAccounts)
      .set({
        name: parsed.name,
        bank: parsed.bank,
        accountType: parsed.accountType,
        openingBalance: toDecimalString(toKurus(parsed.openingBalance)),
        openingBalanceConfirmed:
          parsed.openingBalanceConfirmed !== undefined
            ? parsed.openingBalanceConfirmed
            : existing.openingBalanceConfirmed,
        openingDate: parsed.openingDate ?? existing.openingDate,
        creditLimit:
          parsed.creditLimit !== undefined
            ? parsed.creditLimit === null
              ? null
              : toDecimalString(toKurus(parsed.creditLimit))
            : existing.creditLimit,
        isActive: parsed.isActive !== undefined ? parsed.isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, profile.id)))
      .returning();

    res.json({ account: updated });
  } catch (error) {
    handleError(res, error, 'Banka hesabı güncellenemedi.');
  }
});

app.delete('/api/accounts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const used = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.userId, profile.id), eq(transactions.accountId, id)))
      .limit(1);
    const usedAsDest = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.userId, profile.id), eq(transactions.toAccountId, id)))
      .limit(1);
    if (used[0] || usedAsDest[0]) {
      throw new AppError(
        409,
        'Bu hesaba bağlı işlemler bulunduğu için silinemez. Bunun yerine arşivleyebilirsiniz.'
      );
    }
    const deleted = await db
      .delete(bankAccounts)
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, profile.id)))
      .returning();
    if (!deleted[0]) throw new AppError(404, 'Hesap bulunamadı.');
    res.json({ deletedId: id });
  } catch (error) {
    handleError(res, error, 'Hesap silinemedi.');
  }
});

// Categories & Subcategories CRUD
app.post('/api/categories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = categoryBodySchema.parse(req.body);
    if (parsed.parentId) {
      const [parent] = await db
        .select()
        .from(categories)
        .where(and(eq(categories.id, parsed.parentId), eq(categories.userId, profile.id)))
        .limit(1);
      if (!parent) throw new AppError(404, 'Üst kategori bulunamadı.');
      if (parent.type !== parsed.type) {
        throw new AppError(400, 'Alt kategori üst kategoriyle aynı türde olmalıdır.');
      }
    }
    const [created] = await db
      .insert(categories)
      .values({
        userId: profile.id,
        name: parsed.name,
        type: parsed.type,
        parentId: parsed.parentId ?? null,
        isDefault: false,
        color: parsed.color ?? '#38BDF8',
        sortOrder: 100,
      })
      .returning();
    res.status(201).json({ category: created });
  } catch (error) {
    handleError(res, error, 'Kategori oluşturulamadı.');
  }
});

app.put('/api/categories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      })
      .parse(req.body);
    const [updated] = await db
      .update(categories)
      .set({
        name: parsed.name,
        ...(parsed.color ? { color: parsed.color } : {}),
      })
      .where(and(eq(categories.id, id), eq(categories.userId, profile.id)))
      .returning();
    if (!updated) throw new AppError(404, 'Kategori bulunamadı.');
    res.json({ category: updated });
  } catch (error) {
    handleError(res, error, 'Kategori güncellenemedi.');
  }
});

app.delete('/api/categories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const [cat] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.userId, profile.id)))
      .limit(1);
    if (!cat) throw new AppError(404, 'Kategori bulunamadı.');
    if (cat.isDefault) {
      throw new AppError(409, 'Varsayılan kategoriler silinemez, yalnızca yeniden adlandırılabilir.');
    }
    await db
      .delete(categories)
      .where(and(eq(categories.id, id), eq(categories.userId, profile.id)));
    res.json({ deletedId: id });
  } catch (error) {
    handleError(res, error, 'Kategori silinemedi.');
  }
});

// Debts CRUD
app.post('/api/debts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = debtBodySchema.parse(req.body);
    if (parsed.linkedAccountId) {
      const [acc] = await db
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, parsed.linkedAccountId), eq(bankAccounts.userId, profile.id)))
        .limit(1);
      if (!acc) throw new AppError(404, 'Bağlı banka hesabı bulunamadı.');
    }
    const [created] = await db
      .insert(debts)
      .values({
        userId: profile.id,
        name: parsed.name,
        institution: parsed.institution,
        debtType: parsed.debtType,
        initialPrincipal: toDecimalString(toKurus(parsed.initialPrincipal)),
        principalConfirmed: parsed.principalConfirmed ?? true,
        monthlyInterestRate: parsed.monthlyInterestRate.toFixed(4),
        plannedMonthlyPayment: toDecimalString(toKurus(parsed.plannedMonthlyPayment)),
        paymentDueDay: parsed.paymentDueDay ?? null,
        linkedAccountId: parsed.linkedAccountId ?? null,
        startDate: parsed.startDate ?? todayIstanbulISO(),
        notes: parsed.notes?.trim() || null,
        isActive: parsed.isActive ?? true,
      })
      .returning();
    res.status(201).json({ debt: created });
  } catch (error) {
    handleError(res, error, 'Borç kalemi oluşturulamadı.');
  }
});

app.put('/api/debts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const parsed = debtBodySchema.parse(req.body);
    const [existing] = await db
      .select()
      .from(debts)
      .where(and(eq(debts.id, id), eq(debts.userId, profile.id)))
      .limit(1);
    if (!existing) throw new AppError(404, 'Borç kalemi bulunamadı.');

    const [updated] = await db
      .update(debts)
      .set({
        name: parsed.name,
        institution: parsed.institution,
        debtType: parsed.debtType,
        initialPrincipal: toDecimalString(toKurus(parsed.initialPrincipal)),
        principalConfirmed:
          parsed.principalConfirmed !== undefined
            ? parsed.principalConfirmed
            : existing.principalConfirmed,
        monthlyInterestRate: parsed.monthlyInterestRate.toFixed(4),
        plannedMonthlyPayment: toDecimalString(toKurus(parsed.plannedMonthlyPayment)),
        paymentDueDay: parsed.paymentDueDay ?? null,
        linkedAccountId: parsed.linkedAccountId ?? null,
        startDate: parsed.startDate ?? existing.startDate,
        notes: parsed.notes?.trim() || null,
        isActive: parsed.isActive !== undefined ? parsed.isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(and(eq(debts.id, id), eq(debts.userId, profile.id)))
      .returning();
    res.json({ debt: updated });
  } catch (error) {
    handleError(res, error, 'Borç kalemi güncellenemedi.');
  }
});

app.delete('/api/debts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const id = parseId(req.params.id);
    const deleted = await db
      .delete(debts)
      .where(and(eq(debts.id, id), eq(debts.userId, profile.id)))
      .returning();
    if (!deleted[0]) throw new AppError(404, 'Borç kalemi bulunamadı.');
    res.json({ deletedId: id });
  } catch (error) {
    handleError(res, error, 'Borç kalemi silinemedi.');
  }
});

// Monthly Budgets
app.put('/api/budgets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = budgetBodySchema.parse(req.body);
    const row = await upsertMonthlyBudget(
      profile.id,
      parsed.categoryId,
      parsed.year,
      parsed.month,
      parsed.targetAmount
    );
    res.json({ budget: row });
  } catch (error) {
    handleError(res, error, 'Bütçe hedefi kaydedilemedi.');
  }
});

app.post('/api/budgets/copy', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = z
      .object({
        fromYear: z.number().int().min(2000).max(2100),
        fromMonth: z.number().int().min(1).max(12),
        toYear: z.number().int().min(2000).max(2100),
        toMonth: z.number().int().min(1).max(12),
      })
      .parse(req.body);

    const sourceRows = await db
      .select()
      .from(monthlyBudgets)
      .where(
        and(
          eq(monthlyBudgets.userId, profile.id),
          eq(monthlyBudgets.year, parsed.fromYear),
          eq(monthlyBudgets.month, parsed.fromMonth)
        )
      );

    if (sourceRows.length === 0) {
      throw new AppError(404, 'Önceki ayda kayıtlı bütçe hedefi bulunamadı.');
    }

    for (const row of sourceRows) {
      await upsertMonthlyBudget(
        profile.id,
        row.categoryId,
        parsed.toYear,
        parsed.toMonth,
        Number(row.targetAmount)
      );
    }

    res.json({ copiedCount: sourceRows.length });
  } catch (error) {
    handleError(res, error, 'Bütçe hedefleri kopyalanamadı.');
  }
});

// Monthly Income Plan (2027 Projection)
app.put('/api/income-plans', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = z
      .object({
        year: z.number().int().min(2000).max(2100),
        month: z.number().int().min(1).max(12),
        plannedAmount: z.number().finite().min(0),
      })
      .parse(req.body);
    const row = await upsertMonthlyIncomePlan(
      profile.id,
      parsed.year,
      parsed.month,
      parsed.plannedAmount
    );
    res.json({ incomePlan: row });
  } catch (error) {
    handleError(res, error, 'Maaş planı kaydedilemedi.');
  }
});

app.put('/api/income-plans/batch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = await resolveProfile(req);
    const parsed = z
      .object({
        year: z.number().int().min(2000).max(2100),
        items: z
          .array(
            z.object({
              month: z.number().int().min(1).max(12),
              plannedAmount: z.number().finite().min(0),
            })
          )
          .min(1)
          .max(12),
      })
      .parse(req.body);
    const rows = await upsertMonthlyIncomePlansBatch(profile.id, parsed.year, parsed.items);
    res.json({ incomePlans: rows });
  } catch (error) {
    handleError(res, error, 'Yıllık maaş planı kaydedilemedi.');
  }
});

const port = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`My Finance server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
