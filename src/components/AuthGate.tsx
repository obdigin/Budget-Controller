import { useState } from 'react';
import { ArrowRight, BarChart3, ShieldCheck, Wallet } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';

function BrandMark() {
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7 shrink-0" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="#0D131D" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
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

const PREVIEW_ACCOUNTS = [
  { bank: 'Yapı Kredi', type: 'Maaş Hesabı', tone: 'fx-bank-card-yk' },
  { bank: 'Yapı Kredi', type: 'Kredi Kartı', tone: 'fx-bank-card-yk' },
  { bank: 'İş Bankası', type: 'Maaş Hesabı', tone: 'fx-bank-card-ib' },
  { bank: 'İş Bankası', type: 'Kredi Kartı', tone: 'fx-bank-card-ib' },
];

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign-in failed:', err);
      setError('Giriş yapılamadı. Tarayıcı açılır pencere iznini kontrol edip tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen fx-canvas text-[#F1F5F9] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-8">
        <span className="inline-flex items-center gap-2.5 text-lg font-display font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          <BrandMark />
          <span>Velo</span>
        </span>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading}
          className="min-h-[40px] px-5 rounded-xl text-xs fx-btn-primary whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {loading ? 'Bağlanıyor...' : 'Giriş Yap'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10 lg:py-16 grid lg:grid-cols-12 gap-12 items-center fx-enter">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium text-[#38BDF8] tracking-wide">
            Kişisel Finans ve Muhasebe Sistemi · TRY · Europe/Istanbul
          </p>
          <h1
            className="font-display text-4xl sm:text-6xl font-semibold tracking-[-0.03em] leading-[1.06] text-white"
            style={{ textWrap: 'balance' }}
          >
            Tüm gelir, gider ve borçlarınızı tek net defterde yönetin.
          </h1>
          <p className="text-base sm:text-lg leading-relaxed text-[#94A3B8] max-w-xl">
            Yalnızca işleminizi girin. Velo hesap bakiyelerini, aylık bütçe tüketimini,
            anapara ve faiz ayrımını ve yıl sonu projeksiyonunuzu gerçek zamanlı hesaplar.
          </p>

          {error && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="min-h-[50px] px-7 rounded-xl fx-btn-primary text-sm inline-flex items-center gap-2.5 whitespace-nowrap disabled:opacity-60"
            >
              <span>{loading ? 'Oturum açılıyor...' : 'Google ile Güvenli Giriş'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-8 border-t border-white/[0.07] grid sm:grid-cols-3 gap-6">
            <div>
              <Wallet className="w-4 h-4 text-emerald-400 mb-2.5" />
              <h2 className="text-sm font-semibold text-white">Çift Sayımsız Motor</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Transferler gelir/gider sayılmaz. Anapara ve faiz ayrı izlenir.
              </p>
            </div>
            <div>
              <BarChart3 className="w-4 h-4 text-[#38BDF8] mb-2.5" />
              <h2 className="text-sm font-semibold text-white">Canlı Projeksiyon</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Bütçe hedefleri, nakit akışı ve yıl sonu tahmini anında yenilenir.
              </p>
            </div>
            <div>
              <ShieldCheck className="w-4 h-4 text-amber-400 mb-2.5" />
              <h2 className="text-sm font-semibold text-white">Denetim Geçmişi</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Her kayıt ve düzenleme PostgreSQL üzerinde güvenle saklanır.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="fx-panel rounded-3xl p-6 space-y-5">
            <div className="flex items-baseline justify-between border-b border-white/[0.07] pb-4">
              <div>
                <p className="text-xs text-[#94A3B8]">Başlangıç Hesapları</p>
                <p className="text-base font-display font-semibold text-white mt-0.5">
                  Otomatik Kuruluma Hazır
                </p>
              </div>
              <span className="text-xs font-mono text-[#64748B]">8 hesaba kadar · TRY</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {PREVIEW_ACCOUNTS.map((acc) => (
                <div
                  key={`${acc.bank}-${acc.type}`}
                  className={`${acc.tone} rounded-2xl p-4 flex flex-col justify-between min-h-[104px]`}
                >
                  <p className="text-xs font-medium text-[#CBD5E1]">{acc.bank}</p>
                  <div>
                    <p className="text-[11px] text-[#64748B]">{acc.type}</p>
                    <p className="text-[11px] font-mono text-[#94A3B8] mt-1">Onay bekliyor</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-[#94A3B8] pt-1">
              İlk 4 hesap hazır gelir; dilediğiniz bankayı veya kredi kartını ekleyip 8 hesaba kadar
              genişletebilirsiniz. Tüm veriler yalnızca gerçek kayıtlarınızdan oluşur.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
