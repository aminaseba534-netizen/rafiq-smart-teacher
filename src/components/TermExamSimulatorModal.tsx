import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Play,
  Printer,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CanonicalTermName,
  OfficialLessonText,
  TermExamQuestion,
  TermExamSubmissionResult,
} from '../types';
import type { GradeId } from '../constants/grades';
import {
  buildTermExamQuestions,
  saveTermExamResult,
  TERM_METADATA,
} from '../utils/termExamSimulator';
import { playStudentGameAudio } from '../utils/studentQuestProgress';
import { getSubjectTheme } from '../utils/subjectTheme';

interface TermExamSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  subject: string;
  term: CanonicalTermName | string;
  levelCode: string;
  gradeId: GradeId;
  lessonsInTerm: OfficialLessonText[];
  studentName?: string;
  onExamCompleted?: (result: TermExamSubmissionResult) => void;
}

const EXAM_DURATION_SECONDS = 15 * 60; // 15 minutes = 900 seconds

export const TermExamSimulatorModal: React.FC<TermExamSimulatorModalProps> = ({
  isOpen,
  onClose,
  subject,
  term,
  levelCode,
  gradeId,
  lessonsInTerm,
  studentName,
  onExamCompleted,
}) => {
  const [examState, setExamState] = useState<'intro' | 'active' | 'review'>('intro');
  const [questions, setQuestions] = useState<TermExamQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [secondsRemaining, setSecondsRemaining] = useState(EXAM_DURATION_SECONDS);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<TermExamSubmissionResult | null>(null);
  const [confirmEarlySubmit, setConfirmEarlySubmit] = useState(false);

  const timerRef = useRef<number | null>(null);
  const theme = useMemo(() => getSubjectTheme(subject), [subject]);
  const termMeta = useMemo(() => {
    const key = (term as CanonicalTermName) in TERM_METADATA
      ? (term as CanonicalTermName)
      : 'الفصل الأول';
    return TERM_METADATA[key];
  }, [term]);

  // Initialize or reset exam
  useEffect(() => {
    if (!isOpen) {
      if (timerRef.current) clearInterval(timerRef.current);
      setExamState('intro');
      setQuestions([]);
      setCurrentIndex(0);
      setUserAnswers({});
      setSecondsRemaining(EXAM_DURATION_SECONDS);
      setSubmissionResult(null);
      setConfirmEarlySubmit(false);
      return;
    }

    const generated = buildTermExamQuestions(
      lessonsInTerm,
      subject,
      term as CanonicalTermName,
      levelCode
    );
    setQuestions(generated);
    setExamState('intro');
    setUserAnswers({});
    setSecondsRemaining(EXAM_DURATION_SECONDS);
  }, [isOpen, subject, term, levelCode, lessonsInTerm]);

  // Countdown timer in 'active' mode
  useEffect(() => {
    if (examState !== 'active') {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = window.setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          handleFinalSubmit();
          return 0;
        }
        if (prev === 60) {
          playStudentGameAudio('wrong');
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [examState, questions, userAnswers]);

  if (!isOpen) return null;

  const displayName = studentName?.trim() || 'التلميذ(ة) البطل(ة)';
  const answeredCount = Object.keys(userAnswers).length;
  const totalQuestions = questions.length;
  const currentQ = questions[currentIndex];

  const formatTimer = (totalSeconds: number) => {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleStartExam = () => {
    playStudentGameAudio('click');
    setSecondsRemaining(EXAM_DURATION_SECONDS);
    setCurrentIndex(0);
    setUserAnswers({});
    setExamState('active');
  };

  const handleSelectOption = (opt: string) => {
    if (!currentQ) return;
    playStudentGameAudio('click');
    setUserAnswers((prev) => ({
      ...prev,
      [currentQ.id]: opt,
    }));
  };

  const handleFinalSubmit = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsSubmitting(true);

    let score = 0;
    const questionResults = questions.map((q) => {
      const studentAns = userAnswers[q.id] || 'لم تجب على هذا السؤال';
      const isCorrect = studentAns.trim() === q.correctAnswer.trim();
      const pointsEarned = isCorrect ? q.points : 0;
      score += pointsEarned;
      return {
        question: q,
        studentAnswer: studentAns,
        isCorrect,
        pointsEarned,
        correction: q.stepByStepCorrection,
      };
    });

    // Round score to 1 decimal place
    score = Math.round(score * 10) / 10;
    const timeSpent = EXAM_DURATION_SECONDS - secondsRemaining;
    const percentage = Math.round((score / 10) * 100);
    const passed = score >= 5.0;

    const result: TermExamSubmissionResult = {
      id: `exam_sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      level: levelCode,
      gradeId,
      subject,
      term,
      score,
      totalScore: 10,
      percentage,
      passed,
      timeSpentSeconds: timeSpent,
      answers: userAnswers,
      questionResults,
      submittedAt: new Date().toISOString(),
    };

    saveTermExamResult(result);
    setSubmissionResult(result);
    setExamState('review');
    setIsSubmitting(false);
    setConfirmEarlySubmit(false);

    if (score >= 7.0) {
      playStudentGameAudio('fanfare');
    } else {
      playStudentGameAudio('wrong');
    }

    if (onExamCompleted) {
      onExamCompleted(result);
    }
  };

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = `تقرير-اختبار-${subject}-${term}-${displayName}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="term-exam-title"
      className="fixed inset-0 z-50 bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border-2 border-[#1D4ED8]/30 rounded-3xl max-w-3xl w-full p-4 sm:p-7 space-y-5 shadow-2xl relative my-auto">
        {/* Header Strip */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl" aria-hidden="true">
              {theme.icon}
            </span>
            <div className="min-w-0">
              <h2
                id="term-exam-title"
                className="font-serif text-lg sm:text-xl font-black text-[#1A2421] truncate"
              >
                اختبار {subject} التجريبي — {term}
              </h2>
              <p className="text-xs text-[#52605B] truncate">
                {levelCode} · منهاج الجيل الثاني المعتمد · سلم التنقيط الرسمي (10/10)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="no-print w-9 h-9 rounded-full bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#52605B] hover:text-[#1A2421] flex items-center justify-center transition-colors shrink-0"
            aria-label="إغلاق الاختبار"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ================================================================= */}
        {/* VIEW 1: INTRO BRIEFING                                           */}
        {/* ================================================================= */}
        {examState === 'intro' && (
          <div className="space-y-6 py-2">
            <div className="bg-gradient-to-br from-[#EFF6FF] via-white to-[#DBEAFE]/40 border-2 border-[#93C5FD] rounded-2xl p-5 sm:p-6 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-white border border-[#3B82F6] flex items-center justify-center text-3xl shadow-xs">
                📝
              </div>
              <h3 className="font-serif text-xl sm:text-2xl font-black text-[#1D4ED8]">
                مرحباً بك يا {displayName} في محاكي الاختبارات الفصلية!
              </h3>
              <p className="text-xs sm:text-sm text-[#1E3A8A] max-w-lg mx-auto leading-relaxed">
                هذا الاختبار التجريبي يحاكي بدقة أجواء الامتحانات الرسمية لمادة {subject} ({term}).
                يحتوي على 5 أسئلة جوهرية بمجموع 10 نقاط كاملة لتقييم استيعابك الحقيقي.
              </p>
            </div>

            {/* 3 Pillars Card */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-3.5 text-center space-y-1">
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#1D4ED8]">
                  <Clock className="w-4 h-4" />
                  <span>مؤقت زمني دقيق</span>
                </div>
                <strong className="block text-base font-black text-[#1A2421] tabular-nums">
                  15 دقيقة
                </strong>
                <p className="text-[11px] text-[#52605B]">
                  تدريب واقعي على إدارة وقت الامتحان دون توتر.
                </p>
              </div>

              <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-3.5 text-center space-y-1">
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#059669]">
                  <Award className="w-4 h-4" />
                  <span>تنقيط آلي فوري</span>
                </div>
                <strong className="block text-base font-black text-[#1A2421] tabular-nums">
                  من 10 نقاط
                </strong>
                <p className="text-[11px] text-[#52605B]">
                  كل سؤال بـ 2.0 نقاط مع حساب النتيجة مباشرة.
                </p>
              </div>

              <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-3.5 text-center space-y-1">
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#D97706]">
                  <Sparkles className="w-4 h-4" />
                  <span>تقرير التصحيح</span>
                </div>
                <strong className="block text-base font-black text-[#1A2421]">
                  خطوة بخطوة
                </strong>
                <p className="text-[11px] text-[#52605B]">
                  شرح مفصل للأخطاء لمنحك الثقة في الامتحان الحقيقي.
                </p>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartExam}
                className="w-full sm:w-auto min-h-[48px] px-8 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-black rounded-xl shadow-md inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.02] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>ابدأ الاختبار الآن 🚀</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#52605B] text-xs font-bold rounded-xl border border-[#D6CFC0] transition-colors cursor-pointer"
              >
                العودة لاحقاً
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* VIEW 2: ACTIVE EXAM SIMULATION (15-Min Timer)                    */}
        {/* ================================================================= */}
        {examState === 'active' && currentQ && (
          <div className="space-y-5">
            {/* Countdown Strip + Question Navigator */}
            <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-2xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* 15-Minute Countdown Display */}
                <div
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-black text-sm tabular-nums border ${
                    secondsRemaining <= 120
                      ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FCA5A5] animate-pulse'
                      : secondsRemaining <= 300
                        ? 'bg-[#FFFBEB] text-[#D97706] border-[#FCD34D]'
                        : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]'
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>الوقت المتبقي:</span>
                  <span className="text-base font-mono">{formatTimer(secondsRemaining)}</span>
                </div>

                {/* Progress counter */}
                <div className="text-xs font-semibold text-[#52605B] tabular-nums">
                  الإجابات المكتملة:{' '}
                  <strong className="text-[#1D4ED8] font-bold">
                    {answeredCount} / {totalQuestions}
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (answeredCount < totalQuestions) {
                      setConfirmEarlySubmit(true);
                    } else {
                      handleFinalSubmit();
                    }
                  }}
                  className="px-3.5 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-black rounded-lg transition-colors cursor-pointer"
                >
                  تسليم الورقة 🏁
                </button>
              </div>

              {/* Question Navigation Bubbles */}
              <div className="flex items-center gap-2 pt-1 border-t border-[#E5DFD3]">
                <span className="text-xs font-bold text-[#52605B] ml-1">الأسئلة:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {questions.map((q, idx) => {
                    const isAnswered = Boolean(userAnswers[q.id]);
                    const isCurrent = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          playStudentGameAudio('click');
                          setCurrentIndex(idx);
                        }}
                        className={`w-8 h-8 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center tabular-nums ${
                          isCurrent
                            ? 'bg-[#1D4ED8] text-white ring-2 ring-[#1D4ED8]/30 shadow-xs'
                            : isAnswered
                              ? 'bg-[#ECFDF5] text-[#059669] border border-[#6EE7B7]'
                              : 'bg-white text-[#52605B] border border-[#D6CFC0] hover:bg-[#EFF6FF]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Confirmation Banner if submitting before answering all */}
            {confirmEarlySubmit && (
              <div className="p-3.5 bg-[#FEF3C7] border border-[#F59E0B]/50 rounded-xl text-xs sm:text-sm text-[#92400E] flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0" />
                  <span>
                    لديك أسئلة لم تُجب عليها ({totalQuestions - answeredCount} أسئلة متبقية). هل ترغب بالتسليم الآن؟
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleFinalSubmit}
                    className="px-3 py-1.5 bg-[#DC2626] text-white font-bold text-xs rounded-lg hover:bg-[#B91C1C]"
                  >
                    نعم، سلم الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEarlySubmit(false)}
                    className="px-3 py-1.5 bg-white text-[#92400E] border border-[#F59E0B]/50 font-semibold text-xs rounded-lg"
                  >
                    مواصلة الحل
                  </button>
                </div>
              </div>
            )}

            {/* Active Question Box */}
            <div className="bg-white border-2 border-[#DBEAFE] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] pb-3">
                <span className="text-xs font-black text-[#1D4ED8] tabular-nums">
                  السؤال {currentIndex + 1} من {totalQuestions}
                </span>
                <span className="text-xs font-bold text-[#059669] tabular-nums">
                  العلامة: {currentQ.points.toFixed(1)} ن
                </span>
              </div>

              <h3 className="font-serif text-base sm:text-lg font-black text-[#1A2421] leading-relaxed">
                {currentQ.question}
              </h3>

              {/* Optional clean SVG illustration */}
              {currentQ.svgIllustration && (
                <div
                  className="max-w-xs mx-auto p-2 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl flex items-center justify-center [&_svg]:max-h-28 [&_svg]:w-auto"
                  dangerouslySetInnerHTML={{ __html: currentQ.svgIllustration }}
                />
              )}

              {/* Options list */}
              <div className="space-y-2.5">
                {currentQ.options.map((opt, oIdx) => {
                  const isSelected = userAnswers[currentQ.id] === opt;
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => handleSelectOption(opt)}
                      className={`w-full text-right p-3.5 rounded-xl border text-xs sm:text-sm font-semibold transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8] shadow-xs ring-1 ring-[#1D4ED8]'
                          : 'bg-[#FAF8F5] border-[#E5DFD3] text-[#1A2421] hover:bg-[#F3EFE6] hover:border-[#94A3B8]'
                      }`}
                    >
                      <span className="leading-snug">{opt}</span>
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]'
                            : 'border-[#CBD5E1] bg-white'
                        }`}
                      >
                        {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Question Navigation Controls */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#E5DFD3]">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => {
                    playStudentGameAudio('click');
                    setCurrentIndex((p) => Math.max(0, p - 1));
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#52605B] disabled:opacity-40 text-xs font-bold rounded-xl border border-[#D6CFC0] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السؤال السابق</span>
                </button>

                {currentIndex < totalQuestions - 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      playStudentGameAudio('click');
                      setCurrentIndex((p) => Math.min(totalQuestions - 1, p + 1));
                    }}
                    className="min-h-[40px] px-4 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>السؤال التالي</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (answeredCount < totalQuestions) {
                        setConfirmEarlySubmit(true);
                      } else {
                        handleFinalSubmit();
                      }
                    }}
                    className="min-h-[40px] px-5 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-black rounded-xl shadow-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>إنهاء وتسليم الاختبار</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* VIEW 3: DETAILED MISTAKE & CORRECTION REPORT                     */}
        {/* ================================================================= */}
        {examState === 'review' && submissionResult && (
          <div className="space-y-6">
            {/* Score Banner */}
            <div
              className={`rounded-2xl border-2 p-5 sm:p-6 text-center space-y-3 ${
                submissionResult.score >= 8.5
                  ? 'bg-gradient-to-br from-[#FEF3C7] via-white to-[#FDE68A]/40 border-[#F59E0B]'
                  : submissionResult.score >= 5.0
                    ? 'bg-gradient-to-br from-[#ECFDF5] via-white to-[#A7F3D0]/40 border-[#10B981]'
                    : 'bg-gradient-to-br from-[#FEF2F2] via-white to-[#FECACA]/40 border-[#EF4444]'
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                <span className="text-3xl" aria-hidden="true">
                  {submissionResult.score >= 8.5
                    ? '👑'
                    : submissionResult.score >= 5.0
                      ? '⭐'
                      : '🔥'}
                </span>
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#52605B]">
                  نتيجة اختبار الفصل التجريبي
                </span>
              </div>

              <div className="space-y-1">
                <div className="font-serif text-3xl sm:text-4xl font-black text-[#1A2421] tabular-nums">
                  {submissionResult.score.toFixed(1)}{' '}
                  <span className="text-lg sm:text-xl font-normal text-[#52605B]">
                    / 10 نقاط
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-bold">
                  {submissionResult.score >= 8.5
                    ? 'ممتاز استثنائي! التلميذ متمكن تماماً من مهارات هذا الفصل.'
                    : submissionResult.score >= 7.0
                      ? 'أداء جيد جداً! بقيت تفاصيل يسيرة للوصول إلى العلامة الكاملة.'
                      : submissionResult.score >= 5.0
                        ? 'مستوى متوسط مقبول. راجع الأخطاء أدناه لترفع معدلك.'
                        : 'يحتاج لمزيد من التدريب والمراجعة قبل الامتحان الرسمي.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-[#52605B] pt-2 border-t border-black/10">
                <span className="tabular-nums">
                  ⏱️ استغرقت: {Math.floor(submissionResult.timeSpentSeconds / 60)} د و{' '}
                  {submissionResult.timeSpentSeconds % 60} ث
                </span>
                <span aria-hidden="true">·</span>
                <span>المستوى: {levelCode}</span>
                <span aria-hidden="true">·</span>
                <span>المادة: {subject}</span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-serif text-base sm:text-lg font-black text-[#1A2421] flex items-center gap-2">
                <span>تقرير الأخطاء والتصحيح النموذجي 📝</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3.5 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة الكشف</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartExam}
                  className="px-3.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            </div>

            {/* Detailed Question Review List */}
            <div className="space-y-4">
              {submissionResult.questionResults.map((qr, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border-2 p-4 sm:p-5 space-y-3 text-right ${
                    qr.isCorrect
                      ? 'bg-[#F0FDF4] border-[#86EFAC]'
                      : 'bg-[#FEF2F2] border-[#FCA5A5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-2">
                    <div className="flex items-center gap-2">
                      {qr.isCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                      )}
                      <span className="text-xs font-bold text-[#1A2421]">
                        السؤال {idx + 1}
                      </span>
                    </div>

                    <span
                      className={`text-xs font-black tabular-nums px-2.5 py-0.5 rounded-lg ${
                        qr.isCorrect
                          ? 'bg-[#059669] text-white'
                          : 'bg-[#DC2626] text-white'
                      }`}
                    >
                      {qr.pointsEarned.toFixed(1)} / {qr.question.points.toFixed(1)} ن
                    </span>
                  </div>

                  <p className="font-serif text-sm sm:text-base font-bold text-[#1A2421]">
                    {qr.question.question}
                  </p>

                  {/* Student Answer vs Model Answer */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div
                      className={`p-2.5 rounded-xl border ${
                        qr.isCorrect
                          ? 'bg-white border-[#86EFAC] text-[#065F46]'
                          : 'bg-white border-[#FCA5A5] text-[#991B1B]'
                      }`}
                    >
                      <span className="block font-bold mb-0.5 opacity-80">
                        إجابتك:
                      </span>
                      <strong className="block text-xs sm:text-sm">
                        {qr.studentAnswer}
                      </strong>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white border border-[#CBD5E1] text-[#1A2421]">
                      <span className="block font-bold text-[#059669] mb-0.5">
                        الإجابة النموذجية الصحيحة:
                      </span>
                      <strong className="block text-xs sm:text-sm text-[#065F46]">
                        {qr.question.correctAnswer}
                      </strong>
                    </div>
                  </div>

                  {/* Step-by-Step Pedagogical Correction */}
                  <div className="p-3 bg-white/80 border border-black/10 rounded-xl space-y-1 text-xs">
                    <div className="font-bold text-[#1D4ED8] flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 shrink-0" />
                      <span>طريقة التفكير والتعليل النموذجي:</span>
                    </div>
                    <p className="text-[#334155] leading-relaxed whitespace-pre-line">
                      {qr.correction || qr.question.explanation}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-8 py-2.5 bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-black rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                تمت مراجعة النتيجة بنجاح ✅
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
