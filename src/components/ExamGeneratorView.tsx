import React, { useEffect, useMemo, useState } from 'react';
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
  BookOpen,
  CheckSquare,
  HeartHandshake,
  LayoutTemplate,
  Square,
} from 'lucide-react';
import {
  SCHOOL_GRADES,
  detectForeignLanguage,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';
import { supabase, type OfficialTextRow } from '../supabase';
import type {
  AssessmentType,
  ExamAnswerSpace,
  ExamExercise,
  ExamPrefillRequest,
  GeneratedExam,
  OfficialLessonText,
} from '../types';
import { getSubjectTheme } from '../utils/subjectTheme';
import { SvgDiagramFrame } from './SvgDiagramFrame';

const ASSESSMENT_TYPES: AssessmentType[] = [
  'تقويم تشخيصي',
  'تقويم مرحلي',
  'فرض محروس',
  'اختبار الفصل الأول',
  'اختبار الفصل الثاني',
  'اختبار الفصل الثالث',
];

const TERM_OPTIONS = [
  'الفصل الأول',
  'الفصل الثاني',
  'الفصل الثالث',
  'جميع الفصول / مخصص',
];

const DURATIONS = [
  '45 دقيقة',
  'ساعة واحدة',
  'ساعة ونصف',
  'ساعتان',
];

const OFFICIAL_LEVEL_PREFIXES = new Set([
  '1AP',
  '2AP',
  '3AP',
  '4AP',
  '5AP',
  '1AM',
  '2AM',
  '3AM',
  '4AM',
]);

function getOfficialTextSubjectCandidates(subject: string): string[] {
  const s = subject.trim();
  if (!s) return [];
  if (s === 'التاريخ والجغرافيا' || s === 'التاريخ' || s === 'الجغرافيا') {
    return ['التاريخ', 'الجغرافيا', 'التاريخ والجغرافيا'];
  }
  if (s === 'التربية العلمية والتكنولوجية') {
    return ['التربية العلمية', 'التربية العلمية والتكنولوجية'];
  }
  if (s.includes('الطبيعية') || s.includes('الطبيعة')) {
    return ['العلوم الطبيعية', 'علوم الطبيعة والحياة'];
  }
  if (s.includes('الفيزيائ') || s.includes('الفيزياء')) {
    return ['العلوم الفيزيائية', 'العلوم الفيزيائية والتكنولوجيا', 'الفيزياء'];
  }
  if (s === 'اللغة العربية') {
    return ['اللغة العربية', 'قواعد اللغة والأساليب'];
  }
  return [s];
}

function getCurrentAcademicYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 8 ? `${year} / ${year + 1}` : `${year - 1} / ${year}`;
}

function inferTermFromAssessment(type: AssessmentType): string {
  if (type === 'اختبار الفصل الأول') return 'الفصل الأول';
  if (type === 'اختبار الفصل الثاني') return 'الفصل الثاني';
  if (type === 'اختبار الفصل الثالث') return 'الفصل الثالث';
  return 'جميع الفصول / مخصص';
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
  isEn: boolean,
  borderHex: string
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
      <div
        style={{ borderColor: borderHex }}
        className="my-2 border rounded-lg overflow-hidden bg-white"
      >
        <table
          className={`w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse text-xs print-table ${
            isForeign ? 'text-left' : 'text-right'
          }`}
        >
          <thead>
            <tr className="bg-[#F8FAFC]">
              {headers.map((header, hIdx) => (
                <th
                  key={hIdx}
                  dir="auto"
                  className="p-2 font-bold text-[#1A2421] border border-[#94A3B8]"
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
                  <td key={cIdx} className="p-2 border border-[#CBD5E1]">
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
        style={{ borderColor: borderHex }}
        className={`my-2 ${minHeightClass} w-full border rounded-lg bg-white px-3 py-2`}
      >
        <span className="text-[10px] font-semibold text-[#52605B] block">{boxLabel}</span>
      </div>
    );
  }

  const lineCount = Math.min(8, Math.max(2, space.lineCount || 2));
  return (
    <div className="pt-0.5 pb-1.5 space-y-1" aria-hidden="true">
      {Array.from({ length: lineCount }).map((_, lIdx) => (
        <div key={lIdx} className="h-7 border-b border-dotted border-[#64748B] w-full" />
      ))}
    </div>
  );
}

const CornerPencilSvg: React.FC<{ accentHex: string }> = ({ accentHex }) => (
  <svg
    viewBox="0 0 48 48"
    className="w-10 h-10 sm:w-11 sm:h-11 shrink-0"
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="21" fill="#FEF3C7" stroke={accentHex} strokeWidth="2" />
    <g transform="translate(24 24) rotate(-35) translate(-24 -24)">
      <rect x="20" y="10" width="8" height="22" rx="1.5" fill="#F59E0B" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="20" y="10" width="8" height="4.5" rx="1" fill="#FB7185" stroke="#1E293B" strokeWidth="1.2" />
      <polygon points="20,32 28,32 24,39" fill="#FDE68A" stroke="#1E293B" strokeWidth="1.4" />
      <polygon points="22.7,36.5 25.3,36.5 24,39" fill="#1E293B" />
    </g>
  </svg>
);

const CornerBookSvg: React.FC<{ accentHex: string; pastelHex: string }> = ({
  accentHex,
  pastelHex,
}) => (
  <svg
    viewBox="0 0 48 48"
    className="w-10 h-10 sm:w-11 sm:h-11 shrink-0"
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="21" fill={pastelHex} stroke={accentHex} strokeWidth="2" />
    <path
      d="M11 17 C15 15, 20 15.5, 24 18 L24 34 C20 31.5, 15 31.5, 11 33 Z"
      fill="#FFFFFF"
      stroke="#1E293B"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M37 17 C33 15, 28 15.5, 24 18 L24 34 C28 31.5, 33 31.5, 37 33 Z"
      fill="#FFFFFF"
      stroke="#1E293B"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <line x1="14" y1="21" x2="21" y2="21" stroke={accentHex} strokeWidth="1.5" strokeLinecap="round" />
    <line x1="14" y1="25" x2="21" y2="25" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="27" y1="21" x2="34" y2="21" stroke={accentHex} strokeWidth="1.5" strokeLinecap="round" />
    <line x1="27" y1="25" x2="34" y2="25" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const StarEncouragementSvg: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <polygon
      points="12,2 14.9,8.3 21.8,9.2 16.7,14 18,20.9 12,17.5 6,20.9 7.3,14 2.2,9.2 9.1,8.3"
      fill="#FBBF24"
      stroke="#B45309"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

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
    term?: string;
    lessonsCovered: string;
    officialLessonsContext?: string;
    duration: string;
    academicYear: string;
  }) => Promise<GeneratedExam | null>;
  isSubmitting: boolean;
  latestExam: GeneratedExam | null;
  savedExams: GeneratedExam[];
  onSelectSavedExam: (exam: GeneratedExam) => void;
  onDeleteSavedExam: (examId: string) => void;
  prefillRequest?: ExamPrefillRequest | null;
  onOpenRemedialPlan?: (context: {
    gradeId: GradeId;
    subject: string;
    title: string;
    content: string;
  }) => void;
  onOpenWallPoster?: (context: {
    gradeId: GradeId;
    subject: string;
    title: string;
    content: string;
  }) => void;
}

export const ExamGeneratorView: React.FC<ExamGeneratorViewProps> = ({
  selectedGrade,
  teacherName,
  schoolName,
  isGradeUnlocked,
  trialAvailable: _trialAvailable,
  onChangeGrade,
  onSelectGrade,
  onBuyGrade,
  onGenerate,
  isSubmitting,
  latestExam,
  savedExams,
  onSelectSavedExam,
  onDeleteSavedExam,
  prefillRequest,
  onOpenRemedialPlan,
  onOpenWallPoster,
}) => {
  const isPrep = selectedGrade.id === 'prep';
  const isPrimaryOrPrep = isPrep || selectedGrade.id.startsWith('p');
  const scaleOutOf = isPrimaryOrPrep ? 10 : 20;
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);

  const [assessmentType, setAssessmentType] = useState<AssessmentType>('اختبار الفصل الأول');
  const [term, setTerm] = useState<string>('الفصل الأول');
  const [subject, setSubject] = useState<string>(availableSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const [lessonsCovered, setLessonsCovered] = useState('');
  const [prefillLessonsContext, setPrefillLessonsContext] = useState('');
  const [duration, setDuration] = useState(isPrimaryOrPrep ? '45 دقيقة' : 'ساعة واحدة');
  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear);
  const [printMode, setPrintMode] = useState<'both' | 'exam' | 'correction'>('both');
  const [showCorrection, setShowCorrection] = useState(false);

  // Supabase official_texts selector state
  const [officialLessons, setOfficialLessons] = useState<OfficialLessonText[]>([]);
  const [selectedOfficialIds, setSelectedOfficialIds] = useState<string[]>([]);
  const [loadingOfficialLessons, setLoadingOfficialLessons] = useState(false);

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

  // Apply external prefill requests (e.g. from ListeningComprehensionPanel)
  useEffect(() => {
    if (!prefillRequest) return;
    if (prefillRequest.subject) {
      const validList = getSubjectsForGrade(selectedGrade.id);
      if (validList.includes(prefillRequest.subject)) {
        setSubject(prefillRequest.subject);
      } else {
        setSubject('__custom__');
        setCustomSubject(prefillRequest.subject);
      }
    }
    if (prefillRequest.assessmentType) {
      setAssessmentType(prefillRequest.assessmentType);
    }
    if (prefillRequest.term) {
      setTerm(prefillRequest.term);
    }
    if (prefillRequest.lessonsCovered) {
      setLessonsCovered(prefillRequest.lessonsCovered);
    }
    if (prefillRequest.officialLessonsContext) {
      setPrefillLessonsContext(prefillRequest.officialLessonsContext);
    }
    setSelectedOfficialIds([]);
  }, [prefillRequest?.requestId]);

  const canUseSelectedGrade = isGradeUnlocked;
  const effectiveSubject = subject === '__custom__' ? customSubject.trim() : subject;
  const activeSubjectTheme = getSubjectTheme(effectiveSubject || subject);

  // Fetch matching official_texts lessons for all 9 levels (1AP - 5AP & 1AM - 4AM)
  useEffect(() => {
    const levelCode = selectedGrade.codePrefix;
    const candidates = getOfficialTextSubjectCandidates(effectiveSubject);
    if (!OFFICIAL_LEVEL_PREFIXES.has(levelCode) || candidates.length === 0) {
      setOfficialLessons([]);
      setSelectedOfficialIds([]);
      return;
    }

    let cancelled = false;
    setLoadingOfficialLessons(true);

    (async () => {
      try {
        const { data, error } = await supabase
          .from('official_texts')
          .select('*')
          .eq('level', levelCode)
          .in('subject', candidates)
          .range(0, 2000)
          .order('lesson_order', { ascending: true });

        if (cancelled) return;
        if (error || !data) {
          setOfficialLessons([]);
          setSelectedOfficialIds([]);
          return;
        }
        const rows: OfficialLessonText[] = (data as OfficialTextRow[]).map((r) => ({
          id: String(r.id),
          level: String(r.level || levelCode),
          subject: String(r.subject || effectiveSubject),
          term: String(r.term || ''),
          lesson_order: Number(r.lesson_order) || 1,
          title: String(r.title || '').trim(),
          content: String(r.content || '').trim(),
          created_at: r.created_at ?? null,
        }));
        setOfficialLessons(rows);
        setSelectedOfficialIds([]);
      } finally {
        if (!cancelled) setLoadingOfficialLessons(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedGrade.codePrefix, effectiveSubject]);

  const syncFromSelectedIds = (nextIds: string[]) => {
    setSelectedOfficialIds(nextIds);
    const chosen = officialLessons.filter((item) => nextIds.includes(item.id));
    if (chosen.length > 0) {
      setLessonsCovered(chosen.map((item) => item.title).join('، '));
      setPrefillLessonsContext('');
    }
  };

  const toggleOfficialLesson = (lessonId: string) => {
    const exists = selectedOfficialIds.includes(lessonId);
    const nextIds = exists
      ? selectedOfficialIds.filter((id) => id !== lessonId)
      : [...selectedOfficialIds, lessonId];
    syncFromSelectedIds(nextIds);
  };

  const computedOfficialContext = useMemo(() => {
    const chosen = officialLessons.filter((item) => selectedOfficialIds.includes(item.id));
    if (chosen.length > 0) {
      return chosen
        .map((item) => `[${item.term || 'المنهاج'}] ${item.title}:\n${item.content}`)
        .join('\n\n---\n\n');
    }
    return prefillLessonsContext;
  }, [officialLessons, selectedOfficialIds, prefillLessonsContext]);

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
      term: term.trim(),
      lessonsCovered: lessonsCovered.trim(),
      officialLessonsContext: computedOfficialContext.trim() || undefined,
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
          className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="space-y-1.5 pb-3 border-b border-[#E5DFD3]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-bold text-[#065F46]">
                مولّد الاختبارات والفروض الرسمي الملون
              </h2>
              <span
                style={{
                  backgroundColor: activeSubjectTheme.pastelHex,
                  color: activeSubjectTheme.darkHex,
                  borderColor: activeSubjectTheme.borderHex,
                }}
                className="px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                <span>{activeSubjectTheme.icon}</span>
                <span>{activeSubjectTheme.label}</span>
              </span>
            </div>
            <p className="text-xs text-[#52605B]">
              ترويسة رسمية، إطار مزدوج ملون، رسومات مدرسية، هيكلة معتمدة (4 تمارين في الرياضيات / فهم + لغة في العربية) وتصحيح نموذجي.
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
                  {!isGradeUnlocked && (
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

          {/* Assessment Type & Term */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                نوع التقييم
              </label>
              <select
                value={assessmentType}
                onChange={(e) => {
                  const nextType = e.target.value as AssessmentType;
                  setAssessmentType(nextType);
                  setTerm(inferTermFromAssessment(nextType));
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
              >
                {ASSESSMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                الفصل الدراسي / المقطع
              </label>
              <select
                value={TERM_OPTIONS.includes(term) ? term : '__custom_term__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom_term__') {
                    setTerm(e.target.value);
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
              >
                {TERM_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                {!TERM_OPTIONS.includes(term) && (
                  <option value="__custom_term__">{term}</option>
                )}
              </select>
            </div>
          </div>

          {/* Subject Selection */}
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              {isPrep ? 'النشاط التربوي (منهاج التحضيري)' : 'المادة الدراسية'}
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
            >
              {availableSubjects.map((s) => {
                const st = getSubjectTheme(s);
                return (
                  <option key={s} value={s}>
                    {st.icon} {s}
                  </option>
                );
              })}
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

          {/* Official Lessons Picker from Supabase official_texts (for 1AP-5AP & 1AM-4AM) */}
          {OFFICIAL_LEVEL_PREFIXES.has(selectedGrade.codePrefix) && (
            <div
              style={{
                backgroundColor: activeSubjectTheme.pastelHex,
                borderColor: activeSubjectTheme.borderHex,
              }}
              className="border rounded-xl p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: activeSubjectTheme.darkHex }}
                  className="text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>اختيار الدروس الرسمية من المنهاج ({selectedGrade.codePrefix})</span>
                </span>
                {officialLessons.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => syncFromSelectedIds(officialLessons.map((l) => l.id))}
                      className="font-bold underline cursor-pointer text-[#1A2421]"
                    >
                      تحديد الكل
                    </button>
                    {selectedOfficialIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOfficialIds([]);
                          setLessonsCovered('');
                        }}
                        className="font-bold underline cursor-pointer text-[#B91C1C]"
                      >
                        مسح
                      </button>
                    )}
                  </div>
                )}
              </div>

              {loadingOfficialLessons ? (
                <div className="flex items-center gap-2 text-xs text-[#52605B] py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري جلب دروس المادة الرسمية...</span>
                </div>
              ) : officialLessons.length === 0 ? (
                <p className="text-[11px] text-[#52605B]">
                  لا توجد دروس مسجلة لهذه المادة في قاعدة البيانات حالياً — يمكنك كتابة الدروس يدوياً أدناه.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                  {officialLessons.map((lesson) => {
                    const checked = selectedOfficialIds.includes(lesson.id);
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => toggleOfficialLesson(lesson.id)}
                        className={`w-full text-right px-2.5 py-1.5 rounded-lg border text-xs transition-colors flex items-start gap-2 cursor-pointer ${
                          checked
                            ? 'bg-white border-[#1A2421]/30 font-bold text-[#1A2421] shadow-xs'
                            : 'bg-white/65 border-transparent hover:bg-white text-[#334155]'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare
                            style={{ color: activeSubjectTheme.primaryHex }}
                            className="w-4 h-4 shrink-0 mt-0.5"
                          />
                        ) : (
                          <Square className="w-4 h-4 shrink-0 mt-0.5 text-[#94A3B8]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{lesson.title}</div>
                          <div className="text-[10px] text-[#64748B] truncate">
                            {lesson.term} · درس {lesson.lesson_order}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Lessons / Units Covered */}
          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              الدروس أو الوحدات المقررة في الاختبار ({selectedOfficialIds.length > 0 ? `${selectedOfficialIds.length} محدد من المنهاج` : 'تُملأ تلقائياً أو يدوياً'})
            </label>
            <textarea
              rows={3}
              required
              value={lessonsCovered}
              onChange={(e) => setLessonsCovered(e.target.value)}
              placeholder="اختر الدروس من القائمة أعلاه أو اكتبها يدوياً هنا..."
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
              style={{
                backgroundColor: activeSubjectTheme.primaryHex,
              }}
              className="w-full min-h-[48px] px-5 py-3 hover:brightness-95 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition-all inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إعداد الموضوع الملون والتصحيح النموذجي...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>توليد الاختبار والتصحيح النموذجي</span>
                </>
              )}
            </button>
          )}

          {/* Direct Pedagogical Remedial Plan & A4 Wall Poster Shortcuts */}
          {(onOpenRemedialPlan || onOpenWallPoster) && (
            <div className="pt-2 border-t border-[#E5DFD3] space-y-2">
              <span className="block text-[11px] font-bold text-[#52605B]">
                أدوات بيداغوجية مساعدة لنفس الدرس أو المستوى:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {onOpenRemedialPlan && (
                  <button
                    type="button"
                    disabled={!effectiveSubject}
                    onClick={() => {
                      const firstChosen = officialLessons.find((l) =>
                        selectedOfficialIds.includes(l.id)
                      );
                      onOpenRemedialPlan({
                        gradeId: selectedGrade.id,
                        subject: effectiveSubject,
                        title:
                          firstChosen?.title ||
                          lessonsCovered.trim() ||
                          `معالجة في ${effectiveSubject}`,
                        content: firstChosen?.content || computedOfficialContext || '',
                      });
                    }}
                    className="min-h-[42px] px-3 py-2 bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#93C5FD] text-[#1D4ED8] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <HeartHandshake className="w-4 h-4 shrink-0" />
                    <span>توليد خطة معالجة بيداغوجية</span>
                  </button>
                )}

                {onOpenWallPoster && (
                  <button
                    type="button"
                    disabled={!effectiveSubject}
                    onClick={() => {
                      const firstChosen = officialLessons.find((l) =>
                        selectedOfficialIds.includes(l.id)
                      );
                      onOpenWallPoster({
                        gradeId: selectedGrade.id,
                        subject: effectiveSubject,
                        title:
                          firstChosen?.title ||
                          lessonsCovered.trim() ||
                          `خلاصة ${effectiveSubject}`,
                        content: firstChosen?.content || computedOfficialContext || '',
                      });
                    }}
                    className="min-h-[42px] px-3 py-2 bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#F59E0B]/60 text-[#92400E] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LayoutTemplate className="w-4 h-4 shrink-0" />
                    <span>تصميم معلقة جدارية A4</span>
                  </button>
                )}
              </div>
            </div>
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
                const exTheme = getSubjectTheme(ex.subject);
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
                      className="text-right min-w-0 flex-1 flex items-center gap-2"
                    >
                      <span className="text-base shrink-0">{exTheme.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#1A2421] truncate">
                          {ex.assessmentType} — {ex.subject}
                        </div>
                        <div className="text-[11px] text-[#52605B] truncate">
                          {ex.level} · على {ex.totalPoints} · {ex.duration}
                        </div>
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

      {/* Right Column: Official Colorful A4 Exam Sheet + Answer Key */}
      <div className="lg:col-span-7 print:col-span-12">
        {latestExam ? (
          <div className="space-y-5" data-print-mode={printMode}>
            {/* Print / Export Toolbar */}
            <div className="no-print flex flex-wrap items-center gap-2.5 bg-white border border-[#E5DFD3] rounded-2xl p-3.5">
              <button
                type="button"
                onClick={() => triggerPrint('both')}
                className="min-h-[44px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة / حفظ PDF</span>
              </button>

              <button
                type="button"
                onClick={() => triggerPrint('exam')}
                className="min-h-[44px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#065F46]" />
                <span>ورقة التلميذ فقط PDF</span>
              </button>

              <button
                type="button"
                onClick={() => triggerPrint('correction')}
                className="min-h-[44px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#065F46] border border-[#065F46]/40 text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>التصحيح النموذجي فقط PDF</span>
              </button>
            </div>

            {(() => {
              const examTheme = getSubjectTheme(latestExam.subject);
              const foreignLang = detectForeignLanguage(latestExam.subject);
              const isForeign = foreignLang !== null;
              const isFr = foreignLang === 'fr';
              const isEn = foreignLang === 'en';
              const sheetDir = isForeign ? 'ltr' : 'rtl';
              const pointsWord = isFr ? 'pts' : isEn ? 'pts' : 'نقاط';
              const twoPointsWord = isFr ? 'pts' : isEn ? 'pts' : 'نقطتان';

              return (
                <>
                  {/* SHEET 1: Official Colorful Algerian A4 Exam Subject */}
                  <article
                    dir={sheetDir}
                    style={{
                      borderColor: examTheme.primaryHex,
                      borderStyle: 'double',
                      borderWidth: '5px',
                    }}
                    className={`print-exam-sheet bg-white text-[#1A2421] rounded-2xl p-4 sm:p-7 shadow-sm print-only-area space-y-4 ${
                      isForeign ? 'text-left' : 'text-right'
                    }`}
                  >
                    {/* Official Ministry Top Heading with Corner School SVG Illustrations */}
                    <div className="flex items-center justify-between gap-2 pb-1 print-avoid-break">
                      <CornerPencilSvg accentHex={examTheme.primaryHex} />

                      <div className="text-center space-y-0.5 flex-1">
                        <p className="font-serif text-sm sm:text-base font-bold text-[#1A2421]">
                          {isFr
                            ? 'République Algérienne Démocratique et Populaire'
                            : isEn
                            ? "People's Democratic Republic of Algeria"
                            : 'الجمهورية الجزائرية الديمقراطية الشعبية'}
                        </p>
                        <p
                          style={{ color: examTheme.darkHex }}
                          className="font-serif text-xs sm:text-sm font-bold"
                        >
                          {isFr
                            ? "Ministère de l'Éducation Nationale"
                            : isEn
                            ? 'Ministry of National Education'
                            : 'وزارة التربية الوطنية'}
                        </p>
                      </div>

                      <CornerBookSvg
                        accentHex={examTheme.primaryHex}
                        pastelHex={examTheme.pastelHex}
                      />
                    </div>

                    {/* Calm Pastel Official Header Info Box (School, Teacher, Level, Subject, Duration) */}
                    <div
                      style={{
                        backgroundColor: examTheme.pastelHex,
                        borderColor: examTheme.borderHex,
                      }}
                      className="grid grid-cols-2 border-2 rounded-xl overflow-hidden text-xs sm:text-sm print-avoid-break"
                    >
                      <div
                        style={{ borderColor: examTheme.borderHex }}
                        className={`p-2.5 sm:p-3 space-y-1 ${
                          isForeign ? 'border-r' : 'border-l'
                        }`}
                      >
                        <div>
                          <span className="text-[#475569]">
                            {isFr ? 'Établissement : ' : isEn ? 'School: ' : 'المؤسسة: '}
                          </span>
                          <strong dir="auto" className="text-[#0F172A]">
                            {resolvedSchool}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#475569]">
                            {isFr ? 'Enseignant(e) : ' : isEn ? 'Teacher: ' : 'الأستاذ(ة): '}
                          </span>
                          <strong dir="auto" className="text-[#0F172A]">
                            {resolvedTeacher}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#475569]">
                            {isFr ? 'Niveau : ' : isEn ? 'Level: ' : 'المستوى: '}
                          </span>
                          <strong dir="auto" className="text-[#0F172A]">
                            {latestExam.level}
                          </strong>
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3 space-y-1">
                        <div>
                          <span className="text-[#475569]">
                            {isFr
                              ? 'Année scolaire : '
                              : isEn
                              ? 'School Year: '
                              : 'السنة الدراسية: '}
                          </span>
                          <strong className="font-mono tabular-nums text-[#0F172A]" dir="ltr">
                            {latestExam.academicYear}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#475569]">
                            {isFr ? 'Matière : ' : isEn ? 'Subject: ' : 'المادة: '}
                          </span>
                          <strong dir="auto" style={{ color: examTheme.darkHex }}>
                            {examTheme.icon} {latestExam.subject}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#475569]">
                            {isFr ? 'Durée : ' : isEn ? 'Duration: ' : 'المدة: '}
                          </span>
                          <strong dir="auto" className="text-[#0F172A]">
                            {latestExam.duration}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Blank Student Name, Class & Score Box in Soft Pastel Accent */}
                    <div
                      style={{
                        borderColor: examTheme.borderHex,
                        backgroundColor: '#FFFFFF',
                      }}
                      className="grid grid-cols-12 border-2 rounded-xl text-xs sm:text-sm print-avoid-break overflow-hidden"
                    >
                      <div
                        style={{ borderColor: examTheme.borderHex }}
                        className={`col-span-6 p-2.5 font-semibold ${
                          isForeign ? 'border-r' : 'border-l'
                        }`}
                      >
                        {isFr
                          ? 'Nom & Prénom : ........................................'
                          : isEn
                          ? 'Full Name: ............................................'
                          : 'اللقب والاسم: ...........................................'}
                      </div>
                      <div
                        style={{ borderColor: examTheme.borderHex }}
                        className={`col-span-3 p-2.5 font-semibold ${
                          isForeign ? 'border-r' : 'border-l'
                        }`}
                      >
                        {isFr
                          ? 'Classe : ..........'
                          : isEn
                          ? 'Class: ............'
                          : 'القسم: ............'}
                      </div>
                      <div
                        style={{
                          backgroundColor: examTheme.pastelHex,
                          color: examTheme.darkHex,
                        }}
                        className="col-span-3 p-2.5 font-bold text-center font-mono tabular-nums"
                      >
                        {isFr
                          ? `Note : .... / ${latestExam.totalPoints}`
                          : isEn
                          ? `Mark: .... / ${latestExam.totalPoints}`
                          : `العلامة: ..... / ${latestExam.totalPoints}`}
                      </div>
                    </div>

                    {/* Colorful Exam Title Banner */}
                    <div
                      style={{
                        borderColor: examTheme.primaryHex,
                        backgroundColor: examTheme.pastelHex,
                      }}
                      className="border-2 rounded-xl py-2.5 px-4 text-center print-avoid-break"
                    >
                      <h3
                        dir="auto"
                        style={{ color: examTheme.darkHex }}
                        className="font-serif text-lg sm:text-xl font-black"
                      >
                        {latestExam.assessmentType} في مادة {latestExam.subject}
                      </h3>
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
                        <section
                          style={{
                            borderColor: examTheme.borderHex,
                            backgroundColor: examTheme.pastelHex,
                          }}
                          className="border-2 rounded-xl p-4 sm:p-5 space-y-2.5"
                        >
                          <div
                            style={{ borderColor: examTheme.borderHex }}
                            className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b print-avoid-break"
                          >
                            <span
                              style={{
                                backgroundColor: examTheme.primaryHex,
                                color: '#FFFFFF',
                              }}
                              className="px-3 py-1 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                            >
                              <span>📖</span>
                              <span>{isFr ? 'Texte :' : isEn ? 'Text:' : 'السند (النص):'}</span>
                            </span>
                            {passageTitle && (
                              <h4
                                dir="auto"
                                className="font-serif text-base sm:text-lg font-bold text-[#0F172A]"
                              >
                                {passageTitle}
                              </h4>
                            )}
                          </div>
                          <div
                            dir="auto"
                            className="bg-white/85 rounded-lg p-3 sm:p-4 font-serif text-sm sm:text-base text-[#0F172A] leading-[2] whitespace-pre-line break-words border border-white"
                          >
                            {resolvedReadingBody}
                          </div>
                          {passageAttribution && (
                            <p
                              dir="auto"
                              className={`text-[11px] sm:text-xs font-semibold text-[#475569] pt-0.5 ${
                                isForeign ? 'text-right' : 'text-left'
                              }`}
                            >
                              — {passageAttribution}
                            </p>
                          )}
                        </section>
                      );
                    })()}

                    {/* Progressive Exercises with Colored Title Badges */}
                    <div className="space-y-4">
                      {latestExam.exercises.map((ex, idx) => (
                        <section
                          key={`${ex.title}-${idx}`}
                          style={{ borderColor: examTheme.borderHex }}
                          className="border-2 rounded-xl p-4 space-y-2.5 bg-white"
                        >
                          <div className="print-avoid-break space-y-2">
                            <div
                              style={{ borderColor: examTheme.borderHex }}
                              className="flex items-center justify-between gap-2 pb-2 border-b"
                            >
                              <h4
                                dir="auto"
                                style={{
                                  backgroundColor: examTheme.primaryHex,
                                  color: '#FFFFFF',
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-serif text-sm sm:text-base font-bold"
                              >
                                {ex.title}
                              </h4>
                              <span
                                style={{
                                  backgroundColor: examTheme.pastelHex,
                                  color: examTheme.darkHex,
                                  borderColor: examTheme.borderHex,
                                }}
                                className="font-mono tabular-nums text-xs sm:text-sm font-bold px-2.5 py-0.5 rounded-lg border shrink-0"
                              >
                                ({ex.points} {ex.points <= 2 ? twoPointsWord : pointsWord})
                              </span>
                            </div>

                            {ex.instructions && (
                              <p
                                dir="auto"
                                className="text-xs sm:text-sm font-semibold text-[#1A2421]"
                              >
                                {ex.instructions}
                              </p>
                            )}

                            {ex.svgDiagram && (
                              <SvgDiagramFrame svg={ex.svgDiagram} caption={ex.svgCaption} />
                            )}
                          </div>

                          <ol
                            className={`space-y-3 list-decimal text-xs sm:text-sm text-[#1A2421] leading-relaxed ${
                              isForeign ? 'pl-5' : 'pr-4'
                            }`}
                          >
                            {ex.questions.map((q, qIdx) => {
                              const rawBreakdown =
                                latestExam.correction?.exercises?.[idx]?.steps?.[qIdx]
                                  ?.pointsBreakdown || '';
                              const ptsMatch = rawBreakdown.match(
                                /(\d+(?:[.,]\d+)?)\s*(نقاط|نقطتان|نقطة|ن|pts?|pt)?/i
                              );
                              const safePointTag =
                                ptsMatch &&
                                !/\(\s*\d+(?:[.,]\d+)?\s*(ن|نقطة|نقاط|pts?|pt)\s*\)/i.test(q)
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
                                      <span
                                        style={{ color: examTheme.darkHex }}
                                        className="font-mono tabular-nums text-[11px] font-bold shrink-0"
                                      >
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
                                    isEn,
                                    examTheme.borderHex
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </section>
                      ))}

                      {/* Situation d'intégration with Colored Badge */}
                      <section
                        style={{
                          borderColor: examTheme.primaryHex,
                          backgroundColor: examTheme.pastelHex,
                        }}
                        className="border-2 rounded-xl p-4 space-y-3"
                      >
                        <div
                          style={{ borderColor: examTheme.borderHex }}
                          className="flex items-center justify-between gap-2 pb-2 border-b print-avoid-break"
                        >
                          <h4
                            dir="auto"
                            style={{
                              backgroundColor: examTheme.darkHex,
                              color: '#FFFFFF',
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-serif text-sm sm:text-base font-bold"
                          >
                            {latestExam.situationIntegration.title ||
                              (isFr
                                ? "Situation d'intégration"
                                : isEn
                                ? 'Situation of Integration'
                                : 'الوضعية الإدماجية')}
                          </h4>
                          <span
                            style={{
                              backgroundColor: '#FFFFFF',
                              color: examTheme.darkHex,
                              borderColor: examTheme.borderHex,
                            }}
                            className="font-mono tabular-nums text-xs sm:text-sm font-bold px-2.5 py-0.5 rounded-lg border shrink-0"
                          >
                            ({latestExam.situationIntegration.points} {pointsWord})
                          </span>
                        </div>

                        <div className="bg-white/90 rounded-lg p-3 sm:p-4 text-xs sm:text-sm leading-relaxed space-y-2.5 border border-white">
                          <div>
                            <span style={{ color: examTheme.darkHex }} className="font-bold">
                              {isFr ? 'Contexte : ' : isEn ? 'Context: ' : 'السياق: '}
                            </span>
                            <span dir="auto" className="whitespace-pre-line">
                              {latestExam.situationIntegration.context}
                            </span>
                          </div>

                          {latestExam.situationIntegration.support?.trim() && (
                            <div
                              style={{ borderColor: examTheme.borderHex }}
                              className="p-3 rounded-lg bg-white border"
                            >
                              <span style={{ color: examTheme.darkHex }} className="font-bold">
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
                            <span style={{ color: examTheme.darkHex }} className="font-bold">
                              {isFr ? 'Consigne : ' : isEn ? 'Task: ' : 'التعليمة: '}
                            </span>
                            <span dir="auto" className="whitespace-pre-line font-semibold">
                              {latestExam.situationIntegration.task}
                            </span>
                          </div>

                          {/* Dedicated Student Answer Writing Area */}
                          <div className="pt-2 space-y-1">
                            <span
                              style={{ color: examTheme.darkHex }}
                              className="text-xs font-bold block"
                            >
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
                                  className="h-7 border-b border-dotted border-[#64748B] w-full"
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </section>
                    </div>

                    {/* Encouraging Footer Ribbon with Star Illustration */}
                    <div
                      style={{
                        backgroundColor: examTheme.pastelHex,
                        borderColor: examTheme.borderHex,
                        color: examTheme.darkHex,
                      }}
                      className="border-2 rounded-xl py-2 px-4 flex items-center justify-center gap-2 font-serif text-sm sm:text-base font-black print-avoid-break"
                    >
                      <StarEncouragementSvg />
                      <span>
                        {isFr
                          ? 'Bon courage et réussite — بالتوفيق يا بطل ⭐'
                          : isEn
                          ? 'Best of luck — بالتوفيق يا بطل ⭐'
                          : 'بالتوفيق يا بطل ⭐'}
                      </span>
                      <StarEncouragementSvg />
                    </div>

                    <p className="text-center text-[10px] sm:text-[11px] font-semibold text-[#64748B] pt-0.5">
                      تم الإعداد بواسطة تطبيق رفيق الأستاذ الذكي
                    </p>
                  </article>

                  {/* Interactive Model Answer & Grading Rubric Toggle Bar */}
                  <div className="no-print bg-white border border-[#065F46]/30 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <div
                        style={{
                          backgroundColor: examTheme.pastelHex,
                          color: examTheme.darkHex,
                        }}
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3
                          style={{ color: examTheme.darkHex }}
                          className="font-serif text-base font-bold"
                        >
                          التصحيح النموذجي وسلّم التنقيط على {latestExam.totalPoints}
                        </h3>
                        <p className="text-[11px] text-[#52605B]">
                          مفصول تماماً عن ورقة التلميذ — يظهر في صفحة مستقلة عند الطباعة PDF.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowCorrection((prev) => !prev)}
                      aria-expanded={showCorrection}
                      style={{ backgroundColor: examTheme.primaryHex }}
                      className="min-h-[42px] px-4 py-2 hover:brightness-95 text-white text-xs sm:text-sm font-bold rounded-xl transition-all inline-flex items-center gap-2 shrink-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>
                        {showCorrection
                          ? 'إخفاء التصحيح النموذجي وسلم التنقيط'
                          : 'عرض التصحيح النموذجي وسلم التنقيط'}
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
                    style={{ borderColor: examTheme.primaryHex }}
                    className={`print-correction-sheet print-page-break break-before-page bg-white text-[#1A2421] rounded-2xl border-2 p-5 sm:p-8 shadow-sm print-only-area space-y-5 ${
                      showCorrection ? 'block' : 'hidden print:block'
                    } ${isForeign ? 'text-left' : 'text-right'}`}
                  >
                    <div
                      style={{ borderColor: examTheme.primaryHex }}
                      className="border-b-2 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print-avoid-break"
                    >
                      <div>
                        <h3
                          style={{ color: examTheme.darkHex }}
                          className="font-serif text-xl font-bold flex items-center gap-2"
                        >
                          <CheckCircle2 className="w-5 h-5 no-print" />
                          <span>
                            {isFr
                              ? `Corrigé type et barème de notation sur ${latestExam.totalPoints}`
                              : isEn
                              ? `Model Answer Key & Marking Scale (${latestExam.totalPoints} pts)`
                              : `التصحيح النموذجي وسلّم التنقيط على ${latestExam.totalPoints}`}
                          </span>
                        </h3>
                        <p dir="auto" className="text-xs sm:text-sm text-[#52605B]">
                          {latestExam.assessmentType} — {latestExam.subject} · {latestExam.level} ·{' '}
                          {resolvedTeacher}
                        </p>
                      </div>
                      <div
                        style={{
                          backgroundColor: examTheme.pastelHex,
                          color: examTheme.darkHex,
                          borderColor: examTheme.borderHex,
                        }}
                        className="font-mono tabular-nums text-sm font-bold px-3 py-1 rounded-lg border"
                      >
                        {isFr
                          ? `Total : ${latestExam.totalPoints} / ${latestExam.totalPoints}`
                          : isEn
                          ? `Total: ${latestExam.totalPoints} / ${latestExam.totalPoints}`
                          : `العلامة الكاملة: ${latestExam.totalPoints} / ${latestExam.totalPoints}`}
                      </div>
                    </div>

                    {/* Exercises Correction Table */}
                    <div
                      style={{ borderColor: examTheme.borderHex }}
                      className="border rounded-xl print-table-wrapper overflow-hidden"
                    >
                      <table
                        className={`w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse text-xs sm:text-sm print-table ${
                          isForeign ? 'text-left' : 'text-right'
                        }`}
                      >
                        <thead>
                          <tr
                            style={{ backgroundColor: examTheme.primaryHex }}
                            className="text-white"
                          >
                            <th
                              className={`p-2 sm:p-2.5 w-[22%] ${
                                isForeign ? 'border-r border-white/25' : 'border-l border-white/25'
                              }`}
                            >
                              {isFr ? 'Partie' : isEn ? 'Part' : 'المحور'}
                            </th>
                            <th
                              className={`p-2 sm:p-2.5 w-[48%] ${
                                isForeign ? 'border-r border-white/25' : 'border-l border-white/25'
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
                                isForeign ? 'border-r border-white/25' : 'border-l border-white/25'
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
                                style={{ color: examTheme.darkHex }}
                                className={`p-2 sm:p-3 font-bold break-words [overflow-wrap:anywhere] ${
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
                              <td
                                style={{ color: examTheme.darkHex }}
                                className="p-2 sm:p-3 text-center font-mono tabular-nums font-bold"
                              >
                                {exCorr.totalPoints} {isForeign ? 'pts' : 'ن'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Situation d'intégration Correction & Criteria Grid */}
                    <div
                      style={{ borderColor: examTheme.borderHex }}
                      className="border rounded-xl p-4 space-y-3 print-avoid-break"
                    >
                      <div
                        style={{ borderColor: examTheme.borderHex }}
                        className="flex items-center justify-between gap-2 border-b pb-2"
                      >
                        <h4
                          style={{ color: examTheme.darkHex }}
                          className="font-serif text-base font-bold"
                        >
                          {isFr
                            ? "Corrigé et grille d'évaluation (Situation d'intégration)"
                            : isEn
                            ? 'Situation of Integration — Model Answer & Rubric'
                            : 'تصحيح وشبكة تقييم الوضعية الإدماجية'}
                        </h4>
                        <span
                          style={{ color: examTheme.darkHex }}
                          className="font-mono tabular-nums text-xs font-bold"
                        >
                          {latestExam.situationIntegration.points} {pointsWord}
                        </span>
                      </div>

                      <div
                        style={{
                          backgroundColor: examTheme.pastelHex,
                          borderColor: examTheme.borderHex,
                        }}
                        className="p-3 rounded-lg border text-xs sm:text-sm leading-relaxed whitespace-pre-line"
                      >
                        <span
                          style={{ color: examTheme.darkHex }}
                          className="font-bold block mb-1"
                        >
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

                      <div
                        style={{ borderColor: examTheme.borderHex }}
                        className="border rounded-lg overflow-hidden"
                      >
                        <table
                          className={`w-full table-fixed break-words [overflow-wrap:anywhere] text-xs border-collapse ${
                            isForeign ? 'text-left' : 'text-right'
                          }`}
                        >
                          <thead>
                            <tr
                              style={{ backgroundColor: examTheme.pastelHex }}
                              className="border-b border-[#E5DFD3] text-[#1E293B]"
                            >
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
                                  <td
                                    style={{ color: examTheme.darkHex }}
                                    className="p-2.5 text-center font-mono tabular-nums font-bold"
                                  >
                                    {row.points}
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <p className="text-center text-[10px] sm:text-[11px] font-semibold text-[#64748B] pt-1">
                      تم الإعداد بواسطة تطبيق رفيق الأستاذ الذكي
                    </p>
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
            <div
              style={{
                backgroundColor: activeSubjectTheme.pastelHex,
                borderColor: activeSubjectTheme.borderHex,
                color: activeSubjectTheme.darkHex,
              }}
              className="w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto"
            >
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <h3
              style={{ color: activeSubjectTheme.darkHex }}
              className="font-serif text-xl font-bold"
            >
              جاري إعداد ورقة الاختبار والتصحيح لـ {selectedGrade.label}...
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              يتم الآن تصميم التمارين والوضعية الإدماجية وسلم التنقيط لمادة {effectiveSubject || subject}. يرجى الانتظار بضع ثوانٍ.
            </p>
          </div>
        ) : (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-10 text-center space-y-3">
            <div
              style={{
                backgroundColor: activeSubjectTheme.pastelHex,
                borderColor: activeSubjectTheme.borderHex,
                color: activeSubjectTheme.darkHex,
              }}
              className="w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto"
            >
              <ClipboardList className="w-7 h-7" />
            </div>
            <h3 className="font-serif text-xl font-bold text-[#1A2421]">
              ورقة الاختبار الرسمية الملونة + التصحيح النموذجي
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
              اختر نوع التقييم، الفصل، وحدد الدروس من المنهاج الرسمي أو اكتبها يدوياً لتوليد موضوع اختبار جزائري ملون بإطار مزدوج ورسومات مدرسية مع التصحيح النموذجي على {scaleOutOf}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
