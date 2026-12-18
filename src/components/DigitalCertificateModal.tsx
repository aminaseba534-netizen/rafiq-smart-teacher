import React, { useState } from 'react';
import { Award, Printer, Share2, Sparkles, Star, X } from 'lucide-react';
import type { WeeklyEvaluationSummary } from '../types';

interface DigitalCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  levelCode: string;
  levelLabel: string;
  evaluation: WeeklyEvaluationSummary;
  weeklyCompletedCount: number;
  weeklyTarget: number;
  totalStars: number;
}

export const DigitalCertificateModal: React.FC<DigitalCertificateModalProps> = ({
  isOpen,
  onClose,
  studentName,
  levelCode,
  levelLabel,
  evaluation,
  weeklyCompletedCount,
  weeklyTarget,
  totalStars,
}) => {
  const [shareFeedback, setShareFeedback] = useState('');

  if (!isOpen) return null;

  const displayName = studentName.trim() || 'التلميذ(ة) المتفوق(ة)';
  const tierTheme =
    evaluation.tier === 'excellent'
      ? {
          frameBorder: 'border-[#D97706]',
          accentText: 'text-[#92400E]',
          badgeBg: 'bg-[#FEF3C7] border-[#F59E0B]/60 text-[#92400E]',
          gradient: 'from-[#FFFBEB] via-white to-[#FEF3C7]/45',
          titleMsg: 'تألّق استثنائي وإتقان متميز لدروس الأسبوع!',
        }
      : evaluation.tier === 'average'
        ? {
            frameBorder: 'border-[#1D4ED8]',
            accentText: 'text-[#1E40AF]',
            badgeBg: 'bg-[#EFF6FF] border-[#1D4ED8]/40 text-[#1D4ED8]',
            gradient: 'from-[#EFF6FF] via-white to-[#DBEAFE]/35',
            titleMsg: 'أداء جيد ومثابرة متواصلة نحو الصدارة!',
          }
        : {
            frameBorder: 'border-[#EA580C]',
            accentText: 'text-[#9A3412]',
            badgeBg: 'bg-[#FFF7ED] border-[#EA580C]/40 text-[#9A3412]',
            gradient: 'from-[#FFF7ED] via-white to-[#FFEDD5]/40',
            titleMsg: 'بداية شجاعة! واصل التحدي لترفع شارتك الأسبوعية.',
          };

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = `شهادة-الأسبوع-${displayName}-${levelCode}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleShare = () => {
    const text = `🌟 شهادة إنجاز أسبوعي من رفيق الأستاذ الذكي!\nالتلميذ(ة): ${displayName}\nالمستوى: ${levelLabel} (${levelCode})\nالتقييم الأسبوعي: ${evaluation.badge} ${evaluation.label} (${evaluation.accuracyPercent}%)\nالدروس المنجزة: ${weeklyCompletedCount}/${weeklyTarget} 🇩🇿`;
    if (navigator.share) {
      navigator
        .share({
          title: `شهادة التفوق الأسبوعية - ${displayName}`,
          text,
        })
        .catch(() => {
          // User cancelled share sheet
        });
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setShareFeedback('تم نسخ نص الشهادة لمشاركته مع العائلة!');
        window.setTimeout(() => setShareFeedback(''), 3500);
      });
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-digital-certificate-title"
      className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border-2 border-[#D97706]/80 rounded-3xl max-w-2xl w-full p-5 sm:p-7 space-y-5 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          className="no-print absolute top-4 left-4 w-10 h-10 rounded-full bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#52605B] hover:text-[#1A2421] flex items-center justify-center transition-colors"
          aria-label="إغلاق الشهادة الرقمية"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Celebratory Floating Stars Layer */}
        <div
          aria-hidden="true"
          className="no-print pointer-events-none absolute inset-x-6 top-4 flex items-center justify-between opacity-85"
        >
          <Sparkles className="w-5 h-5 text-[#F59E0B] quest-float-star" />
          <Star
            className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B] quest-float-star"
            style={{ animationDelay: '0.6s' }}
          />
          <Sparkles
            className="w-5 h-5 text-[#1D4ED8] quest-float-star"
            style={{ animationDelay: '1.1s' }}
          />
        </div>

        {/* Printable Digital Certificate Frame */}
        <div
          className={`print-only-area border-4 border-double ${tierTheme.frameBorder} rounded-2xl p-5 sm:p-8 text-center bg-gradient-to-b ${tierTheme.gradient} relative overflow-hidden space-y-5`}
        >
          {/* Floating Star Accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-4 right-5 text-[#F59E0B] quest-float-star"
          >
            ✦
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-5 left-6 text-[#D97706] quest-float-star"
            style={{ animationDelay: '0.9s' }}
          >
            ★
          </div>

          <div className="space-y-1 border-b border-[#E5DFD3] pb-3">
            <span className="text-xs font-bold text-[#52605B] block">
              الجمهورية الجزائرية الديمقراطية الشعبية
            </span>
            <span className="text-xs font-semibold text-[#1D4ED8] block">
              منصة رفيق الأستاذ الذكي — الشهادة الرقمية للإنجاز الأسبوعي
            </span>
          </div>

          <div className="space-y-2">
            <div className="text-5xl leading-none select-none">{evaluation.badge}</div>
            <h2
              id="weekly-digital-certificate-title"
              className={`font-serif text-2xl sm:text-3xl font-black ${tierTheme.accentText}`}
            >
              شهادة التقييم الأسبوعي
            </h2>
            <p className="text-xs sm:text-sm font-medium text-[#52605B]">{tierTheme.titleMsg}</p>
          </div>

          <div className="space-y-3 py-1">
            <p className="text-xs sm:text-sm text-[#52605B]">تُمنح هذه الشهادة التقديرية للبطل(ة):</p>
            <div className="font-serif text-2xl sm:text-3xl font-black text-[#1D4ED8] bg-white px-5 py-2.5 rounded-2xl border border-[#DBEAFE] inline-block shadow-xs">
              {displayName}
            </div>
            <p className="text-xs sm:text-sm text-[#1A2421] font-semibold">
              المستوى الدراسي: {levelLabel} <span className="text-[#52605B]">({levelCode})</span>
            </p>
          </div>

          {/* 3 Clean Achievement Stats */}
          <div className="grid grid-cols-3 gap-2.5 max-w-lg mx-auto">
            <div className={`rounded-xl border p-2.5 ${tierTheme.badgeBg}`}>
              <span className="block text-[11px] opacity-85">اللقب الأسبوعي</span>
              <strong className="text-sm sm:text-base font-black block mt-0.5">
                {evaluation.badge} {evaluation.label}
              </strong>
            </div>
            <div className="rounded-xl border border-[#E5DFD3] bg-white p-2.5 text-[#1A2421]">
              <span className="block text-[11px] text-[#52605B]">دروس الأسبوع</span>
              <strong className="text-sm sm:text-base font-black tabular-nums block mt-0.5">
                {weeklyCompletedCount} / {weeklyTarget}
              </strong>
            </div>
            <div className="rounded-xl border border-[#E5DFD3] bg-white p-2.5 text-[#1A2421]">
              <span className="block text-[11px] text-[#52605B]">دقة الإجابات</span>
              <strong className="text-sm sm:text-base font-black tabular-nums block mt-0.5">
                {evaluation.hasAttempts ? `${evaluation.accuracyPercent}%` : '0%'}
              </strong>
            </div>
          </div>

          {/* Footer Signature & Golden Seal */}
          <div className="border-t border-[#E5DFD3] pt-4 flex items-center justify-between text-xs text-[#52605B]">
            <div className="text-right space-y-0.5">
              <span className="block font-semibold">التاريخ</span>
              <span className="font-bold text-[#1A2421] tabular-nums">
                {new Date().toLocaleDateString('ar-DZ')}
              </span>
            </div>

            <div className="w-16 h-16 rounded-full border-2 border-dashed border-[#D97706] flex flex-col items-center justify-center text-[10px] font-black text-[#92400E] rotate-6 bg-[#FEF3C7]/60">
              <Award className="w-4 h-4 text-[#D97706] mb-0.5" />
              <span>{totalStars} ⭐</span>
            </div>

            <div className="text-left space-y-0.5">
              <span className="block font-semibold">الاعتماد التربوي</span>
              <span className="font-bold text-[#1D4ED8]">رفيق التلميذ الذكي</span>
            </div>
          </div>

          <p className="text-[11px] font-semibold text-[#64748B] pt-1">
            تم الإعداد بواسطة تطبيق رفيق الأستاذ الذكي
          </p>
        </div>

        {/* Actions */}
        <div className="no-print space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[46px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ الشهادة PDF</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[46px] px-4 py-2.5 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الشهادة مع الوالدين</span>
            </button>
          </div>

          {shareFeedback && (
            <p className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#059669]/25 rounded-xl p-2 text-center font-medium">
              {shareFeedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
