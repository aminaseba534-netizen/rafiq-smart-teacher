import React, { useEffect, useState } from 'react';
import { BookOpen, Copy, Check, Download, Loader2, Lock, Unlock, ArrowRight } from 'lucide-react';
import {
  PREPARATORY_ACTIVITIES,
  SCHOOL_GRADES,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';

export interface DailyLogResult {
  domain: string;
  learningUnit: string;
  targetCompetency: string;
  dailyLogSummary: string;
  pedagogicalNotes: string;
  subject: string;
  level: string;
  title: string;
  date: string;
  timeSlot: string;
  teacherName?: string;
  schoolName?: string;
}

interface DailyLogViewProps {
  selectedGrade: GradeDefinition;
  teacherName?: string;
  schoolName?: string;
  isGradeUnlocked: boolean;
  trialAvailable: boolean;
  onChangeGrade: () => void;
  onSelectGrade?: (grade: GradeDefinition) => void;
  onBuyGrade: () => void;
  onGenerate: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    date: string;
    timeSlot: string;
    completedNotes: string;
  }) => Promise<DailyLogResult | null>;
  isSubmitting: boolean;
  latestLog: DailyLogResult | null;
}

export const DailyLogView: React.FC<DailyLogViewProps> = ({
  selectedGrade,
  teacherName,
  schoolName,
  isGradeUnlocked,
  trialAvailable,
  onChangeGrade,
  onSelectGrade,
  onBuyGrade,
  onGenerate,
  isSubmitting,
  latestLog,
}) => {
  const isPrep = selectedGrade.id === 'prep';
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);

  const [subject, setSubject] = useState(availableSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('08:00 - 09:00');
  const [completedNotes, setCompletedNotes] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const validList = getSubjectsForGrade(selectedGrade.id);
    if (!validList.includes(subject) && subject !== '__custom__') {
      setSubject(validList[0]);
    }
  }, [selectedGrade.id, subject]);

  const canUseSelectedGrade = isGradeUnlocked || trialAvailable;
  const effectiveSubject =
    subject === '__custom__' ? customSubject.trim() : subject.trim() || availableSubjects[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!effectiveSubject || !title.trim() || isSubmitting) return;
    await onGenerate({
      gradeId: selectedGrade.id,
      subject: effectiveSubject,
      level: selectedGrade.label,
      title,
      date,
      timeSlot,
      completedNotes,
    });
  };

  const handleCopy = async () => {
    if (!latestLog) return;
    const resolvedTeacher = latestLog.teacherName || teacherName || '';
    const resolvedSchool = latestLog.schoolName || schoolName || '';
    const text = [
      resolvedTeacher ? `الأستاذ(ة): ${resolvedTeacher}${resolvedSchool ? ` — ${resolvedSchool}` : ''}` : '',
      `التاريخ: ${latestLog.date} | التوقيت: ${latestLog.timeSlot}`,
      `المادة / النشاط: ${latestLog.subject} | المستوى: ${latestLog.level}`,
      `الميدان: ${latestLog.domain} | الوحدة: ${latestLog.learningUnit}`,
      `الموضوع: ${latestLog.title}`,
      `مؤشر الكفاءة: ${latestLog.targetCompetency}`,
      `سير الإنجاز: ${latestLog.dailyLogSummary}`,
      `الملاحظات البيداغوجية: ${latestLog.pedagogicalNotes}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePrintPdf = () => {
    if (!latestLog) return;
    const previousTitle = document.title;
    const safeTitle = `الكراس-اليومي-${latestLog.title}`.replace(/[\\/:*?"<>|]/g, '-').trim();
    document.title = safeTitle || 'الكراس-اليومي';
    window.print();
    setTimeout(() => {
      document.title = previousTitle;
    }, 500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Form Column */}
      <form
        onSubmit={handleSubmit}
        className="no-print lg:col-span-5 bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
          <h2 className="font-serif text-xl font-bold text-[#065F46]">
            مولد ملخص الكراس اليومي
          </h2>
          <p className="text-xs text-[#52605B]">
            تدوين سريع ومنظم جاهز للنقل المباشر في الكراس اليومي الرسمي.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isGradeUnlocked ? (
                <Unlock className="w-4 h-4 text-[#065F46] shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
              )}
              <div className="min-w-0">
                <span className="block text-[11px] text-[#52605B]">المستوى المختار</span>
                <span className="text-sm font-bold text-[#1A2421] truncate block">
                  {selectedGrade.label}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onChangeGrade}
              className="min-h-[36px] px-3 py-1 bg-white hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-lg inline-flex items-center gap-1 shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>تغيير المستوى</span>
            </button>
          </div>

          {onSelectGrade && (
            <select
              aria-label="تبديل السنة الدراسية"
              value={selectedGrade.id}
              onChange={(e) => {
                const nextGrade = getGradeById(e.target.value);
                if (nextGrade) onSelectGrade(nextGrade);
              }}
              className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold text-[#1A2421] focus:outline-none focus:border-[#065F46]"
            >
              {SCHOOL_GRADES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
            {isPrep ? 'النشاط التربوي (منهاج التحضيري)' : 'المادة الدراسية'}
          </label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
          >
            {(isPrep ? PREPARATORY_ACTIVITIES : availableSubjects).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            {!isPrep && <option value="__custom__">مادة أخرى (إدخال يدوي)...</option>}
          </select>

          {!isPrep && subject === '__custom__' && (
            <input
              type="text"
              required
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              placeholder="اكتب اسم المادة..."
              className="mt-2 w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
            {isPrep ? 'عنوان النشاط / الحصة' : 'موضوع الحصة / الدرس'}
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            placeholder={
              isPrep
                ? 'مثال: التعرف على حرف الباء أو الأشكال الهندسية...'
                : 'مثال: الجملة الواقعة مفعولاً به'
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              التاريخ
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:border-[#065F46]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              التوقيت
            </label>
            <input
              type="text"
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:border-[#065F46]"
              placeholder="08:00 - 09:00"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
            ملاحظات سير الحصة (اختياري)
          </label>
          <textarea
            rows={3}
            value={completedNotes}
            onChange={(e) => setCompletedNotes(e.target.value)}
            className="w-full px-3 py-2.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            placeholder="أبرز الأنشطة المنجزة، التلاميذ المتعثرون، أو التوصيات..."
          />
        </div>

        {!canUseSelectedGrade ? (
          <button
            type="button"
            onClick={onBuyGrade}
            className="w-full min-h-[48px] px-5 py-3 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>مقفل - يتطلب كود خاص بهذا المستوى ({selectedGrade.shortLabel})</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={isSubmitting || !title.trim()}
            className="w-full min-h-[48px] px-5 py-3 bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري صياغة الكراس اليومي...</span>
              </>
            ) : (
              <>
                <BookOpen className="w-4 h-4" />
                <span>توليد ملخص الكراس اليومي</span>
              </>
            )}
          </button>
        )}
      </form>

      {/* Output Column */}
      <div className="lg:col-span-7 print:col-span-12">
        {latestLog ? (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center gap-2.5 bg-white border border-[#E5DFD3] rounded-2xl p-3.5">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[44px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-2"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'تم النسخ للحافظة' : 'نسخ التدوينة'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="min-h-[44px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-[#065F46]" />
                <span>تحميل PDF / طباعة A4</span>
              </button>
            </div>

            <div
              dir="rtl"
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-7 space-y-5 print-only-area"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#D6CFC0]">
                <div className="space-y-1">
                  <p className="text-xs text-[#52605B]">بطاقة الكراس اليومي للأستاذ</p>
                  <h3 className="font-serif text-xl font-bold text-[#065F46]">
                    {latestLog.title}
                  </h3>
                  {(latestLog.teacherName || teacherName || latestLog.schoolName || schoolName) && (
                    <p className="text-xs font-semibold text-[#1A2421]">
                      الأستاذ(ة): {latestLog.teacherName || teacherName || 'الأستاذ(ة)'}
                      {(latestLog.schoolName || schoolName) ? ` — ${latestLog.schoolName || schoolName}` : ''}
                    </p>
                  )}
                </div>
                <div className="text-left font-mono tabular-nums text-xs text-[#52605B] shrink-0">
                  <div>{latestLog.date}</div>
                  <div>{latestLog.timeSlot}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 border border-[#D6CFC0] rounded-xl overflow-hidden text-xs sm:text-sm">
                <div className="p-3 border-b border-l border-[#E5DFD3]">
                  <span className="block text-[11px] text-[#52605B]">المادة والمستوى</span>
                  <span className="font-semibold">
                    {latestLog.subject} · {latestLog.level}
                  </span>
                </div>
                <div className="p-3 border-b border-[#E5DFD3]">
                  <span className="block text-[11px] text-[#52605B]">الميدان والوحدة</span>
                  <span dir="auto" className="font-semibold">
                    {latestLog.domain} / {latestLog.learningUnit}
                  </span>
                </div>
                <div className="col-span-2 p-3 bg-[#FAF8F5]">
                  <span className="block text-[11px] text-[#065F46] font-semibold mb-1">
                    مؤشر الكفاءة المستهدف
                  </span>
                  <p dir="auto" className="leading-relaxed">
                    {latestLog.targetCompetency}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3]">
                  <h4 className="text-xs font-bold text-[#065F46] mb-1.5">
                    ملخص الحصة المنجز (للكراس اليومي)
                  </h4>
                  <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">
                    {latestLog.dailyLogSummary}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white border border-[#E5DFD3]">
                  <h4 className="text-xs font-bold text-[#52605B] mb-1.5">
                    الملاحظات البيداغوجية والتقويم
                  </h4>
                  <p className="text-sm leading-relaxed whitespace-pre-line">
                    {latestLog.pedagogicalNotes}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : isSubmitting ? (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-[#ECFDF5] border border-[#065F46]/25 text-[#065F46] flex items-center justify-center mx-auto">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h3 className="font-serif text-lg font-bold text-[#065F46]">
              جاري صياغة الكراس اليومي لـ {selectedGrade.label}...
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              يتم الآن تجهيز ملخص الحصة لمادة {subject}. يرجى الانتظار بضع ثوانٍ.
            </p>
          </div>
        ) : (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] text-[#065F46] flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="font-serif text-lg font-bold text-[#1A2421]">
              دفتر الكراس اليومي الجاهز
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              أدخل بيانات الحصة على اليمين لتوليد صياغة تربوية مختصرة ومنضبطة يمكنك نسخها أو طباعتها مباشرة في كراسك اليومي.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
