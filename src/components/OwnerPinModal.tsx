import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, X, Loader2, AlertCircle, KeyRound } from 'lucide-react';

interface OwnerPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (ownerToken: string) => void;
  onGoogleAdminLogin: () => void;
}

export const OwnerPinModal: React.FC<OwnerPinModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
  onGoogleAdminLogin,
}) => {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [pinConfigured, setPinConfigured] = useState(true);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setConfirmPin('');
    setErrorMsg('');
    setLoadingStatus(true);

    fetch('/api/owner/pin-status')
      .then((res) => res.json())
      .then((data: { pinConfigured?: boolean }) => {
        setPinConfigured(Boolean(data.pinConfigured));
      })
      .catch(() => {
        setPinConfigured(true);
      })
      .finally(() => {
        setLoadingStatus(false);
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanPin = pin.trim();
    if (cleanPin.length < 4) {
      setErrorMsg('يجب أن يتكون الرمز السري من 4 أحرف أو أرقام على الأقل.');
      return;
    }

    if (!pinConfigured && cleanPin !== confirmPin.trim()) {
      setErrorMsg('الرمزان غير متطابقين، يرجى التأكد وإعادة الإدخال.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = pinConfigured ? '/api/owner/verify-pin' : '/api/owner/setup-pin';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleanPin }),
      });
      const data = (await res.json()) as {
        ownerToken?: string;
        message?: string;
      };

      if (!res.ok || !data.ownerToken) {
        setErrorMsg(data.message || 'تعذر التحقق من رمز المالك السري.');
        return;
      }

      onAuthenticated(data.ownerToken);
      onClose();
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم، يرجى المحاولة مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        dir="rtl"
        className="w-full max-w-md bg-white rounded-2xl border border-[#E5DFD3] p-5 sm:p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5DFD3]">
          <div className="space-y-0.5">
            <h2 className="font-serif text-lg font-bold text-[#065F46] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              <span>دخول لوحة المالك</span>
            </h2>
            <p className="text-xs text-[#52605B]">
              {pinConfigured
                ? 'أدخل الرمز السري للمالك (Owner Master PIN) لفتح مولّد الأكواد وإدارة التراخيص.'
                : 'إعداد أول مرة: عيّن الرمز السري الخاص بالمالك (سيُحفظ مشفراً على الخادم).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#FAF8F5] flex items-center justify-center text-[#52605B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loadingStatus ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#52605B]">
            <Loader2 className="w-4 h-4 animate-spin text-[#065F46]" />
            <span>جاري التحقق من حالة الأمان...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                {pinConfigured ? 'الرمز السري للمالك (Master PIN)' : 'عيّن الرمز السري الجديد للمالك'}
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  autoFocus
                  minLength={4}
                  maxLength={64}
                  dir="ltr"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none focus:border-[#065F46]"
                />
              </div>
            </div>

            {!pinConfigured && (
              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  تأكيد الرمز السري
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  maxLength={64}
                  dir="ltr"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tracking-widest text-center focus:outline-none focus:border-[#065F46]"
                />
              </div>
            )}

            {errorMsg && (
              <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#DC2626]/30 rounded-xl p-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !pin.trim()}
              className="w-full min-h-[46px] px-4 py-2.5 bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'جاري التحقق...'
                  : pinConfigured
                  ? 'فتح لوحة المالك'
                  : 'حفظ الرمز وفتح لوحة المالك'}
              </span>
            </button>

            <div className="pt-2 border-t border-[#E5DFD3] flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#52605B]">أو الدخول عبر حساب Google المصرّح:</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoogleAdminLogin();
                }}
                className="text-xs font-semibold text-[#065F46] hover:underline inline-flex items-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>تسجيل الدخول بـ Google</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
