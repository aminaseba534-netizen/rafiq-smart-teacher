import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'primary' | 'subtle' }> = ({
  variant = 'subtle',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'primary'
            ? 'min-h-[48px] px-5 py-2.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#065F46] border border-[#065F46]/30 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0'
            : 'min-h-[36px] px-3 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4" />
        <span>تثبيت التطبيق على الهاتف</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="min-h-[36px] px-3 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4" />
          <span>تثبيت على iPhone</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div
              dir="rtl"
              className="w-full max-w-sm rounded-2xl bg-white border border-[#E5DFD3] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-bold text-[#065F46]">
                  تثبيت التطبيق على iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#FAF8F5] flex items-center justify-center text-[#52605B]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="text-sm text-[#1A2421] space-y-2 leading-relaxed list-decimal list-inside">
                <li>افتح الموقع في متصفح Safari واضغط على زر المشاركة في الشريط السفلي.</li>
                <li>اختر <strong>إضافة إلى الشاشة الرئيسية</strong> (Add to Home Screen).</li>
                <li>اضغط على <strong>إضافة</strong> ليظهر تطبيق رفيق الأستاذ الذكي على هاتفك.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#065F46] hover:bg-[#047857] text-white text-sm font-semibold transition-colors"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
