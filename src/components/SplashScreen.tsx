import { useEffect, useState } from 'react';

interface SplashScreenProps {
  durationMs?: number;
  onFinish: () => void;
}

export function SplashScreen({
  durationMs = 3500,
  onFinish,
}: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, Math.max(400, durationMs - 380));

    const doneTimer = window.setTimeout(() => {
      onFinish();
    }, durationMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [durationMs, onFinish]);

  const handleSkip = () => {
    setExiting(true);
    window.setTimeout(onFinish, 220);
  };

  return (
    <div
      role="status"
      aria-label="جاري فتح متجر فيندر"
      className={`fixed inset-0 z-50 bg-[#0D0D0D] text-white flex flex-col items-center justify-between px-6 py-10 transition-opacity duration-300 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top quiet hairline brand marker */}
      <div className="w-full max-w-md flex items-center justify-between text-xs text-[#9A9A92]">
        <span className="font-latin tracking-[0.22em] font-semibold">FENDER</span>
        <span dir="ltr" className="font-latin text-[#D4D4CE]">
          @vndr1q
        </span>
      </div>

      {/* Centered Emblem & Wordmark */}
      <div className="flex flex-col items-center text-center animate-fender-rise">
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#FACC15] text-[#0D0D0D] flex items-center justify-center shadow-[0_20px_60px_rgba(250,204,21,0.18)]">
          <svg
            viewBox="0 0 80 80"
            className="w-14 h-14 sm:w-16 sm:h-16"
            aria-hidden="true"
          >
            <rect
              x="6"
              y="6"
              width="68"
              height="68"
              rx="14"
              fill="none"
              stroke="#0D0D0D"
              strokeWidth="2.5"
              strokeOpacity="0.22"
            />
            <text
              x="40"
              y="53"
              textAnchor="middle"
              fill="#0D0D0D"
              fontSize="42"
              fontWeight="800"
              fontFamily="IBM Plex Sans Arabic, sans-serif"
            >
              ف
            </text>
          </svg>
        </div>

        <h1 className="mt-7 text-3xl sm:text-4xl font-bold tracking-tight text-white">
          متجر فيندر
        </h1>
        <p className="mt-2 font-latin text-xs sm:text-sm tracking-[0.28em] text-[#FACC15] font-semibold">
          FENDER STORE
        </p>
        <p className="mt-4 text-sm text-[#B8B8B0] max-w-xs leading-relaxed">
          تصفح آلاف منتجات شي إن بأسعار دقيقة بالدينار العراقي
        </p>

        {/* Smooth 3.5s Gold Progress Hairline */}
        <div className="mt-8 w-52 sm:w-64 h-[3px] bg-white/15 rounded-full overflow-hidden">
          <div className="h-full w-full bg-[#FACC15] animate-fender-progress" />
        </div>
      </div>

      {/* Bottom Subtle Skip Trigger */}
      <button
        type="button"
        onClick={handleSkip}
        className="text-xs text-[#9A9A92] hover:text-white transition-colors px-4 py-2 cursor-pointer"
      >
        دخول مباشر إلى المتجر
      </button>
    </div>
  );
}
