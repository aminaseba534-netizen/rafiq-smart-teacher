import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Crown,
  Flame,
  GraduationCap,
  Heart,
  HelpCircle,
  Lightbulb,
  Printer,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import type { ParentDashboardStats } from '../types';
import { getSubjectTheme } from '../utils/subjectTheme';

interface ParentDashboardViewProps {
  stats: ParentDashboardStats;
  studentName: string;
  levelCode: string;
  levelLabel: string;
  onOpenCertificate: () => void;
  onLaunchExamSimulator: (subject: string, term: string) => void;
  onBackToStudentSpace: () => void;
}

export const ParentDashboardView: React.FC<ParentDashboardViewProps> = ({
  stats,
  studentName,
  levelCode,
  levelLabel,
  onOpenCertificate,
  onLaunchExamSimulator,
  onBackToStudentSpace,
}) => {
  const [filterSubjectCategory, setFilterSubjectCategory] = useState<'all' | 'strong' | 'needs_focus'>('all');
  const [copiedShareMessage, setCopiedShareMessage] = useState(false);

  const displayName = studentName.trim() || 'ابنكم/ابنتكم البطل(ة)';

  const displayedRankings = stats.subjectRankings.filter((item) => {
    if (filterSubjectCategory === 'strong') return item.status === 'strong';
    if (filterSubjectCategory === 'needs_focus') return item.status === 'needs_focus';
    return true;
  });

  const handleShareParentReport = () => {
    const text = `📊 تقرير متابعة الأولياء - رفيق الأستاذ الذكي\nالتلميذ: ${displayName}\nالمستوى: ${levelLabel} (${levelCode})\nالمعدل التقديري: ${stats.estimatedGpa} / 10 (${stats.gpaLabel})\nإجمالي الدروس المنجزة: ${stats.totalLessonsCompleted} / ${stats.totalLessonsAvailable}\nالمادة المتصدرة: ${stats.subjectRankings[0]?.subject || 'الرياضيات'}\n${stats.smartParentAdvice}`;

    if (navigator.share) {
      navigator.share({ title: `تقرير تفوق ${displayName}`, text }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedShareMessage(true);
        window.setTimeout(() => setCopiedShareMessage(false), 3000);
      });
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Top Breadcrumb & Return Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
        <button
          type="button"
          onClick={onBackToStudentSpace}
          className="min-h-[42px] px-3.5 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة لمغامرة الدروس</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShareParentReport}
            className="min-h-[42px] px-3.5 py-2 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border border-[#93C5FD] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>{copiedShareMessage ? 'تم النسخ بنجاح! ✔️' : 'مشاركة التقرير مع العائلة'}</span>
          </button>
        </div>
      </div>

      {/* Hero Welcome Card for Parents */}
      <div className="bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#047857] text-white rounded-3xl p-6 sm:p-8 shadow-lg relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-12 -left-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-12 -right-12 w-48 h-48 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-xs font-bold text-white/95">
              <span>👨‍👩‍👧‍👦 لوحة مخصصة للأمهات والآباء</span>
              <span aria-hidden="true">·</span>
              <span>{levelLabel} ({levelCode})</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-black leading-tight">
              ركن متابعة الأولياء لمسار {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
              هنا تتابعون مستوى التلميذ أولاً بأول بدقة وموضوعية: المعدل الفصلي التقديري، ترتيب المواد حسب قوة الاستيعاب، والتوصيات البيداغوجية لمساعدته على التفوق.
            </p>
          </div>

          {/* Quick GPA Emblem */}
          <div className="bg-white/10 backdrop-blur-md border border-white/25 rounded-2xl p-4 sm:p-5 text-center shrink-0 min-w-[200px]">
            <span className="text-xs font-semibold text-white/80 block mb-1">
              المعدل التقديري العام
            </span>
            <div className="font-serif text-4xl sm:text-5xl font-black tabular-nums tracking-tight text-white">
              {stats.estimatedGpa.toFixed(1)}
              <span className="text-lg font-normal text-white/70"> / 10</span>
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#1D4ED8] text-xs font-black shadow-xs">
              <span>{stats.gpaBadge}</span>
              <span>{stats.gpaLabel}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Smart Parent Advice Callout */}
      <div className="bg-gradient-to-r from-[#FFFBEB] via-[#FEF3C7]/40 to-white border-2 border-[#F59E0B]/60 rounded-2xl p-4 sm:p-5 space-y-2 shadow-xs">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-[#B45309]">
          <Lightbulb className="w-5 h-5 text-[#D97706] shrink-0" />
          <span>توجيه ذكي للأولياء هذا الأسبوع:</span>
        </div>
        <p className="text-xs sm:text-sm text-[#78350F] leading-relaxed pr-7 font-medium">
          {stats.smartParentAdvice}
        </p>
        <div className="pr-7 pt-1">
          <button
            type="button"
            onClick={() => onLaunchExamSimulator(stats.recommendedSubjectToFocus, 'الفصل الأول')}
            className="px-3.5 py-1.5 bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
          >
            <span>اختبار فوري في مادة {stats.recommendedSubjectToFocus} 📝</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Overview Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#DBEAFE] rounded-2xl p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#52605B]">
            <span className="font-semibold">الدروس المنجزة</span>
            <BookOpen className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#1A2421] tabular-nums">
            {stats.totalLessonsCompleted}{' '}
            <span className="text-xs font-normal text-[#52605B]">/ {stats.totalLessonsAvailable}</span>
          </div>
          <div className="w-full h-1.5 bg-[#EFF6FF] rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-[#1D4ED8] rounded-full transition-all duration-500"
              style={{ width: `${stats.overallProgressPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-[#D1FAE5] rounded-2xl p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#52605B]">
            <span className="font-semibold">نسبة التقدم الكلية</span>
            <Target className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#059669] tabular-nums">
            {stats.overallProgressPercent}%
          </div>
          <p className="text-[11px] text-[#52605B] pt-1">
            من إجمالي المنهاج الرسمي
          </p>
        </div>

        <div className="bg-white border border-[#FEF3C7] rounded-2xl p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#52605B]">
            <span className="font-semibold">اختبارات الفصول المجتازة</span>
            <CheckCircle2 className="w-4 h-4 text-[#D97706]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#1A2421] tabular-nums">
            {stats.totalExamsTaken}{' '}
            <span className="text-xs font-normal text-[#52605B]">اختبار</span>
          </div>
          <p className="text-[11px] text-[#52605B] pt-1">
            بمعدل نجاح مشجع
          </p>
        </div>

        <div className="bg-white border border-[#FCE7F3] rounded-2xl p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#52605B]">
            <span className="font-semibold">سجل الشهادات والأوسمة</span>
            <Trophy className="w-4 h-4 text-[#DB2777]" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#DB2777] tabular-nums">
            {stats.totalCertificatesCount}{' '}
            <span className="text-xs font-normal text-[#52605B]">أوسمة وشهادات</span>
          </div>
          <button
            type="button"
            onClick={onOpenCertificate}
            className="text-[11px] text-[#DB2777] font-bold hover:underline block pt-1 text-right cursor-pointer"
          >
            عرض الشهادة الحالية 🎓
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SUBJECT RANKINGS (From Strongest to Weakest)                      */}
      {/* ================================================================= */}
      <div className="bg-white border border-[#E5DFD3] rounded-3xl p-5 sm:p-7 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-black text-[#1A2421] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#D97706] shrink-0" />
              <span>ترتيب المواد من الأقوى إلى الأضعف</span>
            </h2>
            <p className="text-xs text-[#52605B] mt-0.5">
              يعتمد الترتيب على نسبة الإجابات الصحيحة في محطات الدروس والاختبارات التجريبية.
            </p>
          </div>

          {/* Filter segment */}
          <div className="flex items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setFilterSubjectCategory('all')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                filterSubjectCategory === 'all'
                  ? 'bg-[#1D4ED8] text-white shadow-xs'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              جميع المواد ({stats.subjectRankings.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterSubjectCategory('strong')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                filterSubjectCategory === 'strong'
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              نقاط القوة 👑
            </button>
            <button
              type="button"
              onClick={() => setFilterSubjectCategory('needs_focus')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                filterSubjectCategory === 'needs_focus'
                  ? 'bg-[#D97706] text-white shadow-xs'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              تحتاج دعماً 🔥
            </button>
          </div>
        </div>

        {/* Rankings Grid */}
        <div className="space-y-3">
          {displayedRankings.map((sub, idx) => {
            const theme = getSubjectTheme(sub.subject);
            return (
              <div
                key={sub.subject}
                className={`rounded-2xl border-2 p-4 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  sub.status === 'strong'
                    ? 'bg-[#F0FDF4]/60 border-[#86EFAC] hover:border-[#22C55E]'
                    : sub.status === 'needs_focus'
                      ? 'bg-[#FFFBEB]/60 border-[#FDE68A] hover:border-[#F59E0B]'
                      : 'bg-white border-[#E5DFD3] hover:border-[#94A3B8]'
                }`}
              >
                {/* Subject identity & rank badge */}
                <div className="flex items-center gap-3.5 min-w-[220px]">
                  <div
                    className={`w-9 h-9 rounded-xl font-black text-sm tabular-nums flex items-center justify-center shrink-0 ${
                      idx === 0
                        ? 'bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]'
                        : idx === 1
                          ? 'bg-[#EFF6FF] text-[#1E40AF] border border-[#93C5FD]'
                          : 'bg-[#FAF8F5] text-[#52605B] border border-[#E5DFD3]'
                    }`}
                  >
                    #{idx + 1}
                  </div>

                  <span className="text-2xl" aria-hidden="true">
                    {theme.icon}
                  </span>

                  <div>
                    <h3 className="font-serif text-base font-bold text-[#1A2421]">
                      {sub.subject}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[#52605B]">
                      <span>{sub.statusBadge}</span>
                      <span className="font-semibold">{sub.statusLabel}</span>
                    </div>
                  </div>
                </div>

                {/* Progress & GPA */}
                <div className="flex-1 max-w-md space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#52605B] font-semibold">
                      إنجاز الدروس: {sub.completedLessonsCount} / {sub.totalLessonsCount}
                    </span>
                    <strong className="text-xs font-black text-[#1A2421] tabular-nums">
                      معدل المادة: {sub.scoreOutOf10.toFixed(1)} / 10
                    </strong>
                  </div>

                  <div className="w-full h-2.5 bg-[#FAF8F5] border border-[#E5DFD3] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        sub.status === 'strong'
                          ? 'bg-[#059669]'
                          : sub.status === 'needs_focus'
                            ? 'bg-[#D97706]'
                            : 'bg-[#1D4ED8]'
                      }`}
                      style={{ width: `${sub.progressPercent}%` }}
                    />
                  </div>

                  <p className="text-[11px] text-[#52605B] line-clamp-1">
                    {sub.advice}
                  </p>
                </div>

                {/* Action button */}
                <div className="shrink-0 self-end md:self-center">
                  <button
                    type="button"
                    onClick={() => onLaunchExamSimulator(sub.subject, 'الفصل الأول')}
                    className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] hover:text-[#1E40AF] border border-[#93C5FD] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                  >
                    <span>اجتز اختبار المادة 📝</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Certificate & Honors Portfolio Banner */}
      <div className="bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7]/60 border-2 border-[#D97706]/70 rounded-3xl p-6 sm:p-8 space-y-4 shadow-sm text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FEF3C7] border border-[#F59E0B] flex items-center justify-center text-3xl shadow-xs">
          🎓
        </div>
        <div className="space-y-1">
          <h2 className="font-serif text-xl sm:text-2xl font-black text-[#92400E]">
            سجل الشهادات الرقمية والأوسمة الشرفية
          </h2>
          <p className="text-xs sm:text-sm text-[#78350F] max-w-lg mx-auto">
            كل إنجاز يحققه التلميذ يُوثق بشهادة رقمية رسمية باسمه. يمكنكم معاينتها، طباعتها لتعليقها في غرفته، أو مشاركتها مع الأهل.
          </p>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenCertificate}
            className="min-h-[46px] px-6 py-2.5 bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-black rounded-xl shadow-xs inline-flex items-center gap-2 transition-transform hover:scale-[1.02] cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>معاينة شهادة التفوق الحالية 📜</span>
          </button>
        </div>
      </div>
    </div>
  );
};
