import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstalled, isInstallable, isIOS, isInAppBrowser, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <section className="fx-panel rounded-2xl border-emerald-500/25 p-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-display font-semibold text-white">Uygulama Ana Ekrana Kurulu</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Velo tam ekran uygulama modunda çalışıyor. Tüm verileriniz hesabınızla anlık eşitlenir.
            </p>
          </div>
        </section>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'unavailable') {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const showCompact = isInstallable || isIOS;

  return (
    <>
      {variant === 'card' ? (
        <section className="fx-panel rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.08] text-[#38BDF8] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-white">
                Telefon Ana Ekranına Ekle
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5 leading-relaxed">
                {isIOS
                  ? "Safari adres çubuğu olmadan tam ekran uygulama gibi kullanmak için iPhone'unuzun ana ekranına kaydedin."
                  : 'Velo uygulamasını cihazınıza yükleyerek adres çubuğu olmadan tek dokunuşla tam ekran açın.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[42px] px-4 rounded-xl fx-btn-primary text-xs inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
          >
            {isInstallable ? <Download className="w-4 h-4" /> : <Share className="w-4 h-4" />}
            <span>{isInstallable ? 'Uygulamayı Yükle' : 'Kurulum Adımları'}</span>
          </button>
        </section>
      ) : (
        showCompact && (
          <button
            type="button"
            onClick={handleClick}
            className="w-full min-h-[40px] px-3.5 rounded-xl fx-btn-ghost text-xs font-medium text-[#38BDF8] flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {isInstallable ? <Download className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
            <span>Ana Ekrana Ekle</span>
          </button>
        )
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl fx-modal-surface p-6 pb-safe space-y-5 fx-enter">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png"
                  alt="Velo"
                  className="w-11 h-11 rounded-xl border border-white/[0.12] shrink-0"
                />
                <div>
                  <h3 className="text-base font-display font-semibold text-white">Ana Ekrana Ekle</h3>
                  <p className="text-xs text-[#94A3B8]">
                    {isIOS ? 'iPhone / iPad Safari' : 'Mobil veya Masaüstü Tarayıcı'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Kapat"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3 text-xs text-amber-200 leading-relaxed">
                Bu sayfa uygulama içi tarayıcıda açılmış görünüyor. Önce sağ/alt menüden{' '}
                <strong className="text-amber-100">“Safari&apos;de aç”</strong> seçeneğine dokunun,
                ardından aşağıdaki adımları uygulayın.
              </div>
            )}

            <ol className="space-y-3.5 text-sm text-[#CBD5E1]">
              <li className="flex items-start gap-3">
                <span className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.09] text-[#38BDF8] flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <p className="pt-0.5 leading-snug">
                  <strong className="text-white">1. Paylaş</strong> simgesine dokunun
                  {isIOS
                    ? ' (Safari ekranının alt ortasında yukarı oklu kare).'
                    : ' (tarayıcı menüsünde).'}
                </p>
              </li>

              <li className="flex items-start gap-3">
                <span className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.09] text-[#38BDF8] flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <p className="pt-0.5 leading-snug">
                  Listede aşağı kaydırıp{' '}
                  <strong className="text-white">
                    {isIOS ? 'Ana Ekrana Ekle' : 'Uygulamayı yükle / Ana ekrana ekle'}
                  </strong>{' '}
                  seçeneğine dokunun.
                </p>
              </li>

              <li className="flex items-start gap-3">
                <span className="w-7 h-7 rounded-lg bg-emerald-500/12 border border-emerald-400/25 text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <p className="pt-0.5 leading-snug">
                  Sağ üstten <strong className="text-white">Ekle</strong>&apos;ye basın. Artık ana
                  ekrandaki <strong className="text-white">Velo</strong> simgesinden tam ekran
                  uygulama gibi açabilirsiniz.
                </p>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full min-h-[44px] rounded-xl fx-btn-primary text-sm"
            >
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
}
