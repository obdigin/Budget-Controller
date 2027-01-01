import { useState } from 'react';
import { LogOut, Plus, Trash2 } from 'lucide-react';
import { formatDateTimeTR } from '../lib/format.ts';
import type { FinanceStateDTO } from '../lib/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface SettingsViewProps {
  state: FinanceStateDTO;
  onUpdateProfile: (payload: { displayName?: string | null; defaultAccountId?: number | null }) => Promise<void>;
  onCreateCategory: (payload: {
    name: string;
    type: 'expense' | 'income';
    parentId?: number | null;
    color?: string;
  }) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const COLOR_PALETTE = [
  '#38BDF8',
  '#34D399',
  '#FBBF24',
  '#FB7185',
  '#A78BFA',
  '#14B8A6',
  '#F97316',
  '#64748B',
];

export function SettingsView({
  state,
  onUpdateProfile,
  onCreateCategory,
  onDeleteCategory,
  onSignOut,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(state.profile.displayName ?? '');
  const [defaultAccId, setDefaultAccId] = useState<number>(state.profile.defaultAccountId ?? 0);
  const [savingProfile, setSavingProfile] = useState(false);

  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [parentId, setParentId] = useState<number>(0);
  const [catColor, setCatColor] = useState('#38BDF8');
  const [addingCat, setAddingCat] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const parentOptions = state.categories.filter((c) => c.type === catType && c.parentId === null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        displayName: displayName.trim() || null,
        defaultAccountId: defaultAccId || null,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setCatError(null);
    setAddingCat(true);
    try {
      await onCreateCategory({
        name: catName.trim(),
        type: catType,
        parentId: parentId || null,
        color: catColor,
      });
      setCatName('');
      setParentId(0);
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Kategori eklenemedi.');
    } finally {
      setAddingCat(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile & Preferences */}
      <section className="fx-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3.5">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">Profil ve Tercihler</h2>
            <p className="text-xs text-[#64748B] mt-0.5">{state.profile.email} · TRY · Europe/Istanbul</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-4 rounded-xl fx-btn-ghost hover:text-rose-300 hover:border-rose-400/30 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Çıkış Yap
          </button>
        </div>

        <form onSubmit={handleSaveProfile} className="grid sm:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#94A3B8]">Görünen Ad</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ad Soyad"
              className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#94A3B8]">Varsayılan Hızlı Giriş Hesabı</label>
            <select
              value={defaultAccId}
              onChange={(e) => setDefaultAccId(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
            >
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id} className="bg-[#0B1018]">
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs disabled:opacity-60"
          >
            {savingProfile ? 'Kaydediliyor...' : 'Tercihleri Kaydet'}
          </button>
        </form>
      </section>

      {/* Phone Home Screen / PWA Install */}
      <PWAInstallButton variant="card" />

      {/* Custom Categories & Subcategories */}
      <section className="fx-panel rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="border-b border-white/[0.06] pb-3.5">
          <h2 className="text-sm font-display font-semibold text-white">Kategoriler ve Alt Kategoriler</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Varsayılan 15 gider ve 5 gelir kategorisine ek olarak özel kategoriler ekleyebilirsiniz.
          </p>
        </div>

        <form onSubmit={handleAddCategory} className="grid sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-3 space-y-1">
            <label className="text-xs text-[#94A3B8]">Tür</label>
            <select
              value={catType}
              onChange={(e) => {
                setCatType(e.target.value as 'expense' | 'income');
                setParentId(0);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl fx-input text-xs"
            >
              <option value="expense" className="bg-[#0B1018]">Gider</option>
              <option value="income" className="bg-[#0B1018]">Gelir</option>
            </select>
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="text-xs text-[#94A3B8]">Üst Kategori (Alt için)</label>
            <select
              value={parentId}
              onChange={(e) => setParentId(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 rounded-xl fx-input text-xs"
            >
              <option value={0} className="bg-[#0B1018]">Ana Kategori</option>
              {parentOptions.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#0B1018]">
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label className="text-xs text-[#94A3B8]">Kategori Adı</label>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Örn. Abonelikler"
              className="w-full min-h-[42px] px-3 rounded-xl fx-input text-sm"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-2">
            <select
              value={catColor}
              onChange={(e) => setCatColor(e.target.value)}
              aria-label="Renk"
              className="min-h-[42px] px-2 rounded-xl fx-input text-xs"
            >
              {COLOR_PALETTE.map((hex) => (
                <option key={hex} value={hex} className="bg-[#0B1018]">
                  {hex}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={addingCat}
              className="flex-1 min-h-[42px] px-4 rounded-xl fx-btn-ghost text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Ekle
            </button>
          </div>
        </form>

        {catError && (
          <p className="text-xs text-rose-400">{catError}</p>
        )}

        <div className="grid md:grid-cols-2 gap-6 pt-2">
          {(['expense', 'income'] as const).map((grp) => {
            const parents = state.categories.filter((c) => c.type === grp && c.parentId === null);
            return (
              <div key={grp} className="space-y-2">
                <h3 className="text-xs font-semibold text-[#94A3B8]">
                  {grp === 'expense' ? 'Gider Kategorileri' : 'Gelir Kategorileri'} ({parents.length})
                </h3>
                <div className="divide-y divide-white/[0.05] rounded-2xl fx-well">
                  {parents.map((cat) => {
                    const subs = state.categories.filter((s) => s.parentId === cat.id);
                    return (
                      <div key={cat.id} className="px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#E2E8F0] font-medium flex items-center gap-2">
                            <span className="w-2 h-2 rounded-[3px]" style={{ backgroundColor: cat.color }} />
                            {cat.name}
                          </span>
                          {!cat.isDefault && (
                            <button
                              type="button"
                              onClick={() => onDeleteCategory(cat.id)}
                              className="p-1 text-[#64748B] hover:text-rose-400"
                              title="Sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {subs.length > 0 && (
                          <div className="mt-1.5 pl-4 space-y-1">
                            {subs.map((s) => (
                              <div key={s.id} className="flex items-center justify-between text-[#94A3B8]">
                                <span>↳ {s.name}</span>
                                <button
                                  type="button"
                                  onClick={() => onDeleteCategory(s.id)}
                                  className="p-0.5 text-[#64748B] hover:text-rose-400"
                                  title="Alt kategoriyi sil"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Calculation Methodology Reference */}
      <section className="fx-panel rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 className="text-sm font-display font-semibold text-white">Muhasebe ve Hesaplama Metodolojisi</h2>
        <div className="grid sm:grid-cols-2 gap-3 text-xs leading-relaxed text-[#94A3B8]">
          <p>
            <strong className="text-white">Hesap Bakiyesi:</strong> Onaylı açılış bakiyesi artı
            girişler (gelir, iade, gelen transfer, borç kullanımı) eksi çıkışlar (gider, faiz
            gideri, giden transfer, anapara ödemesi).
          </p>
          <p>
            <strong className="text-white">Aylık Net Gider:</strong> Normal giderler artı faiz
            giderleri eksi iadeler. İadeler gelir olarak değil gider azaltımı olarak işlenir.
          </p>
          <p>
            <strong className="text-white">Transferler ve Borç Ödemeleri:</strong> Hesaplar arası
            transferler ve borç anapara ödemeleri asla gelir veya gider olarak çift sayılmaz.
          </p>
          <p>
            <strong className="text-white">Net Finansal Pozisyon:</strong> Toplam aktif banka
            bakiyesi eksi toplam gerçek kalan borç anaparası. Tahmini faizler bu hesaba dahil edilmez.
          </p>
        </div>
      </section>

      {/* Recent Audit Log */}
      <section className="fx-panel rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 className="text-sm font-display font-semibold text-white">Son Denetim Kayıtları</h2>
        {state.auditLogs.length === 0 ? (
          <p className="text-xs text-[#64748B]">Henüz denetim kaydı oluşmadı.</p>
        ) : (
          <div className="divide-y divide-white/[0.05] max-h-[260px] overflow-y-auto text-xs">
            {state.auditLogs.slice(0, 20).map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-[#CBD5E1]">
                  İşlem #{log.transactionId ?? '-'} ·{' '}
                  {log.action === 'created'
                    ? 'Oluşturuldu'
                    : log.action === 'updated'
                      ? 'Düzenlendi'
                      : 'Silindi'}
                </span>
                <span className="font-mono text-[#64748B]">{formatDateTimeTR(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
