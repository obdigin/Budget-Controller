import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  History,
  Landmark,
  LayoutDashboard,
  Loader2,
  Menu,
  PieChart,
  Plus,
  PlusCircle,
  Settings,
  X,
} from 'lucide-react';
import { AccountsView } from './components/AccountsView.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { BudgetView } from './components/BudgetView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DebtsView } from './components/DebtsView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { QuickEntrySheet } from './components/QuickEntrySheet.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { TransactionForm } from './components/TransactionForm.tsx';
import { api } from './lib/api.ts';
import type { TransactionType } from './lib/constants.ts';
import { auth, logOut } from './lib/firebase.ts';
import {
  currentIstanbulPeriod,
  formatMonthLabel,
  shiftPeriod,
} from './lib/format.ts';
import type { FinanceStateDTO, NavSection, TransactionDTO } from './lib/types.ts';

function BrandMark() {
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7 shrink-0" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="#0D131D" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
      <rect x="8" y="21" width="4" height="7" rx="1.5" fill="#1E3A5F" />
      <rect x="14" y="16" width="4" height="12" rx="1.5" fill="#0284C7" />
      <rect x="20" y="11" width="4" height="17" rx="1.5" fill="#38BDF8" />
      <path
        d="M9 17 L15 12 L20 14.5 L27 8.5"
        fill="none"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new_transaction', label: 'Yeni İşlem', icon: PlusCircle },
  { id: 'history', label: 'İşlem Geçmişi', icon: History },
  { id: 'budget', label: 'Bütçe', icon: PieChart },
  { id: 'accounts', label: 'Banka Hesapları', icon: Landmark },
  { id: 'debts', label: 'Borçlar', icon: CreditCard },
  { id: 'reports', label: 'Raporlar', icon: BarChart3 },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [state, setState] = useState<FinanceStateDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [period, setPeriod] = useState(currentIstanbulPeriod);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDTO | null>(null);
  const [sheetInitialType, setSheetInitialType] = useState<TransactionType>('expense');
  const [sheetInitialDebtId, setSheetInitialDebtId] = useState<number | null>(null);
  const [sheetInitialAccountId, setSheetInitialAccountId] = useState<number | null>(null);

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setState(null);
        setLoadError(null);
      }
    });
    return () => unsub();
  }, []);

  const refreshState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await api.fetchState();
      setState(next);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Finansal veriler yüklenemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      refreshState();
    }
  }, [authReady, user, refreshState]);

  const openQuickEntry = (opts?: {
    type?: TransactionType;
    debtId?: number | null;
    accountId?: number | null;
    editing?: TransactionDTO | null;
  }) => {
    setEditingTx(opts?.editing ?? null);
    setSheetInitialType(opts?.type ?? 'expense');
    setSheetInitialDebtId(opts?.debtId ?? null);
    setSheetInitialAccountId(opts?.accountId ?? null);
    setSheetOpen(true);
  };

  const handleSaveTransaction = async (
    payload: Parameters<Parameters<typeof TransactionForm>[0]['onSave']>[0]
  ) => {
    if (payload.id) {
      const { id, ...rest } = payload;
      await api.updateTransaction(id, rest);
    } else {
      await api.createTransaction(payload);
    }
    await refreshState();
  };

  const handleDeleteTransaction = async (id: number) => {
    try {
      await api.deleteTransaction(id);
      await refreshState();
      showToast('ok', 'İşlem silindi ve bakiyeler yeniden hesaplandı.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'İşlem silinemedi.');
    }
  };

  const navigate = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentNavLabel = NAV_ITEMS.find((i) => i.id === section)?.label ?? 'Dashboard';

  if (!authReady) {
    return (
      <div className="min-h-screen fx-canvas flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#38BDF8] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (loading && !state) {
    return (
      <div className="min-h-screen fx-canvas flex flex-col items-center justify-center gap-3 px-6 text-center">
        <Loader2 className="w-6 h-6 text-[#38BDF8] animate-spin" />
        <p className="text-sm text-[#94A3B8]">Hesap verileriniz yükleniyor...</p>
      </div>
    );
  }

  if (loadError && !state) {
    return (
      <div className="min-h-screen fx-canvas flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-rose-300 max-w-md">{loadError}</p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={refreshState}
            className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-sm"
          >
            Tekrar Dene
          </button>
          <button
            type="button"
            onClick={() => logOut()}
            className="min-h-[44px] px-5 rounded-xl fx-btn-ghost text-sm"
          >
            Çıkış Yap
          </button>
        </div>
      </div>
    );
  }

  if (!state) return null;

  const showPeriodSwitcher = section === 'dashboard' || section === 'budget' || section === 'reports';

  return (
    <div className="min-h-screen fx-canvas text-[#F1F5F9] flex">
      {/* Desktop Obsidian Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#080B12]/75 backdrop-blur-2xl border-r border-white/[0.06] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-white/[0.06]">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="inline-flex items-center gap-2.5 text-lg font-display font-semibold tracking-tight text-white whitespace-nowrap"
          >
            <BrandMark />
            <span>Velo</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Ana Navigasyon">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full min-h-[42px] px-3.5 rounded-xl text-[13px] font-medium flex items-center gap-3 transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white/[0.08] text-white border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-[#94A3B8] border border-transparent hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#38BDF8]' : 'text-[#64748B]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/[0.06] space-y-2.5">
          <button
            type="button"
            onClick={() => openQuickEntry()}
            className="w-full min-h-[44px] px-4 rounded-xl fx-btn-primary text-xs flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.25]" />
            <span>Hızlı İşlem Ekle</span>
          </button>
          <PWAInstallButton variant="compact" />
          <p className="pt-0.5 text-[11px] text-[#64748B] truncate text-center">
            {state.profile.email}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (translucent frosted single row) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-[#05070B]/75 backdrop-blur-2xl border-b border-white/[0.06] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden inline-flex items-center gap-2 text-base font-display font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
              <BrandMark />
              <span>Velo</span>
            </span>
            <h1 className="hidden lg:block font-display text-lg font-semibold tracking-tight text-white truncate">
              {currentNavLabel}
            </h1>
            <span className="lg:hidden text-xs text-[#64748B] truncate">
              / {currentNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {showPeriodSwitcher && (
              <div className="flex items-center rounded-xl fx-well">
                <button
                  type="button"
                  onClick={() => setPeriod((p) => shiftPeriod(p.year, p.month, -1))}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
                  aria-label="Önceki ay"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-1.5 sm:px-2.5 text-xs font-medium text-[#E2E8F0] whitespace-nowrap tabular-nums">
                  {formatMonthLabel(period.year, period.month)}
                </span>
                <button
                  type="button"
                  onClick={() => setPeriod((p) => shiftPeriod(p.year, p.month, 1))}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
                  aria-label="Sonraki ay"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => openQuickEntry()}
              className="hidden sm:inline-flex min-h-[36px] px-4 rounded-xl fx-btn-primary text-xs items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Yeni İşlem</span>
            </button>
          </div>
        </header>

        <OfflineIndicator />

        {/* Scrollable Page Content */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-5 lg:py-7 pb-24 lg:pb-12">
          <div key={section} className="fx-enter">
            {section === 'dashboard' && (
              <DashboardView
                state={state}
                year={period.year}
                month={period.month}
                onNavigate={navigate}
                onOpenQuickEntry={() => openQuickEntry()}
                onEditTransaction={(tx) => openQuickEntry({ editing: tx })}
                onSaveIncomePlan={async (y, m, plannedAmount) => {
                  await api.saveIncomePlan({ year: y, month: m, plannedAmount });
                  await refreshState();
                  showToast('ok', 'Aylık net maaş planı güncellendi.');
                }}
                onSaveIncomePlansBatch={async (y, items) => {
                  await api.saveIncomePlansBatch({ year: y, items });
                  await refreshState();
                  showToast('ok', 'Yıllık net maaş planı güncellendi.');
                }}
                onCompleteQuickSetup={async ({
                  accounts,
                  newAccounts,
                  monthlySalary,
                  plannedMonthlyTransfer,
                  year: setupYear,
                }) => {
                  for (const item of accounts) {
                    const existing = state.accounts.find((a) => a.id === item.id);
                    if (!existing) continue;
                    await api.updateAccount(item.id, {
                      name: existing.name,
                      bank: existing.bank,
                      accountType: existing.accountType,
                      openingBalance: item.openingBalance,
                      openingBalanceConfirmed: true,
                      openingDate: existing.openingDate,
                      creditLimit: existing.creditLimit,
                      isActive: existing.isActive,
                    });
                  }
                  for (const extra of newAccounts) {
                    await api.createAccount({
                      name: extra.name,
                      bank: extra.bank,
                      accountType: extra.accountType,
                      openingBalance: extra.openingBalance,
                      openingBalanceConfirmed: true,
                    });
                  }
                  if (monthlySalary !== null && monthlySalary > 0) {
                    await api.saveIncomePlansBatch({
                      year: setupYear,
                      items: Array.from({ length: 12 }, (_, idx) => ({
                        month: idx + 1,
                        plannedAmount: monthlySalary,
                      })),
                    });
                  }
                  await api.updateProfile({
                    plannedMonthlyTransfer,
                    onboardingCompleted: true,
                  });
                  await refreshState();
                  showToast('ok', 'Başlangıç verileriniz kaydedildi. İyi kullanımlar!');
                }}
              />
            )}

            {section === 'new_transaction' && (
              <div className="max-w-2xl mx-auto fx-panel rounded-3xl p-5 sm:p-7">
                <div className="pb-4 mb-5 border-b border-white/[0.07]">
                  <h2 className="text-lg font-display font-semibold text-white">Yeni İşlem Kaydı</h2>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    Hızlı giriş varsayılandır; tarih, açıklama ve alt kategori için Detaylı Giriş sekmesini kullanabilirsiniz.
                  </p>
                </div>
                <TransactionForm
                  state={state}
                  initialMode="quick"
                  onSave={handleSaveTransaction}
                  onSubmitSuccess={(msg) => showToast('ok', msg)}
                />
              </div>
            )}

            {section === 'history' && (
              <HistoryView
                state={state}
                onOpenQuickEntry={() => openQuickEntry()}
                onEditTransaction={(tx) => openQuickEntry({ editing: tx })}
                onDeleteTransaction={handleDeleteTransaction}
              />
            )}

            {section === 'budget' && (
              <BudgetView
                state={state}
                year={period.year}
                month={period.month}
                onSaveBudget={async (payload) => {
                  await api.saveBudget(payload);
                  await refreshState();
                  showToast('ok', 'Bütçe hedefi kaydedildi.');
                }}
                onCopyPreviousMonth={async (fromYear, fromMonth, toYear, toMonth) => {
                  try {
                    await api.copyBudgets({ fromYear, fromMonth, toYear, toMonth });
                    await refreshState();
                    showToast('ok', 'Önceki ayın bütçe hedefleri kopyalandı.');
                  } catch (err) {
                    showToast('err', err instanceof Error ? err.message : 'Kopyalanamadı.');
                  }
                }}
              />
            )}

            {section === 'accounts' && (
              <AccountsView
                state={state}
                onCreateAccount={async (payload) => {
                  await api.createAccount(payload);
                  await refreshState();
                  showToast('ok', 'Banka hesabı eklendi.');
                }}
                onUpdateAccount={async (id, payload) => {
                  await api.updateAccount(id, payload);
                  await refreshState();
                  showToast('ok', 'Hesap bilgileri ve açılış bakiyesi güncellendi.');
                }}
                onDeleteAccount={async (id) => {
                  try {
                    await api.deleteAccount(id);
                    await refreshState();
                    showToast('ok', 'Hesap silindi.');
                  } catch (err) {
                    showToast('err', err instanceof Error ? err.message : 'Hesap silinemedi.');
                  }
                }}
              />
            )}

            {section === 'debts' && (
              <DebtsView
                state={state}
                onCreateDebt={async (payload) => {
                  await api.createDebt(payload);
                  await refreshState();
                  showToast('ok', 'Borç kalemi eklendi.');
                }}
                onUpdateDebt={async (id, payload) => {
                  await api.updateDebt(id, payload);
                  await refreshState();
                  showToast('ok', 'Borç kalemi güncellendi.');
                }}
                onDeleteDebt={async (id) => {
                  try {
                    await api.deleteDebt(id);
                    await refreshState();
                    showToast('ok', 'Borç kalemi silindi.');
                  } catch (err) {
                    showToast('err', err instanceof Error ? err.message : 'Silinemedi.');
                  }
                }}
                onQuickDebtTransaction={(debtId, type, accountId) =>
                  openQuickEntry({ debtId, type, accountId })
                }
              />
            )}

            {section === 'reports' && (
              <ReportsView state={state} year={period.year} month={period.month} />
            )}

            {section === 'settings' && (
              <SettingsView
                state={state}
                onUpdateProfile={async (payload) => {
                  await api.updateProfile(payload);
                  await refreshState();
                  showToast('ok', 'Tercihler kaydedildi.');
                }}
                onCreateCategory={async (payload) => {
                  await api.createCategory(payload);
                  await refreshState();
                  showToast('ok', 'Kategori eklendi.');
                }}
                onDeleteCategory={async (id) => {
                  try {
                    await api.deleteCategory(id);
                    await refreshState();
                    showToast('ok', 'Kategori silindi.');
                  } catch (err) {
                    showToast('err', err instanceof Error ? err.message : 'Kategori silinemedi.');
                  }
                }}
                onSignOut={() => logOut()}
              />
            )}
          </div>
        </main>
      </div>

      {/* Desktop Floating Quick Add Button */}
      <button
        type="button"
        onClick={() => openQuickEntry()}
        aria-label="Hızlı işlem ekle"
        className="hidden lg:flex fixed right-7 bottom-7 z-40 w-14 h-14 rounded-2xl fx-fab items-center justify-center"
      >
        <Plus className="w-6 h-6 stroke-[2.5]" />
      </button>

      {/* Mobile Bottom Glass Tab Dock (total sticky <= 15% viewport height) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#080B12]/88 backdrop-blur-2xl border-t border-white/[0.08] pb-safe"
        aria-label="Mobil Navigasyon"
      >
        <div className="grid grid-cols-5 items-center h-16">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              section === 'dashboard' ? 'text-white' : 'text-[#64748B]'
            }`}
          >
            <LayoutDashboard className={`w-5 h-5 ${section === 'dashboard' ? 'text-[#38BDF8]' : ''}`} />
            <span>Özet</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('history')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              section === 'history' ? 'text-white' : 'text-[#64748B]'
            }`}
          >
            <History className={`w-5 h-5 ${section === 'history' ? 'text-[#38BDF8]' : ''}`} />
            <span>Geçmiş</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => openQuickEntry()}
              aria-label="Hızlı işlem ekle"
              className="w-12 h-12 rounded-2xl fx-fab flex items-center justify-center"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('budget')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              section === 'budget' ? 'text-white' : 'text-[#64748B]'
            }`}
          >
            <PieChart className={`w-5 h-5 ${section === 'budget' ? 'text-[#38BDF8]' : ''}`} />
            <span>Bütçe</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              ['accounts', 'debts', 'reports', 'settings', 'new_transaction'].includes(section)
                ? 'text-white'
                : 'text-[#64748B]'
            }`}
          >
            <Menu
              className={`w-5 h-5 ${
                ['accounts', 'debts', 'reports', 'settings', 'new_transaction'].includes(section)
                  ? 'text-[#38BDF8]'
                  : ''
              }`}
            />
            <span>Menü</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Navigation Sheet */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end fx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-full rounded-t-3xl fx-modal-surface p-5 pb-safe space-y-3">
            <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-1" />
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <span className="text-base font-display font-semibold text-white">Menü</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`min-h-[52px] px-4 rounded-2xl border text-xs font-medium flex items-center gap-2.5 text-left transition-all ${
                      active
                        ? 'bg-white/[0.09] border-white/[0.16] text-white'
                        : 'bg-white/[0.025] border-white/[0.06] text-[#CBD5E1]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#38BDF8]' : 'text-[#64748B]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-1">
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </div>
      )}

      {/* Permanent Quick Entry / Edit Sheet */}
      <QuickEntrySheet
        open={sheetOpen}
        state={state}
        initialType={sheetInitialType}
        initialDebtId={sheetInitialDebtId}
        initialAccountId={sheetInitialAccountId}
        editingTransaction={editingTx}
        onClose={() => {
          setSheetOpen(false);
          setEditingTx(null);
        }}
        onSuccess={(msg) => showToast('ok', msg)}
        onSave={handleSaveTransaction}
      />

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed top-16 lg:top-20 right-4 z-50 max-w-sm px-4 py-3 rounded-2xl fx-modal-surface text-xs font-medium shadow-2xl fx-enter ${
            toast.kind === 'ok'
              ? 'border-emerald-400/30 text-emerald-300'
              : 'border-rose-400/30 text-rose-300'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
