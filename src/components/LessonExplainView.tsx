import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Check,
  ClipboardList,
  Copy,
  Download,
  HelpCircle,
  Lightbulb,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  PREPARATORY_ACTIVITIES,
  SCHOOL_GRADES,
  detectForeignLanguage,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';
import type { GeneratedLessonGuide, LessonGuideMode } from '../types';

interface LessonExplainViewProps {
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
    mode: LessonGuideMode;
    notes: string;
  }) => Promise<GeneratedLessonGuide | null>;
  isSubmitting: boolean;
  latestGuide: GeneratedLessonGuide | null;
  savedGuides: GeneratedLessonGuide[];
  onSelectSavedGuide: (guide: GeneratedLessonGuide) => void;
  onDeleteSavedGuide: (guideId: string) => void;
}

function buildCopyPlainText(
  guide: GeneratedLessonGuide,
  fallbackTeacher?: string,
  fallbackSchool?: string
): string {
  const resolvedTeacher = guide.teacherName || fallbackTeacher || '';
  const resolvedSchool = guide.schoolName || fallbackSchool || '';

  const headerLines = [
    guide.mode === 'detailed_explain'
      ? 'شرح الدرس بالتفصيل (للأستاذ)'
      : 'تلخيص الدرس (خلاصة السبورة والكراس)',
    `العنوان: ${guide.title}`,
    `المادة / النشاط: ${guide.subject} | المستوى: ${guide.level}`,
    resolvedTeacher
      ? `الأستاذ(ة): ${resolvedTeacher}${resolvedSchool ? ` — ${resolvedSchool}` : ''}`
      : '',
  ].filter(Boolean);

  if (guide.mode === 'detailed_explain') {
    const sections: string[] = [...headerLines, ''];
    if (guide.overview) {
      sections.push('1. تمهيد وفكرة الدرس:', guide.overview, '');
    }
    if (guide.concepts && guide.concepts.length > 0) {
      sections.push('2. شرح المفاهيم والأمثلة التطبيقية:');
      guide.concepts.forEach((c, idx) => {
        sections.push(
          `${idx + 1}) ${c.title}`,
          `الشرح: ${c.explanation}`,
          `مثال تطبيقي: ${c.example}`,
          ''
        );
      });
    }
    if (guide.teachingSteps && guide.teachingSteps.length > 0) {
      sections.push('3. طريقة تقديم الدرس خطوة بخطوة:');
      guide.teachingSteps.forEach((s, idx) => {
        sections.push(`${idx + 1}. ${s.stepTitle}: ${s.howToPresent}`);
      });
      sections.push('');
    }
    if (guide.studentQuestions && guide.studentQuestions.length > 0) {
      sections.push('4. أسئلة التلاميذ المتوقعة وإجاباتها:');
      guide.studentQuestions.forEach((qa, idx) => {
        sections.push(`س${idx + 1}: ${qa.question}`, `ج: ${qa.answer}`, '');
      });
    }
    return sections.join('\n').trim();
  }

  // board_summary
  const sections: string[] = [...headerLines, ''];
  if (guide.titleHeader) {
    sections.push(`عنوان السبورة: ${guide.titleHeader}`, '');
  }
  if (guide.keyPoints && guide.keyPoints.length > 0) {
    sections.push('النقاط الأساسية (للنقل في الكراس):');
    guide.keyPoints.forEach((pt) => {
      sections.push(`• ${pt}`);
    });
    sections.push('');
  }
  if (guide.summaryTables && guide.summaryTables.length > 0) {
    guide.summaryTables.forEach((tbl) => {
      sections.push(`[${tbl.tableTitle}]`);
      if (tbl.headers.length > 0) {
        sections.push(tbl.headers.join(' | '));
      }
      tbl.rows.forEach((row) => {
        sections.push(row.join(' | '));
      });
      sections.push('');
    });
  }
  if (guide.conclusionRule) {
    sections.push(`الخلاصة / القاعدة الذهبية: ${guide.conclusionRule}`);
  }
  return sections.join('\n').trim();
}

export const LessonExplainView: React.FC<LessonExplainViewProps> = ({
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
  latestGuide,
  savedGuides,
  onSelectSavedGuide,
  onDeleteSavedGuide,
}) => {
  const isPrep = selectedGrade.id === 'prep';
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);

  const [subject, setSubject] = useState(availableSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [pendingMode, setPendingMode] = useState<LessonGuideMode | null>(null);
  const [validationError, setValidationError] = useState('');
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

  const triggerGeneration = async (mode: LessonGuideMode) => {
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!effectiveSubject) {
      setValidationError('يرجى اختيار المادة الدراسية أو كتابتها أولاً.');
      return;
    }
    if (!title.trim()) {
      setValidationError('يرجى كتابة عنوان الدرس أولاً قبل اختيار الشرح أو التلخيص.');
      return;
    }
    if (isSubmitting) return;

    setValidationError('');
    setPendingMode(mode);
    try {
      await onGenerate({
        gradeId: selectedGrade.id,
        subject: effectiveSubject,
        level: selectedGrade.label,
        title: title.trim(),
        mode,
        notes: notes.trim(),
      });
    } finally {
      setPendingMode(null);
    }
  };

  const handleCopyText = async () => {
    if (!latestGuide) return;
    const text = buildCopyPlainText(latestGuide, teacherName, schoolName);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback copy method if clipboard API is restricted
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.className = 'fixed opacity-0 pointer-events-none';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      } catch {
        // Ignore clipboard failure
      }
    }
  };

  const handlePrintPdf = () => {
    if (!latestGuide) return;
    const previousTitle = document.title;
    const prefix =
      latestGuide.mode === 'detailed_explain' ? 'شرح-الدرس' : 'خلاصة-السبورة';
    const safeTitle = `${prefix}-${latestGuide.title}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    document.title = safeTitle || prefix;
    window.print();
    setTimeout(() => {
      document.title = previousTitle;
    }, 500);
  };

  const resolvedTeacher = latestGuide?.teacherName || teacherName || 'الأستاذ(ة)';
  const resolvedSchool = latestGuide?.schoolName || schoolName || 'المؤسسة التربوية';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Form & Controls Column */}
      <div className="no-print lg:col-span-5 space-y-4">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
            <h2 className="font-serif text-xl font-bold text-[#065F46]">
              شرح الدرس الكامل والتلخيص
            </h2>
            <p className="text-xs text-[#52605B]">
              اكتب عنوان الدرس واختر إما الشرح المفصل لمساعدتك في التقديم، أو خلاصة السبورة والكراس الجاهزة للنقل.
            </p>
          </div>

          {/* Active Grade Indicator & Quick Switcher */}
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
              {isPrep ? 'النشاط المعتمد (منهاج التحضيري)' : 'المادة الدراسية'}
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
              عنوان الدرس
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (validationError) setValidationError('');
              }}
              placeholder={
                isPrep
                  ? 'مثال: حرف الميم، الأعداد من 1 إلى 5، فصل الربيع...'
                  : 'مثال: كان وأخواتها، الكسور العشرية، التنفس عند الإنسان...'
              }
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              محاور أو توجيهات إضافية (اختياري)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: تبسيط المفاهيم لتلاميذ يعانون من صعوبات، أو إدراج جدول مقارنة..."
              className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            />
          </div>

          {validationError && (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#DC2626]/30 rounded-xl px-3 py-2">
              {validationError}
            </p>
          )}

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
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => triggerGeneration('detailed_explain')}
                className="w-full min-h-[50px] px-4 py-3 bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 text-center"
              >
                {isSubmitting && pendingMode === 'detailed_explain' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>جاري إعداد الشرح المفصل للدرس...</span>
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-4 h-4 shrink-0" />
                    <span>شرح الدرس بالتفصيل (للأستاذ الجديد)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => triggerGeneration('board_summary')}
                className="w-full min-h-[50px] px-4 py-3 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 text-center"
              >
                {isSubmitting && pendingMode === 'board_summary' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>جاري تلخيص خلاصة السبورة والكراس...</span>
                  </>
                ) : (
                  <>
                    <ClipboardList className="w-4 h-4 shrink-0" />
                    <span>تلخيص الدرس (خلاصة السبورة والكراس)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Saved Lesson Guides History */}
        {savedGuides.length > 0 && (
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-2.5">
            <h3 className="text-xs font-bold text-[#52605B]">
              الشروحات والتلخيصات المحفوظة ({savedGuides.length})
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pl-1">
              {savedGuides.map((g) => (
                <div
                  key={g.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                    latestGuide?.id === g.id
                      ? 'bg-[#ECFDF5] border-[#065F46]/40'
                      : 'bg-[#FAF8F5] border-[#E5DFD3]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSavedGuide(g)}
                    className="min-w-0 flex-1 text-right"
                  >
                    <p className="text-xs font-bold text-[#1A2421] truncate">{g.title}</p>
                    <p className="text-[11px] text-[#52605B] truncate">
                      {g.mode === 'detailed_explain' ? 'شرح مفصل' : 'خلاصة السبورة'} ·{' '}
                      {g.subject} · {g.level}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedGuide(g.id)}
                    title="حذف"
                    aria-label="حذف"
                    className="p-1.5 text-[#52605B] hover:text-[#DC2626] rounded-lg shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Preview & Printable Sheet Column */}
      <div className="lg:col-span-7 print:col-span-12">
        {latestGuide ? (
          <div className="space-y-4">
            <div
              dir="rtl"
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-7 space-y-5 print-only-area"
            >
              {/* Document Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b-2 border-[#065F46]">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#065F46]">
                    {latestGuide.mode === 'detailed_explain' ? (
                      <>
                        <Lightbulb className="w-3.5 h-3.5" />
                        <span>شرح الدرس بالتفصيل (دليل الأستاذ)</span>
                      </>
                    ) : (
                      <>
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>تلخيص الدرس (خلاصة السبورة والكراس)</span>
                      </>
                    )}
                  </span>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1A2421]">
                    {latestGuide.title}
                  </h3>
                  <p className="text-xs text-[#52605B]">
                    {latestGuide.subject} · {latestGuide.level}
                  </p>
                </div>

                <div className="text-right sm:text-left text-xs text-[#52605B] space-y-0.5">
                  <p className="font-semibold text-[#1A2421]">الأستاذ(ة): {resolvedTeacher}</p>
                  <p>{resolvedSchool}</p>
                </div>
              </div>

              {latestGuide.mode === 'detailed_explain' ? (
                <div className="space-y-5">
                  {/* 1. Overview */}
                  {latestGuide.overview && (
                    <section className="p-4 rounded-xl bg-[#ECFDF5]/60 border border-[#065F46]/20 print-avoid-break">
                      <h4 className="font-serif text-base font-bold text-[#065F46] mb-1.5">
                        أولاً: تمهيد وفكرة الدرس الأساسية
                      </h4>
                      <p
                        dir="auto"
                        className="text-sm text-[#1A2421] leading-relaxed whitespace-pre-line"
                      >
                        {latestGuide.overview}
                      </p>
                    </section>
                  )}

                  {/* 2. Concepts & Examples */}
                  {latestGuide.concepts && latestGuide.concepts.length > 0 && (
                    <section className="space-y-3">
                      <h4 className="font-serif text-base font-bold text-[#065F46]">
                        ثانياً: شرح مفاهيم الدرس مع أمثلة تطبيقية
                      </h4>
                      <div className="space-y-3">
                        {latestGuide.concepts.map((concept, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] space-y-2 print-avoid-break"
                          >
                            <h5 className="text-sm font-bold text-[#1A2421] flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-[#065F46] text-white text-xs font-mono tabular-nums inline-flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span dir="auto">{concept.title}</span>
                            </h5>
                            <p
                              dir="auto"
                              className="text-sm text-[#1A2421] leading-relaxed whitespace-pre-line"
                            >
                              {concept.explanation}
                            </p>
                            <div className="p-3 rounded-lg bg-white border border-[#D6CFC0] text-xs sm:text-sm">
                              <span className="font-bold text-[#065F46]">مثال تطبيقي: </span>
                              <span dir="auto" className="text-[#1A2421] whitespace-pre-line block mt-1">
                                {concept.example}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 3. Step-by-step teaching method */}
                  {latestGuide.teachingSteps && latestGuide.teachingSteps.length > 0 && (
                    <section className="space-y-3">
                      <h4 className="font-serif text-base font-bold text-[#065F46]">
                        ثالثاً: طريقة تقديم الدرس للتلاميذ خطوة بخطوة
                      </h4>
                      <div className="space-y-2.5">
                        {latestGuide.teachingSteps.map((step, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-white border border-[#D6CFC0] flex items-start gap-3 print-avoid-break"
                          >
                            <span className="w-6 h-6 rounded-lg bg-[#FAF8F5] border border-[#065F46]/30 text-[#065F46] text-xs font-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <div className="space-y-1 min-w-0 flex-1">
                              <h5 dir="auto" className="text-sm font-bold text-[#1A2421]">
                                {step.stepTitle}
                              </h5>
                              <p
                                dir="auto"
                                className="text-sm text-[#374151] leading-relaxed whitespace-pre-line"
                              >
                                {step.howToPresent}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 4. Anticipated Student Questions & Answers */}
                  {latestGuide.studentQuestions && latestGuide.studentQuestions.length > 0 && (
                    <section className="space-y-3">
                      <h4 className="font-serif text-base font-bold text-[#B45309] flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 shrink-0" />
                        <span>رابعاً: أسئلة قد يطرحها التلاميذ وإجاباتها النموذجية</span>
                      </h4>
                      <div className="space-y-2.5">
                        {latestGuide.studentQuestions.map((qa, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-[#FEF3C7]/35 border border-[#F59E0B]/30 space-y-1.5 print-avoid-break"
                          >
                            <p dir="auto" className="text-sm font-bold text-[#92400E]">
                              س{idx + 1}: {qa.question}
                            </p>
                            <p
                              dir="auto"
                              className="text-sm text-[#1A2421] leading-relaxed whitespace-pre-line"
                            >
                              <span className="font-semibold text-[#065F46]">الإجابة: </span>
                              {qa.answer}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <div
                  dir={detectForeignLanguage(latestGuide.subject) ? 'ltr' : 'rtl'}
                  className="space-y-5"
                >
                  {/* Board Title Header */}
                  {latestGuide.titleHeader && (
                    <div className="p-3.5 rounded-xl bg-[#1E293B] text-white text-center print:bg-[#FAF8F5] print:text-[#1A2421] print:border print:border-[#1A2421] print-avoid-break">
                      <span dir="rtl" className="block text-[11px] opacity-80 mb-0.5">
                        العنوان كما يُكتب على السبورة
                      </span>
                      <p dir="auto" className="font-serif text-lg font-bold">
                        {latestGuide.titleHeader}
                      </p>
                    </div>
                  )}

                  {/* Concise Bullet Points */}
                  {latestGuide.keyPoints && latestGuide.keyPoints.length > 0 && (
                    <section className="p-4 rounded-xl bg-[#FAF8F5] border border-[#D6CFC0] space-y-2.5 print-avoid-break">
                      <h4 dir="rtl" className="font-serif text-base font-bold text-[#065F46]">
                        خلاصة الدرس في نقاط مركزة (للنقل في الكراس)
                      </h4>
                      <ul className="space-y-2 text-sm text-[#1A2421] leading-relaxed">
                        {latestGuide.keyPoints.map((point, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-5 h-5 rounded-md bg-[#065F46] text-white text-[11px] font-mono tabular-nums inline-flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span dir="auto" className="whitespace-pre-line flex-1">
                              {point}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Simplified Chalkboard / Notebook Tables */}
                  {latestGuide.summaryTables && latestGuide.summaryTables.length > 0 && (
                    <section className="space-y-4">
                      {latestGuide.summaryTables.map((tbl, tIdx) => {
                        const isForeignTable = Boolean(detectForeignLanguage(latestGuide.subject));
                        return (
                          <div key={tIdx} className="space-y-2 print-avoid-break">
                            <h4 dir="auto" className="font-serif text-base font-bold text-[#065F46]">
                              {tbl.tableTitle}
                            </h4>
                            <div className="print-table-wrapper border border-[#D6CFC0] rounded-xl overflow-hidden">
                              <table
                                dir={isForeignTable ? 'ltr' : 'rtl'}
                                className={`print-table w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse text-xs sm:text-sm ${
                                  isForeignTable ? 'text-left' : 'text-right'
                                }`}
                              >
                                <thead>
                                  <tr className="bg-[#065F46] text-white print:bg-[#ECFDF5] print:text-[#065F46]">
                                    {tbl.headers.map((h, hIdx) => (
                                      <th
                                        key={hIdx}
                                        dir="auto"
                                        className="p-2 sm:p-2.5 font-bold border-b border-l last:border-l-0 border-[#047857] print:border-[#D6CFC0] break-words [overflow-wrap:anywhere]"
                                      >
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {tbl.rows.map((row, rIdx) => (
                                    <tr
                                      key={rIdx}
                                      className={rIdx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F5]'}
                                    >
                                      {row.map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          dir="auto"
                                          className="p-2 sm:p-2.5 border-b border-l last:border-l-0 border-[#E5DFD3] align-top leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]"
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  )}

                  {/* Conclusion / Core Rule Box */}
                  {latestGuide.conclusionRule && (
                    <section className="p-4 rounded-xl bg-[#ECFDF5] border-2 border-[#065F46]/40 print-avoid-break">
                      <h4 dir="rtl" className="text-xs font-bold text-[#065F46] mb-1">
                        القاعدة الأساسية / خلاصة للحفظ
                      </h4>
                      <p
                        dir="auto"
                        className="text-sm font-semibold text-[#1A2421] leading-relaxed whitespace-pre-line"
                      >
                        {latestGuide.conclusionRule}
                      </p>
                    </section>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Copy & Print PDF Action Buttons (Requested directly below Explanation/Summary) */}
            <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="flex-1 sm:flex-none min-h-[46px] px-5 py-2.5 bg-[#065F46] hover:bg-[#047857] text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'تم نسخ النص' : 'نسخ النص'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="flex-1 sm:flex-none min-h-[46px] px-5 py-2.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4 text-[#065F46]" />
                  <span>تحميل PDF</span>
                </button>
              </div>
              <span className="text-[11px] text-[#52605B] hidden sm:inline">
                جاهز للطباعة A4 أو القراءة من الهاتف في القسم
              </span>
            </div>
          </div>
        ) : isSubmitting ? (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-12 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#065F46]/25 text-[#065F46] flex items-center justify-center mx-auto">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div className="space-y-2">
              <h3 className="font-serif text-xl font-bold text-[#065F46]">
                جاري إعداد الشرح والتلخيص لـ {selectedGrade.label}...
              </h3>
              <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                يتم الآن صياغة المحتوى لمادة {subject}. يرجى الانتظار بضع ثوانٍ.
              </p>
            </div>
          </div>
        ) : (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-12 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FAF8F5] border border-[#E5DFD3] text-[#065F46] flex items-center justify-center mx-auto">
              <BookOpenText className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h3 className="font-serif text-xl font-bold text-[#1A2421]">
                شرح الدرس الكامل والتلخيص ({selectedGrade.shortLabel})
              </h3>
              <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                اكتب عنوان الدرس واضغط على «شرح الدرس بالتفصيل (للأستاذ الجديد)» لفهم الدرس وخطوات تقديمه وأسئلة التلاميذ، أو «تلخيص الدرس (خلاصة السبورة والكراس)» للحصول على ملخص منظم جاهز للنسخ والطباعة.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#065F46]">
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#065F46]/20">
                <Sparkles className="w-3.5 h-3.5" />
                <span>أمثلة تطبيقية وخطوات تقديم</span>
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3]">
                <ClipboardList className="w-3.5 h-3.5" />
                <span>نقاط وجداول جاهزة للسبورة والكراس</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
