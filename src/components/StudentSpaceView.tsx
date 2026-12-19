import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lightbulb,
  Loader2,
  Lock,
  Medal,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
  Unlock,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  SCHOOL_GRADES,
  detectForeignLanguage,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
  type OfficialLevelCode,
} from '../constants/grades';
import { getCurriculumLessons } from '../constants/algerianCurriculumLessons';
import type {
  InteractiveGameQuestion,
  InteractiveLessonVisualData,
  LessonWorkedExample,
  MilestoneBadge,
  OfficialLessonText,
  QuestQuestion,
  ReadingCategoryKey,
  ReadingStoryItem,
  SimpleLessonExplanation,
  StudentFlashcardItem,
  StudentPracticeResult,
  StudentQuestProgressState,
  StudentStudyPlanResult,
  StudentSummaryResult,
  StudentTutorResult,
  StudyPlanPeriod,
} from '../types';
import { SvgDiagramFrame } from './SvgDiagramFrame';
import { StudentQuestMode, type StudentQuestStep } from './StudentQuestMode';
import { DigitalCertificateModal } from './DigitalCertificateModal';
import { ParentDashboardView } from './ParentDashboardView';
import { ReadingLibraryView } from './ReadingLibraryView';
import { TermExamSimulatorModal } from './TermExamSimulatorModal';
import { supabase, type OfficialTextRow } from '../supabase';
import {
  computeWeeklyEvaluation,
  loadStudentQuestProgress,
  recordQuestLessonCompletion,
} from '../utils/studentQuestProgress';
import {
  computeParentDashboardStats,
  loadAllTermExamResults,
  type CanonicalTermName,
} from '../utils/termExamSimulator';
import type { TermExamSubmissionResult } from '../types';

export type StudentToolTab =
  | 'quest'
  | 'reading'
  | 'parents'
  | 'summary'
  | 'practice'
  | 'tutor'
  | 'study_plan'
  | 'rewards';

const PRACTICE_TYPES = [
  'سلسلة تمارين للمراجعة المنزلية',
  'فرض منزلي تدريبي',
  'اختبار تجريبي للمراجعة',
];

export const ALGERIAN_STUDENT_MILESTONES: MilestoneBadge[] = [
  {
    id: 'badge_100',
    thresholdPoints: 100,
    title: 'بطل البداية والاجتهاد',
    symbol: '🏅',
    description: 'أول 100 نقطة في رحلة التميز! بداية مشوار الانضباط والتفوق الدراسي.',
    colorScheme: 'emerald',
  },
  {
    id: 'badge_200',
    thresholdPoints: 200,
    title: 'نجم المثابرة والتركيز',
    symbol: '🌟',
    description: 'استيعاب المفاهيم ومذاكرة الدروس بانتظام وذكاء.',
    colorScheme: 'blue',
  },
  {
    id: 'badge_300',
    thresholdPoints: 300,
    title: 'عالم المستقبل الجزائري',
    symbol: '🚀',
    description: 'تمكن ممتاز من حل التمارين واستيعاب الوضعيات الإدماجية.',
    colorScheme: 'purple',
  },
  {
    id: 'badge_400',
    thresholdPoints: 400,
    title: 'فارس المعرفة والذكاء',
    symbol: '🏆',
    description: 'دقة عالية وسرعة في استرجاع القواعد وحل الأسئلة التطبيقية.',
    colorScheme: 'amber',
  },
  {
    id: 'badge_500',
    thresholdPoints: 500,
    title: 'قائد الامتياز المدرسي',
    symbol: '👑',
    description: 'نصف ألف نقطة! خطوة عملاقة نحو الصدارة والدرجات الكاملة.',
    colorScheme: 'gold',
  },
  {
    id: 'badge_600',
    thresholdPoints: 600,
    title: 'عبقري المنهاج الجزائري',
    symbol: '💡',
    description: 'شغف علمي متقد وتفوق ملحوظ في جميع المواد والأنشطة المقررة.',
    colorScheme: 'emerald',
  },
  {
    id: 'badge_700',
    thresholdPoints: 700,
    title: 'بطل الامتحانات والفروض',
    symbol: '🎖️',
    description: 'جاهزية قصوى لخوض الفروض والاختبارات الفصلية بكل ثقة واقتدار.',
    colorScheme: 'blue',
  },
  {
    id: 'badge_800',
    thresholdPoints: 800,
    title: 'سفير النخبة الوطنية',
    symbol: '🏛️',
    description: 'أداء دراسي استثنائي ونموذج يُحتذى به في القسم والمؤسسة.',
    colorScheme: 'purple',
  },
  {
    id: 'badge_900',
    thresholdPoints: 900,
    title: 'أسطورة التحصيل العلمي',
    symbol: '🌠',
    description: 'مرتبة الشرف العالية بفضل الجدية والمثابرة الصادقة.',
    colorScheme: 'amber',
  },
  {
    id: 'badge_1000',
    thresholdPoints: 1000,
    title: 'التاج الذهبي للتفوق المطلق',
    symbol: '🥇',
    description: 'القمة الذهبية! 1000 نقطة من العبقرية والتألق الجزائري الخالص.',
    colorScheme: 'gold',
  },
];

function playStudentGameAudio(tone: 'correct' | 'wrong' | 'fanfare') {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    if (tone === 'correct') {
      const freqs = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.connect(gain);
        gain.connect(ctx.destination);

        const start = now + idx * 0.08;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.2, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);

        osc.start(start);
        osc.stop(start + 0.32);
      });
    } else if (tone === 'wrong') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(170, now + 0.25);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      osc.start(now);
      osc.stop(now + 0.3);
    } else if (tone === 'fanfare') {
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.connect(gain);
        gain.connect(ctx.destination);

        const start = now + idx * 0.12;
        const dur = idx === notes.length - 1 ? 0.75 : 0.2;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.25, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.start(start);
        osc.stop(start + dur);
      });
    }
  } catch {
    // Ignore audio permission or playback errors
  }
}

function compressImageFile(
  file: File,
  onSuccess: (result: { dataUrl: string; base64: string; mimeType: string; name: string }) => void,
  onError: (msg: string) => void
) {
  const looksLikeImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
  if (!looksLikeImage) {
    onError('يرجى اختيار ملف صورة صالح (JPG, PNG, WEBP).');
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
    if (!rawDataUrl) return;

    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const commaIdx = compressedDataUrl.indexOf(',');
        const b64 = commaIdx !== -1 ? compressedDataUrl.slice(commaIdx + 1) : '';
        onSuccess({
          dataUrl: compressedDataUrl,
          base64: b64,
          mimeType: 'image/jpeg',
          name: file.name,
        });
      } else {
        const commaIdx = rawDataUrl.indexOf(',');
        const b64 = commaIdx !== -1 ? rawDataUrl.slice(commaIdx + 1) : '';
        onSuccess({
          dataUrl: rawDataUrl,
          base64: b64,
          mimeType: file.type || 'image/jpeg',
          name: file.name,
        });
      }
    };
    img.onerror = () => {
      onError('تعذر قراءة الصورة المحددة. يرجى اختيار صورة أخرى.');
    };
    img.src = rawDataUrl;
  };
  reader.readAsDataURL(file);
}

interface StudentSpaceViewProps {
  selectedGrade: GradeDefinition;
  onSelectGrade: (grade: GradeDefinition) => void;
  studentName: string;
  onChangeStudentName: (name: string) => void;
  isGradeUnlocked: boolean;
  trialAvailable: boolean;
  isAdmin: boolean;
  onUnlockGrade: () => void;
  onGenerateSummary: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    sourceText?: string;
    imageBase64?: string;
    imageMimeType?: string;
  }) => Promise<StudentSummaryResult | null>;
  onGeneratePractice: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    practiceType: string;
  }) => Promise<StudentPracticeResult | null>;
  onGenerateTutor: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    questionText: string;
    imageBase64: string;
    imageMimeType: string;
  }) => Promise<StudentTutorResult | null>;
  onGenerateStudyPlan: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    period: StudyPlanPeriod;
    focusNeeds: string;
    dailyHours: string;
  }) => Promise<StudentStudyPlanResult | null>;
  isSubmitting: boolean;
  latestSummary: StudentSummaryResult | null;
  latestPractice: StudentPracticeResult | null;
  latestTutor: StudentTutorResult | null;
  latestStudyPlan: StudentStudyPlanResult | null;
  savedSummaries: StudentSummaryResult[];
  savedPractices: StudentPracticeResult[];
  savedTutors: StudentTutorResult[];
  savedStudyPlans: StudentStudyPlanResult[];
  onSelectSummary: (item: StudentSummaryResult) => void;
  onSelectPractice: (item: StudentPracticeResult) => void;
  onSelectTutor: (item: StudentTutorResult) => void;
  onSelectStudyPlan: (item: StudentStudyPlanResult) => void;
  onDeleteSummary: (id: string) => void;
  onDeletePractice: (id: string) => void;
  onDeleteTutor: (id: string) => void;
  onDeleteStudyPlan: (id: string) => void;
  studentPoints: number;
  onAddPoints: (pointsToAdd: number, reason: string) => { newTotal: number; newMilestones: number[] };
  studentStars: number;
  onAddStars: (starsToAdd: number) => { newTotal: number };
  studentCompletedQuizzes: string[];
  onMarkQuizCompleted: (quizKey: string) => void;
  studentUnlockedBadges: string[];
  unlockedGradeIds?: GradeId[];
  onGenerateQuestChallenge?: (lesson: OfficialLessonText) => Promise<QuestQuestion[] | null>;
  onGenerateQuestFlashcards?: (lesson: OfficialLessonText) => Promise<StudentFlashcardItem[] | null>;
  onGenerateLessonInteractive?: (
    lesson: OfficialLessonText
  ) => Promise<InteractiveLessonVisualData | null>;
  onGenerateWorkedExample?: (
    lesson: OfficialLessonText,
    exampleIndex: number,
    previousQuestions?: string[]
  ) => Promise<LessonWorkedExample | null>;
  onGenerateSimpleExplanation?: (
    lesson: OfficialLessonText,
    variationSeed?: number
  ) => Promise<SimpleLessonExplanation | null>;
  onFetchReadingStory?: (
    category: ReadingCategoryKey,
    level: string,
    seed: number
  ) => Promise<ReadingStoryItem | null>;
  onDrillDownChange?: (isDrillDown: boolean) => void;
}

const QUEST_LEVELS: Array<{
  code: OfficialLevelCode;
  gradeId: GradeId;
  label: string;
  cycle: 'primary' | 'middle';
}> = [
  { code: '1AP', gradeId: 'p1', label: '1AP · الأولى ابتدائي', cycle: 'primary' },
  { code: '2AP', gradeId: 'p2', label: '2AP · الثانية ابتدائي', cycle: 'primary' },
  { code: '3AP', gradeId: 'p3', label: '3AP · الثالثة ابتدائي', cycle: 'primary' },
  { code: '4AP', gradeId: 'p4', label: '4AP · الرابعة ابتدائي', cycle: 'primary' },
  { code: '5AP', gradeId: 'p5', label: '5AP · الخامسة ابتدائي', cycle: 'primary' },
  { code: '1AM', gradeId: 'm1', label: '1AM · الأولى متوسط', cycle: 'middle' },
  { code: '2AM', gradeId: 'm2', label: '2AM · الثانية متوسط', cycle: 'middle' },
  { code: '3AM', gradeId: 'm3', label: '3AM · الثالثة متوسط', cycle: 'middle' },
  { code: '4AM', gradeId: 'm4', label: '4AM · الرابعة متوسط', cycle: 'middle' },
];

export const StudentSpaceView: React.FC<StudentSpaceViewProps> = ({
  selectedGrade,
  onSelectGrade,
  studentName,
  onChangeStudentName,
  isGradeUnlocked,
  trialAvailable: _trialAvailable,
  isAdmin,
  onUnlockGrade,
  onGenerateSummary,
  onGeneratePractice,
  onGenerateTutor,
  onGenerateStudyPlan,
  isSubmitting,
  latestSummary,
  latestPractice,
  latestTutor,
  latestStudyPlan,
  savedSummaries,
  savedPractices,
  savedTutors,
  savedStudyPlans,
  onSelectSummary,
  onSelectPractice,
  onSelectTutor,
  onSelectStudyPlan,
  onDeleteSummary,
  onDeletePractice,
  onDeleteTutor,
  onDeleteStudyPlan,
  studentPoints,
  onAddPoints,
  studentStars,
  onAddStars,
  studentCompletedQuizzes,
  onMarkQuizCompleted,
  studentUnlockedBadges,
  unlockedGradeIds,
  onGenerateQuestChallenge,
  onGenerateQuestFlashcards,
  onGenerateLessonInteractive,
  onGenerateWorkedExample,
  onGenerateSimpleExplanation,
  onFetchReadingStory,
  onDrillDownChange,
}) => {
  const [activeTab, setActiveTab] = useState<StudentToolTab>('quest');
  const [questStep, setQuestStep] = useState<StudentQuestStep>('subjects');
  const [questProgress, setQuestProgress] = useState<StudentQuestProgressState>(() =>
    loadStudentQuestProgress()
  );
  const [showDigitalCertificate, setShowDigitalCertificate] = useState(false);
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);
  const [subject, setSubject] = useState<string>(availableSubjects[0]);
  const [localError, setLocalError] = useState('');

  const isStrictQuestDrillDown = activeTab === 'quest' && questStep !== 'subjects';

  useEffect(() => {
    setQuestStep('subjects');
  }, [selectedGrade.id]);

  useEffect(() => {
    if (activeTab !== 'quest' && questStep !== 'subjects') {
      setQuestStep('subjects');
    }
  }, [activeTab, questStep]);

  useEffect(() => {
    onDrillDownChange?.(isStrictQuestDrillDown);
  }, [isStrictQuestDrillDown, onDrillDownChange]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, [questStep, activeTab]);

  const activeQuestLevelObj =
    QUEST_LEVELS.find((lvl) => lvl.gradeId === selectedGrade.id) ||
    QUEST_LEVELS[0];

  // Parent Dashboard & Term Exam Simulator State
  const [levelLessons, setLevelLessons] = useState<OfficialLessonText[]>([]);
  const [examResults, setExamResults] = useState<TermExamSubmissionResult[]>(() =>
    loadAllTermExamResults()
  );
  const [showExamSimulatorModal, setShowExamSimulatorModal] = useState(false);
  const [examSimulatorSubject, setExamSimulatorSubject] = useState<string>('');
  const [examSimulatorTerm, setExamSimulatorTerm] = useState<CanonicalTermName | string>('الفصل الأول');
  const [examSimulatorLessons, setExamSimulatorLessons] = useState<OfficialLessonText[]>([]);

  // Load level lessons for Parent Dashboard stats
  useEffect(() => {
    let cancelled = false;
    async function fetchAllLevelLessons() {
      try {
        const { data, error } = await supabase
          .from('official_texts')
          .select('*')
          .eq('level', activeQuestLevelObj.code)
          .range(0, 2000)
          .order('lesson_order', { ascending: true });
        if (!error && data && !cancelled) {
          const mapped: OfficialLessonText[] = (data as OfficialTextRow[]).map((r) => ({
            id: String(r.id),
            level: String(r.level || activeQuestLevelObj.code),
            subject: String(r.subject || 'مادة دراسية').trim(),
            term: String(r.term || 'المنهاج الرسمي').trim(),
            lesson_order: Number(r.lesson_order) || 1,
            title: String(r.title || 'درس').trim(),
            content: String(r.content || '').trim(),
            created_at: r.created_at ?? null,
          }));
          setLevelLessons(mapped);
        }
      } catch {
        // Fallback gracefully
      }
    }
    fetchAllLevelLessons();
    return () => {
      cancelled = true;
    };
  }, [activeQuestLevelObj.code]);

  const parentStats = useMemo(() => {
    return computeParentDashboardStats(
      questProgress,
      levelLessons,
      availableSubjects,
      examResults
    );
  }, [questProgress, levelLessons, availableSubjects, examResults]);

  const handleLaunchExamSimulator = (
    sub: string,
    termName: CanonicalTermName | string,
    specificLessons?: OfficialLessonText[]
  ) => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    setExamSimulatorSubject(sub);
    setExamSimulatorTerm(termName);
    const matchedLessons =
      specificLessons && specificLessons.length > 0
        ? specificLessons
        : levelLessons.filter((l) => l.subject === sub);
    setExamSimulatorLessons(matchedLessons);
    setShowExamSimulatorModal(true);
  };

  const handleExamCompleted = (result: TermExamSubmissionResult) => {
    setExamResults((prev) => [result, ...prev.filter((e) => e.id !== result.id)]);
  };

  // Tab 1: Summary & Official 3-Term Catalog state
  const [selectedTerm, setSelectedTerm] = useState<'term1' | 'term2' | 'term3'>('term1');
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [activeLoadingLesson, setActiveLoadingLesson] = useState('');
  const summaryResultRef = useRef<HTMLDivElement | null>(null);

  const [summaryTitle, setSummaryTitle] = useState('');
  const [summarySourceText, setSummarySourceText] = useState('');
  const [summaryImageDataUrl, setSummaryImageDataUrl] = useState('');
  const [summaryImageBase64, setSummaryImageBase64] = useState('');
  const [summaryImageMimeType, setSummaryImageMimeType] = useState('');
  const [summaryImageName, setSummaryImageName] = useState('');
  const summaryImageInputRef = useRef<HTMLInputElement | null>(null);

  // 4-Stage Gamified Learning Journey state
  const [lessonStage, setLessonStage] = useState<1 | 2 | 3 | 4>(1);
  const [highestUnlockedStage, setHighestUnlockedStage] = useState<1 | 2 | 3 | 4>(1);
  const [stage3StudentAttempt, setStage3StudentAttempt] = useState('');
  const [stage3Compared, setStage3Compared] = useState(false);
  const [stage4StarsEarned, setStage4StarsEarned] = useState<number>(0);

  // Interactive Quiz state within Stage 2
  const [quizQuestionIndex, setQuizQuestionIndex] = useState(0);
  const [quizUserAnswers, setQuizUserAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<Record<string, boolean>>({});
  const [quizHintsShown, setQuizHintsShown] = useState<Record<string, boolean>>({});
  const [quizCompletedMessage, setQuizCompletedMessage] = useState('');

  // Tab 2: Practice state
  const [practiceTitle, setPracticeTitle] = useState('');
  const [practiceType, setPracticeType] = useState(PRACTICE_TYPES[0]);
  const [showSolutionsOnScreen, setShowSolutionsOnScreen] = useState(true);
  const [practicePrintMode, setPracticePrintMode] = useState<'both' | 'exam' | 'correction'>('both');
  const [claimedPractices, setClaimedPractices] = useState<Record<string, boolean>>({});

  // Tab 3: Tutor state
  const [tutorTitle, setTutorTitle] = useState('');
  const [tutorQuestion, setTutorQuestion] = useState('');
  const [tutorImageDataUrl, setTutorImageDataUrl] = useState('');
  const [tutorImageBase64, setTutorImageBase64] = useState('');
  const [tutorImageMimeType, setTutorImageMimeType] = useState('');
  const [tutorImageName, setTutorImageName] = useState('');
  const tutorImageInputRef = useRef<HTMLInputElement | null>(null);
  const [showMiniHint, setShowMiniHint] = useState(false);
  const [showMiniAnswer, setShowMiniAnswer] = useState(false);
  const [claimedTutors, setClaimedTutors] = useState<Record<string, boolean>>({});

  // Tab 4: Study Plan state
  const [planPeriod, setPlanPeriod] = useState<StudyPlanPeriod>('weekly');
  const [planFocusNeeds, setPlanFocusNeeds] = useState('');
  const [planDailyHours, setPlanDailyHours] = useState('ساعتان إلى 3 ساعات يومياً');

  // Tab 5: Rewards & Honor Certificate Modal state
  const [activeCertificateBadge, setActiveCertificateBadge] = useState<MilestoneBadge | null>(null);
  const [certificateCopiedMsg, setCertificateCopiedMsg] = useState('');
  const [milestoneCelebrationBanner, setMilestoneCelebrationBanner] = useState('');

  useEffect(() => {
    const validList = getSubjectsForGrade(selectedGrade.id);
    if (!validList.includes(subject)) {
      setSubject(validList[0]);
    }
  }, [selectedGrade.id, subject]);

  useEffect(() => {
    setQuizQuestionIndex(0);
    setQuizUserAnswers({});
    setQuizSubmitted({});
    setQuizHintsShown({});
    setQuizCompletedMessage('');
    setLessonStage(1);
    setHighestUnlockedStage(1);
    setStage3StudentAttempt('');
    setStage3Compared(false);
    setStage4StarsEarned(0);
  }, [latestSummary?.id]);

  useEffect(() => {
    setShowMiniHint(false);
    setShowMiniAnswer(false);
  }, [latestTutor?.id]);

  const canUseGrade = isGradeUnlocked || isAdmin;
  const curriculumCatalog = React.useMemo(
    () => getCurriculumLessons(selectedGrade.id, subject),
    [selectedGrade.id, subject]
  );

  const normalizedSearch = catalogSearchQuery.trim().toLowerCase();
  const displayedCatalogLessons = React.useMemo(() => {
    if (!normalizedSearch) {
      return curriculumCatalog[selectedTerm].map((lesson) => ({
        term: selectedTerm,
        termLabel:
          selectedTerm === 'term1'
            ? 'الفصل الأول'
            : selectedTerm === 'term2'
              ? 'الفصل الثاني'
              : 'الفصل الثالث',
        title: lesson,
      }));
    }
    const allTerms: Array<{ key: 'term1' | 'term2' | 'term3'; label: string }> = [
      { key: 'term1', label: 'الفصل الأول' },
      { key: 'term2', label: 'الفصل الثاني' },
      { key: 'term3', label: 'الفصل الثالث' },
    ];
    return allTerms.flatMap((t) =>
      curriculumCatalog[t.key]
        .filter((lesson) => lesson.toLowerCase().includes(normalizedSearch))
        .map((lesson) => ({
          term: t.key,
          termLabel: t.label,
          title: lesson,
        }))
    );
  }, [curriculumCatalog, selectedTerm, normalizedSearch]);

  // Active quiz generator from summary (3 fast-challenge MCQs for Stage 2)
  const effectiveQuiz: InteractiveGameQuestion[] = React.useMemo(() => {
    if (latestSummary?.interactiveQuiz && latestSummary.interactiveQuiz.length > 0) {
      return latestSummary.interactiveQuiz.slice(0, 3);
    }
    if (latestSummary?.quickSelfCheck && latestSummary.quickSelfCheck.length > 0) {
      return latestSummary.quickSelfCheck.slice(0, 3).map((q, idx) => ({
        id: `synth_${latestSummary.id}_${idx}`,
        type: 'mcq' as const,
        question: q.question,
        options: [q.answer, 'خيار بديل غير دقيق', 'معلومة تخالف القاعدة', 'جميع الخيارات خاطئة'],
        correctAnswer: q.answer,
        explanation: `الإجابة الصحيحة المعتمدة هي: ${q.answer}`,
      }));
    }
    return [];
  }, [latestSummary]);

  const quizKey = latestSummary ? `quiz_${latestSummary.id}` : '';

  const triggerSimplePrint = (docTitle: string) => {
    const previousTitle = document.title;
    document.title = docTitle.replace(/[\\/:*?"<>|]/g, '-').trim() || 'ملف-التلميذ';
    window.print();
    setTimeout(() => {
      document.title = previousTitle;
    }, 500);
  };

  const triggerPracticePrint = (mode: 'exam' | 'correction' | 'both') => {
    if (!latestPractice) return;
    const previousTitle = document.title;
    const prefix = mode === 'correction' ? 'حل-التمارين' : latestPractice.practiceType;
    document.title = `${prefix}-${latestPractice.subject}-${latestPractice.level}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    setPracticePrintMode(mode);
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = previousTitle;
        setPracticePrintMode('both');
      }, 500);
    }, 120);
  };

  const handleSelectCatalogLesson = async (lessonTitle: string) => {
    if (!lessonTitle.trim() || isSubmitting) return;
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    setLocalError('');
    setSummaryTitle(lessonTitle);
    setActiveLoadingLesson(lessonTitle);
    window.setTimeout(() => {
      summaryResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    try {
      await onGenerateSummary({
        gradeId: selectedGrade.id,
        subject,
        level: selectedGrade.label,
        title: lessonTitle.trim(),
      });
    } finally {
      setActiveLoadingLesson('');
    }
  };

  const handleSummarySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summaryTitle.trim()) {
      setLocalError('يرجى كتابة عنوان الدرس المطلوب تلخيصه أو اختياره من الفهرس الرسمي.');
      return;
    }
    setLocalError('');
    setActiveLoadingLesson(summaryTitle.trim());
    window.setTimeout(() => {
      summaryResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    try {
      await onGenerateSummary({
        gradeId: selectedGrade.id,
        subject,
        level: selectedGrade.label,
        title: summaryTitle.trim(),
        sourceText: summarySourceText.trim(),
        imageBase64: summaryImageBase64,
        imageMimeType: summaryImageMimeType,
      });
    } finally {
      setActiveLoadingLesson('');
    }
  };

  const handlePracticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!practiceTitle.trim()) {
      setLocalError('يرجى كتابة عنوان درس أو موضوع التمارين.');
      return;
    }
    setLocalError('');
    await onGeneratePractice({
      gradeId: selectedGrade.id,
      subject,
      level: selectedGrade.label,
      title: practiceTitle.trim(),
      practiceType,
    });
  };

  const handleTutorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorQuestion.trim() && !tutorImageBase64) {
      setLocalError('يرجى إرفاق صورة التمرين أو كتابة نص المسألة المطلوب شرحها.');
      return;
    }
    setLocalError('');
    await onGenerateTutor({
      gradeId: selectedGrade.id,
      subject,
      level: selectedGrade.label,
      title: tutorTitle.trim() || 'شرح تمرين أو درس',
      questionText: tutorQuestion.trim(),
      imageBase64: tutorImageBase64,
      imageMimeType: tutorImageMimeType,
    });
  };

  const handleStudyPlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const res = await onGenerateStudyPlan({
      gradeId: selectedGrade.id,
      subject,
      level: selectedGrade.label,
      period: planPeriod,
      focusNeeds: planFocusNeeds.trim(),
      dailyHours: planDailyHours.trim(),
    });
    if (res) {
      const { newMilestones } = onAddPoints(15, 'إنشاء جدول مراجعة ذكي');
      if (newMilestones.length > 0) {
        playStudentGameAudio('fanfare');
        setMilestoneCelebrationBanner(`🎉 أحسنت! حققت وساماً جديداً عند ${newMilestones[newMilestones.length - 1]} نقطة!`);
      }
    }
  };

  // Stage Navigation & Quiz Interaction Handlers
  const scrollToStageContainer = () => {
    window.setTimeout(() => {
      summaryResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleUnlockStage2FromStage1 = () => {
    playStudentGameAudio('correct');
    if (effectiveQuiz.length > 0) {
      setHighestUnlockedStage((prev) => (prev < 2 ? 2 : prev));
      setLessonStage(2);
    } else {
      setHighestUnlockedStage((prev) => (prev < 3 ? 3 : prev));
      setLessonStage(3);
    }
    scrollToStageContainer();
  };

  const handleSelectQuizOption = (questionId: string, optionValue: string, isCorrect: boolean) => {
    if (quizSubmitted[questionId]) return;
    setQuizUserAnswers((prev) => ({ ...prev, [questionId]: optionValue }));
    setQuizSubmitted((prev) => ({ ...prev, [questionId]: true }));

    let milestoneToast = '';
    if (isCorrect) {
      playStudentGameAudio('correct');
      if (latestSummary) {
        const qRewardKey = `q_${latestSummary.id}_${questionId}`;
        if (!studentCompletedQuizzes.includes(qRewardKey)) {
          onMarkQuizCompleted(qRewardKey);
          const { newMilestones } = onAddPoints(
            10,
            `إجابة صحيحة في تحدي درس: ${latestSummary.title}`
          );
          if (newMilestones.length > 0) {
            milestoneToast = `🏆 مبروك! وصلت إلى محطة ${newMilestones[newMilestones.length - 1]} نقطة وفتحت وساماً جديداً!`;
          }
        }
      }
    } else {
      playStudentGameAudio('wrong');
    }

    const updatedSubmitted = { ...quizSubmitted, [questionId]: true };
    const updatedAnswers = { ...quizUserAnswers, [questionId]: optionValue };
    const allAnswered = effectiveQuiz.every((q) => updatedSubmitted[q.id]);

    if (allAnswered) {
      const correctCount = effectiveQuiz.filter(
        (q) => updatedAnswers[q.id]?.trim() === q.correctAnswer?.trim()
      ).length;
      setHighestUnlockedStage((prev) => (prev < 3 ? 3 : prev));
      playStudentGameAudio('fanfare');
      setQuizCompletedMessage(
        `🎉 أنهيت التحدي السريع بنجاح (${correctCount}/${effectiveQuiz.length} إجابات صحيحة)! تم فتح المرحلة 3: لغز التطبيق العملي 🧩`
      );
      if (milestoneToast) {
        setMilestoneCelebrationBanner(milestoneToast);
      }
    } else if (milestoneToast) {
      setMilestoneCelebrationBanner(milestoneToast);
    }
  };

  const handleResetQuiz = () => {
    setQuizQuestionIndex(0);
    setQuizUserAnswers({});
    setQuizSubmitted({});
    setQuizHintsShown({});
    setQuizCompletedMessage('');
  };

  const handleCompleteStage3AndEnterStage4 = () => {
    if (!latestSummary) return;
    const totalQ = effectiveQuiz.length;
    const correctCount = effectiveQuiz.filter(
      (q) => quizUserAnswers[q.id]?.trim() === q.correctAnswer?.trim()
    ).length;
    const earnedStars =
      totalQ > 0 && correctCount === totalQ ? 3 : correctCount >= 2 || totalQ === 0 ? 2 : 1;

    setStage4StarsEarned(earnedStars);

    const starRewardKey = `stars_${latestSummary.id}`;
    if (!studentCompletedQuizzes.includes(starRewardKey)) {
      onMarkQuizCompleted(starRewardKey);
      onAddStars(earnedStars);
    }
    if (quizKey && !studentCompletedQuizzes.includes(quizKey)) {
      onMarkQuizCompleted(quizKey);
      const { newMilestones } = onAddPoints(
        20,
        `إتمام رحلة تعلم درس: ${latestSummary.title}`
      );
      if (newMilestones.length > 0) {
        setMilestoneCelebrationBanner(
          `🏆 مبروك! وصلت إلى ${newMilestones[newMilestones.length - 1]} نقطة وفتحت وساماً وشهادة تفوق جديدة!`
        );
      }
    }

    playStudentGameAudio('fanfare');
    setHighestUnlockedStage(4);
    setLessonStage(4);
    scrollToStageContainer();
  };

  const handleClaimPracticePoints = (practiceId: string) => {
    if (claimedPractices[practiceId]) return;
    setClaimedPractices((prev) => ({ ...prev, [practiceId]: true }));
    const { newTotal, newMilestones } = onAddPoints(20, 'إكمال حل تمارين المراجعة');
    playStudentGameAudio('fanfare');
    if (newMilestones.length > 0) {
      setMilestoneCelebrationBanner(`🏆 مبروك! وصلت إلى ${newMilestones[newMilestones.length - 1]} نقطة وفتحت وساماً جديداً!`);
    }
  };

  const handleClaimTutorPoints = (tutorId: string) => {
    if (claimedTutors[tutorId]) return;
    setClaimedTutors((prev) => ({ ...prev, [tutorId]: true }));
    const { newTotal, newMilestones } = onAddPoints(20, 'فهم واستيعاب التمرين خطوة بخطوة');
    playStudentGameAudio('fanfare');
    if (newMilestones.length > 0) {
      setMilestoneCelebrationBanner(`🏆 مبروك! وصلت إلى ${newMilestones[newMilestones.length - 1]} نقطة وفتحت وساماً جديداً!`);
    }
  };

  // Next Milestone Calculation
  const nextMilestone =
    ALGERIAN_STUDENT_MILESTONES.find((m) => m.thresholdPoints > studentPoints) ||
    ALGERIAN_STUDENT_MILESTONES[ALGERIAN_STUDENT_MILESTONES.length - 1];
  const prevMilestoneThreshold =
    ALGERIAN_STUDENT_MILESTONES.slice()
      .reverse()
      .find((m) => m.thresholdPoints <= studentPoints)?.thresholdPoints || 0;
  const progressPercent = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        ((studentPoints - prevMilestoneThreshold) /
          Math.max(1, nextMilestone.thresholdPoints - prevMilestoneThreshold)) *
          100
      )
    )
  );

  const isBadgeUnlocked = (badge: MilestoneBadge) => {
    return studentPoints >= badge.thresholdPoints || studentUnlockedBadges.includes(badge.id);
  };

  const handleShareCertificate = (badge: MilestoneBadge) => {
    const sName = studentName.trim() || 'التلميذ(ة)';
    const text = `🌟 فخر واعتزاز! لقد حقق ${sName} وسام "${badge.title}" (${badge.symbol}) بمجموع ${studentPoints} نقطة في منصة رفيق الأستاذ والتلميذ الذكي للمنهاج الجزائري. 🇩🇿🏅`;
    if (navigator.share) {
      navigator.share({
        title: `شهادة تفوق: ${badge.title}`,
        text,
      }).catch(() => {
        // user cancelled share
      });
    } else {
      navigator.clipboard.writeText(text);
      setCertificateCopiedMsg('تم نسخ رسالة التكريم بنجاح! يمكنك إرسالها لوالديك عبر واتساب أو تيليغرام.');
      setTimeout(() => setCertificateCopiedMsg(''), 4000);
    }
  };

  const weeklyEvaluation = computeWeeklyEvaluation(questProgress);
  const weeklyCompletedCount = questProgress.weeklyCompletedIds.length;
  const weeklyTarget = questProgress.weeklyTarget || 5;
  const weeklyProgressPercent = Math.min(
    100,
    Math.round((weeklyCompletedCount / Math.max(1, weeklyTarget)) * 100)
  );

  const handleCompleteLessonQuest = (
    lesson: OfficialLessonText,
    correctCount: number,
    totalCount: number,
    wonChallenge: boolean
  ) => {
    const { nextProgress, justReachedWeeklyGoal, starsEarned } = recordQuestLessonCompletion(
      questProgress,
      lesson,
      correctCount,
      totalCount,
      wonChallenge
    );
    setQuestProgress(nextProgress);

    if (wonChallenge) {
      const questKey = `quest_${lesson.id}`;
      if (!studentCompletedQuizzes.includes(questKey)) {
        onMarkQuizCompleted(questKey);
        const { newMilestones } = onAddPoints(20, `اجتياز محطة: ${lesson.title}`);
        if (starsEarned > 0) {
          onAddStars(starsEarned);
        }
        if (newMilestones.length > 0) {
          setMilestoneCelebrationBanner(
            `🏆 مبروك! وصلت إلى ${newMilestones[newMilestones.length - 1]} نقطة وفتحت وساماً جديداً!`
          );
        }
      }
      if (justReachedWeeklyGoal) {
        setShowDigitalCertificate(true);
      }
    }
  };

  const weeklyBadgeStyles =
    weeklyEvaluation.tier === 'excellent'
      ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#F59E0B] text-[#92400E]'
      : weeklyEvaluation.tier === 'average'
        ? 'bg-[#EFF6FF] hover:bg-[#DBEAFE] border-[#1D4ED8]/45 text-[#1D4ED8]'
        : 'bg-[#FFF7ED] hover:bg-[#FFEDD5] border-[#EA580C]/45 text-[#9A3412]';

  return (
    <div className="space-y-4">
      {/* Interactive Hero Top Bar (الشريط العلوي التفاعلي + شريط اختيار الطور والمستوى) */}
      {/* Strictly hidden from DOM whenever the student advances past 'subjects' into 'terms' | 'lessons' | 'lesson_detail' */}
      {!isStrictQuestDrillDown && (
      <div className="no-print bg-white border border-[#DBEAFE] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#1D4ED8] flex items-center gap-2">
                <Gamepad2 className="w-6 h-6 shrink-0" />
                <span>فضاء التلميذ — مغامرة التعلم الذكية</span>
              </h1>
              <span className="text-xs font-bold text-[#52605B]">
                · المستوى: {activeQuestLevelObj.code}
              </span>
            </div>
            <div className="text-xs sm:text-sm text-[#52605B] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                البطل(ة):{' '}
                <strong className="text-[#1A2421]">
                  {studentName.trim() || 'أدخل اسمك أدناه'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-semibold text-[#1D4ED8]">
                {studentPoints} XP
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-semibold text-[#B45309]">
                {studentStars} ⭐
              </span>
            </div>
          </div>

          {/* Clickable Weekly Evaluation Badge + Unlock Status */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playStudentGameAudio('fanfare');
                setShowDigitalCertificate(true);
              }}
              className={`min-h-[46px] px-4 py-2 rounded-2xl border-2 text-xs sm:text-sm font-black inline-flex items-center gap-2.5 shadow-xs transition-all cursor-pointer ${weeklyBadgeStyles}`}
              title="اضغط لعرض الشهادة الرقمية الأسبوعية"
            >
              <span className="text-xl leading-none" aria-hidden="true">
                {weeklyEvaluation.badge}
              </span>
              <div className="text-right leading-tight">
                <span className="block text-[10px] font-semibold opacity-80">التقييم الأسبوعي</span>
                <span className="block">
                  {weeklyEvaluation.label}{' '}
                  <span className="tabular-nums">
                    ({weeklyEvaluation.hasAttempts ? `${weeklyEvaluation.accuracyPercent}%` : '0%'})
                  </span>
                </span>
              </div>
              <Award className="w-4 h-4 opacity-80 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('reading');
                setLocalError('');
              }}
              className="min-h-[46px] px-4 py-2 rounded-2xl border-2 border-[#D97706] bg-gradient-to-r from-[#FFFBEB] via-white to-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7] text-xs sm:text-sm font-black inline-flex items-center gap-2 shadow-xs transition-all cursor-pointer"
              title="مكتبة المطالعة والثقافة العامة"
            >
              <span className="text-xl" aria-hidden="true">📚</span>
              <div className="text-right leading-tight">
                <span className="block text-[10px] text-[#B45309] font-semibold">ثقافة وقصص</span>
                <span className="block font-black">مكتبة المطالعة</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('parents');
                setLocalError('');
              }}
              className="min-h-[46px] px-4 py-2 rounded-2xl border-2 border-[#059669] bg-gradient-to-r from-[#F0FDF4] via-white to-[#DCFCE7] text-[#065F46] hover:bg-[#DCFCE7] text-xs sm:text-sm font-black inline-flex items-center gap-2 shadow-xs transition-all cursor-pointer"
              title="لوحة متابعة الأولياء والمعدل التقديري"
            >
              <span className="text-xl" aria-hidden="true">📊</span>
              <div className="text-right leading-tight">
                <span className="block text-[10px] text-[#047857] font-semibold">متابعة الأولياء</span>
                <span className="block font-black">المعدل التقديري</span>
              </div>
            </button>

            {isGradeUnlocked || isAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFF6FF] border border-[#1D4ED8]/25 text-xs font-bold text-[#1D4ED8]">
                <Unlock className="w-3.5 h-3.5" />
                <span>{selectedGrade.shortLabel} مفعّلة 🔓</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onUnlockGrade}
                className="min-h-[42px] px-3.5 py-2 bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/50 text-[#92400E] text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>مقفل 🔒 — أدخل كود {activeQuestLevelObj.code}</span>
              </button>
            )}
          </div>
        </div>

        {/* Weekly Lesson Progress Bar (e.g., 3/5) */}
        <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-2xl p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold">
            <div className="flex items-center gap-2 text-[#1A2421]">
              <Target className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span>تقدّم إنجاز دروس الأسبوع</span>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              <span className="text-[#1D4ED8]">
                {weeklyCompletedCount} / {weeklyTarget} دروس
              </span>
              {weeklyCompletedCount >= weeklyTarget && (
                <button
                  type="button"
                  onClick={() => setShowDigitalCertificate(true)}
                  className="text-xs font-bold text-[#059669] hover:underline"
                >
                  افتح الشهادة الرقمية 🎓
                </button>
              )}
            </div>
          </div>
          <div
            className="w-full h-3 bg-white border border-[#D6CFC0] rounded-full overflow-hidden p-0.5"
            role="progressbar"
            aria-valuenow={weeklyCompletedCount}
            aria-valuemin={0}
            aria-valuemax={weeklyTarget}
          >
            <div
              className="h-full bg-gradient-to-l from-[#059669] to-[#1D4ED8] rounded-full transition-all duration-500"
              style={{ width: `${weeklyProgressPercent}%` }}
            />
          </div>
        </div>

        {/* Quick 9-Level Selector (1AP-5AP & 1AM-4AM) + Student Name Input */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-0.5 items-end">
          <div className="lg:col-span-7 space-y-1.5">
            <span className="block text-xs font-semibold text-[#1A2421]">
              اختر مستواك الدراسي (الابتدائي 1AP–5AP والمتوسط 1AM–4AM)
            </span>
            <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
              {QUEST_LEVELS.map((lvl) => {
                const isSelected = activeQuestLevelObj.code === lvl.code;
                const levelUnlocked =
                  isAdmin ||
                  (unlockedGradeIds ? unlockedGradeIds.includes(lvl.gradeId) : isSelected && isGradeUnlocked);
                return (
                  <button
                    key={lvl.code}
                    type="button"
                    onClick={() => {
                      const matched = getGradeById(lvl.gradeId);
                      if (matched) onSelectGrade(matched);
                    }}
                    title={lvl.label}
                    className={`min-h-[44px] px-1.5 py-1.5 rounded-xl border text-xs font-black transition-all tabular-nums cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      isSelected
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-xs'
                        : levelUnlocked
                          ? 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7] hover:bg-[#D1FAE5]'
                          : 'bg-[#FAF8F5] text-[#52605B] border-[#D6CFC0] hover:bg-[#EFF6FF] hover:border-[#1D4ED8]/50'
                    }`}
                  >
                    <span>{lvl.code}</span>
                    <span className="text-[10px] leading-none" aria-hidden="true">
                      {levelUnlocked ? '🔓' : '🔒'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-[#1A2421] mb-1">
              اسم التلميذ(ة)
            </label>
            <input
              type="text"
              maxLength={80}
              value={studentName}
              onChange={(e) => onChangeStudentName(e.target.value)}
              placeholder="مثال: أمين بن علي"
              className="w-full min-h-[42px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-[#1A2421] mb-1">
              المادة (للأدوات الإضافية)
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#1D4ED8]"
            >
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Milestone Celebration Banner */}
        {milestoneCelebrationBanner && (
          <div className="p-3 bg-[#ECFDF5] border border-[#059669]/30 rounded-xl text-xs sm:text-sm font-bold text-[#065F46] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#059669] shrink-0" />
              <span>{milestoneCelebrationBanner}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('rewards');
                  setMilestoneCelebrationBanner('');
                }}
                className="px-2.5 py-1 bg-[#059669] text-white text-xs rounded-lg font-semibold hover:bg-[#047857]"
              >
                معاينة الشهادة
              </button>
              <button
                type="button"
                onClick={() => setMilestoneCelebrationBanner('')}
                className="text-[#065F46] hover:text-[#047857] text-xs underline font-normal"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

        {/* 8 Student Tool Tabs (Quest + Reading Library + Parent Dashboard + Classic Tools) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('quest');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'quest'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#DBEAFE] hover:bg-[#DBEAFE]'
            }`}
          >
            <Gamepad2 className="w-4 h-4 shrink-0" />
            <span className="truncate">مغامرة الدروس</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('reading');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-black transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'reading'
                ? 'bg-[#047857] text-white border-[#047857] shadow-sm'
                : 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] hover:bg-[#D1FAE5]'
            }`}
          >
            <span aria-hidden="true">📚</span>
            <span className="truncate">مكتبة المطالعة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('parents');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-black transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'parents'
                ? 'bg-[#059669] text-white border-[#059669] shadow-sm'
                : 'bg-[#F0FDF4] text-[#065F46] border-[#86EFAC] hover:bg-[#DCFCE7]'
            }`}
          >
            <span aria-hidden="true">📊</span>
            <span className="truncate">متابعة الأولياء</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('summary');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'summary'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
            }`}
          >
            <BookOpenCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">ملخصات وكويز</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('practice');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'practice'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span className="truncate">تمارين بالحل</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('tutor');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'tutor'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
            }`}
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span className="truncate">اشرح لي بصورة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('study_plan');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'study_plan'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
            }`}
          >
            <CalendarDays className="w-4 h-4 shrink-0" />
            <span className="truncate">خطة المذاكرة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('rewards');
              setLocalError('');
            }}
            className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 text-center whitespace-nowrap ${
              activeTab === 'rewards'
                ? 'bg-[#D97706] text-white border-[#D97706] shadow-sm'
                : 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A] hover:bg-[#FEF3C7]'
            }`}
          >
            <Trophy className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span className="truncate">الأوسمة والشهادات</span>
          </button>
        </div>
      </div>
      )}

      {localError && (
        <div
          role="alert"
          className="no-print p-3.5 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/30 text-xs sm:text-sm text-[#991B1B]"
        >
          {localError}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOOL 0: Quest Mode Adventure Game (official_texts)                   */}
      {/* ==================================================================== */}
      {activeTab === 'quest' && (
        <StudentQuestMode
          activeLevelCode={activeQuestLevelObj.code}
          activeGradeId={activeQuestLevelObj.gradeId}
          canUseGrade={canUseGrade}
          onUnlockGrade={onUnlockGrade}
          questProgress={questProgress}
          onCompleteLessonQuest={handleCompleteLessonQuest}
          onFetchAiChallenge={async (lesson) =>
            onGenerateQuestChallenge ? onGenerateQuestChallenge(lesson) : null
          }
          onFetchAiFlashcards={async (lesson) =>
            onGenerateQuestFlashcards ? onGenerateQuestFlashcards(lesson) : null
          }
          onFetchLessonInteractive={async (lesson) =>
            onGenerateLessonInteractive ? onGenerateLessonInteractive(lesson) : null
          }
          onFetchWorkedExample={async (lesson, idx, prevQuestions) =>
            onGenerateWorkedExample ? onGenerateWorkedExample(lesson, idx, prevQuestions) : null
          }
          onFetchSimpleExplanation={async (lesson, seed) =>
            onGenerateSimpleExplanation ? onGenerateSimpleExplanation(lesson, seed) : null
          }
          studentName={studentName}
          controlledStep={questStep}
          onStepChange={setQuestStep}
          onOpenExamSimulator={(examSub, examTrm, examLsns) =>
            handleLaunchExamSimulator(examSub, examTrm, examLsns)
          }
        />
      )}

      {/* ==================================================================== */}
      {/* READING & CULTURE LIBRARY ("ركن المطالعة والثقافة العامة 📚🌟")       */}
      {/* ==================================================================== */}
      {activeTab === 'reading' && (
        <ReadingLibraryView
          initialLevel={activeQuestLevelObj.code}
          studentName={studentName}
          onBack={() => setActiveTab('quest')}
          onAddStudentPoints={onAddPoints}
          onFetchStory={onFetchReadingStory}
        />
      )}

      {/* ==================================================================== */}
      {/* PARENT DASHBOARD ("متابعة الأولياء 📊")                             */}
      {/* ==================================================================== */}
      {activeTab === 'parents' && (
        <ParentDashboardView
          stats={parentStats}
          studentName={studentName}
          levelCode={activeQuestLevelObj.code}
          levelLabel={selectedGrade.label}
          onOpenCertificate={() => setShowDigitalCertificate(true)}
          onLaunchExamSimulator={(examSub, examTrm) =>
            handleLaunchExamSimulator(examSub, examTrm)
          }
          onBackToStudentSpace={() => setActiveTab('quest')}
        />
      )}

      {/* ==================================================================== */}
      {/* TOOL 1: Lesson Summary + Interactive Gamified Quiz (+20 Pts)         */}
      {/* ==================================================================== */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Official 3-Term Algerian Curriculum Catalog + Free Search Bar */}
          <div className="no-print bg-white border border-[#DBEAFE] rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
              <div>
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8] flex items-center gap-2">
                  <BookOpen className="w-5 h-5 shrink-0" />
                  <span>فهرس دروس {subject} الرسمي ({selectedGrade.shortLabel})</span>
                </h2>
                <p className="text-xs text-[#52605B] mt-0.5">
                  اضغط على أي درس لتوليد شرح مبسط يغني عن دروس الدعم، مع مخطط بصري (SVG) وتمارين محلولة (لماذا وكيف؟) وكويز (+20 نقطة).
                </p>
              </div>

              {/* Free Search / Custom Lesson Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto md:min-w-[340px]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#52605B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogSearchQuery}
                    onChange={(e) => {
                      setCatalogSearchQuery(e.target.value);
                      setSummaryTitle(e.target.value);
                    }}
                    placeholder="ابحث عن درس أو اكتب عنوان درس مخصص..."
                    className="w-full min-h-[42px] pr-9 pl-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                {catalogSearchQuery.trim() && (
                  <button
                    type="button"
                    disabled={isSubmitting || !canUseGrade}
                    onClick={() => handleSelectCatalogLesson(catalogSearchQuery.trim())}
                    className="min-h-[42px] px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>شرح هذا الدرس</span>
                  </button>
                )}
              </div>
            </div>

            {/* 3 Term Switcher Buttons */}
            {!normalizedSearch && (
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'term1', label: 'الفصل الأول' },
                    { key: 'term2', label: 'الفصل الثاني' },
                    { key: 'term3', label: 'الفصل الثالث' },
                  ] as const
                ).map((termObj) => {
                  const count = curriculumCatalog[termObj.key].length;
                  const active = selectedTerm === termObj.key;
                  return (
                    <button
                      key={termObj.key}
                      type="button"
                      onClick={() => setSelectedTerm(termObj.key)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-xs'
                          : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      <span>{termObj.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#E5DFD3]/70 text-[#52605B]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Clickable Lesson Cards Grid */}
            {displayedCatalogLessons.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {displayedCatalogLessons.map((lessonItem, idx) => {
                  const isCurrentlyGenerating =
                    isSubmitting && activeLoadingLesson === lessonItem.title;
                  const isCurrentSelected = latestSummary?.title === lessonItem.title;
                  return (
                    <button
                      key={`${lessonItem.term}-${idx}-${lessonItem.title}`}
                      type="button"
                      disabled={isSubmitting || !canUseGrade}
                      onClick={() => handleSelectCatalogLesson(lessonItem.title)}
                      className={`text-right p-3 rounded-xl border transition-all flex items-center justify-between gap-2.5 group ${
                        isCurrentlyGenerating
                          ? 'bg-[#DBEAFE] border-[#1D4ED8] ring-2 ring-[#1D4ED8]/30'
                          : isCurrentSelected
                            ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                            : 'bg-[#FAF8F5] border-[#E5DFD3] hover:bg-[#EFF6FF] hover:border-[#1D4ED8]/50'
                      } disabled:opacity-70`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[10px] font-bold text-[#1D4ED8]/80">
                          {lessonItem.termLabel} — الدرس {idx + 1}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-[#1A2421] group-hover:text-[#1D4ED8] leading-snug line-clamp-2">
                          {lessonItem.title}
                        </div>
                      </div>
                      <span className="shrink-0 w-7 h-7 rounded-lg bg-white border border-[#DBEAFE] flex items-center justify-center text-[#1D4ED8] group-hover:bg-[#1D4ED8] group-hover:text-white transition-colors">
                        {isCurrentlyGenerating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-dashed border-[#D6CFC0] text-center space-y-2">
                <p className="text-xs text-[#52605B]">
                  لم نعثر على درس مطابق في الفهرس المختصر، يمكنك توليد شرح فوري لـ «{catalogSearchQuery}» مباشرة!
                </p>
                <button
                  type="button"
                  disabled={isSubmitting || !canUseGrade}
                  onClick={() => handleSelectCatalogLesson(catalogSearchQuery.trim())}
                  className="px-4 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>اشرح لي «{catalogSearchQuery.trim()}» الآن</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form Column (Custom Lesson / Photo / Text + Saved History) */}
          <div className="no-print lg:col-span-5 space-y-4">
            <form
              onSubmit={handleSummarySubmit}
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
            >
              <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8] flex items-center gap-2">
                  <span>طلب شرح درس مخصص أو بصورة</span>
                  <span className="text-[11px] font-normal bg-[#EFF6FF] text-[#1D4ED8] px-2 py-0.5 rounded-full border border-[#1D4ED8]/20">
                    +20 نقطة
                  </span>
                </h2>
                <p className="text-xs text-[#52605B]">
                  اكتب أي عنوان درس أو أرفق صورة من كتابك المدرسي وسيقوم الذكاء الاصطناعي بإعداد الشرح والرسم التوضيحي والتمارين المحلولة والكويز فوراً.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  عنوان الدرس المطلوب تلخيصه
                </label>
                <input
                  type="text"
                  required
                  value={summaryTitle}
                  onChange={(e) => setSummaryTitle(e.target.value)}
                  placeholder="مثال: مبرهنة فيتاغورس، كان وأخواتها، التنفس عند النبات..."
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="space-y-2">
                <input
                  ref={summaryImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    compressImageFile(
                      file,
                      (res) => {
                        setSummaryImageDataUrl(res.dataUrl);
                        setSummaryImageBase64(res.base64);
                        setSummaryImageMimeType(res.mimeType);
                        setSummaryImageName(res.name);
                      },
                      (err) => setLocalError(err)
                    );
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => summaryImageInputRef.current?.click()}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-dashed border-[#1D4ED8]/40 rounded-xl text-xs sm:text-sm font-semibold text-[#1D4ED8] cursor-pointer transition-colors flex items-center justify-center gap-2 text-center"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>📷 التقاط أو إرفاق صورة صفحة الكتاب المدرسي (اختياري)</span>
                </button>

                {summaryImageDataUrl && (
                  <div className="flex items-center justify-between gap-3 p-2.5 bg-[#FAF8F5] border border-[#1D4ED8]/30 rounded-xl">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={summaryImageDataUrl}
                        alt="معاينة صفحة الدرس المرفقة"
                        className="w-12 h-12 rounded-lg object-cover border border-[#D6CFC0] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1D4ED8] truncate">
                          {summaryImageName || 'صورة صفحة الدرس المرفقة'}
                        </p>
                        <p className="text-[11px] text-[#52605B]">
                          سيتم استخراج النص وتلخيصه بدقة 100%
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSummaryImageDataUrl('');
                        setSummaryImageBase64('');
                        setSummaryImageMimeType('');
                        setSummaryImageName('');
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#991B1B]/25 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1">
                  📋 الصق نص الدرس هنا (اختياري)
                </label>
                <textarea
                  rows={3}
                  value={summarySourceText}
                  onChange={(e) => setSummarySourceText(e.target.value)}
                  placeholder="الصق هنا نص القراءة أو فهم المنطوق أو الأنشودة من الكتاب المدرسي للحصول على تطابق حرفي 100%..."
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !canUseGrade}
                className="w-full min-h-[48px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ البحث في المنهاج الجزائري وتوليد الملخص والكويز...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>توليد الملخص الذكي والكويز التفاعلي (+20 نقطة)</span>
                  </>
                )}
              </button>
            </form>

            {/* Saved Summaries List */}
            {savedSummaries.length > 0 && (
              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#1A2421]">
                  ملخصاتك السابقة المحفوظة ({savedSummaries.length})
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {savedSummaries.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                        latestSummary?.id === item.id
                          ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                          : 'bg-[#FAF8F5] border-[#E5DFD3] hover:border-[#1D4ED8]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSummary(item)}
                        className="text-right flex-1 truncate font-semibold text-[#1A2421]"
                      >
                        {item.title} — ({item.subject})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSummary(item.id)}
                        className="text-[#991B1B] hover:text-[#7F1D1D] p-1"
                        title="حذف هذا الملخص"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Output Display Column */}
          <div ref={summaryResultRef} id="student-summary-result-area" className="lg:col-span-7 space-y-4">
            {isSubmitting && activeLoadingLesson ? (
              <div className="bg-white border-2 border-[#DBEAFE] rounded-2xl p-8 sm:p-10 text-center space-y-3 shadow-xs">
                <Loader2 className="w-10 h-10 text-[#1D4ED8] animate-spin mx-auto" />
                <h3 className="font-serif text-base sm:text-lg font-bold text-[#1D4ED8]">
                  جارٍ إعداد الحقيبة الذاتية لدرس: {activeLoadingLesson}
                </h3>
                <p className="text-xs text-[#52605B] max-w-md mx-auto leading-relaxed">
                  يتم الآن البحث في المنهاج الجزائري وتحضير الشرح المبسط، الرسم التوضيحي البصري (SVG)، التمارين التطبيقية بالحل المفصل (لماذا وكيف؟)، والكويز التفاعلي...
                </p>
              </div>
            ) : latestSummary ? (
              <div className="space-y-4">
                {/* 4-Stage Gamified Learning Journey Stepper */}
                <div className="no-print bg-white border-2 border-[#DBEAFE] rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#1D4ED8]">
                      <span>🚀 رحلة التعلّم الممتع: {latestSummary.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        triggerSimplePrint(`ملخص-${latestSummary.title}-${latestSummary.level}`)
                      }
                      className="min-h-[34px] px-3 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-[11px] sm:text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>طباعة الملخص PDF</span>
                    </button>
                  </div>

                  {/* 4 Interactive Stage Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { num: 1 as const, label: '1. اكتشاف الدرس 🗺️' },
                      { num: 2 as const, label: '2. تحدي الأسئلة 🎯' },
                      { num: 3 as const, label: '3. لغز التطبيق 🧩' },
                      { num: 4 as const, label: '4. تاج البطل 🏆' },
                    ].map((st) => {
                      const isActive = lessonStage === st.num;
                      const isUnlocked = st.num <= highestUnlockedStage;
                      const isCompleted = st.num < highestUnlockedStage;
                      return (
                        <button
                          key={st.num}
                          type="button"
                          disabled={!isUnlocked}
                          onClick={() => {
                            if (isUnlocked) setLessonStage(st.num);
                          }}
                          className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-center ${
                            isActive
                              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                              : isUnlocked
                              ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#DBEAFE] hover:bg-[#DBEAFE]'
                              : 'bg-[#FAF8F5] text-[#9CA3AF] border-[#E5DFD3] cursor-not-allowed'
                          }`}
                        >
                          {!isUnlocked ? (
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                          ) : isCompleted && !isActive ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                          ) : null}
                          <span className="truncate">{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ========================================================== */}
                {/* STAGE 2: FAST CHALLENGE (3 MCQs, +10 XP EACH)              */}
                {/* ========================================================== */}
                {lessonStage === 2 && effectiveQuiz.length > 0 && (
                  <div className="no-print bg-gradient-to-br from-[#1D4ED8]/5 via-[#EFF6FF] to-[#DBEAFE]/40 border-2 border-[#1D4ED8]/30 rounded-2xl p-5 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2 border-b border-[#1D4ED8]/20 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-9 h-9 rounded-xl bg-[#1D4ED8] text-white flex items-center justify-center font-bold text-lg shadow-xs">
                          🎯
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-[#1D4ED8] flex flex-wrap items-center gap-2">
                            <span>المرحلة 2: تحدي الأسئلة السريعة</span>
                            <span className="text-[11px] bg-[#059669] text-white px-2 py-0.5 rounded-full">
                              +10 نقاط XP لكل إجابة صحيحة
                            </span>
                          </h3>
                          <p className="text-[11px] text-[#52605B]">
                            أجب عن الأسئلة الثلاثة مباشرة لفتح المرحلة 3 (لغز التطبيق العملي 🧩)!
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleResetQuiz}
                        className="px-2.5 py-1 bg-white hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-lg text-xs font-semibold text-[#52605B] inline-flex items-center gap-1"
                        title="إعادة التحدي من البداية"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>إعادة</span>
                      </button>
                    </div>

                    {/* Quiz Progress & Question Tracker */}
                    <div className="flex items-center justify-between gap-3 text-xs font-bold">
                      <span className="text-[#1D4ED8]">
                        السؤال {quizQuestionIndex + 1} من {effectiveQuiz.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {effectiveQuiz.map((q, idx) => {
                          const isDone = quizSubmitted[q.id];
                          const isCorrect =
                            quizUserAnswers[q.id]?.trim() === q.correctAnswer?.trim();
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => setQuizQuestionIndex(idx)}
                              className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center transition-all ${
                                idx === quizQuestionIndex
                                  ? 'ring-2 ring-[#1D4ED8] ring-offset-1 font-extrabold'
                                  : ''
                              } ${
                                !isDone
                                  ? 'bg-white border border-[#D6CFC0] text-[#52605B]'
                                  : isCorrect
                                  ? 'bg-[#059669] text-white'
                                  : 'bg-[#DC2626] text-white'
                              }`}
                            >
                              {idx + 1}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Current Question Card */}
                    {effectiveQuiz[quizQuestionIndex] && (() => {
                      const curr = effectiveQuiz[quizQuestionIndex];
                      const isDone = Boolean(quizSubmitted[curr.id]);
                      const chosen = quizUserAnswers[curr.id];
                      const isCorrect = chosen?.trim() === curr.correctAnswer?.trim();
                      const options =
                        curr.options && curr.options.length > 0
                          ? curr.options
                          : curr.type === 'true_false'
                          ? ['صح', 'خطأ']
                          : [curr.correctAnswer, 'خيار غير صحيح'];

                      return (
                        <div className="bg-white rounded-xl p-4 border border-[#DBEAFE] space-y-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm sm:text-base font-bold text-[#1A2421] leading-relaxed">
                              {curr.question}
                            </p>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] shrink-0 border border-[#1D4ED8]/20">
                              اختيار من متعدد
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {options.map((opt, optIdx) => {
                              const isSelected = chosen === opt;
                              const isOptionCorrect = opt.trim() === curr.correctAnswer.trim();
                              let btnStyle =
                                'bg-[#FAF8F5] border-[#D6CFC0] text-[#1A2421] hover:bg-[#EFF6FF] hover:border-[#1D4ED8]';

                              if (isDone) {
                                if (isOptionCorrect) {
                                  btnStyle =
                                    'bg-[#ECFDF5] border-[#059669] text-[#065F46] font-bold ring-2 ring-[#059669]/30';
                                } else if (isSelected && !isOptionCorrect) {
                                  btnStyle =
                                    'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B] font-bold';
                                } else {
                                  btnStyle = 'bg-white/50 border-[#E5DFD3] text-[#71717A] opacity-60';
                                }
                              }

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={isDone}
                                  onClick={() =>
                                    handleSelectQuizOption(curr.id, opt, isOptionCorrect)
                                  }
                                  className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm text-right transition-all flex items-center justify-between gap-2 ${btnStyle}`}
                                >
                                  <span className="leading-snug">{opt}</span>
                                  {isDone && isOptionCorrect && (
                                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                                  )}
                                  {isDone && isSelected && !isOptionCorrect && (
                                    <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {curr.hint && !isDone && (
                            <div className="pt-1">
                              {quizHintsShown[curr.id] ? (
                                <p className="text-xs text-[#B45309] bg-[#FEF3C7]/60 border border-[#F59E0B]/30 rounded-lg p-2 flex items-center gap-1.5">
                                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                                  <span>تلميح: {curr.hint}</span>
                                </p>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuizHintsShown((prev) => ({ ...prev, [curr.id]: true }))
                                  }
                                  className="text-xs text-[#1D4ED8] hover:underline inline-flex items-center gap-1 font-semibold"
                                >
                                  <Lightbulb className="w-3 h-3" />
                                  <span>إظهار تلميح مساعد</span>
                                </button>
                              )}
                            </div>
                          )}

                          {isDone && (
                            <div
                              className={`p-3 rounded-xl text-xs sm:text-sm border leading-relaxed ${
                                isCorrect
                                  ? 'bg-[#ECFDF5] border-[#059669]/40 text-[#065F46]'
                                  : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]'
                              }`}
                            >
                              <div className="font-bold mb-1 flex items-center gap-1.5">
                                {isCorrect ? (
                                  <>
                                    <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                                    <span>إجابة صحيحة وممتازة! (+10 نقاط XP)</span>
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-4 h-4 text-[#DC2626]" />
                                    <span>إجابة غير دقيقة — إليك الشرح المبسط:</span>
                                  </>
                                )}
                              </div>
                              <p className="text-xs">{curr.explanation}</p>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-2 border-t border-[#DBEAFE]">
                            <button
                              type="button"
                              disabled={quizQuestionIndex === 0}
                              onClick={() => setQuizQuestionIndex((prev) => Math.max(0, prev - 1))}
                              className="px-3 py-1.5 bg-[#FAF8F5] disabled:opacity-40 hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                              <span>السابق</span>
                            </button>

                            <button
                              type="button"
                              disabled={quizQuestionIndex === effectiveQuiz.length - 1}
                              onClick={() =>
                                setQuizQuestionIndex((prev) =>
                                  Math.min(effectiveQuiz.length - 1, prev + 1)
                                )
                              }
                              className="px-3 py-1.5 bg-[#1D4ED8] disabled:opacity-40 hover:bg-[#1E40AF] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <span>السؤال التالي</span>
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {(quizCompletedMessage || highestUnlockedStage >= 3) && (
                      <div className="p-4 bg-[#ECFDF5] border-2 border-[#059669]/40 rounded-xl space-y-3 shadow-xs">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#065F46]">
                          <Trophy className="w-5 h-5 text-[#D97706] shrink-0" />
                          <span>
                            {quizCompletedMessage ||
                              'أحسنت! يمكنك الانتقال الآن إلى المرحلة 3: لغز التطبيق العملي 🧩'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setLessonStage(3);
                            scrollToStageContainer();
                          }}
                          className="w-full min-h-[44px] px-4 py-2.5 bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                        >
                          <span>انتقل إلى لغز التطبيق العملي 🧩</span>
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* ========================================================== */}
                {/* STAGE 3: PRACTICAL PUZZLE & SELF-COMPARISON                */}
                {/* ========================================================== */}
                {lessonStage === 3 && (
                  <div className="no-print bg-white border-2 border-[#F59E0B]/40 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                    <div className="flex items-center gap-2.5 border-b border-[#E5DFD3] pb-3">
                      <div className="w-9 h-9 rounded-xl bg-[#D97706] text-white flex items-center justify-center font-bold text-lg shadow-xs">
                        🧩
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#92400E]">
                          المرحلة 3: لغز التطبيق العملي والمقارنة الذكية
                        </h3>
                        <p className="text-[11px] text-[#52605B]">
                          اكتب محاولتك أولاً ثم قارنها مع الحل النموذجي المبسط (لماذا وكيف؟) لفتح تاج البطل 🏆
                        </p>
                      </div>
                    </div>

                    {(() => {
                      const mainExercise = latestSummary.practiceExercises?.[0];
                      const fallbackCheck = latestSummary.quickSelfCheck?.[0];
                      return (
                        <div className="space-y-4">
                          <div className="bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-xl p-4 space-y-2.5">
                            <div className="text-xs sm:text-sm font-bold text-[#92400E]">
                              {mainExercise?.title || 'تحدي التطبيق العملي للدرس'}
                            </div>
                            <p className="text-xs sm:text-sm font-semibold text-[#1A2421] leading-relaxed">
                              {mainExercise?.instructions ||
                                fallbackCheck?.question ||
                                `طبّق القاعدة الأساسية التي تعلمتها في درس "${latestSummary.title}" لحل هذا التمرين.`}
                            </p>
                            {mainExercise?.questions && mainExercise.questions.length > 0 && (
                              <ol className="space-y-1.5 text-xs sm:text-sm text-[#1A2421] pr-4 list-decimal">
                                {mainExercise.questions.map((qText, qIdx) => (
                                  <li key={qIdx} className="leading-relaxed">
                                    {qText}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </div>

                          <div className="space-y-2">
                            <label className="block text-xs font-bold text-[#1A2421]">
                              ✍️ اكتب محاولتك أو خطوات حلك هنا:
                            </label>
                            <textarea
                              rows={4}
                              value={stage3StudentAttempt}
                              onChange={(e) => setStage3StudentAttempt(e.target.value)}
                              placeholder="جرّب الإجابة بنفسك هنا قبل كشف الحل النموذجي..."
                              className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#D97706]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setStage3Compared(true);
                                playStudentGameAudio('correct');
                                setHighestUnlockedStage((prev) => (prev < 4 ? 4 : prev));
                              }}
                              className="w-full min-h-[44px] px-4 py-2.5 bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                            >
                              <Lightbulb className="w-4 h-4" />
                              <span>قارن إجابتي بالحل النموذجي المبسط 💡</span>
                            </button>
                          </div>

                          {stage3Compared && (
                            <div className="space-y-3 pt-2 border-t border-[#E5DFD3]">
                              {stage3StudentAttempt.trim() && (
                                <div className="bg-[#EFF6FF] border border-[#DBEAFE] rounded-xl p-3 space-y-1">
                                  <div className="text-xs font-bold text-[#1D4ED8]">
                                    📝 محاولتك المكتوبة:
                                  </div>
                                  <p className="text-xs text-[#1A2421] whitespace-pre-line leading-relaxed">
                                    {stage3StudentAttempt}
                                  </p>
                                </div>
                              )}

                              <div className="bg-[#ECFDF5] border border-[#059669]/30 rounded-xl p-4 space-y-2.5">
                                <div className="text-xs sm:text-sm font-bold text-[#065F46]">
                                  ✅ الحل النموذجي المبسط (خطوة بخطوة):
                                </div>
                                {mainExercise?.modelSolution && mainExercise.modelSolution.length > 0 ? (
                                  <div className="space-y-2">
                                    {mainExercise.modelSolution.map((sol, sIdx) => (
                                      <div
                                        key={sIdx}
                                        className="bg-white border border-[#059669]/25 rounded-lg p-2.5 space-y-1 text-xs"
                                      >
                                        <div className="font-bold text-[#1A2421]">• {sol.step}</div>
                                        <div className="text-[#065F46] bg-[#ECFDF5] px-2 py-1 rounded-md">
                                          <span className="font-bold">💡 لماذا وكيف؟ </span>
                                          {sol.explanationWhy}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-xs sm:text-sm text-[#065F46] font-semibold">
                                    {fallbackCheck?.answer ||
                                      'راجعت الدرس وطابقت حلك مع القاعدة الذهبية بنجاح!'}
                                  </p>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={handleCompleteStage3AndEnterStage4}
                                className="w-full min-h-[48px] px-4 py-3 bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                              >
                                <Crown className="w-5 h-5" />
                                <span>أتممت اللغز، افتح تاج البطل 🏆</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* ========================================================== */}
                {/* STAGE 4: HERO CROWN + MINI CERTIFICATE + PDF PRINT         */}
                {/* ========================================================== */}
                {lessonStage === 4 && (
                  <div className="no-print bg-gradient-to-br from-[#FFFBEB] via-white to-[#ECFDF5] border-2 border-[#F59E0B] rounded-2xl p-6 space-y-5 shadow-md text-center">
                    {(() => {
                      const totalQ = effectiveQuiz.length;
                      const correctCount = effectiveQuiz.filter(
                        (q) => quizUserAnswers[q.id]?.trim() === q.correctAnswer?.trim()
                      ).length;
                      const displayStars =
                        stage4StarsEarned ||
                        (totalQ > 0 && correctCount === totalQ ? 3 : correctCount >= 2 || totalQ === 0 ? 2 : 1);
                      const heroName = studentName.trim() || 'التلميذ(ة) المجتهد(ة)';
                      return (
                        <>
                          <div className="space-y-2">
                            <div className="flex items-center justify-center gap-1.5">
                              {Array.from({ length: displayStars }).map((_, idx) => (
                                <Star
                                  key={idx}
                                  className="w-9 h-9 text-[#F59E0B] fill-[#F59E0B] drop-shadow-xs"
                                />
                              ))}
                            </div>
                            <h3 className="font-serif text-xl sm:text-2xl font-black text-[#92400E]">
                              🏆 مبروك! تُوّجت بتاج البطل في هذا الدرس
                            </h3>
                            <p className="text-xs sm:text-sm text-[#065F46] font-semibold">
                              حصلت على {displayStars} نجوم ذهبية ⭐ ورصيدك الآن {studentPoints} نقطة XP و {studentStars} نجمة ذهبية!
                            </p>
                          </div>

                          {/* Mini Achievement Certificate */}
                          <div className="max-w-lg mx-auto bg-white border-4 border-double border-[#D97706] rounded-2xl p-5 space-y-2.5 shadow-xs">
                            <div className="text-[11px] font-bold text-[#B45309]">
                              الجمهورية الجزائرية الديمقراطية الشعبية — شهادة إنجاز مصغّرة
                            </div>
                            <div className="font-serif text-lg sm:text-xl font-black text-[#1D4ED8]">
                              {heroName}
                            </div>
                            <p className="text-xs text-[#1A2421] leading-relaxed">
                              أتم بنجاح وتفوق جميع مراحل درس{' '}
                              <span className="font-bold text-[#1D4ED8]">«{latestSummary.title}»</span>{' '}
                              في مادة <span className="font-bold">{latestSummary.subject}</span> ({latestSummary.level}).
                            </p>
                            <div className="flex items-center justify-center gap-4 pt-1 text-xs font-bold text-[#92400E]">
                              <span>⭐ النجوم: {displayStars}/3</span>
                              <span>•</span>
                              <span>🏆 النقاط: {studentPoints} XP</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                triggerSimplePrint(`ملخص-${latestSummary.title}-${latestSummary.level}`)
                              }
                              className="min-h-[46px] px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-2 shadow-sm"
                            >
                              <Printer className="w-4 h-4" />
                              <span>تحميل/طباعة ملخص الدرس كاملاً PDF للمراجعة 📄</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setActiveTab('rewards')}
                              className="min-h-[46px] px-4 py-2.5 bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B]/50 text-[#92400E] text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-2"
                            >
                              <Award className="w-4 h-4" />
                              <span>لوحة الأوسمة والشهادات 🏅</span>
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* ========================================================== */}
                {/* STAGE 1 (DISCOVERY CARDS) & FULL A4 PRINTABLE SUMMARY PAPER */}
                {/* ========================================================== */}
                <article
                  id="student-summary-paper"
                  className={`bg-white border border-[#E5DFD3] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm print:p-0 print:border-none print:shadow-none ${
                    lessonStage === 1 ? 'block' : 'hidden print:block'
                  }`}
                >
                  {/* Formal Algerian Header */}
                  <div className="border-b-2 border-[#1D4ED8] pb-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#52605B]">
                      <span>الجمهورية الجزائرية الديمقراطية الشعبية</span>
                      <span>وزارة التربية الوطنية — مناهج الجيل الثاني</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div>
                        <h2 className="font-serif text-xl sm:text-2xl font-black text-[#1D4ED8]">
                          بطاقة مراجعة وتلخيص: {latestSummary.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#1A2421] font-semibold">
                          المستوى: {latestSummary.level} | المادة: {latestSummary.subject}
                          {latestSummary.studentName ? ` | التلميذ(ة): ${latestSummary.studentName}` : ''}
                        </p>
                      </div>

                      <div className="text-left text-xs text-[#52605B]">
                        <span className="block font-semibold">تاريخ الإعداد</span>
                        <span>{new Date(latestSummary.createdAt).toLocaleDateString('ar-DZ')}</span>
                      </div>
                    </div>
                  </div>

                  {/* Learning Goals */}
                  {latestSummary.learningGoals && latestSummary.learningGoals.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1.5">
                        <Target className="w-4 h-4" />
                        <span>الأهداف التعليمية والمكتسبات المستهدفة</span>
                      </h3>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                        {latestSummary.learningGoals.map((goal, idx) => (
                          <li
                            key={idx}
                            className="bg-[#EFF6FF] border border-[#DBEAFE] rounded-xl p-2.5 flex items-start gap-2"
                          >
                            <span className="text-[#1D4ED8] font-bold">✓</span>
                            <span>{goal}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Verbatim Source Text Box (Algerian Official Text) */}
                  {latestSummary.verbatimSourceText && (
                    <section className="bg-[#FAF8F5] border-r-4 border-[#1D4ED8] border-y border-l border-[#E5DFD3] rounded-xl p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold text-[#1D4ED8] flex items-center gap-1.5">
                          <span>📖 النص والسند المعتمد في المنهاج الجزائري</span>
                          {latestSummary.isSuggestedText && (
                            <span className="text-[10px] bg-[#FEF3C7] text-[#92400E] px-1.5 py-0.5 rounded font-normal">
                              مقترح مطابق
                            </span>
                          )}
                        </h3>
                      </div>
                      {latestSummary.verbatimSourceText.trim().startsWith('📌') ? (
                        <div className="no-print bg-[#FEF3C7]/75 border border-[#D97706]/35 rounded-lg p-3 text-xs sm:text-sm font-medium text-[#92400E] leading-relaxed">
                          {latestSummary.verbatimSourceText}
                        </div>
                      ) : (
                        <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed whitespace-pre-line font-serif">
                          {latestSummary.verbatimSourceText}
                        </p>
                      )}
                      {latestSummary.sourceUrls && latestSummary.sourceUrls.length > 0 && (
                        <div className="no-print pt-2.5 border-t border-[#1D4ED8]/15 space-y-1.5">
                          <p className="text-[11px] font-bold text-[#1D4ED8]">
                            روابط المصادر المستخرجة:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {latestSummary.sourceUrls.map((src, idx) => {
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
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#1D4ED8]/25 rounded-lg px-2.5 py-1 transition-colors max-w-full truncate"
                                >
                                  <span className="truncate">{src.title || safeHref}</span>
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {/* Key Concepts Cards */}
                  {latestSummary.keyConcepts && latestSummary.keyConcepts.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                        المفاهيم والمصطلحات الأساسية
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {latestSummary.keyConcepts.map((item, idx) => (
                          <div
                            key={idx}
                            className="bg-white border border-[#E5DFD3] rounded-xl p-3 space-y-1"
                          >
                            <div className="font-bold text-xs sm:text-sm text-[#1D4ED8]">
                              {item.term}
                            </div>
                            <p className="text-xs text-[#1A2421] leading-relaxed">
                              {item.explanation}
                            </p>
                            {item.example && (
                              <p className="text-[11px] text-[#52605B] bg-[#FAF8F5] p-1.5 rounded-lg border border-[#E5DFD3]">
                                <span className="font-semibold text-[#1A2421]">مثال توضيحي:</span>{' '}
                                {item.example}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Structured Summary Sections */}
                  {latestSummary.structuredSummary && latestSummary.structuredSummary.length > 0 && (
                    <section className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                        عناصر الدرس المشروحة بتركيز
                      </h3>
                      <div className="space-y-3">
                        {latestSummary.structuredSummary.map((sec, sIdx) => (
                          <div
                            key={sIdx}
                            className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2"
                          >
                            <h4 className="text-xs sm:text-sm font-bold text-[#1A2421] flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-[#1D4ED8]" />
                              <span>{sec.sectionTitle}</span>
                            </h4>
                            <ul className="space-y-1.5 text-xs sm:text-sm text-[#1A2421] pr-3">
                              {sec.bullets.map((b, bIdx) => (
                                <li key={bIdx} className="list-disc list-inside leading-relaxed">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Comparison Table */}
                  {latestSummary.comparisonTable &&
                    latestSummary.comparisonTable.headers?.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                          {latestSummary.comparisonTable.tableTitle || 'جدول المقارنة والتصنيف'}
                        </h3>
                        <div className="overflow-x-auto rounded-xl border border-[#E5DFD3]">
                          <table className="w-full table-fixed break-words [overflow-wrap:anywhere] text-right text-xs">
                            <thead className="bg-[#EFF6FF] border-b border-[#E5DFD3] text-[#1D4ED8]">
                              <tr>
                                {latestSummary.comparisonTable.headers.map((h, hIdx) => (
                                  <th key={hIdx} className="p-2.5 font-bold">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5DFD3]">
                              {latestSummary.comparisonTable.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-[#FAF8F5]">
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="p-2.5 text-[#1A2421]">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    )}

                  {/* Rules to Memorize (Golden Rules) */}
                  {latestSummary.rulesToMemorize && latestSummary.rulesToMemorize.length > 0 && (
                    <section className="bg-[#ECFDF5] border border-[#059669]/30 rounded-xl p-4 space-y-2">
                      <h3 className="text-xs font-bold text-[#065F46] flex items-center gap-1.5">
                        <Star className="w-4 h-4 text-[#059669]" />
                        <span>القواعد الذهبية للحفظ والاستظهار</span>
                      </h3>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-[#065F46] font-medium">
                        {latestSummary.rulesToMemorize.map((rule, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-bold">★</span>
                            <span className="leading-relaxed">{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Visual SVG Diagram & Illustration */}
                  {latestSummary.svgDiagram && (
                    <section className="space-y-2 print-avoid-break">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1.5">
                        <span>🎨 الرسم التوضيحي والمخطط البصري للدرس</span>
                      </h3>
                      <SvgDiagramFrame
                        svg={latestSummary.svgDiagram}
                        caption={latestSummary.svgCaption || `مخطط بصري توضيحي لدرس: ${latestSummary.title}`}
                      />
                    </section>
                  )}

                  {/* Stage 1 CTA Button -> Unlock & Move to Stage 2 */}
                  <div className="no-print pt-4 border-t border-[#E5DFD3] flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[#52605B]">
                      أنهيت قراءة الملخص وفهمت القاعدة؟ انتقل الآن لتحدي الأسئلة السريعة!
                    </span>
                    <button
                      type="button"
                      onClick={handleUnlockStage2FromStage1}
                      className="min-h-[46px] px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-2 shadow-sm transition-colors"
                    >
                      <span>فهمت، انتقل للتحدي ⭐</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Full Printable Exercises + Self-Check (Included in A4 PDF Printout) */}
                  {latestSummary.practiceExercises && latestSummary.practiceExercises.length > 0 && (
                    <section className="hidden print:block space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1.5">
                        <ClipboardList className="w-4 h-4" />
                        <span>✍️ تمارين تطبيقية شاملة مع الحل المفصل (لماذا وكيف تم الحل؟)</span>
                      </h3>
                      <div className="space-y-3">
                        {latestSummary.practiceExercises.map((ex, exIdx) => (
                          <div
                            key={exIdx}
                            className="bg-[#FAF8F5] border border-[#DBEAFE] rounded-xl p-4 space-y-3 print-avoid-break"
                          >
                            <h4 className="text-xs sm:text-sm font-bold text-[#1D4ED8] border-b border-[#E5DFD3] pb-2">
                              {ex.title}
                            </h4>
                            <p className="text-xs sm:text-sm font-semibold text-[#1A2421]">
                              {ex.instructions}
                            </p>
                            {ex.questions && ex.questions.length > 0 && (
                              <ol className="space-y-1.5 text-xs sm:text-sm text-[#1A2421] pr-4 list-decimal">
                                {ex.questions.map((qText, qIdx) => (
                                  <li key={qIdx} className="leading-relaxed">
                                    {qText}
                                  </li>
                                ))}
                              </ol>
                            )}
                            {ex.modelSolution && ex.modelSolution.length > 0 && (
                              <div className="space-y-2 pt-2 border-t border-[#DBEAFE]">
                                <div className="text-xs font-bold text-[#065F46]">
                                  ✅ الحل النموذجي المفصل خطوة بخطوة:
                                </div>
                                <div className="space-y-2">
                                  {ex.modelSolution.map((sol, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className="bg-white border border-[#059669]/25 rounded-lg p-2.5 space-y-1 text-xs"
                                    >
                                      <div className="font-bold text-[#1A2421]">• {sol.step}</div>
                                      <div className="text-[#065F46] bg-[#ECFDF5] px-2 py-1 rounded-md border border-[#059669]/20">
                                        <span className="font-bold">💡 لماذا وكيف؟ </span>
                                        {sol.explanationWhy}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {latestSummary.quickSelfCheck && latestSummary.quickSelfCheck.length > 0 && (
                    <section className="hidden print:block space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4" />
                        <span>أسئلة التحقق السريع من الحفظ الذاتي</span>
                      </h3>
                      <div className="space-y-2">
                        {latestSummary.quickSelfCheck.map((check, idx) => (
                          <div
                            key={idx}
                            className="bg-white border border-[#E5DFD3] rounded-xl p-3 text-xs sm:text-sm space-y-1.5"
                          >
                            <div className="font-bold text-[#1A2421]">
                              س{idx + 1}: {check.question}
                            </div>
                            <p className="text-xs text-[#065F46] bg-[#ECFDF5] p-2 rounded-lg border border-[#059669]/20 font-medium">
                              ج{idx + 1}: {check.answer}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </article>
              </div>
            ) : (
              <div className="bg-white border border-dashed border-[#D6CFC0] rounded-2xl p-10 text-center space-y-3 text-[#52605B]">
                <BookOpenCheck className="w-12 h-12 text-[#1D4ED8]/40 mx-auto" />
                <h3 className="font-bold text-[#1A2421] text-base">اختر درساً من الفهرس الرسمي أعلاه للبدء</h3>
                <p className="text-xs max-w-md mx-auto leading-relaxed">
                  اضغط على أي درس من الفصول الثلاثة أو ابحث عنه، وسيجهز لك التطبيق شرحاً مبسطاً، مخططاً بصرياً (SVG)، تمارين محلولة بالتعليل، وكويزاً تفاعلياً بـ +20 نقطة.
                </p>
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOOL 2: Practice Exercises & Assessments with Step-by-Step Solutions */}
      {/* ==================================================================== */}
      {activeTab === 'practice' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="no-print lg:col-span-5 space-y-4">
            <form
              onSubmit={handlePracticeSubmit}
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
            >
              <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8]">
                  تمارين وفروض منزلية مع الحل
                </h2>
                <p className="text-xs text-[#52605B]">
                  تمارين تدريبية مصحوبة بوضعيات إدماجية ورسومات هندسية وعلمية (SVG) مع الحل المفصل نقطة بنقطة.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  نوع التدريب المنزلي
                </label>
                <select
                  value={practiceType}
                  onChange={(e) => setPracticeType(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#1D4ED8]"
                >
                  {PRACTICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  عنوان الدرس أو موضوع التمارين
                </label>
                <input
                  type="text"
                  required
                  value={practiceTitle}
                  onChange={(e) => setPracticeTitle(e.target.value)}
                  placeholder="مثال: الحساب الحرفي، التحولات الكيميائية، المفعول المطلق..."
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !canUseGrade}
                className="w-full min-h-[48px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ إعداد التمارين والحل النموذجي...</span>
                  </>
                ) : (
                  <>
                    <ClipboardList className="w-4 h-4" />
                    <span>توليد التمارين والحل المفصل</span>
                  </>
                )}
              </button>
            </form>

            {savedPractices.length > 0 && (
              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#1A2421]">
                  التمارين السابقة ({savedPractices.length})
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {savedPractices.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                        latestPractice?.id === item.id
                          ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                          : 'bg-[#FAF8F5] border-[#E5DFD3] hover:border-[#1D4ED8]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPractice(item)}
                        className="text-right flex-1 truncate font-semibold text-[#1A2421]"
                      >
                        {item.title} — ({item.subject})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePractice(item.id)}
                        className="text-[#991B1B] hover:text-[#7F1D1D] p-1"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 print:col-span-12 space-y-4">
            {latestPractice ? (
              <div className="space-y-4">
                <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSolutionsOnScreen((prev) => !prev)}
                      className="min-h-[36px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-semibold text-[#1A2421] inline-flex items-center gap-1.5"
                    >
                      {showSolutionsOnScreen ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-[#52605B]" />
                          <span>إخفاء الحل مؤقتاً للمحاولة</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-[#1D4ED8]" />
                          <span>إظهار الحل للتصحيح</span>
                        </>
                      )}
                    </button>

                    {/* Claim Points button */}
                    <button
                      type="button"
                      disabled={claimedPractices[latestPractice.id]}
                      onClick={() => handleClaimPracticePoints(latestPractice.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                        claimedPractices[latestPractice.id]
                          ? 'bg-[#ECFDF5] text-[#065F46] border border-[#059669]/30'
                          : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B]/40'
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
                      <span>
                        {claimedPractices[latestPractice.id]
                          ? 'تم استلام +20 نقطة ✓'
                          : 'حليت التمارين (+20 نقطة)'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => triggerPracticePrint('exam')}
                      className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-semibold text-[#1A2421]"
                    >
                      موضوع فقط
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPracticePrint('correction')}
                      className="min-h-[36px] px-2.5 py-1.5 bg-white hover:bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-semibold text-[#1A2421]"
                    >
                      الحل فقط
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerPracticePrint('both')}
                      className="min-h-[36px] px-3 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة A4</span>
                    </button>
                  </div>
                </div>

                <article className="bg-white border border-[#E5DFD3] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm print:p-0 print:border-none print:shadow-none">
                  {/* Subject Sheet */}
                  {(practicePrintMode === 'both' || practicePrintMode === 'exam') && (
                    <div className="space-y-6">
                      <div className="border-b-2 border-[#1D4ED8] pb-3 flex justify-between items-center text-xs font-bold text-[#52605B]">
                        <span>المستوى: {latestPractice.level}</span>
                        <span className="font-serif text-base text-[#1D4ED8]">
                          {latestPractice.practiceType} — {latestPractice.subject}
                        </span>
                        <span>العلامة: / {latestPractice.totalPoints}</span>
                      </div>

                      {(() => {
                        const resolvedPracticeBody =
                          latestPractice.readingText?.trim() ||
                          latestPractice.text?.trim() ||
                          latestPractice.readingPassage?.body?.trim() ||
                          '';
                        if (!resolvedPracticeBody) return null;
                        const passageTitle = latestPractice.readingPassage?.title?.trim();
                        const passageAttribution = latestPractice.readingPassage?.attribution?.trim();

                        return (
                          <div className="bg-[#FAF8F5] print:bg-white border-2 border-[#1D4ED8]/45 print:border-[#000000] rounded-xl print:rounded-none p-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#E5DFD3] print:border-[#000000]">
                              <span className="text-xs sm:text-sm font-bold text-[#1D4ED8] print:text-[#000000]">
                                📖 السند (النص):
                              </span>
                              {passageTitle && (
                                <h4
                                  dir="auto"
                                  className="font-serif text-sm sm:text-base font-bold text-[#1A2421] print:text-[#000000]"
                                >
                                  {passageTitle}
                                </h4>
                              )}
                            </div>
                            <div
                              dir="auto"
                              className="font-serif text-sm sm:text-base text-[#1A2421] print:text-[#000000] leading-[2] whitespace-pre-line break-words"
                            >
                              {resolvedPracticeBody}
                            </div>
                            {passageAttribution && (
                              <p className="text-[11px] text-[#52605B] print:text-[#000000] text-left">
                                — {passageAttribution}
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      <div className="space-y-4">
                        {latestPractice.exercises.map((ex, idx) => (
                          <div
                            key={idx}
                            className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-4 space-y-3"
                          >
                            <div className="flex justify-between items-center font-bold text-xs sm:text-sm text-[#1D4ED8] border-b border-[#E5DFD3] pb-2">
                              <span>
                                {ex.title || `التمرين ${idx + 1}`} ({ex.points} نقاط)
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed">
                              {ex.instructions}
                            </p>
                            {ex.svgDiagram && (
                              <SvgDiagramFrame svg={ex.svgDiagram} caption={ex.svgCaption} />
                            )}
                            <ol className="space-y-2.5 list-decimal list-inside text-xs sm:text-sm text-[#1A2421] pr-2">
                              {ex.questions.map((q, qIdx) => {
                                const qSpace = ex.answerSpaces?.find(
                                  (s) => s.questionIndex === qIdx
                                );
                                const lineCount = Math.min(
                                  6,
                                  Math.max(2, qSpace?.lineCount || 2)
                                );
                                return (
                                  <li
                                    key={qIdx}
                                    className="leading-relaxed space-y-1.5 print-avoid-break"
                                  >
                                    <span>{q}</span>
                                    <div className="space-y-1 pt-0.5 pb-1" aria-hidden="true">
                                      {Array.from({ length: lineCount }).map((_, lIdx) => (
                                        <div
                                          key={lIdx}
                                          className="h-6 border-b border-dotted border-[#4B5563] print:border-[#000000] w-full"
                                        />
                                      ))}
                                    </div>
                                  </li>
                                );
                              })}
                            </ol>
                          </div>
                        ))}

                        {latestPractice.situationIntegration && (
                          <div className="bg-[#FAF8F5] print:bg-white border border-[#E5DFD3] print:border-[#000000] rounded-xl p-4 space-y-3">
                            <div className="flex justify-between items-center font-bold text-xs sm:text-sm text-[#1D4ED8] print:text-[#000000] border-b border-[#E5DFD3] print:border-[#000000] pb-2">
                              <span>
                                {latestPractice.situationIntegration.title || 'الوضعية الإدماجية'}{' '}
                                ({latestPractice.situationIntegration.points} نقاط)
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed whitespace-pre-line">
                              <strong className="text-[#1D4ED8] print:text-[#000000]">السياق: </strong>
                              {latestPractice.situationIntegration.context}
                            </p>
                            {latestPractice.situationIntegration.support?.trim() && (
                              <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed whitespace-pre-line bg-white border border-[#E5DFD3] print:border-[#000000] rounded-lg print:rounded-none p-2.5">
                                <strong className="text-[#1D4ED8] print:text-[#000000]">السند: </strong>
                                {latestPractice.situationIntegration.support}
                              </p>
                            )}
                            {latestPractice.situationIntegration.svgDiagram && (
                              <SvgDiagramFrame
                                svg={latestPractice.situationIntegration.svgDiagram}
                                caption={latestPractice.situationIntegration.svgCaption}
                              />
                            )}
                            <p className="text-xs sm:text-sm font-semibold text-[#1A2421]">
                              <strong className="text-[#1D4ED8] print:text-[#000000]">التعليمة: </strong>
                              {latestPractice.situationIntegration.task}
                            </p>
                            <div className="pt-1.5 space-y-1" aria-hidden="true">
                              {Array.from({
                                length: Math.min(
                                  10,
                                  Math.max(5, latestPractice.situationIntegration.answerLines || 6)
                                ),
                              }).map((_, lIdx) => (
                                <div
                                  key={lIdx}
                                  className="h-6 border-b border-dotted border-[#4B5563] print:border-[#000000] w-full"
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Solutions Section */}
                  {(practicePrintMode === 'correction' || practicePrintMode === 'both') && (
                    <div
                      className={`${
                        practicePrintMode === 'both'
                          ? `${
                              showSolutionsOnScreen ? '' : 'hidden print:block'
                            } print-page-break break-before-page`
                          : ''
                      } border-t-2 border-dashed border-[#D6CFC0] print:border-t-0 pt-6 print:pt-0 space-y-4`}
                    >
                        <h3 className="font-serif text-base sm:text-lg font-bold text-[#065F46] flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-[#059669]" />
                          <span>سلم التنقيط والحل المفصل خطوة بخطوة</span>
                        </h3>

                        <div className="space-y-3">
                          {latestPractice.solutions.map((sol, idx) => (
                            <div
                              key={idx}
                              className="bg-[#ECFDF5]/60 border border-[#059669]/30 rounded-xl p-3.5 space-y-2 text-xs sm:text-sm"
                            >
                              <div className="font-bold text-[#065F46]">
                                {sol.exerciseTitle || `حل التمرين ${idx + 1}`}
                              </div>
                              <ul className="space-y-1.5 text-[#1A2421] pr-3">
                                {sol.stepByStep.map((step, sIdx) => (
                                  <li
                                    key={sIdx}
                                    className="list-disc list-inside leading-relaxed"
                                  >
                                    {step}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}

                          {latestPractice.situationSolution && (
                            <div className="bg-[#ECFDF5]/60 border border-[#059669]/30 rounded-xl p-3.5 space-y-2 text-xs sm:text-sm">
                              <div className="font-bold text-[#065F46]">
                                حل الوضعية الإدماجية ومعايير التقييم
                              </div>
                              <p className="text-[#1A2421] leading-relaxed whitespace-pre-line">
                                {latestPractice.situationSolution.modelAnswer}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                  )}

                  {latestPractice.sourceUrls && latestPractice.sourceUrls.length > 0 && (
                    <div className="no-print pt-3 border-t border-[#1D4ED8]/15 space-y-1.5">
                      <p className="text-[11px] font-bold text-[#1D4ED8]">
                        روابط المصادر المستعان بها (Google Search):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {latestPractice.sourceUrls.map((src, idx) => {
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
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#1D4ED8]/25 rounded-lg px-2.5 py-1 transition-colors max-w-full truncate"
                            >
                              <span className="truncate">{src.title || safeHref}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              </div>
            ) : (
              <div className="bg-white border border-dashed border-[#D6CFC0] rounded-2xl p-10 text-center space-y-3 text-[#52605B]">
                <ClipboardList className="w-12 h-12 text-[#1D4ED8]/40 mx-auto" />
                <h3 className="font-bold text-[#1A2421] text-base">لا توجد تمارين معروضة حالياً</h3>
                <p className="text-xs max-w-md mx-auto leading-relaxed">
                  اختر المستوى والمادة في الأعلى، واكتب عنوان درس التمارين ثم اضغط على زر التوليد للحصول على تمارين ورسومات توضيحية وحلول مفصلة.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOOL 3: Explain My Lesson / Exercise by Photo (Student Tutor)        */}
      {/* ==================================================================== */}
      {activeTab === 'tutor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="no-print lg:col-span-5 space-y-4">
            <form
              onSubmit={handleTutorSubmit}
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
            >
              <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8]">
                  اشرح لي درسي أو تمريني (بصورة)
                </h2>
                <p className="text-xs text-[#52605B]">
                  التقط صورة لتمرين صعب أو مسألة في كراسك، وسيشرحها لك الذكاء الاصطناعي بلغة مبسطة خطوة بخطوة مع قاعدة الدرس وتمرين مصغر للتأكد.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  عنوان أو فكرة التمرين (اختياري)
                </label>
                <input
                  type="text"
                  value={tutorTitle}
                  onChange={(e) => setTutorTitle(e.target.value)}
                  placeholder="مثال: تمرين الإعراب، مسألة حساب المثلثات..."
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="space-y-2">
                <input
                  ref={tutorImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    compressImageFile(
                      file,
                      (res) => {
                        setTutorImageDataUrl(res.dataUrl);
                        setTutorImageBase64(res.base64);
                        setTutorImageMimeType(res.mimeType);
                        setTutorImageName(res.name);
                      },
                      (err) => setLocalError(err)
                    );
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => tutorImageInputRef.current?.click()}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-dashed border-[#1D4ED8]/40 rounded-xl text-xs sm:text-sm font-semibold text-[#1D4ED8] cursor-pointer transition-colors flex items-center justify-center gap-2 text-center"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>🖼️ إرفاق صورة التمرين من الهاتف أو الكاميرا</span>
                </button>

                {tutorImageDataUrl && (
                  <div className="flex items-center justify-between gap-3 p-2.5 bg-[#FAF8F5] border border-[#1D4ED8]/30 rounded-xl">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={tutorImageDataUrl}
                        alt="معاينة التمرين المرفق"
                        className="w-12 h-12 rounded-lg object-cover border border-[#D6CFC0] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1D4ED8] truncate">
                          {tutorImageName || 'صورة التمرين'}
                        </p>
                        <p className="text-[11px] text-[#52605B]">
                          سيتم استخراج المسألة وشرح خطوات حلها بالكامل
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTutorImageDataUrl('');
                        setTutorImageBase64('');
                        setTutorImageMimeType('');
                        setTutorImageName('');
                      }}
                      className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#991B1B]/25 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1">
                  أو اكتب نص السؤال أو التمرين هنا
                </label>
                <textarea
                  rows={3}
                  value={tutorQuestion}
                  onChange={(e) => setTutorQuestion(e.target.value)}
                  placeholder="إذا لم ترفق صورة، اكتب نص التمرين أو السؤال الذي استعصى عليك..."
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !canUseGrade}
                className="w-full min-h-[48px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ تحليل المسألة وإعداد الشرح المبسط...</span>
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-4 h-4" />
                    <span>اشرح لي التمرين خطوة بخطوة</span>
                  </>
                )}
              </button>
            </form>

            {savedTutors.length > 0 && (
              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#1A2421]">
                  المسائل السابقة ({savedTutors.length})
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {savedTutors.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                        latestTutor?.id === item.id
                          ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                          : 'bg-[#FAF8F5] border-[#E5DFD3] hover:border-[#1D4ED8]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTutor(item)}
                        className="text-right flex-1 truncate font-semibold text-[#1A2421]"
                      >
                        {item.title} — ({item.subject})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTutor(item.id)}
                        className="text-[#991B1B] hover:text-[#7F1D1D] p-1"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 print:col-span-12 space-y-4">
            {latestTutor ? (
              <div className="space-y-4">
                <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                  <span className="text-xs font-bold text-[#1A2421]">
                    شرح: {latestTutor.title}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={claimedTutors[latestTutor.id]}
                      onClick={() => handleClaimTutorPoints(latestTutor.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                        claimedTutors[latestTutor.id]
                          ? 'bg-[#ECFDF5] text-[#065F46] border border-[#059669]/30'
                          : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B]/40'
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
                      <span>
                        {claimedTutors[latestTutor.id]
                          ? 'تم استلام +20 نقطة ✓'
                          : 'فهمت التمرين (+20 نقطة)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        triggerSimplePrint(`شرح-${latestTutor.title}-${latestTutor.level}`)
                      }
                      className="min-h-[36px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>طباعة الشرح A4</span>
                    </button>
                  </div>
                </div>

                <article className="bg-white border border-[#E5DFD3] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm print:p-0 print:border-none print:shadow-none">
                  <div className="border-b-2 border-[#1D4ED8] pb-3 space-y-1">
                    <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1D4ED8]">
                      {latestTutor.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#52605B]">
                      المستوى: {latestTutor.level} | المادة: {latestTutor.subject}
                    </p>
                  </div>

                  <div className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-4 space-y-1.5">
                    <h3 className="text-xs font-bold text-[#1D4ED8]">
                      نص المسألة أو التمرين المستخرج:
                    </h3>
                    <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed whitespace-pre-line font-serif">
                      {latestTutor.extractedProblemText}
                    </p>
                  </div>

                  <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed bg-[#EFF6FF] p-3.5 rounded-xl border border-[#DBEAFE]">
                    {latestTutor.simpleIntro}
                  </p>

                  {latestTutor.svgDiagram && (
                    <SvgDiagramFrame
                      svg={latestTutor.svgDiagram}
                      caption={latestTutor.svgCaption}
                    />
                  )}

                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                      خطوات الحل المبسطة:
                    </h3>
                    {latestTutor.stepByStepExplanation.map((step, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-2"
                      >
                        <div className="font-bold text-xs sm:text-sm text-[#1D4ED8] flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#1D4ED8] text-white text-[11px] flex items-center justify-center font-bold">
                            {idx + 1}
                          </span>
                          <span>{step.stepTitle}</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed pr-7">
                          {step.detail}
                        </p>
                        {step.keyFormulaOrRule && (
                          <div className="mr-7 p-2 bg-[#ECFDF5] border border-[#059669]/30 rounded-lg text-xs font-semibold text-[#065F46]">
                            💡 القاعدة المطبقة: {step.keyFormulaOrRule}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="bg-[#ECFDF5] border border-[#059669]/30 rounded-xl p-4 space-y-1.5">
                    <h3 className="text-xs font-bold text-[#065F46]">النتيجة النهائية والخلاصة:</h3>
                    <p className="text-xs sm:text-sm text-[#065F46] font-semibold leading-relaxed">
                      {latestTutor.finalAnswerSummary}
                    </p>
                  </div>

                  {latestTutor.commonMistakesToAvoid &&
                    latestTutor.commonMistakesToAvoid.length > 0 && (
                      <div className="bg-[#FEF2F2] border border-[#DC2626]/30 rounded-xl p-4 space-y-2">
                        <h3 className="text-xs font-bold text-[#991B1B]">
                          أخطاء شائعة يقع فيها التلاميذ (احذر منها):
                        </h3>
                        <ul className="space-y-1 text-xs sm:text-sm text-[#991B1B] pr-3">
                          {latestTutor.commonMistakesToAvoid.map((mistake, mIdx) => (
                            <li key={mIdx} className="list-disc list-inside">
                              {mistake}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {latestTutor.miniPractice && (
                    <div className="no-print bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-[#1A2421]">
                          تمرين مصغر مشابه لتختبر فهمك بنفسك:
                        </h3>
                        <span className="text-[11px] text-[#52605B]">تدريب ذاتي</span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#1A2421] font-semibold">
                        {latestTutor.miniPractice.question}
                      </p>

                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowMiniHint((prev) => !prev)}
                          className="text-xs text-[#1D4ED8] hover:underline font-semibold"
                        >
                          {showMiniHint ? 'إخفاء التلميح' : 'إظهار تلميح'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowMiniAnswer((prev) => !prev)}
                          className="text-xs text-[#065F46] hover:underline font-semibold"
                        >
                          {showMiniAnswer ? 'إخفاء الحل' : 'عرض الحل للتأكد'}
                        </button>
                      </div>

                      {showMiniHint && (
                        <p className="text-xs text-[#B45309] bg-[#FEF3C7] p-2 rounded-lg">
                          💡 تلميح: {latestTutor.miniPractice.hint}
                        </p>
                      )}
                      {showMiniAnswer && (
                        <p className="text-xs text-[#065F46] bg-[#ECFDF5] p-2 rounded-lg font-bold">
                          ✓ الحل النموذجي: {latestTutor.miniPractice.answer}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              </div>
            ) : (
              <div className="bg-white border border-dashed border-[#D6CFC0] rounded-2xl p-10 text-center space-y-3 text-[#52605B]">
                <Lightbulb className="w-12 h-12 text-[#1D4ED8]/40 mx-auto" />
                <h3 className="font-bold text-[#1A2421] text-base">لا يوجد شرح معروض حالياً</h3>
                <p className="text-xs max-w-md mx-auto leading-relaxed">
                  التقط صورة لتمرينك الصعب أو اكتب نصه في النموذج على اليمين، وسيتولى الذكاء الاصطناعي تفكيك المسألة وشرح كل خطوة بلغة سهلة ومباشرة.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOOL 4: Smart Study Plan & Daily Motivation                          */}
      {/* ==================================================================== */}
      {activeTab === 'study_plan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="no-print lg:col-span-5 space-y-4">
            <form
              onSubmit={handleStudyPlanSubmit}
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
            >
              <div className="space-y-1 pb-3 border-b border-[#E5DFD3]">
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8] flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-[#1D4ED8]" />
                  <span>خطة الدراسة الذكية والنصائح التحفيزية</span>
                </h2>
                <p className="text-xs text-[#52605B]">
                  صمم جدول مذاكرة عملي ومريح يوزع المواد بالتوازن بين الحفظ والفهم والحل وفق توقيتك والمنهاج الجزائري، جاهز للطباعة A4.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  نمط ونطاق الخطة
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPlanPeriod('weekly')}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      planPeriod === 'weekly'
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    أسبوعي 📅
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanPeriod('monthly')}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      planPeriod === 'monthly'
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    شهري 🗓️
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanPeriod('term')}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      planPeriod === 'term'
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-[#FAF8F5] text-[#1A2421] border-[#E5DFD3] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    فصلي / امتحانات 🎓
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  الوقت اليومي المتاح للمذاكرة المنزلية
                </label>
                <input
                  type="text"
                  value={planDailyHours}
                  onChange={(e) => setPlanDailyHours(e.target.value)}
                  placeholder="مثال: ساعتان بعد صلاة العصر، 3 ساعات في المساء..."
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1">
                  المواد أو الاحتياجات الخاصة (اختياري)
                </label>
                <textarea
                  rows={3}
                  value={planFocusNeeds}
                  onChange={(e) => setPlanFocusNeeds(e.target.value)}
                  placeholder="مثال: التركيز على مادة الرياضيات والفيزياء، وتخصيص الجمعة لمراجعة التاريخ والجغرافيا..."
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !canUseGrade}
                className="w-full min-h-[48px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#93C5FD] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ تصميم خطة المذاكرة والنصائح التحفيزية...</span>
                  </>
                ) : (
                  <>
                    <CalendarDays className="w-4 h-4" />
                    <span>توليد جدول المذاكرة الذكي (+15 نقطة)</span>
                  </>
                )}
              </button>
            </form>

            {savedStudyPlans.length > 0 && (
              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#1A2421]">
                  خطط المذاكرة السابقة ({savedStudyPlans.length})
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {savedStudyPlans.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                        latestStudyPlan?.id === item.id
                          ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                          : 'bg-[#FAF8F5] border-[#E5DFD3] hover:border-[#1D4ED8]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectStudyPlan(item)}
                        className="text-right flex-1 truncate font-semibold text-[#1A2421]"
                      >
                        {item.periodLabel} — {item.level}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStudyPlan(item.id)}
                        className="text-[#991B1B] hover:text-[#7F1D1D] p-1"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 print:col-span-12 space-y-4">
            {latestStudyPlan ? (
              <div className="space-y-4">
                <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                  <span className="text-xs font-bold text-[#1A2421]">
                    {latestStudyPlan.periodLabel} — {latestStudyPlan.level}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      triggerSimplePrint(`جدول-المذاكرة-${latestStudyPlan.periodLabel}-${latestStudyPlan.level}`)
                    }
                    className="min-h-[38px] px-3.5 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <Printer className="w-4 h-4 text-[#1D4ED8]" />
                    <span>طباعة جدول المذاكرة A4 PDF</span>
                  </button>
                </div>

                <article className="bg-white border border-[#E5DFD3] rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm print:p-0 print:border-none print:shadow-none">
                  {/* Formal Algerian Header */}
                  <div className="border-b-2 border-[#1D4ED8] pb-4 space-y-1">
                    <div className="flex justify-between items-center text-xs font-bold text-[#52605B]">
                      <span>منصة رفيق الأستاذ والتلميذ الذكي</span>
                      <span>المنهاج الجزائري (الجيل الثاني)</span>
                    </div>
                    <h2 className="font-serif text-xl sm:text-2xl font-black text-[#1D4ED8]">
                      {latestStudyPlan.periodLabel} للمراجعة والتفوق
                    </h2>
                    <p className="text-xs sm:text-sm text-[#1A2421] font-semibold">
                      المستوى: {latestStudyPlan.level}
                      {latestStudyPlan.studentName ? ` | التلميذ(ة): ${latestStudyPlan.studentName}` : ''}
                    </p>
                  </div>

                  {/* Motivational Quote Banner */}
                  <div className="bg-gradient-to-r from-[#EFF6FF] via-[#DBEAFE]/40 to-[#EFF6FF] border border-[#1D4ED8]/30 rounded-2xl p-4 text-center space-y-1.5">
                    <span className="text-xs font-bold text-[#1D4ED8] uppercase tracking-wider block">
                      🌟 حكمة وتحفيز اليوم للتفوق
                    </span>
                    <blockquote className="font-serif text-sm sm:text-base font-bold text-[#1A2421] italic">
                      "{latestStudyPlan.dailyMotivationQuote}"
                    </blockquote>
                  </div>

                  {/* Weekly Goal */}
                  <div className="bg-[#FAF8F5] border-r-4 border-[#1D4ED8] border-y border-l border-[#E5DFD3] rounded-xl p-4 space-y-1">
                    <span className="text-xs font-bold text-[#1D4ED8] block">
                      🎯 الهدف التعليمي المحفز لهذه الفترة:
                    </span>
                    <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed font-semibold">
                      {latestStudyPlan.weeklyGoal}
                    </p>
                  </div>

                  {/* Schedule Table */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] flex items-center gap-1.5">
                      <CalendarDays className="w-4 h-4" />
                      <span>جدول الحصص والتوزيع اليومي للمواد</span>
                    </h3>

                    <div className="overflow-x-auto rounded-xl border border-[#E5DFD3]">
                      <table className="w-full text-right text-xs table-fixed break-words [overflow-wrap:anywhere]">
                        <thead className="bg-[#EFF6FF] border-b border-[#E5DFD3] text-[#1D4ED8]">
                          <tr>
                            <th className="p-2.5 font-bold w-20">اليوم</th>
                            <th className="p-2.5 font-bold w-24">التوقيت</th>
                            <th className="p-2.5 font-bold w-24">المادة</th>
                            <th className="p-2.5 font-bold w-36">الهدف المحدد</th>
                            <th className="p-2.5 font-bold w-24">نوع النشاط</th>
                            <th className="p-2.5 font-bold w-16">المدة</th>
                            <th className="p-2.5 font-bold">نصيحة الحصة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DFD3]">
                          {latestStudyPlan.schedule.map((item, idx) => (
                            <tr key={idx} className="hover:bg-[#FAF8F5]">
                              <td className="p-2.5 font-bold text-[#1D4ED8]">{item.dayName}</td>
                              <td className="p-2.5 text-[#52605B]">{item.timeSlot}</td>
                              <td className="p-2.5 font-semibold text-[#1A2421]">{item.subject}</td>
                              <td className="p-2.5 text-[#1A2421] leading-snug">{item.topicGoal}</td>
                              <td className="p-2.5 text-[#52605B]">
                                <span className="bg-[#FAF8F5] border border-[#E5DFD3] px-2 py-0.5 rounded text-[11px]">
                                  {item.taskType}
                                </span>
                              </td>
                              <td className="p-2.5 text-[#52605B]">{item.durationMinutes} د</td>
                              <td className="p-2.5 text-xs text-[#065F46] leading-snug">{item.tip}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Focus Habits Advice */}
                  {latestStudyPlan.focusHabitAdvice && latestStudyPlan.focusHabitAdvice.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                        عادات دراسية ذكية مثبتة علمياً (التركيز وسرعة الاسترجاع)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {latestStudyPlan.focusHabitAdvice.map((habit, idx) => (
                          <div
                            key={idx}
                            className="bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl p-3 flex items-start gap-2"
                          >
                            <span className="text-[#1D4ED8] font-bold">💡</span>
                            <span className="text-[#1A2421] leading-relaxed">{habit}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Exam Prep Tips */}
                  {latestStudyPlan.examPrepTips && latestStudyPlan.examPrepTips.length > 0 && (
                    <div className="bg-[#ECFDF5] border border-[#059669]/30 rounded-xl p-4 space-y-2 text-xs sm:text-sm">
                      <h3 className="text-xs font-bold text-[#065F46] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                        <span>نصائح ذهبية للاستعداد النفسي والمنهجي للامتحانات</span>
                      </h3>
                      <ul className="space-y-1.5 text-[#065F46] pr-3">
                        {latestStudyPlan.examPrepTips.map((tip, idx) => (
                          <li key={idx} className="list-disc list-inside leading-relaxed">
                            {tip}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              </div>
            ) : (
              <div className="bg-white border border-dashed border-[#D6CFC0] rounded-2xl p-10 text-center space-y-3 text-[#52605B]">
                <CalendarDays className="w-12 h-12 text-[#1D4ED8]/40 mx-auto" />
                <h3 className="font-bold text-[#1A2421] text-base">لا توجد خطة مذاكرة معروضة حالياً</h3>
                <p className="text-xs max-w-md mx-auto leading-relaxed">
                  اختر نمط الخطة (أسبوعي أو شهري أو امتحانات)، وحدد عدد الساعات اليومية ثم اضغط على زر التوليد لتجهيز جدول مذاكرة مريح ومنظم جاهز للطباعة.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOOL 5: Points, Milestones & Printable Honor Certificates Showcase   */}
      {/* ==================================================================== */}
      {activeTab === 'rewards' && (
        <div className="space-y-6">
          {/* Main Points Banner */}
          <div className="bg-gradient-to-br from-[#FEF3C7] via-[#FFFBEB] to-[#FEF3C7] border-2 border-[#F59E0B]/50 rounded-2xl p-6 sm:p-8 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-bold text-[#B45309] uppercase tracking-wider block flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-[#D97706]" />
                  <span>لوحة الشرف والنقاط التشجيعية</span>
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl font-black text-[#92400E]">
                  مجموع نقاطك: {studentPoints} نقطة تفوق
                </h2>
                <p className="text-xs sm:text-sm text-[#78350F]">
                  تكسب 20 نقطة مع كل ملخص أو كويز أو تمرين تنجزه! ومع كل 100 نقطة تفتح وساماً جديداً وشهادة تفوق فخمة لمشاركتها مع والديك.
                </p>
              </div>

              {/* Quick Stat Pill */}
              <div className="bg-white/80 border border-[#F59E0B]/40 rounded-2xl p-4 text-center shrink-0 min-w-[160px] shadow-xs">
                <span className="block text-xs font-semibold text-[#52605B]">المحطة القادمة</span>
                <span className="text-2xl font-black text-[#D97706] block">
                  {nextMilestone.thresholdPoints} نقطة
                </span>
                <span className="text-xs font-bold text-[#92400E]">
                  {nextMilestone.symbol} {nextMilestone.title}
                </span>
              </div>
            </div>

            {/* Progress Bar to Next 100-pt Milestone */}
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between items-center text-xs font-bold text-[#92400E]">
                <span>
                  التقدم نحو الوسام القادم: {nextMilestone.title} ({progressPercent}%)
                </span>
                <span>
                  متبقي {Math.max(0, nextMilestone.thresholdPoints - studentPoints)} نقطة
                </span>
              </div>
              <div className="w-full h-3.5 bg-white/70 border border-[#F59E0B]/40 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-[#F59E0B] to-[#D97706] rounded-full transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* 10 Milestone Badges Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-[#1A2421] flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#D97706]" />
                <span>أوسمة التفوق العشرة للمنهاج الجزائري</span>
              </h3>
              <span className="text-xs text-[#52605B] font-semibold">
                المكتسبة:{' '}
                {ALGERIAN_STUDENT_MILESTONES.filter((b) => isBadgeUnlocked(b)).length} من{' '}
                {ALGERIAN_STUDENT_MILESTONES.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {ALGERIAN_STUDENT_MILESTONES.map((badge) => {
                const unlocked = isBadgeUnlocked(badge);
                return (
                  <div
                    key={badge.id}
                    className={`rounded-2xl p-4 border transition-all flex flex-col justify-between space-y-3 ${
                      unlocked
                        ? 'bg-white border-[#F59E0B] shadow-sm hover:shadow-md'
                        : 'bg-[#FAF8F5]/60 border-[#E5DFD3] opacity-75'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{badge.symbol}</span>
                        {unlocked ? (
                          <span className="text-[10px] font-bold bg-[#ECFDF5] text-[#065F46] border border-[#059669]/30 px-2 py-0.5 rounded-full">
                            مكتسب 🔓
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-[#FAF8F5] text-[#71717A] border border-[#D6CFC0] px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{badge.thresholdPoints} ن</span>
                          </span>
                        )}
                      </div>

                      <div>
                        <h4 className="font-bold text-xs sm:text-sm text-[#1A2421]">
                          {badge.title}
                        </h4>
                        <span className="text-[11px] font-semibold text-[#D97706] block">
                          عند الوصول لـ {badge.thresholdPoints} نقطة
                        </span>
                      </div>

                      <p className="text-[11px] text-[#52605B] leading-relaxed">
                        {badge.description}
                      </p>
                    </div>

                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCertificateBadge(badge);
                          playStudentGameAudio('fanfare');
                        }}
                        className="w-full min-h-[36px] px-2.5 py-1.5 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B]/40 rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5 text-[#D97706]" />
                        <span>معاينة وطباعة الشهادة</span>
                      </button>
                    ) : (
                      <div className="text-[11px] text-center text-[#71717A] bg-[#FAF8F5] py-1.5 rounded-lg border border-[#E5DFD3]">
                        متبقي {Math.max(0, badge.thresholdPoints - studentPoints)} نقطة للفتح
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Honor Certificate Modal */}
          {activeCertificateBadge && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
              <div className="bg-white border-2 border-[#D97706] rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
                <button
                  type="button"
                  onClick={() => setActiveCertificateBadge(null)}
                  className="no-print absolute top-4 left-4 p-2 text-[#71717A] hover:text-[#1A2421] rounded-full hover:bg-[#FAF8F5] transition-colors"
                  aria-label="إغلاق الشهادة"
                >
                  <X className="w-5 h-5" />
                </button>

                {/* Printable Certificate Frame */}
                <div
                  id="honor-certificate-print"
                  className="border-4 border-double border-[#D97706] rounded-2xl p-6 sm:p-8 space-y-5 text-center bg-gradient-to-b from-[#FFFBEB] via-white to-[#FFFBEB] relative overflow-hidden"
                >
                  {/* Watermark symbol */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-5 text-9xl select-none"
                  >
                    🇩🇿
                  </div>

                  <div className="space-y-1 border-b border-[#F59E0B]/30 pb-3">
                    <span className="text-xs font-bold text-[#52605B] block">
                      الجمهورية الجزائرية الديمقراطية الشعبية
                    </span>
                    <span className="text-xs font-semibold text-[#1D4ED8] block">
                      منصة رفيق الأستاذ والتلميذ الذكي — شرف التميز المدرسي
                    </span>
                  </div>

                  <div className="space-y-2 pt-1">
                    <span className="text-4xl block animate-bounce">
                      {activeCertificateBadge.symbol}
                    </span>
                    <h2 className="font-serif text-2xl sm:text-3xl font-black text-[#92400E]">
                      شهادة تفوق واجتهاد مدرسي
                    </h2>
                    <span className="text-xs font-bold text-[#D97706] uppercase tracking-wider block">
                      CERTIFICAT D'EXCELLENCE SCOLAIRE
                    </span>
                  </div>

                  <div className="space-y-3 py-2 text-sm sm:text-base leading-relaxed text-[#1A2421]">
                    <p>
                      تشهد المنصة التربوية بكل فخر واعتزاز بأن التلميذ(ة) النجيب(ة):
                    </p>
                    <div className="font-serif text-xl sm:text-2xl font-black text-[#1D4ED8] bg-white py-2 px-4 rounded-xl border border-[#DBEAFE] inline-block shadow-xs">
                      {studentName.trim() || 'التلميذ(ة) المتفوق(ة)'}
                    </div>
                    <p className="text-xs sm:text-sm text-[#52605B]">
                      المسجل(ة) في المستوى التعليمي: <strong className="text-[#1A2421]">{selectedGrade.label}</strong>
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#065F46] max-w-lg mx-auto">
                      قد نال(ت) عن جدارة واستحقاق وسام «{activeCertificateBadge.title}» بعد إحراز مجموع{' '}
                      <span className="text-[#D97706] font-extrabold">{studentPoints} نقطة</span>{' '}
                      في المذاكرة وحل التمارين والكويزات التفاعلية المطابقة للمنهاج الجزائري.
                    </p>
                  </div>

                  {/* Stamp & Signature Row */}
                  <div className="border-t border-[#F59E0B]/30 pt-4 flex items-center justify-between text-xs text-[#52605B]">
                    <div className="space-y-1 text-right">
                      <span className="block font-semibold">تاريخ التكريم</span>
                      <span className="font-bold text-[#1A2421]">
                        {new Date().toLocaleDateString('ar-DZ')}
                      </span>
                    </div>

                    {/* Golden Stamp Seal */}
                    <div className="w-16 h-16 rounded-full border-2 border-dashed border-[#D97706] flex items-center justify-center text-[10px] font-black text-[#92400E] rotate-12 bg-[#FEF3C7]/60 shadow-xs">
                      ختم التميز
                      <br />
                      🇩🇿 معتمد
                    </div>

                    <div className="space-y-1 text-left">
                      <span className="block font-semibold">المشرف العام</span>
                      <span className="font-bold text-[#1D4ED8]">رفيق التلميذ الذكي</span>
                    </div>
                  </div>
                </div>

                {/* Modal Buttons */}
                <div className="no-print space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        triggerSimplePrint(`شهادة-تفوق-${activeCertificateBadge.title}-${studentName || 'التلميذ'}`)
                      }
                      className="min-h-[44px] px-4 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>تحميل وطباعة الشهادة PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareCertificate(activeCertificateBadge)}
                      className="min-h-[44px] px-4 py-2.5 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>مشاركة الإنجاز مع الوالدين</span>
                    </button>
                  </div>

                  {certificateCopiedMsg && (
                    <p className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#059669]/30 rounded-xl p-2 text-center font-medium">
                      {certificateCopiedMsg}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Weekly Digital Certificate Modal (Triggered on 5/5 or clicking Weekly Evaluation Badge) */}
      <DigitalCertificateModal
        isOpen={showDigitalCertificate}
        onClose={() => setShowDigitalCertificate(false)}
        studentName={studentName}
        levelCode={activeQuestLevelObj.code}
        levelLabel={selectedGrade.label}
        evaluation={weeklyEvaluation}
        weeklyCompletedCount={weeklyCompletedCount}
        weeklyTarget={weeklyTarget}
        totalStars={studentStars}
      />

      {/* 15-Minute Term Exam Simulator Modal */}
      {showExamSimulatorModal && (
        <TermExamSimulatorModal
          isOpen={showExamSimulatorModal}
          onClose={() => setShowExamSimulatorModal(false)}
          subject={examSimulatorSubject || availableSubjects[0]}
          term={examSimulatorTerm}
          levelCode={activeQuestLevelObj.code}
          gradeId={activeQuestLevelObj.gradeId}
          lessonsInTerm={examSimulatorLessons}
          studentName={studentName}
          onExamCompleted={handleExamCompleted}
        />
      )}
    </div>
  );
};
