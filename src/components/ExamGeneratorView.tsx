import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Loader2,
  Lock,
  Unlock,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Trash2,
  Printer,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Eye,
} from 'lucide-react';
import {
  SCHOOL_GRADES,
  detectForeignLanguage,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';
import type {
  AssessmentType,
  ExamAnswerSpace,
  ExamExercise,
  GeneratedExam,
} from '../types';
import { SvgDiagramFrame } from './SvgDiagramFrame';

const ASSESSMENT_TYPES: AssessmentType[] = [
  'تقويم تشخيصي',
  'تقويم مرحلي',
  'فرض محروس',
  'اختبار الفصل الأول',
  'اختبار الفصل الثاني',
  'اختبار الفصل الثالث',
];

const DURATIONS = [
  '45 دقيقة',
  'ساعة واحدة',
  'ساعة ونصف',
  'ساعتان',
];

function getCurrentAcademicYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1..12
  return month >= 8 ? `${year} / ${year + 1}` : `${year - 1} / ${year}`;
}

function inferAnswerSpace(
  ex: ExamExercise,
  questionText: string,
  qIdx: number,
  subject: string,
  isFr: boolean,
  isEn: boolean
): ExamAnswerSpace {
  const matched = ex.answerSpaces?.find((item) => item.questionIndex === qIdx);
  if (matched) return matched;

  const combined = `${ex.instructions} ${questionText}`.toLowerCase();
  const normalizedSubject = subject.toLowerCase();

  if (
    /جدول|أكمل الجدول|صنّف|صنف في جدول|tableau|complète le tableau|classify.*table|complete the table/.test(
      combined
    )
  ) {
    return {
      questionIndex: qIdx,
      kind: 'table',
      tableHeaders: isFr
        ? ['Élément / Critère', 'Réponse']
        : isEn
        ? ['Item / Criterion', 'Answer']
        : ['العنصر / المعيار', 'الإجابة المطلوبة'],
      tableRows: 3,
    };
  }

  if (
    /ارسم|أنشئ|مثّل|مثل بيانيا|مخطط|دارة|أكمل الشكل|dessine|trace|construis|schéma|draw|construct|sketch|diagram/.test(
      combined
    ) ||
    (/رياضيات|فيزياء|math|physique/.test(normalizedSubject) &&
      /احسب|برهن|أثبت|calcule|démontre|calculate|solve|find/.test(combined))
  ) {
    return {
      questionIndex: qIdx,
      kind: 'box',
      boxHeight: /ارسم|أنشئ|مخطط|دارة|dessine|trace|construis|draw|diagram/.test(combined)
        ? 'lg'
        : 'md',
    };
  }

  const needsLongLines =
    /علّل|علل|فسّر|فسر|اشرح|وضّح|وضح|أعرب|إعراب|استنتج|تحدث|اكتب|برّر|برر|pourquoi|explique|justifie|explain|why|justify/.test(
      combined
    );

  return {
    questionIndex: qIdx,
    kind: 'lines',
    lineCount: needsLongLines ? 3 : 2,
  };
}

function renderStudentAnswerSpace(
  ex: ExamExercise,
  questionText: string,
  qIdx: number,
  subject: string,
  isForeign: boolean,
  isFr: boolean,
  isEn: boolean
) {
  const space = inferAnswerSpace(ex, questionText, qIdx, subject, isFr, isEn);

  if (space.kind === 'table') {
    const headers =
      space.tableHeaders && space.tableHeaders.length >= 2
        ? space.tableHeaders.slice(0, 5)
        : isFr
        ? ['Élément', 'Réponse']
        : isEn
        ? ['Item', 'Answer']
        : ['العنصر', 'الإجابة'];
    const rowCount = Math.min(8, Math.max(2, space.tableRows || 3));

    return (
      <div className="my-2 border border-[#1A2421]/75 print:border-[#000000] rounded-lg print:rounded-none overflow-hidden bg-white">
        <table
          className={`w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse text-xs print-table ${
            isForeign ? 'text-left' : 'text-right'
          }`}
        >
          <thead>
            <tr className="bg-[#FAF8F5] print:bg-white">
              {headers.map((header, hIdx) => (
                <th
                  key={hIdx}
                  dir="auto"
                  className="p-2 font-bold text-[#1A2421] print:text-[#000000] border border-[#1A2421]/50 print:border-[#000000]"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowCount }).map((_, rIdx) => (
              <tr key={rIdx} className="h-8">
                {headers.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className="p-2 border border-[#1A2421]/50 print:border-[#000000]"
                  >
                    &nbsp;
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (space.kind === 'box') {
    const minHeightClass =
      space.boxHeight === 'lg'
        ? 'min-h-[144px]'
        : space.boxHeight === 'sm'
        ? 'min-h-[78px]'
        : 'min-h-[110px]';
    const boxLabel = isFr
      ? 'Espace réponse / tracé :'
      : isEn
      ? 'Answer / Diagram Space:'
      : 'مساحة الإجابة / الحل أو الرسم:';

    return (
      <div
        className={`my-2 ${minHeightClass} w-full border border-[#1A2421]/75 print:border-[#000000] rounded-lg print:rounded-none bg-white px-3 py-2`}
      >
        <span className="text-[10px] font-semibold text-[#52605B] print:text-[#374151] block">
          {boxLabel}
        </span>
      </div>
    );
  }

  const lineCount = Math.min(8, Math.max(2, space.lineCount || 2));
  return (
    <div className="pt-0.5 pb-1.5 space-y-1" aria-hidden="true">
      {Array.from({ length: lineCount }).map((_, lIdx) => (
        <div
          key={lIdx}
          className="h-7 border-b border-dotted border-[#4B5563] print:border-[#000000] w-full"
        />
      ))}
    </div>
  );
}

interface ExamGeneratorViewProps {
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
    assessmentType: AssessmentType;
    lessonsCovered: string;
    duration: string;
    academicYear: string;
  }) => Promise<GeneratedExam | null>;
  isSubmitting: boolean;
  latestExam: GeneratedExam | null;
  savedExams: GeneratedExam[];
  onSelectSavedExam: (exam: GeneratedExam) => void;
  onDeleteSavedExam: (examId: string) => void;
}

export const ExamGeneratorView: React.FC<ExamGeneratorViewProps> = ({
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
  latestExam,
  savedExams,
  onSelectSavedExam,
  onDeleteSavedExam,
}) => {
  const isPrep = selectedGrade.id === 'prep';
  const isPrimaryOrPrep = isPrep || selectedGrade.id.startsWith('p');
  const scaleOutOf = isPrimaryOrPrep ? 10 : 20;
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);

  const [assessmentType, setAssessmentType] = useState<AssessmentType>('اختبار الفصل الأول');
  const [subject, setSubject] = useState<string>(availableSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const [lessonsCovered, setLessonsCovered] = useState('');
  const [duration, setDuration] = useState(isPrimaryOrPrep ? '45 دقيقة' : 'ساعة واحدة');
  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear);
  const [printMode, setPrintMode] = useState<'both' | 'exam' | 'correction'>('both');
  const [showCorrection, setShowCorrection] = useState(false);

  useEffect(() => {
    setShowCorrection(false);
  }, [latestExam?.id]);

  useEffect(() => {
    setDuration(
      selectedGrade.id === 'prep' || selectedGrade.id.startsWith('p') ? '45 دقيقة' : 'ساعة واحدة'
    );
  }, [selectedGrade.id]);

  useEffect(() => {
    const validList = getSubjectsForGrade(selectedGrade.id);
    if (!validList.includes(subject) && subject !== '__custom__') {
      setSubject(validList[0]);
    }
  }, [selectedGrade.id, subject]);

  const canUseSelectedGrade = isGradeUnlocked || trialAvailable;
  const effectiveSubject = subject === '__custom__' ? customSubject.trim() : subject;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!effectiveSubject || !lessonsCovered.trim() || isSubmitting) return;

    await onGenerate({
      gradeId: selectedGrade.id,
      subject: effectiveSubject,
      level: selectedGrade.label,
      assessmentType,
      lessonsCovered: lessonsCovered.trim(),
      duration,
      academicYear: academicYear.trim() || getCurrentAcademicYear(),
    });
  };

  const triggerPrint = (mode: 'exam' | 'correction' | 'both') => {
    if (!latestExam) return;
    const previousTitle = document.title;
    const prefix = mode === 'correction' ? 'التصحيح-النموذجي' : latestExam.assessmentType;
    const safeTitle = `${prefix}-${latestExam.subject}-${latestExam.level}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();

    setPrintMode(mode);
    document.title = safeTitle || 'موضوع-اختبار';

    const restore = () => {
      document.title = previousTitle;
      setPrintMode('both');
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);

    setTimeout(() => {
      window.print();
      setTimeout(restore, 1000);
    }, 80);
  };

  const resolvedTeacher =
    (latestExam?.teacherName && latestExam.teacherName !== 'الأستاذ(ة)'
      ? latestExam.teacherName
      : teacherName) || 'الأستاذ(ة)';
  const resolvedSchool =
    (latestExam?.schoolName && latestExam.schoolName !== 'المؤسسة التربوية'
      ? latestExam.schoolName
      : schoolName) || 'المؤسسة التربوية';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Customization Form + Saved Exams */}
      <div className="no-print lg:col-span-5 space-y-5">
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
            <h2 className="font-serif text-xl font-bold text-[#065F46]">
              مولّد الاختبارات والفروض والتقويمات
            </h2>
            <p className="text-xs text-[#52605B]">
              إعداد مواضيع رسمية مطابقة لمنهاج الجيل الثاني بالهيكلة الجزائرية مع التصحيح النموذجي وسلّم التنقيط.
            </p>
          </div>

          {/* Active Grade Card & Quick Switcher */}
          <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isGradeUnlocked ? (
                  <Unlock className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
                )}
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#52605B]">
                    المستوى المختار · التنقيط الرسمي على{' '}
                    <strong className="font-mono tabular-nums text-[#065F46]">{scaleOutOf}</strong>
                  </span>
                  <span className="text-sm font-bold text-[#1A2421] truncate block">
                    {selectedGrade.label}
                  </span>
                  {!isGradeUnlocked && !trialAvailable && (
                    <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-[11px] font-bold">
                      🔒 مقفل - يتطلب كود خاص بهذا المستوى
                    </span>
                  )}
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

          {/* Assessment Type */}
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              نوع التقييم
            </label>
            <select
              value={assessmentType}
              onChange={(e) => setAssessmentType(e.target.value as AssessmentType)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
            >
              {ASSESSMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Subject Selection */}
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              {isPrep ? 'النشاط التربوي (منهاج التحضيري)' : 'المادة الدراسية'}
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            >
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {!isPrep && <option value="__custom__">مادة أخرى (إدخال يدوي)...</option>}
            </select>

            {subject === '__custom__' && (
              <input
                type="text"
                required
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="اكتب اسم المادة أو التخصص..."
                className="mt-2 w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
              />
            )}
          </div>

          {/* Lessons / Units Covered */}
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              الدروس أو الوحدات المقررة في الاختبار
            </label>
            <textarea
              rows={3}
              required
              value={lessonsCovered}
              onChange={(e) => setLessonsCovered(e.target.value)}
              placeholder="مثال: الفعل الماضي والمضارع، همزة الوصل والقطع، التعبير الكتابي حول حب الوطن..."
              className="w-full px-3 py-2.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            />
          </div>

          {/* Duration & Academic Year */}
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                المدة الزمنية
              </label>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
              >
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                السنة الدراسية
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                dir="ltr"
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tabular-nums text-center focus:outline-none focus:border-[#065F46]"
              />
            </div>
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
              disabled={isSubmitting || !lessonsCovered.trim() || !effectiveSubject}
              className="w-full min-h-[48px] px-5 py-3 bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إعداد الموضوع والتصحيح النموذجي...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>توليد الاختبار والتصحيح النموذجي</span>
                </>
              )}
            </button>
          )}
        </form>

        {/* Recent Saved Exams History */}
        {savedExams.length > 0 && (
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#065F46]">
              المواضيع المحفوظة في جهازك ({savedExams.length})
            </h3>
            <div className="divide-y divide-[#E5DFD3] max-h-60 overflow-y-auto">
              {savedExams.map((ex) => {
                const isActive = latestExam?.id === ex.id;
                return (
                  <div
                    key={ex.id}
                    className={`py-2.5 flex items-center justify-between gap-2 ${
                      isActive ? 'bg-[#ECFDF5]/60 -mx-2 px-2 rounded-lg' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSavedExam(ex)}
                      className="text-right min-w-0 flex-1"
                    >
                      <div className="text-xs font-bold text-[#1A2421] truncate">
                        {ex.assessmentType} — {ex.subject}
                      </div>
                      <div className="text-[11px] text-[#52605B] truncate">
                        {ex.level} · على {ex.totalPoints} · {ex.duration}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedExam(ex.id)}
                      aria-label="حذف الاختبار"
                      className="min-h-[34px] min-w-[34px] p-1.5 text-[#52605B] hover:text-[#DC2626] rounded-lg inline-flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Official A4 Exam Sheet + Answer Key */}
      <div className="lg:col-span-7 print:col-span-12">
        {latestExam ? (
          <div className="space-y-5" data-print-mode={printMode}>
            {/* Print / Export Toolbar */}
            <div className="no-print flex flex-wrap items-center gap-2.5 bg-white border border-[#E5DFD3] rounded-2xl p-3.5">
              <button
                type="button"
                onClick={() => triggerPrint('exam')}
                className="min-h-[44px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة / تحميل موضوع الاختبار PDF</span>
              </button>

              <button
                type="button"
                onClick={() => triggerPrint('correction')}
                className="min-h-[44px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#065F46] border border-[#065F46]/40 text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>تحميل التصحيح النموذجي PDF</span>
              </button>

              <button
                type="button"
                onClick={() => triggerPrint('both')}
                className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#FAF8F5] text-[#1A2421] border border-[#D6CFC0] text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4 text-[#065F46]" />
                <span>طباعة الموضوع + التصحيح (منفصلين) PDF</span>
              </button>
            </div>

            {(() => {
              const foreignLang = detectForeignLanguage(latestExam.subject);
              const isForeign = foreignLang !== null;
              const isFr = foreignLang === 'fr';
              const isEn = foreignLang === 'en';
              const sheetDir = isForeign ? 'ltr' : 'rtl';
              const pointsWord = isFr ? 'pts' : isEn ? 'pts' : 'نقاط';
              const twoPointsWord = isFr ? 'pts' : isEn ? 'pts' : 'نقطتان';

              return (
                <>
                  {/* SHEET 1: Official Algerian A4 Exam Subject */}
                  <article
                    dir={sheetDir}
                    className={`print-exam-sheet bg-white text-[#1A2421] rounded-2xl border border-[#D6CFC0] p-5 sm:p-8 shadow-sm print-only-area space-y-5 ${
                      isForeign ? 'text-left' : 'text-right'
                    }`}
                  >
                    {/* Official Ministry Top Heading */}
                    <div className="text-center space-y-0.5 pb-2 print-avoid-break">
                      <p className="font-serif text-sm sm:text-base font-bold text-[#1A2421]">
                        {isFr
                          ? 'République Algérienne Démocratique et Populaire'
                          : isEn
                          ? "People's Democratic Republic of Algeria"
                          : 'الجمهورية الجزائرية الديمقراطية الشعبية'}
                      </p>
                      <p className="font-serif text-sm sm:text-base font-bold text-[#1A2421]">
                        {isFr
                          ? "Ministère de l'Éducation Nationale"
                          : isEn
                          ? 'Ministry of National Education'
                          : 'وزارة التربية الوطنية'}
                      </p>
                    </div>

                    {/* 2-Column Official Header Info Box */}
                    <div className="grid grid-cols-2 border border-[#1A2421]/60 rounded-lg overflow-hidden text-xs sm:text-sm print-avoid-break">
                      <div
                        className={`p-2.5 sm:p-3 space-y-1 ${
                          isForeign
                            ? 'border-r border-[#1A2421]/40'
                            : 'border-l border-[#1A2421]/40'
                        }`}
                      >
                        <div>
                          <span className="text-[#52605B]">
                            {isFr ? 'Établissement : ' : isEn ? 'School: ' : 'المؤسسة التربوية: '}
                          </span>
                          <strong dir="auto" className="text-[#1A2421]">
                            {resolvedSchool}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#52605B]">
                            {isFr ? 'Enseignant(e) : ' : isEn ? 'Teacher: ' : 'الأستاذ(ة): '}
                          </span>
                          <strong dir="auto" className="text-[#1A2421]">
                            {resolvedTeacher}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#52605B]">
                            {isFr ? 'Niveau : ' : isEn ? 'Level: ' : 'المستوى: '}
                          </span>
                          <strong dir="auto" className="text-[#1A2421]">
                            {latestExam.level}
                          </strong>
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3 space-y-1">
                        <div>
                          <span className="text-[#52605B]">
                            {isFr
                              ? 'Année scolaire : '
                              : isEn
                              ? 'School Year: '
                              : 'السنة الدراسية: '}
                          </span>
                          <strong className="font-mono tabular-nums text-[#1A2421]" dir="ltr">
                            {latestExam.academicYear}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#52605B]">
                            {isFr ? 'Matière : ' : isEn ? 'Subject: ' : 'المادة: '}
                          </span>
                          <strong dir="auto" className="text-[#1A2421]">
                            {latestExam.subject}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#52605B]">
                            {isFr ? 'Durée : ' : isEn ? 'Duration: ' : 'المدة: '}
                          </span>
                          <strong dir="auto" className="text-[#1A2421]">
                            {latestExam.duration}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Exam Title Box */}
                    <div className="border-2 border-[#065F46] bg-[#FAF8F5] rounded-xl py-2.5 px-4 text-center print-avoid-break">
                      <h3 dir="auto" className="font-serif text-lg sm:text-xl font-bold text-[#065F46]">
                        {latestExam.assessmentType} — {latestExam.subject}
                      </h3>
                    </div>

                    {/* Blank Student Name & Score Box */}
                    <div className="grid grid-cols-12 border border-[#1A2421]/60 rounded-lg text-xs sm:text-sm print-avoid-break">
                      <div
                        className={`col-span-6 p-2.5 font-semibold ${
                          isForeign
                            ? 'border-r border-[#1A2421]/40'
                            : 'border-l border-[#1A2421]/40'
                        }`}
                      >
                        {isFr
                          ? 'Nom & Prénom : ........................................'
                          : isEn
                          ? 'Full Name: ............................................'
                          : 'الاسم واللقب: ...........................................'}
                      </div>
                      <div
                        className={`col-span-3 p-2.5 font-semibold ${
                          isForeign
                            ? 'border-r border-[#1A2421]/40'
                            : 'border-l border-[#1A2421]/40'
                        }`}
                      >
                        {isFr
                          ? 'Classe : ..........'
                          : isEn
                          ? 'Class: ............'
                          : 'القسم: ............'}
                      </div>
                      <div className="col-span-3 p-2.5 font-semibold text-center font-mono tabular-nums">
                        {isFr
                          ? `Note : .... / ${latestExam.totalPoints}`
                          : isEn
                          ? `Mark: .... / ${latestExam.totalPoints}`
                          : `العلامة: ..... / ${latestExam.totalPoints}`}
                      </div>
                    </div>

                    {/* Reading Passage / Document Support (📖 السند (النص)) */}
                    {(() => {
                      const resolvedReadingBody =
                        latestExam.readingText?.trim() ||
                        latestExam.text?.trim() ||
                        latestExam.readingPassage?.body?.trim() ||
                        '';
                      if (!resolvedReadingBody) return null;
                      const passageTitle = latestExam.readingPassage?.title?.trim();
                      const passageAttribution = latestExam.readingPassage?.attribution?.trim();

                      return (
                        <section className="border-2 border-[#065F46]/65 print:border-[#000000] bg-[#FAF8F5]/75 print:bg-white rounded-xl print:rounded-none p-4 sm:p-5 space-y-2.5 shadow-xs print:shadow-none">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D6CFC0] print:border-[#000000] print-avoid-break">
                            <span className="text-xs sm:text-sm font-bold text-[#065F46] print:text-[#000000]">
                              📖 السند (النص):
                            </span>
                            {passageTitle && (
                              <h4
                                dir="auto"
                                className="font-serif text-base sm:text-lg font-bold text-[#1A2421] print:text-[#000000]"
                              >
                                {passageTitle}
                              </h4>
                            )}
                          </div>
                          <div
                            dir="auto"
                            className="font-serif text-sm sm:text-base text-[#1A2421] print:text-[#000000] leading-[2] whitespace-pre-line break-words"
                          >
                            {resolvedReadingBody}
                          </div>
                          {passageAttribution && (
                            <p
                              dir="auto"
                              className={`text-[11px] sm:text-xs font-semibold text-[#52605B] print:text-[#000000] pt-1 ${
                                isForeign ? 'text-right' : 'text-left'
                              }`}
                            >
                              — {passageAttribution}
                            </p>
                          )}
                        </section>
                      );
                    })()}

                    {/* Progressive Exercises */}
                    <div className="space-y-4">
                      {latestExam.exercises.map((ex, idx) => (
                        <section
                          key={`${ex.title}-${idx}`}
                          className="border border-[#D6CFC0] print:border-[#000000] rounded-xl print:rounded-none p-4 space-y-2.5"
                        >
                          <div className="print-avoid-break space-y-2">
                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E5DFD3] print:border-[#000000]">
                              <h4
                                dir="auto"
                                className="font-serif text-base sm:text-lg font-bold text-[#065F46] print:text-[#000000]"
                              >
                                {ex.title}
                              </h4>
                              <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#1A2421] print:text-[#000000] shrink-0">
                                ({ex.points} {ex.points <= 2 ? twoPointsWord : pointsWord})
                              </span>
                            </div>

                            {ex.instructions && (
                              <p
                                dir="auto"
                                className="text-xs sm:text-sm font-semibold text-[#1A2421] print:text-[#000000]"
                              >
                                {ex.instructions}
                              </p>
                            )}

                            {ex.svgDiagram && (
                              <SvgDiagramFrame svg={ex.svgDiagram} caption={ex.svgCaption} />
                            )}
                          </div>

                          <ol
                            className={`space-y-3 list-decimal text-xs sm:text-sm text-[#1A2421] print:text-[#000000] leading-relaxed ${
                              isForeign ? 'pl-5' : 'pr-4'
                            }`}
                          >
                            {ex.questions.map((q, qIdx) => {
                              const rawBreakdown =
                                latestExam.correction?.exercises?.[idx]?.steps?.[qIdx]?.pointsBreakdown || '';
                              const ptsMatch = rawBreakdown.match(/(\d+(?:[.,]\d+)?)\s*(نقاط|نقطتان|نقطة|ن|pts?|pt)?/i);
                              const safePointTag =
                                ptsMatch && !/\(\s*\d+(?:[.,]\d+)?\s*(ن|نقطة|نقاط|pts?|pt)\s*\)/i.test(q)
                                  ? `(${ptsMatch[1]} ${isForeign ? 'pts' : 'ن'})`
                                  : '';
                              return (
                                <li
                                  key={qIdx}
                                  dir="auto"
                                  className="whitespace-pre-line break-words space-y-1.5 print-avoid-break"
                                >
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span>{q}</span>
                                    {safePointTag && (
                                      <span className="font-mono tabular-nums text-[11px] font-bold text-[#52605B] print:text-[#000000] shrink-0">
                                        {safePointTag}
                                      </span>
                                    )}
                                  </div>
                                  {renderStudentAnswerSpace(
                                    ex,
                                    q,
                                    qIdx,
                                    latestExam.subject,
                                    isForeign,
                                    isFr,
                                    isEn
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </section>
                      ))}

                      {/* Situation d'intégration */}
                      <section className="border-2 border-[#1A2421]/50 print:border-[#000000] bg-[#FAF8F5]/60 print:bg-white rounded-xl print:rounded-none p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#D6CFC0] print:border-[#000000] print-avoid-break">
                          <h4
                            dir="auto"
                            className="font-serif text-base sm:text-lg font-bold text-[#065F46] print:text-[#000000]"
                          >
                            {latestExam.situationIntegration.title ||
                              (isFr
                                ? "Situation d'intégration"
                                : isEn
                                ? 'Situation of Integration'
                                : 'الوضعية الإدماجية')}
                          </h4>
                          <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#1A2421] print:text-[#000000] shrink-0">
                            ({latestExam.situationIntegration.points} {pointsWord})
                          </span>
                        </div>

                        <div className="text-xs sm:text-sm leading-relaxed space-y-2.5">
                          <div>
                            <span className="font-bold text-[#065F46] print:text-[#000000]">
                              {isFr ? 'Contexte : ' : isEn ? 'Context: ' : 'السياق: '}
                            </span>
                            <span dir="auto" className="whitespace-pre-line">
                              {latestExam.situationIntegration.context}
                            </span>
                          </div>

                          {latestExam.situationIntegration.support?.trim() && (
                            <div className="p-3 rounded-lg print:rounded-none bg-white border border-[#D6CFC0] print:border-[#000000]">
                              <span className="font-bold text-[#065F46] print:text-[#000000]">
                                {isFr ? 'Support : ' : isEn ? 'Support: ' : 'السند: '}
                              </span>
                              <span dir="auto" className="whitespace-pre-line">
                                {latestExam.situationIntegration.support}
                              </span>
                            </div>
                          )}

                          {latestExam.situationIntegration.svgDiagram && (
                            <SvgDiagramFrame
                              svg={latestExam.situationIntegration.svgDiagram}
                              caption={latestExam.situationIntegration.svgCaption}
                            />
                          )}

                          <div>
                            <span className="font-bold text-[#065F46] print:text-[#000000]">
                              {isFr ? 'Consigne : ' : isEn ? 'Task: ' : 'التعليمة: '}
                            </span>
                            <span dir="auto" className="whitespace-pre-line font-semibold">
                              {latestExam.situationIntegration.task}
                            </span>
                          </div>

                          {/* Dedicated Student Answer Writing Area for Situation d'intégration */}
                          <div className="pt-2 space-y-1">
                            <span className="text-xs font-bold text-[#065F46] print:text-[#000000] block">
                              {isFr
                                ? 'Rédaction / Réponse :'
                                : isEn
                                ? 'Answer Space:'
                                : 'مساحة الإجابة والتحرير:'}
                            </span>
                            <div className="space-y-1" aria-hidden="true">
                              {Array.from({
                                length: Math.min(
                                  12,
                                  Math.max(5, latestExam.situationIntegration.answerLines || 8)
                                ),
                              }).map((_, lIdx) => (
                                <div
                                  key={lIdx}
                                  className="h-7 border-b border-dotted border-[#4B5563] print:border-[#000000] w-full"
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </section>
                    </div>

                    <div className="pt-2 text-center font-serif text-sm font-bold text-[#52605B] print:text-[#000000]">
                      {isFr
                        ? 'Bon courage et bonne réussite'
                        : isEn
                        ? 'Best of luck!'
                        : 'بالتوفيق والنجاح للجميع'}
                    </div>
                  </article>

                  {/* Interactive Model Answer & Grading Rubric Toggle Bar */}
                  <div className="no-print bg-white border border-[#065F46]/30 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#065F46] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-serif text-base font-bold text-[#065F46]">
                          الإجابة النموذجية وسلم التنقيط
                        </h3>
                        <p className="text-[11px] text-[#52605B]">
                          مفصولة تماماً عن ورقة التلميذ — تظهر في صفحة مستقلة عند الطباعة PDF.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowCorrection((prev) => !prev)}
                      aria-expanded={showCorrection}
                      className="min-h-[42px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-2 shrink-0"
                    >
                      <Eye className="w-4 h-4" />
                      <span>
                        {showCorrection
                          ? 'إخفاء الإجابة النموذجية وسلم التنقيط'
                          : 'عرض الإجابة النموذجية وسلم التنقيط'}
                      </span>
                      {showCorrection ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* SHEET 2: Separate Page — Model Answer Key & Marking Scale */}
                  <article
                    dir={sheetDir}
                    className={`print-correction-sheet print-page-break break-before-page bg-white text-[#1A2421] rounded-2xl border border-[#D6CFC0] p-5 sm:p-8 shadow-sm print-only-area space-y-5 ${
                      showCorrection ? 'block' : 'hidden print:block'
                    } ${isForeign ? 'text-left' : 'text-right'}`}
                  >
                    <div className="border-b-2 border-[#065F46] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print-avoid-break">
                      <div>
                        <h3 className="font-serif text-xl font-bold text-[#065F46] flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 no-print" />
                          <span>
                            {isFr
                              ? 'Corrigé type et barème de notation'
                              : isEn
                              ? 'Model Answer Key & Marking Scale'
                              : 'التصحيح النموذجي وسلّم التنقيط'}
                          </span>
                        </h3>
                        <p dir="auto" className="text-xs sm:text-sm text-[#52605B]">
                          {latestExam.assessmentType} — {latestExam.subject} · {latestExam.level} ·{' '}
                          {resolvedTeacher}
                        </p>
                      </div>
                      <div className="font-mono tabular-nums text-sm font-bold text-[#065F46]">
                        {isFr
                          ? `Total : ${latestExam.totalPoints} / ${latestExam.totalPoints}`
                          : isEn
                          ? `Total: ${latestExam.totalPoints} / ${latestExam.totalPoints}`
                          : `العلامة الكاملة: ${latestExam.totalPoints} / ${latestExam.totalPoints}`}
                      </div>
                    </div>

                    {/* Exercises Correction Table */}
                    <div className="border border-[#D6CFC0] rounded-xl print-table-wrapper overflow-hidden">
                      <table
                        className={`w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse text-xs sm:text-sm print-table ${
                          isForeign ? 'text-left' : 'text-right'
                        }`}
                      >
                        <thead>
                          <tr className="bg-[#065F46] text-white">
                            <th
                              className={`p-2 sm:p-2.5 w-[22%] ${
                                isForeign ? 'border-r border-[#047857]' : 'border-l border-[#047857]'
                              }`}
                            >
                              {isFr ? 'Partie' : isEn ? 'Part' : 'المحور'}
                            </th>
                            <th
                              className={`p-2 sm:p-2.5 w-[48%] ${
                                isForeign ? 'border-r border-[#047857]' : 'border-l border-[#047857]'
                              }`}
                            >
                              {isFr
                                ? 'Éléments de réponse'
                                : isEn
                                ? 'Model Answers'
                                : 'عناصر الإجابة النموذجية'}
                            </th>
                            <th
                              className={`p-2 sm:p-2.5 w-[15%] text-center ${
                                isForeign ? 'border-r border-[#047857]' : 'border-l border-[#047857]'
                              }`}
                            >
                              {isFr ? 'Détail' : isEn ? 'Detail' : 'مجزأة'}
                            </th>
                            <th className="p-2 sm:p-2.5 w-[15%] text-center">
                              {isFr ? 'Total' : isEn ? 'Total' : 'المجموع'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DFD3]">
                          {latestExam.correction.exercises.map((exCorr, idx) => (
                            <tr key={`${exCorr.exerciseTitle}-${idx}`} className="align-top">
                              <td
                                dir="auto"
                                className={`p-2 sm:p-3 font-bold text-[#065F46] break-words [overflow-wrap:anywhere] ${
                                  isForeign
                                    ? 'border-r border-[#E5DFD3]'
                                    : 'border-l border-[#E5DFD3]'
                                }`}
                              >
                                {exCorr.exerciseTitle}
                              </td>
                              <td
                                className={`p-2 sm:p-3 space-y-1.5 break-words [overflow-wrap:anywhere] ${
                                  isForeign
                                    ? 'border-r border-[#E5DFD3]'
                                    : 'border-l border-[#E5DFD3]'
                                }`}
                              >
                                {exCorr.steps.map((step, sIdx) => (
                                  <div
                                    key={sIdx}
                                    dir="auto"
                                    className="leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]"
                                  >
                                    <span className="font-semibold text-[#52605B] mx-1">-</span>
                                    {step.answer}
                                  </div>
                                ))}
                              </td>
                              <td
                                className={`p-2 sm:p-3 text-center font-mono tabular-nums space-y-1.5 break-words ${
                                  isForeign
                                    ? 'border-r border-[#E5DFD3]'
                                    : 'border-l border-[#E5DFD3]'
                                }`}
                              >
                                {exCorr.steps.map((step, sIdx) => (
                                  <div key={sIdx}>{step.pointsBreakdown}</div>
                                ))}
                              </td>
                              <td className="p-2 sm:p-3 text-center font-mono tabular-nums font-bold text-[#065F46]">
                                {exCorr.totalPoints} {isForeign ? 'pts' : 'ن'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Situation d'intégration Correction & Criteria Grid */}
                    <div className="border border-[#D6CFC0] rounded-xl p-4 space-y-3 print-avoid-break">
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] pb-2">
                        <h4 className="font-serif text-base font-bold text-[#065F46]">
                          {isFr
                            ? "Corrigé et grille d'évaluation (Situation d'intégration)"
                            : isEn
                            ? 'Situation of Integration — Model Answer & Rubric'
                            : 'تصحيح وشبكة تقييم الوضعية الإدماجية'}
                        </h4>
                        <span className="font-mono tabular-nums text-xs font-bold text-[#065F46]">
                          {latestExam.situationIntegration.points} {pointsWord}
                        </span>
                      </div>

                      <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD3] text-xs sm:text-sm leading-relaxed whitespace-pre-line">
                        <span className="font-bold text-[#065F46] block mb-1">
                          {isFr
                            ? 'Production attendue / Proposition :'
                            : isEn
                            ? 'Suggested Model Answer:'
                            : 'الإجابة النموذجية المقترحة:'}
                        </span>
                        <span dir="auto" className="block">
                          {latestExam.correction.situationCorrection.modelAnswer}
                        </span>
                      </div>

                      <div className="border border-[#E5DFD3] rounded-lg overflow-hidden">
                        <table
                          className={`w-full table-fixed break-words [overflow-wrap:anywhere] text-xs border-collapse ${
                            isForeign ? 'text-left' : 'text-right'
                          }`}
                        >
                          <thead>
                            <tr className="bg-[#FAF8F5] border-b border-[#E5DFD3] text-[#52605B]">
                              <th className="p-2.5 font-semibold">
                                {isFr
                                  ? 'Critère (Approche par compétences)'
                                  : isEn
                                  ? 'Assessment Criterion'
                                  : 'معيار التقويم (منهاج الجيل الثاني)'}
                              </th>
                              <th className="p-2.5 font-semibold text-center w-28">
                                {isFr ? 'Barème' : isEn ? 'Points' : 'العلامة'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5DFD3]">
                            {latestExam.correction.situationCorrection.gradingGrid.map(
                              (row, gIdx) => (
                                <tr key={gIdx}>
                                  <td dir="auto" className="p-2.5 text-[#1A2421]">
                                    {row.criterion}
                                  </td>
                                  <td className="p-2.5 text-center font-mono tabular-nums font-bold text-[#065F46]">
                                    {row.points}
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </article>

                  {latestExam.sourceUrls && latestExam.sourceUrls.length > 0 && (
                    <div className="no-print bg-[#FAF8F5] border border-[#065F46]/25 rounded-2xl p-4 space-y-2">
                      <p className="text-xs font-bold text-[#065F46]">
                        روابط المصادر المستعان بها في إعداد الاختبار:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {latestExam.sourceUrls.map((src, idx) => {
                          let safeHref = '';
                          try {
                            const parsedUrl = new URL(src.uri);
                            if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
                              safeHref = parsedUrl.toString();
                            }
                          } catch {
                            safeHref = '';
                          }
                          if (!safeHref) return null;
                          return (
                            <a
                              key={idx}
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065F46] bg-white hover:bg-[#ECFDF5] border border-[#065F46]/30 rounded-lg px-2.5 py-1.5 transition-colors max-w-full"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{src.title || safeHref}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        ) : isSubmitting ? (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#065F46]/25 text-[#065F46] flex items-center justify-center mx-auto">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <h3 className="font-serif text-xl font-bold text-[#065F46]">
              جاري إعداد ورقة الاختبار والتصحيح لـ {selectedGrade.label}...
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              يتم الآن تصميم التمارين والوضعية الإدماجية وسلم التنقيط لمادة {subject}. يرجى الانتظار بضع ثوانٍ.
            </p>
          </div>
        ) : (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#FAF8F5] border border-[#E5DFD3] text-[#065F46] flex items-center justify-center mx-auto">
              <ClipboardList className="w-7 h-7" />
            </div>
            <h3 className="font-serif text-xl font-bold text-[#1A2421]">
              ورقة الاختبار الرسمية + التصحيح النموذجي
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              اختر نوع التقييم (تشخيصي، مرحلي، فرض، أو اختبار فصلي) وأدخل الدروس المقررة لتوليد موضوع اختبار جزائري رسمي بالترويسة الكاملة والوضعية الإدماجية مع صفحة التصحيح النموذجي وسلّم التنقيط.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
