import React, { useEffect, useRef, useState } from 'react';
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  FileText,
  BookOpen,
  ShieldAlert,
  Archive,
  ShieldCheck,
  LogOut,
  Sparkles,
  KeyRound,
  Loader2,
  GraduationCap,
  Lock,
  Unlock,
  ArrowRight,
  UserCheck,
  Building2,
  Check,
  FileSpreadsheet,
  BookOpenText,
  Camera,
  Trash2,
  Search,
  ExternalLink,
  MessageCircle,
  Crown,
  HeartHandshake,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_EMAIL,
} from './firebase';
import {
  supabase,
  normalizeSupabaseLevel,
  normalizeSupabaseStatus,
  type SupabaseActivationCodeRow,
} from './supabase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MemoPreview } from './components/MemoPreview';
import { DailyLogView, type DailyLogResult } from './components/DailyLogView';
import { InspectorEmergencyView } from './components/InspectorEmergencyView';
import { ExamGeneratorView } from './components/ExamGeneratorView';
import { LessonExplainView } from './components/LessonExplainView';
import { SubscriptionModal } from './components/SubscriptionModal';
import { AdminDashboard } from './components/AdminDashboard';
import { OwnerPinModal } from './components/OwnerPinModal';
import { ArchiveView } from './components/ArchiveView';
import { GradesHub } from './components/GradesHub';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StudentSpaceView } from './components/StudentSpaceView';
import { ReadingLibraryView } from './components/ReadingLibraryView';
import { SchoolPatternBackground } from './components/SchoolPatternBackground';
import { ListeningComprehensionPanel } from './components/ListeningComprehensionPanel';
import {
  TeacherRemedialAndPosterView,
  type RemedialPosterPrefill,
} from './components/TeacherRemedialAndPosterView';
import {
  SCHOOL_GRADES,
  getGradeById,
  getSubjectsForGrade,
  gradeIdToLevelCode,
  levelCodeToGradeId,
  type GradeDefinition,
  type GradeId,
} from './constants/grades';
import type {
  ActiveProLicense,
  AssessmentType,
  ClassroomWallPoster,
  ExamPrefillRequest,
  GeneratedExam,
  GeneratedLessonGuide,
  InspectorEmergencyPack,
  InteractiveLessonVisualData,
  LessonGuideMode,
  LessonWorkedExample,
  LocalTeacherState,
  OfficialLessonText,
  PaymentSettings,
  PedagogicalMemo,
  QuestQuestion,
  ReadingCategoryKey,
  ReadingStoryItem,
  RemedialPedagogyPlan,
  SimpleLessonExplanation,
  SpaceScope,
  StudentFlashcardItem,
  StudentPracticeResult,
  StudentStudyPlanResult,
  StudentSummaryResult,
  StudentTutorResult,
  StudyPlanPeriod,
  UserProfile,
} from './types';

import {
  DEVICE_ID_STORAGE_KEY,
  TEACHER_STATE_STORAGE_KEY,
  getOrCreatePersistentDeviceId,
  isProLicenseExpired,
  isValidDeviceId,
  readActivatedSession,
  syncActivatedSessionFromState,
} from './utils/activationSession';

type ActiveSection =
  | 'grades'
  | 'reading'
  | 'memo'
  | 'lesson_guide'
  | 'daily_log'
  | 'exam'
  | 'remedial_poster'
  | 'inspector'
  | 'archive'
  | 'admin';

const TEACHER_MEMOS_STORAGE_KEY = 'rafiq_teacher_memos_v1';
const TEACHER_EXAMS_STORAGE_KEY = 'rafiq_teacher_exams_v1';
const TEACHER_LESSON_GUIDES_STORAGE_KEY = 'rafiq_teacher_lesson_guides_v1';
const STUDENT_SUMMARIES_STORAGE_KEY = 'rafiq_student_summaries_v1';
const STUDENT_PRACTICES_STORAGE_KEY = 'rafiq_student_practices_v1';
const STUDENT_TUTORS_STORAGE_KEY = 'rafiq_student_tutors_v1';
const STUDENT_STUDY_PLANS_STORAGE_KEY = 'rafiq_student_study_plans_v1';
const VERIFIED_OWNER_DEVICE_KEY = 'is_verified_owner_device';
const TRIAL_COOKIE_NAME = 'rafiq_trial_used';
const STUDENT_TRIAL_COOKIE_NAME = 'rafiq_student_trial_used';

function readVerifiedOwnerFlag(): boolean {
  try {
    return window.localStorage.getItem(VERIFIED_OWNER_DEVICE_KEY) === 'true';
  } catch {
    return false;
  }
}

function hasTrialCookie(): boolean {
  try {
    return document.cookie
      .split(';')
      .some((part) => part.trim().startsWith(`${TRIAL_COOKIE_NAME}=1`));
  } catch {
    return false;
  }
}

function markTrialCookie() {
  try {
    document.cookie = `${TRIAL_COOKIE_NAME}=1; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie write errors
  }
}

function hasStudentTrialCookie(): boolean {
  try {
    return document.cookie
      .split(';')
      .some((part) => part.trim().startsWith(`${STUDENT_TRIAL_COOKIE_NAME}=1`));
  } catch {
    return false;
  }
}

function markStudentTrialCookie() {
  try {
    document.cookie = `${STUDENT_TRIAL_COOKIE_NAME}=1; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie write errors
  }
}

const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  priceDzd: 2000,
  instructions:
    'للحصول على كود تفعيل هذه السنة طوال العام الدراسي (2000 دج عبر BaridiMob)، تواصل معنا في الخاص',
};

function loadLocalTeacherState(): LocalTeacherState {
  const trialCookieFlag = hasTrialCookie();
  const studentTrialCookieFlag = hasStudentTrialCookie();
  const persistentDeviceId = getOrCreatePersistentDeviceId();
  const savedSession = readActivatedSession();

  const fallback: LocalTeacherState = {
    deviceId: persistentDeviceId,
    displayName: '',
    schoolName: '',
    trialUsed: trialCookieFlag,
    unlockedCodes: savedSession?.unlockedCodes ? { ...savedSession.unlockedCodes } : {},
    proLicense: savedSession?.proLicense ?? null,
    unlockedTeacherLicenses: savedSession?.unlockedTeacherLicenses
      ? { ...savedSession.unlockedTeacherLicenses }
      : {},
    studentName: '',
    studentTrialUsed: studentTrialCookieFlag,
    studentUnlockedCodes: savedSession?.studentUnlockedCodes
      ? { ...savedSession.studentUnlockedCodes }
      : {},
    studentProLicense: savedSession?.studentProLicense ?? null,
    unlockedStudentLicenses: savedSession?.unlockedStudentLicenses
      ? { ...savedSession.unlockedStudentLicenses }
      : {},
    studentPoints: 0,
    studentStars: 0,
    studentCompletedQuizzes: [],
    studentUnlockedBadges: [],
  };
  try {
    const raw = window.localStorage.getItem(TEACHER_STATE_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(TEACHER_STATE_STORAGE_KEY, JSON.stringify(fallback));
      syncActivatedSessionFromState(fallback);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<LocalTeacherState>;
    const legacyPro =
      parsed.proLicense &&
      typeof parsed.proLicense === 'object' &&
      typeof parsed.proLicense.code === 'string' &&
      !isProLicenseExpired(parsed.proLicense)
        ? parsed.proLicense
        : savedSession?.proLicense ?? null;
    const legacyStudentPro =
      parsed.studentProLicense &&
      typeof parsed.studentProLicense === 'object' &&
      typeof parsed.studentProLicense.code === 'string' &&
      !isProLicenseExpired(parsed.studentProLicense)
        ? parsed.studentProLicense
        : savedSession?.studentProLicense ?? null;

    const unlockedTeacherLicenses: Partial<Record<GradeId, ActiveProLicense>> = {
      ...(savedSession?.unlockedTeacherLicenses || {}),
      ...(parsed.unlockedTeacherLicenses && typeof parsed.unlockedTeacherLicenses === 'object'
        ? parsed.unlockedTeacherLicenses
        : {}),
    };
    if (
      legacyPro &&
      legacyPro.allowed_level &&
      legacyPro.allowed_level !== 'all' &&
      legacyPro.accountType !== 'student' &&
      !unlockedTeacherLicenses[legacyPro.allowed_level]
    ) {
      unlockedTeacherLicenses[legacyPro.allowed_level] = legacyPro;
    }

    const unlockedStudentLicenses: Partial<Record<GradeId, ActiveProLicense>> = {
      ...(savedSession?.unlockedStudentLicenses || {}),
      ...(parsed.unlockedStudentLicenses && typeof parsed.unlockedStudentLicenses === 'object'
        ? parsed.unlockedStudentLicenses
        : {}),
    };
    if (
      legacyStudentPro &&
      legacyStudentPro.allowed_level &&
      legacyStudentPro.allowed_level !== 'all' &&
      !unlockedStudentLicenses[legacyStudentPro.allowed_level]
    ) {
      unlockedStudentLicenses[legacyStudentPro.allowed_level] = legacyStudentPro;
    }

    const resolvedDeviceId = isValidDeviceId(parsed.deviceId)
      ? parsed.deviceId.trim()
      : persistentDeviceId;

    const normalized: LocalTeacherState = {
      deviceId: resolvedDeviceId,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      schoolName: typeof parsed.schoolName === 'string' ? parsed.schoolName : '',
      trialUsed: Boolean(parsed.trialUsed) || trialCookieFlag,
      unlockedCodes: {
        ...(savedSession?.unlockedCodes || {}),
        ...(parsed.unlockedCodes && typeof parsed.unlockedCodes === 'object'
          ? parsed.unlockedCodes
          : {}),
      },
      proLicense:
        legacyPro && (!legacyPro.allowed_level || legacyPro.allowed_level === 'all')
          ? legacyPro
          : null,
      unlockedTeacherLicenses,
      studentProLicense:
        legacyStudentPro &&
        (!legacyStudentPro.allowed_level || legacyStudentPro.allowed_level === 'all')
          ? legacyStudentPro
          : null,
      unlockedStudentLicenses,
      studentName: typeof parsed.studentName === 'string' ? parsed.studentName : '',
      studentTrialUsed: Boolean(parsed.studentTrialUsed) || studentTrialCookieFlag,
      studentUnlockedCodes: {
        ...(savedSession?.studentUnlockedCodes || {}),
        ...(parsed.studentUnlockedCodes && typeof parsed.studentUnlockedCodes === 'object'
          ? parsed.studentUnlockedCodes
          : {}),
      },
      studentPoints:
        typeof parsed.studentPoints === 'number' && parsed.studentPoints >= 0
          ? parsed.studentPoints
          : 0,
      studentStars:
        typeof parsed.studentStars === 'number' && parsed.studentStars >= 0
          ? parsed.studentStars
          : 0,
      studentCompletedQuizzes: Array.isArray(parsed.studentCompletedQuizzes)
        ? parsed.studentCompletedQuizzes
        : [],
      studentUnlockedBadges: Array.isArray(parsed.studentUnlockedBadges)
        ? parsed.studentUnlockedBadges
        : [],
    };
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, normalized.deviceId);
    window.localStorage.setItem(TEACHER_STATE_STORAGE_KEY, JSON.stringify(normalized));
    syncActivatedSessionFromState(normalized);
    return normalized;
  } catch {
    return fallback;
  }
}

function saveLocalTeacherState(state: LocalTeacherState) {
  try {
    if (isValidDeviceId(state.deviceId)) {
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, state.deviceId);
    }
    window.localStorage.setItem(TEACHER_STATE_STORAGE_KEY, JSON.stringify(state));
    syncActivatedSessionFromState(state);
  } catch {
    // Ignore storage quota errors
  }
}

function resolveInitialWorkspaceSelection(initialState: LocalTeacherState): {
  initialSpace: SpaceScope;
  initialGrade: GradeDefinition;
} {
  const savedSession = readActivatedSession();
  const teacherIds = SCHOOL_GRADES.filter((g) => {
    const lic = initialState.unlockedTeacherLicenses?.[g.id];
    const hasPerGrade = Boolean(lic && !isProLicenseExpired(lic) && lic.accountType !== 'student');
    const hasGlobal = Boolean(
      initialState.proLicense &&
        !isProLicenseExpired(initialState.proLicense) &&
        initialState.proLicense.accountType !== 'student' &&
        (!initialState.proLicense.allowed_level ||
          initialState.proLicense.allowed_level === 'all' ||
          initialState.proLicense.allowed_level === g.id)
    );
    return hasPerGrade || hasGlobal || Boolean(initialState.unlockedCodes?.[g.id]);
  }).map((g) => g.id);

  const studentIds = SCHOOL_GRADES.filter((g) => {
    const lic = initialState.unlockedStudentLicenses?.[g.id];
    const hasPerGrade = Boolean(lic && !isProLicenseExpired(lic));
    const hasGlobal = Boolean(
      (initialState.studentProLicense &&
        !isProLicenseExpired(initialState.studentProLicense) &&
        (!initialState.studentProLicense.allowed_level ||
          initialState.studentProLicense.allowed_level === 'all' ||
          initialState.studentProLicense.allowed_level === g.id)) ||
        (initialState.proLicense &&
          !isProLicenseExpired(initialState.proLicense) &&
          (initialState.proLicense.accountType === 'student' ||
            initialState.proLicense.accountType === 'all' ||
            !initialState.proLicense.accountType) &&
          (!initialState.proLicense.allowed_level ||
            initialState.proLicense.allowed_level === 'all' ||
            initialState.proLicense.allowed_level === g.id))
    );
    return hasPerGrade || hasGlobal || Boolean(initialState.studentUnlockedCodes?.[g.id]);
  }).map((g) => g.id);

  const preferStudent =
    savedSession?.account_type === 'student'
      ? studentIds.length > 0
      : studentIds.length > 0 && teacherIds.length === 0;
  const initialSpace: SpaceScope = preferStudent ? 'student' : 'teacher';
  const relevantIds = initialSpace === 'student' ? studentIds : teacherIds;

  const preferredGradeId =
    savedSession?.unlocked_level &&
    savedSession.unlocked_level !== 'all' &&
    relevantIds.includes(savedSession.unlocked_level)
      ? savedSession.unlocked_level
      : relevantIds[0];

  const initialGrade =
    (preferredGradeId ? getGradeById(preferredGradeId) : undefined) || SCHOOL_GRADES[0];

  return { initialSpace, initialGrade };
}

function loadLocalMemos(): PedagogicalMemo[] {
  try {
    const raw = window.localStorage.getItem(TEACHER_MEMOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PedagogicalMemo[]) : [];
  } catch {
    return [];
  }
}

function saveLocalMemos(memos: PedagogicalMemo[]) {
  try {
    window.localStorage.setItem(
      TEACHER_MEMOS_STORAGE_KEY,
      JSON.stringify(memos.slice(0, 60))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalExams(): GeneratedExam[] {
  try {
    const raw = window.localStorage.getItem(TEACHER_EXAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneratedExam[]) : [];
  } catch {
    return [];
  }
}

function saveLocalExams(exams: GeneratedExam[]) {
  try {
    window.localStorage.setItem(
      TEACHER_EXAMS_STORAGE_KEY,
      JSON.stringify(exams.slice(0, 40))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalLessonGuides(): GeneratedLessonGuide[] {
  try {
    const raw = window.localStorage.getItem(TEACHER_LESSON_GUIDES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneratedLessonGuide[]) : [];
  } catch {
    return [];
  }
}

function saveLocalLessonGuides(guides: GeneratedLessonGuide[]) {
  try {
    window.localStorage.setItem(
      TEACHER_LESSON_GUIDES_STORAGE_KEY,
      JSON.stringify(guides.slice(0, 40))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalList<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function saveLocalList<T>(key: string, items: T[], limit = 40) {
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, limit)));
  } catch {
    // Ignore storage quota errors
  }
}

function MainApp() {
  const [teacherState, setTeacherState] = useState<LocalTeacherState>(() =>
    loadLocalTeacherState()
  );
  const [memos, setMemos] = useState<PedagogicalMemo[]>(() => loadLocalMemos());
  const [exams, setExams] = useState<GeneratedExam[]>(() => loadLocalExams());
  const [lessonGuides, setLessonGuides] = useState<GeneratedLessonGuide[]>(() =>
    loadLocalLessonGuides()
  );
  const [studentSummaries, setStudentSummaries] = useState<StudentSummaryResult[]>(() =>
    loadLocalList<StudentSummaryResult>(STUDENT_SUMMARIES_STORAGE_KEY)
  );
  const [studentPractices, setStudentPractices] = useState<StudentPracticeResult[]>(() =>
    loadLocalList<StudentPracticeResult>(STUDENT_PRACTICES_STORAGE_KEY)
  );
  const [studentTutors, setStudentTutors] = useState<StudentTutorResult[]>(() =>
    loadLocalList<StudentTutorResult>(STUDENT_TUTORS_STORAGE_KEY)
  );
  const [studentStudyPlans, setStudentStudyPlans] = useState<StudentStudyPlanResult[]>(() =>
    loadLocalList<StudentStudyPlanResult>(STUDENT_STUDY_PLANS_STORAGE_KEY)
  );

  // Device-Bound Owner / Admin Auth State (Owner token stays strictly in JS memory)
  const [isVerifiedOwnerDevice, setIsVerifiedOwnerDevice] = useState<boolean>(() =>
    readVerifiedOwnerFlag()
  );
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [ownerSessionToken, setOwnerSessionToken] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);
  const [ownerPinModalOpen, setOwnerPinModalOpen] = useState(false);

  const [activeSpace, setActiveSpace] = useState<SpaceScope>(
    () => resolveInitialWorkspaceSelection(loadLocalTeacherState()).initialSpace
  );
  const [activeSection, setActiveSection] = useState<ActiveSection>('grades');
  const [isStudentDrillDown, setIsStudentDrillDown] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<GradeDefinition>(
    () => resolveInitialWorkspaceSelection(loadLocalTeacherState()).initialGrade
  );
  const [modalGradeId, setModalGradeId] = useState<GradeId | undefined>(undefined);
  const [modalScope, setModalScope] = useState<SpaceScope>('teacher');
  const [activationModalOpen, setActivationModalOpen] = useState(false);
  const [justConsumedTrial, setJustConsumedTrial] = useState(false);
  const [justConsumedStudentTrial, setJustConsumedStudentTrial] = useState(false);
  const trialModalTimerRef = useRef<number | null>(null);

  // Current output preview state
  const [currentMemo, setCurrentMemo] = useState<PedagogicalMemo | null>(() => {
    const initial = loadLocalMemos();
    return initial[0] ?? null;
  });
  const [latestDailyLog, setLatestDailyLog] = useState<DailyLogResult | null>(null);
  const [latestExam, setLatestExam] = useState<GeneratedExam | null>(() => {
    const initial = loadLocalExams();
    return initial[0] ?? null;
  });
  const [latestLessonGuide, setLatestLessonGuide] =
    useState<GeneratedLessonGuide | null>(() => {
      const initial = loadLocalLessonGuides();
      return initial[0] ?? null;
    });
  const [latestInspectorPack, setLatestInspectorPack] = useState<
    (InspectorEmergencyPack & { subject: string; level: string; title: string }) | null
  >(null);
  const [latestStudentSummary, setLatestStudentSummary] =
    useState<StudentSummaryResult | null>(() =>
      loadLocalList<StudentSummaryResult>(STUDENT_SUMMARIES_STORAGE_KEY)[0] ?? null
    );
  const [latestStudentPractice, setLatestStudentPractice] =
    useState<StudentPracticeResult | null>(() =>
      loadLocalList<StudentPracticeResult>(STUDENT_PRACTICES_STORAGE_KEY)[0] ?? null
    );
  const [latestStudentTutor, setLatestStudentTutor] =
    useState<StudentTutorResult | null>(() =>
      loadLocalList<StudentTutorResult>(STUDENT_TUTORS_STORAGE_KEY)[0] ?? null
    );
  const [latestStudentStudyPlan, setLatestStudentStudyPlan] =
    useState<StudentStudyPlanResult | null>(() =>
      loadLocalList<StudentStudyPlanResult>(STUDENT_STUDY_PLANS_STORAGE_KEY)[0] ?? null
    );
  const [examPrefill, setExamPrefill] = useState<ExamPrefillRequest | null>(null);
  const [remedialPosterMode, setRemedialPosterMode] = useState<'remedial' | 'poster'>('remedial');
  const [remedialPosterPrefill, setRemedialPosterPrefill] =
    useState<RemedialPosterPrefill | null>(null);
  const [latestRemedialPlan, setLatestRemedialPlan] = useState<RemedialPedagogyPlan | null>(null);
  const [latestWallPoster, setLatestWallPoster] = useState<ClassroomWallPoster | null>(null);

  // Payment & Admin data
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(
    DEFAULT_PAYMENT_SETTINGS
  );
  const [legacyUsers, setLegacyUsers] = useState<UserProfile[]>([]);
  const [supabaseCodes, setSupabaseCodes] = useState<SupabaseActivationCodeRow[]>([]);
  const [ownerPanelRefreshKey, setOwnerPanelRefreshKey] = useState(0);

  // Memo Generator Form State
  const [subject, setSubject] = useState(() => getSubjectsForGrade(SCHOOL_GRADES[0].id)[0]);
  const [domain, setDomain] = useState('');
  const [learningUnit, setLearningUnit] = useState('');
  const [sessionNumber, setSessionNumber] = useState('');
  const [weekNumber, setWeekNumber] = useState('');
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [lessonImageDataUrl, setLessonImageDataUrl] = useState('');
  const [lessonImageBase64, setLessonImageBase64] = useState('');
  const [lessonImageMimeType, setLessonImageMimeType] = useState('');
  const [lessonImageName, setLessonImageName] = useState('');
  const lessonImageInputRef = useRef<HTMLInputElement | null>(null);
  const [duration, setDuration] = useState('45 دقيقة');
  const [country, setCountry] = useState('الجزائر');
  const [teacherName, setTeacherName] = useState(() => loadLocalTeacherState().displayName);
  const [schoolName, setSchoolName] = useState(() => loadLocalTeacherState().schoolName);
  const [notes, setNotes] = useState('');

  // Teacher Profile Personalization Form State
  const [profileNameInput, setProfileNameInput] = useState(
    () => loadLocalTeacherState().displayName
  );
  const [profileSchoolInput, setProfileSchoolInput] = useState(
    () => loadLocalTeacherState().schoolName
  );
  const [profileSavedMsg, setProfileSavedMsg] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSearchingSource, setIsSearchingSource] = useState(false);
  const [sourceSearchInfo, setSourceSearchInfo] = useState<{
    found: boolean;
    message: string;
    urls: Array<{ title: string; uri: string }>;
    googleSearchUrl: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState('');

  const isLicenseNotExpired = (lic?: ActiveProLicense | null): lic is ActiveProLicense =>
    Boolean(lic && (!lic.expiresAt || Date.now() <= Date.parse(lic.expiresAt)));

  const rawTeacherLicense = teacherState.proLicense || null;
  const rawStudentLicense = teacherState.studentProLicense || null;

  const getTeacherLicenseForGrade = (gradeId: GradeId): ActiveProLicense | null => {
    const gradeSpecific = teacherState.unlockedTeacherLicenses?.[gradeId];
    if (isLicenseNotExpired(gradeSpecific) && gradeSpecific.accountType !== 'student') {
      return gradeSpecific;
    }
    if (
      isLicenseNotExpired(rawTeacherLicense) &&
      rawTeacherLicense.accountType !== 'student' &&
      (!rawTeacherLicense.allowed_level ||
        rawTeacherLicense.allowed_level === 'all' ||
        rawTeacherLicense.allowed_level === gradeId)
    ) {
      return rawTeacherLicense;
    }
    return null;
  };

  const getStudentLicenseForGrade = (gradeId: GradeId): ActiveProLicense | null => {
    const gradeSpecific = teacherState.unlockedStudentLicenses?.[gradeId];
    if (isLicenseNotExpired(gradeSpecific)) {
      return gradeSpecific;
    }
    if (
      isLicenseNotExpired(rawStudentLicense) &&
      (!rawStudentLicense.allowed_level ||
        rawStudentLicense.allowed_level === 'all' ||
        rawStudentLicense.allowed_level === gradeId)
    ) {
      return rawStudentLicense;
    }
    if (
      isLicenseNotExpired(rawTeacherLicense) &&
      (rawTeacherLicense.accountType === 'student' ||
        rawTeacherLicense.accountType === 'all' ||
        !rawTeacherLicense.accountType) &&
      (!rawTeacherLicense.allowed_level ||
        rawTeacherLicense.allowed_level === 'all' ||
        rawTeacherLicense.allowed_level === gradeId)
    ) {
      return rawTeacherLicense;
    }
    return null;
  };

  const unlockedGrades: GradeId[] = SCHOOL_GRADES.filter((g) =>
    Boolean(getTeacherLicenseForGrade(g.id) || teacherState.unlockedCodes[g.id])
  ).map((g) => g.id);

  const unlockedStudentGrades: GradeId[] = SCHOOL_GRADES.filter((g) =>
    Boolean(getStudentLicenseForGrade(g.id) || teacherState.studentUnlockedCodes?.[g.id])
  ).map((g) => g.id);

  const activeTeacherLicense = getTeacherLicenseForGrade(selectedGrade.id);
  const activeStudentLicense = getStudentLicenseForGrade(selectedGrade.id);
  const hasTeacherProLicense = unlockedGrades.length > 0;
  const hasStudentProLicense = unlockedStudentGrades.length > 0;
  const activeSpaceProLicense =
    activeSpace === 'student' ? activeStudentLicense : activeTeacherLicense;
  const hasActiveSpaceProLicense = Boolean(activeSpaceProLicense);

  // Strict level locking: all 9 levels are locked by default until activated via an activation code
  const trialAvailable = false;
  const studentTrialAvailable = false;

  const isGradeUnlocked = (gradeId: GradeId): boolean =>
    isAdmin || Boolean(getTeacherLicenseForGrade(gradeId) || teacherState.unlockedCodes[gradeId]);

  const canUseGrade = (gradeId: GradeId): boolean => isGradeUnlocked(gradeId);

  const isStudentGradeUnlocked = (gradeId: GradeId): boolean =>
    isAdmin ||
    Boolean(getStudentLicenseForGrade(gradeId) || teacherState.studentUnlockedCodes?.[gradeId]);

  const canUseStudentGrade = (gradeId: GradeId): boolean => isStudentGradeUnlocked(gradeId);

  const clearTrialModalTimer = () => {
    if (trialModalTimerRef.current !== null) {
      window.clearTimeout(trialModalTimerRef.current);
      trialModalTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTrialModalTimer();
  }, []);

  const openActivationModalForGrade = (
    gradeId: GradeId,
    scope: SpaceScope = activeSpace
  ) => {
    clearTrialModalTimer();
    setModalScope(scope);
    setModalGradeId(gradeId);
    setActivationModalOpen(true);
  };

  const handleTrialConsumed = (gradeId: GradeId) => {
    markTrialCookie();
    setTeacherState((prev) => ({
      ...prev,
      trialUsed: true,
    }));
    setJustConsumedTrial(true);
    setModalScope('teacher');
    setModalGradeId(gradeId);
    clearTrialModalTimer();
    trialModalTimerRef.current = window.setTimeout(() => {
      setActivationModalOpen(true);
      trialModalTimerRef.current = null;
    }, 2200);
  };

  const handleStudentTrialConsumed = (gradeId: GradeId) => {
    markStudentTrialCookie();
    setTeacherState((prev) => ({
      ...prev,
      studentTrialUsed: true,
    }));
    setJustConsumedStudentTrial(true);
    setModalScope('student');
    setModalGradeId(gradeId);
    clearTrialModalTimer();
    trialModalTimerRef.current = window.setTimeout(() => {
      setActivationModalOpen(true);
      trialModalTimerRef.current = null;
    }, 2200);
  };

  const selectActiveGrade = (grade: GradeDefinition) => {
    setSelectedGrade(grade);
    const validSubjects = getSubjectsForGrade(grade.id);
    setSubject((prev) => (validSubjects.includes(prev) ? prev : validSubjects[0]));
    if (grade.id === 'prep') {
      setDuration((prev) => (prev === '60 دقيقة' ? '30 دقيقة' : prev));
    } else {
      setDuration((prev) => (prev === '30 دقيقة' ? '60 دقيقة' : prev));
    }
    setCurrentMemo((prev) => (prev && prev.gradeId && prev.gradeId !== grade.id ? null : prev));
    setLatestDailyLog((prev) => (prev && prev.level !== grade.label ? null : prev));
    setLatestExam((prev) => (prev && prev.gradeId !== grade.id ? null : prev));
    setLatestLessonGuide((prev) => (prev && prev.gradeId !== grade.id ? null : prev));
    setLatestInspectorPack((prev) => (prev && prev.level !== grade.label ? null : prev));
  };

  useEffect(() => {
    const validSubjects = getSubjectsForGrade(selectedGrade.id);
    if (!validSubjects.includes(subject)) {
      setSubject(validSubjects[0]);
    }
    if (selectedGrade.id === 'prep' && duration === '60 دقيقة') {
      setDuration('30 دقيقة');
    } else if (selectedGrade.id !== 'prep' && duration === '30 دقيقة') {
      setDuration('60 دقيقة');
    }
  }, [selectedGrade.id, subject, duration]);

  useEffect(() => {
    saveLocalTeacherState(teacherState);
  }, [teacherState]);

  useEffect(() => {
    saveLocalMemos(memos);
  }, [memos]);

  useEffect(() => {
    saveLocalExams(exams);
  }, [exams]);

  useEffect(() => {
    saveLocalLessonGuides(lessonGuides);
  }, [lessonGuides]);

  useEffect(() => {
    saveLocalList(STUDENT_SUMMARIES_STORAGE_KEY, studentSummaries);
  }, [studentSummaries]);

  useEffect(() => {
    saveLocalList(STUDENT_PRACTICES_STORAGE_KEY, studentPractices);
  }, [studentPractices]);

  useEffect(() => {
    saveLocalList(STUDENT_TUTORS_STORAGE_KEY, studentTutors);
  }, [studentTutors]);

  useEffect(() => {
    saveLocalList(STUDENT_STUDY_PLANS_STORAGE_KEY, studentStudyPlans);
  }, [studentStudyPlans]);

  useEffect(() => {
    getDoc(doc(db, 'app_settings', 'payment_config'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PaymentSettings>;
          setPaymentSettings({
            priceDzd: data.priceDzd || 2000,
            instructions: data.instructions || DEFAULT_PAYMENT_SETTINGS.instructions,
            facebookUrl: data.facebookUrl || '',
            whatsappUrl: data.whatsappUrl || '',
          });
        }
      })
      .catch(() => {
        // Use defaults if not configured yet
      });
  }, []);

  // Fetch activation_codes directly from Supabase on EVERY app launch & Owner login
  useEffect(() => {
    let cancelled = false;
    const loadActivationCodesFromSupabase = async () => {
      try {
        const { data, error } = await supabase
          .from('activation_codes')
          .select('*')
          .order('created_at', { ascending: false });
        if (!cancelled && !error && Array.isArray(data)) {
          setSupabaseCodes(data as SupabaseActivationCodeRow[]);
        }
      } catch {
        // Handled cleanly inside AdminDashboard if Owner Panel is opened while offline
      }
    };
    loadActivationCodesFromSupabase();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, ownerSessionToken, adminUser, activeSection]);

  const checkAdminAccess = async (
    user: User
  ): Promise<{ allowed: boolean; hasFirestoreDoc: boolean }> => {
    if (!user.emailVerified) {
      return { allowed: false, hasFirestoreDoc: false };
    }

    const matchesEnvSuperAdmin =
      Boolean(SUPER_ADMIN_EMAIL) &&
      user.email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL;

    let hasFirestoreDoc = false;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      hasFirestoreDoc = adminSnap.exists();
    } catch {
      hasFirestoreDoc = false;
    }

    if (matchesEnvSuperAdmin || hasFirestoreDoc) {
      return { allowed: true, hasFirestoreDoc };
    }

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/verify-admin', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { isAdmin?: boolean };
        return { allowed: Boolean(data.isAdmin), hasFirestoreDoc };
      }
    } catch {
      // Fall through as non-admin if backend check fails
    }

    return { allowed: false, hasFirestoreDoc };
  };

  const activeLicenseCodesKey = [
    teacherState.proLicense?.code || '',
    teacherState.studentProLicense?.code || '',
    ...Object.entries(teacherState.unlockedTeacherLicenses || {}).map(
      ([k, v]) => `${k}:${v?.code || ''}`
    ),
    ...Object.entries(teacherState.unlockedStudentLicenses || {}).map(
      ([k, v]) => `${k}:${v?.code || ''}`
    ),
  ].join('|');

  useEffect(() => {
    const isInvalidStatus = (status?: string) =>
      status === 'revoked' ||
      status === 'expired' ||
      status === 'bound_other_device';

    const verifyAndSyncLicense = async (
      lic: ActiveProLicense,
      onInvalid: () => void,
      onMigrateLevel?: (allowedLevel: GradeId, allowedLevelLabel?: string) => void
    ) => {
      try {
        const { data: sbRow, error: sbErr } = await supabase
          .from('activation_codes')
          .select('code, level, status, device_id')
          .eq('code', lic.code)
          .maybeSingle();

        if (!sbErr && sbRow) {
          const sbStatus = normalizeSupabaseStatus(sbRow.status);
          if (sbStatus === 'revoked') {
            onInvalid();
            return;
          }
          if (sbRow.device_id && sbRow.device_id !== teacherState.deviceId) {
            onInvalid();
            return;
          }
          const sbLevel = normalizeSupabaseLevel(sbRow.level);
          if (onMigrateLevel && sbLevel !== 'all' && sbLevel !== lic.allowed_level) {
            onMigrateLevel(sbLevel, getGradeById(sbLevel)?.label);
          }
        }

        const res = await fetch(
          `/api/licenses/status?code=${encodeURIComponent(lic.code)}&deviceId=${encodeURIComponent(teacherState.deviceId)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          valid?: boolean;
          status?: string;
          allowed_level?: GradeId | 'all';
          allowedLevelLabel?: string;
        };
        if (data.valid === false && isInvalidStatus(data.status)) {
          onInvalid();
          return;
        }
        if (
          onMigrateLevel &&
          data.allowed_level &&
          data.allowed_level !== 'all' &&
          data.allowed_level !== lic.allowed_level
        ) {
          onMigrateLevel(data.allowed_level, data.allowedLevelLabel);
        }
      } catch {
        // Offline tolerance: keep local cached license when offline
      }
    };

    const legacyTeacher = teacherState.proLicense;
    if (legacyTeacher?.code) {
      verifyAndSyncLicense(
        legacyTeacher,
        () => setTeacherState((prev) => ({ ...prev, proLicense: null })),
        (lvl, lvlLabel) => {
          setTeacherState((prev) => ({
            ...prev,
            proLicense: null,
            unlockedTeacherLicenses: {
              ...(prev.unlockedTeacherLicenses || {}),
              [lvl]: {
                ...legacyTeacher,
                allowed_level: lvl,
                allowedLevelLabel: lvlLabel,
              },
            },
          }));
        }
      );
    }

    const legacyStudent = teacherState.studentProLicense;
    if (legacyStudent?.code) {
      verifyAndSyncLicense(
        legacyStudent,
        () => setTeacherState((prev) => ({ ...prev, studentProLicense: null })),
        (lvl, lvlLabel) => {
          setTeacherState((prev) => ({
            ...prev,
            studentProLicense: null,
            unlockedStudentLicenses: {
              ...(prev.unlockedStudentLicenses || {}),
              [lvl]: {
                ...legacyStudent,
                allowed_level: lvl,
                allowedLevelLabel: lvlLabel,
              },
            },
          }));
        }
      );
    }

    Object.entries(teacherState.unlockedTeacherLicenses || {}).forEach(([gid, lic]) => {
      if (!lic?.code) return;
      verifyAndSyncLicense(lic, () => {
        setTeacherState((prev) => {
          const nextMap = { ...(prev.unlockedTeacherLicenses || {}) };
          delete nextMap[gid as GradeId];
          return { ...prev, unlockedTeacherLicenses: nextMap };
        });
      });
    });

    Object.entries(teacherState.unlockedStudentLicenses || {}).forEach(([gid, lic]) => {
      if (!lic?.code) return;
      verifyAndSyncLicense(lic, () => {
        setTeacherState((prev) => {
          const nextMap = { ...(prev.unlockedStudentLicenses || {}) };
          delete nextMap[gid as GradeId];
          return { ...prev, unlockedStudentLicenses: nextMap };
        });
      });
    });
  }, [activeLicenseCodesKey, teacherState.deviceId]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAdminUser(null);
        setHasAdminDoc(false);
        setLegacyUsers([]);
        setIsAdmin((prev) => (ownerSessionToken ? prev : false));
        return;
      }

      const { allowed, hasFirestoreDoc } = await checkAdminAccess(user);

      if (allowed) {
        setAdminUser(user);
        setIsAdmin(true);
        setHasAdminDoc(hasFirestoreDoc);
      } else {
        await signOut(auth);
        setAdminUser(null);
        setHasAdminDoc(false);
        if (!ownerSessionToken) {
          setIsAdmin(false);
          setErrorBanner('هذا المدخل مخصص لإدارة المنصة فقط. يمكنك استخدام التطبيق مباشرة بدون تسجيل دخول.');
        }
      }
    });
    return () => unsub();
  }, [ownerSessionToken]);

  useEffect(() => {
    if (!adminUser || !isAdmin || !hasAdminDoc) return;
    const allUsersQuery = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const unsubAllUsers = onSnapshot(
      allUsersQuery,
      (snap) => {
        setLegacyUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => {
        console.warn('Users snapshot unavailable:', err);
      }
    );
    return () => unsubAllUsers();
  }, [adminUser, isAdmin, hasAdminDoc]);

  const handleFooterAdminClick = async () => {
    if (isAdmin && adminUser) {
      setActiveSection('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setAdminAuthBusy(true);
    setErrorBanner('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { allowed } = await checkAdminAccess(cred.user);
      if (allowed) {
        try {
          window.localStorage.setItem(VERIFIED_OWNER_DEVICE_KEY, 'true');
        } catch {
          // Ignore storage quota errors
        }
        setIsVerifiedOwnerDevice(true);
        setActiveSection('admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      console.error('Admin sign in failed:', err);
      setErrorBanner('تعذر فتح نافذة دخول الإدارة. يرجى السماح بالنوافذ المنبثقة.');
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleAdminSignOut = async () => {
    if (adminUser) {
      await signOut(auth);
    }
    setOwnerSessionToken(null);
    setIsAdmin(false);
    setAdminUser(null);
    setHasAdminDoc(false);
    if (activeSection === 'admin') {
      setActiveSection('grades');
    }
  };

  const handleOwnerPinAuthenticated = (token: string) => {
    try {
      window.localStorage.setItem(VERIFIED_OWNER_DEVICE_KEY, 'true');
    } catch {
      // Ignore storage quota errors
    }
    setIsVerifiedOwnerDevice(true);
    setOwnerSessionToken(token);
    setIsAdmin(true);
    setOwnerPanelRefreshKey((k) => k + 1);
    setActiveSection('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenOwnerPanelClick = () => {
    if (isAdmin && (adminUser || ownerSessionToken)) {
      setOwnerPanelRefreshKey((k) => k + 1);
      setActiveSection('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setOwnerPinModalOpen(true);
  };

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('owner') === 'access') {
        setOwnerPinModalOpen(true);
        params.delete('owner');
        const remaining = params.toString();
        const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // Ignore URL query parsing errors
    }
  }, []);

  const handleLogoClick = () => {
    setActiveSpace('teacher');
    setActiveSection('grades');
  };

  const handleSaveTeacherProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = profileNameInput.trim().slice(0, 120);
    const cleanSchool = profileSchoolInput.trim().slice(0, 160);
    if (!cleanName) {
      setErrorBanner('يرجى كتابة الاسم واللقب الكامل للأستاذ(ة).');
      return;
    }

    setErrorBanner('');
    setTeacherState((prev) => ({
      ...prev,
      displayName: cleanName,
      schoolName: cleanSchool,
    }));
    setTeacherName(cleanName);
    setSchoolName(cleanSchool);
    setProfileSavedMsg('تم حفظ اسمك واسم المؤسسة في جهازك؛ سيظهران تلقائياً في رأس كل مذكرة واختبار وملف PDF.');
    setTimeout(() => setProfileSavedMsg(''), 4000);
  };

  const handleCodeActivated = (gradeId: GradeId, code: string, scope: SpaceScope) => {
    clearTrialModalTimer();
    const matchedGrade = getGradeById(gradeId);
    if (matchedGrade) {
      selectActiveGrade(matchedGrade);
    }
    if (scope === 'student') {
      setJustConsumedStudentTrial(false);
      setActiveSpace('student');
      setTeacherState((prev) => {
        const nextState: LocalTeacherState = {
          ...prev,
          studentUnlockedCodes: {
            ...(prev.studentUnlockedCodes || {}),
            [gradeId]: code,
          },
        };
        syncActivatedSessionFromState(nextState, {
          code,
          accountType: 'student',
          unlockedLevel: gradeId,
          unlockedLevelLabel: matchedGrade?.label,
        });
        return nextState;
      });
      return;
    }
    setJustConsumedTrial(false);
    setActiveSpace('teacher');
    setTeacherState((prev) => {
      const nextState: LocalTeacherState = {
        ...prev,
        unlockedCodes: {
          ...prev.unlockedCodes,
          [gradeId]: code,
        },
      };
      syncActivatedSessionFromState(nextState, {
        code,
        accountType: 'teacher',
        unlockedLevel: gradeId,
        unlockedLevelLabel: matchedGrade?.label,
      });
      return nextState;
    });
  };

  const handleProLicenseActivated = (license: ActiveProLicense) => {
    clearTrialModalTimer();
    const acctType =
      license.accountType ||
      (license.code.startsWith('STUD-')
        ? 'student'
        : license.code.startsWith('PROF-')
        ? 'teacher'
        : 'all');
    const targetLevel =
      license.allowed_level && license.allowed_level !== 'all'
        ? license.allowed_level
        : null;

    if (targetLevel) {
      const matchedGrade = getGradeById(targetLevel);
      if (matchedGrade) {
        selectActiveGrade(matchedGrade);
      }

      if (acctType === 'student') {
        setJustConsumedStudentTrial(false);
        setTeacherState((prev) => {
          const nextState: LocalTeacherState = {
            ...prev,
            unlockedStudentLicenses: {
              ...(prev.unlockedStudentLicenses || {}),
              [targetLevel]: { ...license, accountType: 'student' },
            },
          };
          syncActivatedSessionFromState(nextState, {
            code: license.code,
            accountType: 'student',
            unlockedLevel: targetLevel,
            unlockedLevelLabel: license.allowedLevelLabel || matchedGrade?.label,
            activatedAt: license.activatedAt,
            expiresAt: license.expiresAt,
          });
          return nextState;
        });
        setActiveSpace('student');
        if (activeSection === 'admin') {
          setActiveSection('grades');
        }
        return;
      }

      if (acctType === 'teacher') {
        setJustConsumedTrial(false);
        setTeacherState((prev) => {
          const nextState: LocalTeacherState = {
            ...prev,
            unlockedTeacherLicenses: {
              ...(prev.unlockedTeacherLicenses || {}),
              [targetLevel]: { ...license, accountType: 'teacher' },
            },
          };
          syncActivatedSessionFromState(nextState, {
            code: license.code,
            accountType: 'teacher',
            unlockedLevel: targetLevel,
            unlockedLevelLabel: license.allowedLevelLabel || matchedGrade?.label,
            activatedAt: license.activatedAt,
            expiresAt: license.expiresAt,
          });
          return nextState;
        });
        setActiveSpace('teacher');
        if (activeSection === 'admin') {
          setActiveSection('grades');
        }
        return;
      }

      setJustConsumedTrial(false);
      setJustConsumedStudentTrial(false);
      setTeacherState((prev) => {
        const nextState: LocalTeacherState = {
          ...prev,
          unlockedTeacherLicenses: {
            ...(prev.unlockedTeacherLicenses || {}),
            [targetLevel]: { ...license, accountType: 'all' },
          },
          unlockedStudentLicenses: {
            ...(prev.unlockedStudentLicenses || {}),
            [targetLevel]: { ...license, accountType: 'all' },
          },
        };
        syncActivatedSessionFromState(nextState, {
          code: license.code,
          accountType: 'all',
          unlockedLevel: targetLevel,
          unlockedLevelLabel: license.allowedLevelLabel || matchedGrade?.label,
          activatedAt: license.activatedAt,
          expiresAt: license.expiresAt,
        });
        return nextState;
      });
      return;
    }

    if (acctType === 'student') {
      setJustConsumedStudentTrial(false);
      setTeacherState((prev) => {
        const nextState: LocalTeacherState = {
          ...prev,
          studentProLicense: { ...license, accountType: 'student' },
        };
        syncActivatedSessionFromState(nextState, {
          code: license.code,
          accountType: 'student',
          unlockedLevel: 'all',
          unlockedLevelLabel: license.allowedLevelLabel,
          activatedAt: license.activatedAt,
          expiresAt: license.expiresAt,
        });
        return nextState;
      });
      setActiveSpace('student');
      if (activeSection === 'admin') {
        setActiveSection('grades');
      }
      return;
    }

    if (acctType === 'teacher') {
      setJustConsumedTrial(false);
      setTeacherState((prev) => {
        const nextState: LocalTeacherState = {
          ...prev,
          proLicense: { ...license, accountType: 'teacher' },
        };
        syncActivatedSessionFromState(nextState, {
          code: license.code,
          accountType: 'teacher',
          unlockedLevel: 'all',
          unlockedLevelLabel: license.allowedLevelLabel,
          activatedAt: license.activatedAt,
          expiresAt: license.expiresAt,
        });
        return nextState;
      });
      setActiveSpace('teacher');
      if (activeSection === 'admin') {
        setActiveSection('grades');
      }
      return;
    }

    setJustConsumedTrial(false);
    setJustConsumedStudentTrial(false);
    setTeacherState((prev) => {
      const nextState: LocalTeacherState = {
        ...prev,
        proLicense: { ...license, accountType: 'all' },
      };
      syncActivatedSessionFromState(nextState, {
        code: license.code,
        accountType: 'all',
        unlockedLevel: 'all',
        unlockedLevelLabel: license.allowedLevelLabel,
        activatedAt: license.activatedAt,
        expiresAt: license.expiresAt,
      });
      return nextState;
    });
  };

  const saveMemoLocally = (memo: PedagogicalMemo) => {
    setMemos((prev) => [memo, ...prev]);
  };

  const callPedagogyApi = async <T,>(
    endpoint: string,
    gradeId: GradeId,
    body: Record<string, string>
  ): Promise<{ data: T; usedTrialNow: boolean } | null> => {
    if (!canUseGrade(gradeId)) {
      openActivationModalForGrade(gradeId, 'teacher');
      return null;
    }

    setErrorBanner('');
    setIsGenerating(true);

    const usedTrialNow = !isAdmin && !isGradeUnlocked(gradeId);
    const gradeLicense = getTeacherLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 115000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          ...body,
          gradeId,
          deviceId: teacherState.deviceId,
          trialUsed: teacherState.trialUsed,
          proLicenseCode: gradeLicense ? gradeLicense.code : '',
          proLicenseProof: gradeLicense?.proof || '',
          activationCode: teacherState.unlockedCodes[gradeId] || '',
        }),
      });

      const rawText = await res.text();
      let json: {
        data?: T;
        error?: string;
        message?: string;
        debugError?: string;
        licenseRevoked?: boolean;
        levelMismatch?: boolean;
      } = {};
      if (rawText) {
        try {
          json = JSON.parse(rawText) as typeof json;
        } catch {
          json = {};
        }
      }

      if (
        res.status === 402 ||
        json.error === 'TRIAL_EXHAUSTED' ||
        json.error === 'GRADE_LOCKED'
      ) {
        if (json.licenseRevoked) {
          setTeacherState((prev) => {
            const nextMap = { ...(prev.unlockedTeacherLicenses || {}) };
            delete nextMap[gradeId];
            return {
              ...prev,
              unlockedTeacherLicenses: nextMap,
              proLicense:
                prev.proLicense?.code === gradeLicense?.code ? null : prev.proLicense,
            };
          });
        }
        if (json.levelMismatch && json.message) {
          setErrorBanner(json.message);
        }
        if (!teacherState.unlockedCodes[gradeId]) {
          markTrialCookie();
          setTeacherState((prev) => ({ ...prev, trialUsed: true }));
        }
        openActivationModalForGrade(gradeId, 'teacher');
        return null;
      }

      if (!res.ok || !json.data) {
        const serverDetail =
          json.message ||
          json.debugError ||
          (rawText
            ? `خطأ من الخادم (${res.status}): ${rawText.slice(0, 220)}`
            : `فشل الطلب برمز HTTP ${res.status}`);
        setErrorBanner(serverDetail);
        return null;
      }

      return { data: json.data, usedTrialNow };
    } catch (err) {
      console.error('API request failed:', err);
      const actualError = err instanceof Error ? err.message : String(err);
      const isTimeoutOrAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err as { name?: string })?.name === 'AbortError';
      setErrorBanner(
        isTimeoutOrAbort
          ? `انتهت مهلة الانتظار (115 ثانية) — (${actualError})`
          : `خطأ في الاتصال: ${actualError}`
      );
      return null;
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  const callStudentApi = async <T,>(
    endpoint: string,
    gradeId: GradeId,
    body: Record<string, string>
  ): Promise<{ data: T; usedTrialNow: boolean } | null> => {
    if (!canUseStudentGrade(gradeId)) {
      openActivationModalForGrade(gradeId, 'student');
      return null;
    }

    setErrorBanner('');
    setIsGenerating(true);

    const usedTrialNow = !isAdmin && !isStudentGradeUnlocked(gradeId);
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 115000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          ...body,
          gradeId,
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      const rawText = await res.text();
      let json: {
        data?: T;
        error?: string;
        message?: string;
        debugError?: string;
        licenseRevoked?: boolean;
        levelMismatch?: boolean;
      } = {};
      if (rawText) {
        try {
          json = JSON.parse(rawText) as typeof json;
        } catch {
          json = {};
        }
      }

      if (
        res.status === 402 ||
        json.error === 'TRIAL_EXHAUSTED' ||
        json.error === 'GRADE_LOCKED'
      ) {
        if (json.licenseRevoked) {
          setTeacherState((prev) => {
            const nextMap = { ...(prev.unlockedStudentLicenses || {}) };
            delete nextMap[gradeId];
            return {
              ...prev,
              unlockedStudentLicenses: nextMap,
              studentProLicense:
                prev.studentProLicense?.code === gradeStudentLicense?.code
                  ? null
                  : prev.studentProLicense,
              proLicense:
                prev.proLicense &&
                prev.proLicense.code === gradeStudentLicense?.code &&
                (prev.proLicense.accountType === 'student' ||
                  prev.proLicense.accountType === 'all')
                  ? null
                  : prev.proLicense,
            };
          });
        }
        if (json.levelMismatch && json.message) {
          setErrorBanner(json.message);
        }
        if (!teacherState.studentUnlockedCodes?.[gradeId]) {
          markStudentTrialCookie();
          setTeacherState((prev) => ({ ...prev, studentTrialUsed: true }));
        }
        openActivationModalForGrade(gradeId, 'student');
        return null;
      }

      if (!res.ok || !json.data) {
        const serverDetail =
          json.message ||
          json.debugError ||
          (rawText
            ? `خطأ من الخادم (${res.status}): ${rawText.slice(0, 220)}`
            : `فشل الطلب برمز HTTP ${res.status}`);
        setErrorBanner(serverDetail);
        return null;
      }

      return { data: json.data, usedTrialNow };
    } catch (err) {
      console.error('Student API request failed:', err);
      const actualError = err instanceof Error ? err.message : String(err);
      const isTimeoutOrAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err as { name?: string })?.name === 'AbortError';
      setErrorBanner(
        isTimeoutOrAbort
          ? `انتهت مهلة الانتظار (115 ثانية) — (${actualError})`
          : `خطأ في الاتصال: ${actualError}`
      );
      return null;
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  const handleGenerateMemo = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeGrade = getGradeById(selectedGrade.id) || selectedGrade;
    if (!canUseGrade(activeGrade.id)) {
      openActivationModalForGrade(activeGrade.id);
      return;
    }
    if (!title.trim()) {
      setErrorBanner('يرجى إدخال عنوان الدرس أو النشاط.');
      return;
    }
    if (isGenerating) return;

    // Clear previous memo immediately so the teacher never mistakes old output for the new lesson
    setCurrentMemo(null);

    const activeSubjects = getSubjectsForGrade(activeGrade.id);
    const activeSubject = activeSubjects.includes(subject) ? subject : activeSubjects[0];
    if (activeSubject !== subject) {
      setSubject(activeSubject);
    }

    const typedTeacher = teacherName.trim().slice(0, 120);
    const typedSchool = schoolName.trim().slice(0, 160);
    const effectiveTeacher =
      typedTeacher || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      typedSchool || teacherState.schoolName || 'المؤسسة التربوية';

    const result = await callPedagogyApi<{
      identityCard: {
        domain: string;
        learningSection?: string;
        learningUnit: string;
        sessionNumber?: string;
        weekNumber?: string;
        learningObjective?: string;
        targetCompetency: string;
        competencyComponents?: string;
        crossCurricular: string;
        values: string;
        teachingAids: string;
      };
      literalSourceText?: string;
      isSuggestedText?: boolean;
      isExactTextMissing?: boolean;
      sourceUrls?: PedagogicalMemo['sourceUrls'];
      lessonFlow: PedagogicalMemo['lessonFlow'];
      blackboardPlan?: PedagogicalMemo['blackboardPlan'];
      dailyLogSummary: string;
    }>('/api/pedagogy/memo', activeGrade.id, {
      subject: activeSubject,
      level: activeGrade.label,
      domain,
      learningUnit,
      sessionNumber,
      weekNumber,
      title,
      sourceText,
      imageBase64: lessonImageBase64,
      imageMimeType: lessonImageMimeType,
      duration,
      country,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
      notes,
    });

    if (!result) return;

    if (
      (typedTeacher && typedTeacher !== teacherState.displayName) ||
      (typedSchool && typedSchool !== teacherState.schoolName)
    ) {
      setTeacherState((prev) => ({
        ...prev,
        displayName: typedTeacher || prev.displayName,
        schoolName: typedSchool || prev.schoolName,
      }));
      if (typedTeacher) setProfileNameInput(typedTeacher);
      if (typedSchool) setProfileSchoolInput(typedSchool);
    }

    const newMemo: PedagogicalMemo = {
      id: `memo_${teacherState.deviceId}_${Date.now()}`,
      userId: teacherState.deviceId,
      type: 'memo',
      gradeId: activeGrade.id,
      subject: activeSubject,
      level: activeGrade.label,
      title: title.trim(),
      duration: duration.trim() || '45 دقيقة',
      identityCard: {
        domain: result.data.identityCard.domain,
        learningSection: result.data.identityCard.learningSection,
        learningUnit: result.data.identityCard.learningUnit,
        sessionNumber: result.data.identityCard.sessionNumber,
        weekNumber: result.data.identityCard.weekNumber,
        learningObjective: result.data.identityCard.learningObjective,
        targetCompetency: result.data.identityCard.targetCompetency,
        competencyComponents: result.data.identityCard.competencyComponents,
        crossCurricular: result.data.identityCard.crossCurricular,
        values: result.data.identityCard.values,
        teachingAids: result.data.identityCard.teachingAids,
        date: new Date().toISOString().slice(0, 10),
        teacherName: effectiveTeacher,
        schoolName: effectiveSchool,
      },
      literalSourceText: result.data.literalSourceText,
      isSuggestedText: result.data.isSuggestedText,
      isExactTextMissing: result.data.isExactTextMissing,
      sourceUrls: result.data.sourceUrls,
      lessonFlow: result.data.lessonFlow.slice(0, 14),
      blackboardPlan: result.data.blackboardPlan,
      dailyLogSummary: result.data.dailyLogSummary.slice(0, 4000),
    };

    setCurrentMemo(newMemo);
    saveMemoLocally(newMemo);
    if (result.usedTrialNow) {
      handleTrialConsumed(activeGrade.id);
    }
  };

  const handleLessonImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const looksLikeImage =
      file.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
    if (!looksLikeImage) {
      setErrorBanner('يرجى اختيار ملف صورة صالح (JPG, PNG, WEBP).');
      return;
    }

    setErrorBanner('');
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
          setLessonImageDataUrl(compressedDataUrl);
          setLessonImageBase64(b64);
          setLessonImageMimeType('image/jpeg');
          setLessonImageName(file.name);
        } else {
          const commaIdx = rawDataUrl.indexOf(',');
          const b64 = commaIdx !== -1 ? rawDataUrl.slice(commaIdx + 1) : '';
          setLessonImageDataUrl(rawDataUrl);
          setLessonImageBase64(b64);
          setLessonImageMimeType(file.type || 'image/jpeg');
          setLessonImageName(file.name);
        }
      };
      img.onerror = () => {
        setErrorBanner('تعذر قراءة الصورة المحددة. يرجى اختيار صورة أخرى.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleClearLessonImage = () => {
    setLessonImageDataUrl('');
    setLessonImageBase64('');
    setLessonImageMimeType('');
    setLessonImageName('');
    if (lessonImageInputRef.current) {
      lessonImageInputRef.current.value = '';
    }
  };

  const handleSearchLessonSource = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorBanner('يرجى كتابة عنوان الدرس أولاً قبل البحث عن النص في جوجل.');
      return;
    }

    const activeGrade = selectedGrade;
    const isPrepSelected = activeGrade.id === 'prep';
    const validSubjects = getSubjectsForGrade(activeGrade.id);
    const activeSubject = validSubjects.includes(subject) ? subject : validSubjects[0];

    setErrorBanner('');
    setIsSearchingSource(true);
    setSourceSearchInfo(null);

    try {
      const res = await fetch('/api/pedagogy/search-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gradeId: activeGrade.id,
          subject: activeSubject,
          level: activeGrade.label,
          domain: isPrepSelected ? activeSubject : domain.trim(),
          title: cleanTitle,
        }),
      });

      const json = (await res.json()) as {
        data?: {
          text?: string;
          sourceUrls?: Array<{ title: string; uri: string }>;
          found?: boolean;
          googleSearchUrl?: string;
        };
        message?: string;
      };

      if (!res.ok || !json.data) {
        setSourceSearchInfo({
          found: false,
          message:
            json.message ||
            'تعذر البحث التلقائي حالياً. يمكنك فتح رابط البحث المباشر في جوجل أدناه أو إرفاق صورة الصفحة.',
          urls: [],
          googleSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(
            `site:eddirasa.com OR site:ency-education.com OR site:ta3lime.com "${cleanTitle}" "${activeGrade.label}"`
          )}`,
        });
        return;
      }

      const foundText = (json.data.text || '').trim();
      const foundUrls = Array.isArray(json.data.sourceUrls) ? json.data.sourceUrls : [];
      const fallbackUrl =
        json.data.googleSearchUrl ||
        `https://www.google.com/search?q=${encodeURIComponent(
          `site:eddirasa.com OR site:ency-education.com OR site:ta3lime.com "${cleanTitle}" "${activeGrade.label}"`
        )}`;

      if (json.data.found && foundText) {
        setSourceText(foundText);
        setSourceSearchInfo({
          found: true,
          message:
            'تم العثور على النص وجلبه تلقائياً إلى مربع النص أعلاه. يمكنك مراجعته أو تعديله قبل توليد المذكرة.',
          urls: foundUrls,
          googleSearchUrl: fallbackUrl,
        });
      } else {
        setSourceSearchInfo({
          found: false,
          message:
            'لم يُعثر على نص حرفي كامل تلقائياً لهذا الدرس. يمكنك فتح البحث المباشر في جوجل أو التقاط صورة لصفحة الكتاب.',
          urls: foundUrls,
          googleSearchUrl: fallbackUrl,
        });
      }
    } catch {
      setSourceSearchInfo({
        found: false,
        message: 'تعذر الاتصال بخدمة البحث. استخدم رابط البحث المباشر في جوجل أدناه.',
        urls: [],
        googleSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(
          `site:eddirasa.com OR site:ency-education.com OR site:ta3lime.com "${cleanTitle}" "${activeGrade.label}"`
        )}`,
      });
    } finally {
      setIsSearchingSource(false);
    }
  };

  const handleGenerateDailyLogStandalone = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    date: string;
    timeSlot: string;
    completedNotes: string;
  }): Promise<DailyLogResult | null> => {
    setLatestDailyLog(null);
    const result = await callPedagogyApi<{
      domain: string;
      learningUnit: string;
      targetCompetency: string;
      dailyLogSummary: string;
      pedagogicalNotes: string;
    }>('/api/pedagogy/daily-log', payload.gradeId, {
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      date: payload.date,
      timeSlot: payload.timeSlot,
      completedNotes: payload.completedNotes,
    });

    if (!result) return null;

    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    const fullResult: DailyLogResult = {
      ...result.data,
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      date: payload.date,
      timeSlot: payload.timeSlot,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
    };
    setLatestDailyLog(fullResult);

    saveMemoLocally({
      id: `log_${teacherState.deviceId}_${Date.now()}`,
      userId: teacherState.deviceId,
      type: 'daily_log',
      gradeId: payload.gradeId,
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      duration: payload.timeSlot,
      identityCard: {
        domain: result.data.domain,
        learningUnit: result.data.learningUnit,
        targetCompetency: result.data.targetCompetency,
        crossCurricular: 'التواصل اللغوي والمنهجي',
        values: 'الانضباط والمثابرة',
        teachingAids: 'السبورة، الكتاب المدرسي، الكراس اليومي',
        date: payload.date,
        teacherName: effectiveTeacher,
        schoolName: effectiveSchool,
      },
      lessonFlow: [
        {
          phase: 'ملخص الكراس اليومي',
          teacherActivity: result.data.dailyLogSummary,
          learnerActivity: result.data.pedagogicalNotes,
          duration: payload.timeSlot,
        },
      ],
      dailyLogSummary: `${result.data.dailyLogSummary}\n\nالملاحظات البيداغوجية: ${result.data.pedagogicalNotes}`,
    });

    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }

    return fullResult;
  };

  const handleGenerateExamStandalone = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    assessmentType: AssessmentType;
    term?: string;
    lessonsCovered: string;
    officialLessonsContext?: string;
    duration: string;
    academicYear: string;
  }): Promise<GeneratedExam | null> => {
    setLatestExam(null);
    const result = await callPedagogyApi<{
      readingText?: string;
      text?: string;
      readingPassage?: GeneratedExam['readingPassage'];
      exercises: GeneratedExam['exercises'];
      situationIntegration: GeneratedExam['situationIntegration'];
      correction: GeneratedExam['correction'];
      totalPoints: number;
      sourceUrls?: GeneratedExam['sourceUrls'];
    }>('/api/pedagogy/exam', payload.gradeId, {
      subject: payload.subject,
      level: payload.level,
      assessmentType: payload.assessmentType,
      term: payload.term || '',
      lessonsCovered: payload.lessonsCovered,
      officialLessonsContext: payload.officialLessonsContext || '',
      duration: payload.duration,
      academicYear: payload.academicYear,
    });

    if (!result) return null;

    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    const newExam: GeneratedExam = {
      id: `exam_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      assessmentType: payload.assessmentType,
      term: payload.term,
      academicYear: payload.academicYear,
      duration: payload.duration,
      totalPoints: result.data.totalPoints,
      lessonsCovered: payload.lessonsCovered,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
      readingText: result.data.readingText,
      text: result.data.text,
      readingPassage: result.data.readingPassage,
      exercises: result.data.exercises,
      situationIntegration: result.data.situationIntegration,
      correction: result.data.correction,
      sourceUrls: result.data.sourceUrls,
      createdAt: new Date().toISOString(),
    };

    setLatestExam(newExam);
    setExams((prev) => [newExam, ...prev]);

    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }

    return newExam;
  };

  const handleDeleteExam = (examId: string) => {
    setExams((prev) => prev.filter((e) => e.id !== examId));
    if (latestExam?.id === examId) {
      setLatestExam(null);
    }
  };

  const handleGenerateLessonGuideStandalone = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    mode: LessonGuideMode;
    notes: string;
  }): Promise<GeneratedLessonGuide | null> => {
    setLatestLessonGuide(null);
    const result = await callPedagogyApi<{
      overview?: GeneratedLessonGuide['overview'];
      concepts?: GeneratedLessonGuide['concepts'];
      teachingSteps?: GeneratedLessonGuide['teachingSteps'];
      studentQuestions?: GeneratedLessonGuide['studentQuestions'];
      titleHeader?: GeneratedLessonGuide['titleHeader'];
      keyPoints?: GeneratedLessonGuide['keyPoints'];
      summaryTables?: GeneratedLessonGuide['summaryTables'];
      conclusionRule?: GeneratedLessonGuide['conclusionRule'];
    }>('/api/pedagogy/lesson-guide', payload.gradeId, {
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      mode: payload.mode,
      notes: payload.notes,
    });

    if (!result) return null;

    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    const newGuide: GeneratedLessonGuide = {
      id: `guide_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title,
      mode: payload.mode,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
      overview: result.data.overview,
      concepts: result.data.concepts,
      teachingSteps: result.data.teachingSteps,
      studentQuestions: result.data.studentQuestions,
      titleHeader: result.data.titleHeader,
      keyPoints: result.data.keyPoints,
      summaryTables: result.data.summaryTables,
      conclusionRule: result.data.conclusionRule,
      createdAt: new Date().toISOString(),
    };

    setLatestLessonGuide(newGuide);
    setLessonGuides((prev) => [newGuide, ...prev]);

    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }

    return newGuide;
  };

  const handleDeleteLessonGuide = (guideId: string) => {
    setLessonGuides((prev) => prev.filter((g) => g.id !== guideId));
    if (latestLessonGuide?.id === guideId) {
      setLatestLessonGuide(null);
    }
  };

  const handleGenerateInspectorStandalone = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    currentStage: string;
  }): Promise<InspectorEmergencyPack | null> => {
    setLatestInspectorPack(null);
    const result = await callPedagogyApi<InspectorEmergencyPack>(
      '/api/pedagogy/inspector-emergency',
      payload.gradeId,
      {
        subject: payload.subject,
        level: payload.level,
        title: payload.title,
        currentStage: payload.currentStage,
      }
    );

    if (!result) return null;

    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    setLatestInspectorPack({
      ...result.data,
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
    });

    saveMemoLocally({
      id: `insp_${teacherState.deviceId}_${Date.now()}`,
      userId: teacherState.deviceId,
      type: 'inspector_pack',
      gradeId: payload.gradeId,
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      duration: 'فوري',
      identityCard: {
        domain: payload.currentStage,
        learningUnit: payload.title,
        targetCompetency: result.data.quickObjectives[0] || payload.title,
        crossCurricular: 'التفكير النقدي وحل المشكلات',
        values: 'الثقة والمبادرة',
        teachingAids: 'السبورة المنظمة، بطاقات العمل',
        date: new Date().toISOString().slice(0, 10),
        teacherName: effectiveTeacher,
        schoolName: effectiveSchool,
      },
      lessonFlow: [
        {
          phase: payload.currentStage,
          teacherActivity: result.data.boardSummary,
          learnerActivity: result.data.differentiationTips.join('\n'),
          duration: 'فوري',
        },
      ],
      inspectorPack: result.data,
    });

    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }

    return result.data;
  };

  const handleTriggerInspectorFromMemo = async () => {
    if (!currentMemo) return;
    const resolvedGradeId: GradeId =
      currentMemo.gradeId ||
      SCHOOL_GRADES.find((g) => g.label === currentMemo.level)?.id ||
      selectedGrade.id;

    if (!canUseGrade(resolvedGradeId)) {
      openActivationModalForGrade(resolvedGradeId);
      return;
    }

    const result = await callPedagogyApi<InspectorEmergencyPack>(
      '/api/pedagogy/inspector-emergency',
      resolvedGradeId,
      {
        subject: currentMemo.subject,
        level: currentMemo.level,
        title: currentMemo.title,
        currentStage: 'وضعية بناء التعلمات',
      }
    );
    if (!result) return;

    setLatestInspectorPack({
      ...result.data,
      subject: currentMemo.subject,
      level: currentMemo.level,
      title: currentMemo.title,
    });
    setActiveSection('inspector');

    if (result.usedTrialNow) {
      handleTrialConsumed(resolvedGradeId);
    }

    setMemos((prev) =>
      prev.map((m) =>
        m.id === currentMemo.id ? { ...m, inspectorPack: result.data } : m
      )
    );
  };

  const handleDeleteMemo = async (memoId: string) => {
    setMemos((prev) => prev.filter((m) => m.id !== memoId));
    if (currentMemo?.id === memoId) {
      setCurrentMemo(null);
    }
  };

  const handleGenerateStudentSummary = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    sourceText?: string;
    imageBase64?: string;
    imageMimeType?: string;
  }): Promise<StudentSummaryResult | null> => {
    setLatestStudentSummary(null);
    const result = await callStudentApi<Omit<StudentSummaryResult, 'id' | 'gradeId' | 'level' | 'subject' | 'title' | 'createdAt' | 'studentName'>>(
      '/api/student/summary',
      payload.gradeId,
      {
        subject: payload.subject,
        level: payload.level,
        title: payload.title,
        sourceText: payload.sourceText || '',
        imageBase64: payload.imageBase64 || '',
        imageMimeType: payload.imageMimeType || '',
      }
    );
    if (!result) return null;

    const item: StudentSummaryResult = {
      id: `stu_sum_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title,
      studentName: teacherState.studentName?.trim() || undefined,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestStudentSummary(item);
    setStudentSummaries((prev) => [item, ...prev]);
    if (result.usedTrialNow) {
      handleStudentTrialConsumed(payload.gradeId);
    }
    return item;
  };

  const handleGenerateStudentPractice = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    practiceType: string;
  }): Promise<StudentPracticeResult | null> => {
    setLatestStudentPractice(null);
    const result = await callStudentApi<Omit<StudentPracticeResult, 'id' | 'gradeId' | 'level' | 'subject' | 'title' | 'practiceType' | 'createdAt' | 'studentName'>>(
      '/api/student/practice',
      payload.gradeId,
      {
        subject: payload.subject,
        level: payload.level,
        title: payload.title,
        practiceType: payload.practiceType,
      }
    );
    if (!result) return null;

    const item: StudentPracticeResult = {
      id: `stu_prac_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title,
      practiceType: payload.practiceType,
      studentName: teacherState.studentName?.trim() || undefined,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestStudentPractice(item);
    setStudentPractices((prev) => [item, ...prev]);
    if (result.usedTrialNow) {
      handleStudentTrialConsumed(payload.gradeId);
    }
    return item;
  };

  const handleGenerateStudentTutor = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    questionText: string;
    imageBase64: string;
    imageMimeType: string;
  }): Promise<StudentTutorResult | null> => {
    setLatestStudentTutor(null);
    const result = await callStudentApi<Omit<StudentTutorResult, 'id' | 'gradeId' | 'level' | 'subject' | 'title' | 'hasImage' | 'createdAt' | 'studentName'>>(
      '/api/student/tutor',
      payload.gradeId,
      {
        subject: payload.subject,
        level: payload.level,
        title: payload.title,
        questionText: payload.questionText,
        imageBase64: payload.imageBase64,
        imageMimeType: payload.imageMimeType,
      }
    );
    if (!result) return null;

    const item: StudentTutorResult = {
      id: `stu_tut_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title || 'شرح تمرين بالصورة',
      hasImage: Boolean(payload.imageBase64),
      studentName: teacherState.studentName?.trim() || undefined,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestStudentTutor(item);
    setStudentTutors((prev) => [item, ...prev]);
    if (result.usedTrialNow) {
      handleStudentTrialConsumed(payload.gradeId);
    }
    return item;
  };

  const handleAddStudentPoints = (
    pointsToAdd: number,
    _reason: string
  ): { newTotal: number; newMilestones: number[] } => {
    const oldTotal = teacherState.studentPoints ?? 0;
    const newTotal = Math.max(0, oldTotal + pointsToAdd);

    const oldMilestoneCount = Math.floor(oldTotal / 100);
    const newMilestoneCount = Math.floor(newTotal / 100);

    const newMilestones: number[] = [];
    for (let m = oldMilestoneCount + 1; m <= newMilestoneCount; m++) {
      newMilestones.push(m * 100);
    }

    setTeacherState((prev) => {
      const prevPoints = prev.studentPoints ?? 0;
      const updatedTotal = Math.max(0, prevPoints + pointsToAdd);
      const prevCount = Math.floor(prevPoints / 100);
      const updatedCount = Math.floor(updatedTotal / 100);
      const badgeSet = new Set(prev.studentUnlockedBadges || []);
      for (let m = prevCount + 1; m <= updatedCount; m++) {
        badgeSet.add(`badge_${m * 100}`);
      }
      return {
        ...prev,
        studentPoints: updatedTotal,
        studentUnlockedBadges: Array.from(badgeSet),
      };
    });

    return { newTotal, newMilestones };
  };

  const handleAddStudentStars = (starsToAdd: number): { newTotal: number } => {
    const oldStars = teacherState.studentStars ?? 0;
    const newTotal = Math.max(0, oldStars + starsToAdd);
    setTeacherState((prev) => ({
      ...prev,
      studentStars: Math.max(0, (prev.studentStars ?? 0) + starsToAdd),
    }));
    return { newTotal };
  };

  const handleMarkQuizCompleted = (quizKey: string) => {
    setTeacherState((prev) => {
      const set = new Set(prev.studentCompletedQuizzes || []);
      set.add(quizKey);
      return {
        ...prev,
        studentCompletedQuizzes: Array.from(set),
      };
    });
  };

  const handleGenerateStudentStudyPlan = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    period: StudyPlanPeriod;
    focusNeeds: string;
    dailyHours: string;
  }): Promise<StudentStudyPlanResult | null> => {
    setLatestStudentStudyPlan(null);
    const result = await callStudentApi<
      Omit<StudentStudyPlanResult, 'id' | 'gradeId' | 'level' | 'period' | 'createdAt' | 'studentName'>
    >(
      '/api/student/study-plan',
      payload.gradeId,
      {
        subject: payload.subject,
        level: payload.level,
        period: payload.period,
        focusNeeds: payload.focusNeeds,
        dailyHours: payload.dailyHours,
      }
    );
    if (!result) return null;

    const item: StudentStudyPlanResult = {
      id: `stu_plan_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      period: payload.period,
      studentName: teacherState.studentName?.trim() || undefined,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestStudentStudyPlan(item);
    setStudentStudyPlans((prev) => [item, ...prev]);
    if (result.usedTrialNow) {
      handleStudentTrialConsumed(payload.gradeId);
    }
    return item;
  };

  const handleGenerateStudentQuestChallenge = async (
    lesson: OfficialLessonText
  ): Promise<QuestQuestion[] | null> => {
    const gradeId = levelCodeToGradeId(lesson.level) || selectedGrade.id;
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/quest-challenge', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          gradeId,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          content: lesson.content,
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: { questions?: QuestQuestion[] } };
      return Array.isArray(json.data?.questions) ? json.data.questions : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleGenerateStudentQuestFlashcards = async (
    lesson: OfficialLessonText
  ): Promise<StudentFlashcardItem[] | null> => {
    const gradeId = levelCodeToGradeId(lesson.level) || selectedGrade.id;
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/flashcards', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          gradeId,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          content: lesson.content,
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: { cards?: StudentFlashcardItem[] } };
      return Array.isArray(json.data?.cards) ? json.data.cards : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleGenerateStudentLessonInteractive = async (
    lesson: OfficialLessonText
  ): Promise<InteractiveLessonVisualData | null> => {
    const gradeId = levelCodeToGradeId(lesson.level) || selectedGrade.id;
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/lesson-interactive', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          gradeId,
          lessonId: lesson.id,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          content: lesson.content,
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: InteractiveLessonVisualData };
      return json.data?.svgDiagram ? json.data : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleGenerateStudentWorkedExample = async (
    lesson: OfficialLessonText,
    exampleIndex: number,
    previousQuestions?: string[]
  ): Promise<LessonWorkedExample | null> => {
    const gradeId = levelCodeToGradeId(lesson.level) || selectedGrade.id;
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/worked-example', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          gradeId,
          lessonId: lesson.id,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          content: lesson.content,
          exampleIndex,
          previousQuestions: Array.isArray(previousQuestions) ? previousQuestions : [],
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: LessonWorkedExample };
      return json.data?.question && json.data?.finalAnswer ? json.data : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleFetchSimpleLessonExplanation = async (
    lesson: OfficialLessonText,
    variationSeed = 0
  ): Promise<SimpleLessonExplanation | null> => {
    const gradeId = levelCodeToGradeId(lesson.level) || selectedGrade.id;
    const gradeStudentLicense = getStudentLicenseForGrade(gradeId);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/simple-explanation', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          gradeId,
          lessonId: lesson.id,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          content: lesson.content,
          variationSeed,
          deviceId: teacherState.deviceId,
          trialUsed: Boolean(teacherState.studentTrialUsed),
          proLicenseCode: gradeStudentLicense ? gradeStudentLicense.code : '',
          proLicenseProof: gradeStudentLicense?.proof || '',
          activationCode: teacherState.studentUnlockedCodes?.[gradeId] || '',
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: SimpleLessonExplanation };
      return json.data?.simpleIdea && json.data?.solvedExample ? json.data : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleFetchStudentReadingStory = async (
    category: ReadingCategoryKey,
    level: string,
    seed: number
  ): Promise<ReadingStoryItem | null> => {
    const gradeId = levelCodeToGradeId(level) || selectedGrade.id;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && ownerSessionToken) {
        headers.Authorization = `Bearer ${ownerSessionToken}`;
      } else if (isAdmin && adminUser) {
        const idToken = await adminUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/student/reading-story', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          category,
          level,
          gradeId,
          seed,
        }),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { data?: ReadingStoryItem };
      return json.data?.title && json.data?.content ? json.data : null;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleGenerateRemedialPlan = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    content?: string;
  }): Promise<RemedialPedagogyPlan | null> => {
    setLatestRemedialPlan(null);
    const result = await callPedagogyApi<
      Omit<
        RemedialPedagogyPlan,
        'id' | 'gradeId' | 'level' | 'subject' | 'title' | 'teacherName' | 'schoolName' | 'createdAt'
      >
    >('/api/pedagogy/remedial-plan', payload.gradeId, {
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      content: payload.content || '',
    });

    if (!result) return null;

    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    const fullPlan: RemedialPedagogyPlan = {
      id: `rem_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestRemedialPlan(fullPlan);
    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }
    return fullPlan;
  };

  const handleGenerateWallPoster = async (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    content?: string;
  }): Promise<ClassroomWallPoster | null> => {
    setLatestWallPoster(null);
    const result = await callPedagogyApi<
      Omit<ClassroomWallPoster, 'id' | 'gradeId' | 'level' | 'subject' | 'title' | 'createdAt'>
    >('/api/pedagogy/wall-poster', payload.gradeId, {
      subject: payload.subject,
      level: payload.level,
      title: payload.title,
      content: payload.content || '',
    });

    if (!result) return null;

    const fullPoster: ClassroomWallPoster = {
      id: `poster_${teacherState.deviceId}_${Date.now()}`,
      gradeId: payload.gradeId,
      level: payload.level,
      subject: payload.subject,
      title: payload.title,
      ...result.data,
      createdAt: new Date().toISOString(),
    };
    setLatestWallPoster(fullPoster);
    if (result.usedTrialNow) {
      handleTrialConsumed(payload.gradeId);
    }
    return fullPoster;
  };

  const resolveGradeForOfficialLesson = (lesson: OfficialLessonText): GradeDefinition => {
    const mappedId = levelCodeToGradeId(lesson.level);
    return (mappedId && getGradeById(mappedId)) || selectedGrade;
  };

  const handleListeningGenerateOfficialMemo = async (lesson: OfficialLessonText) => {
    const targetGrade = resolveGradeForOfficialLesson(lesson);
    selectActiveGrade(targetGrade);
    setSubject('اللغة العربية');
    setDomain('فهم المنطوق');
    setLearningUnit(lesson.term);
    setTitle(lesson.title);
    setSourceText(lesson.content);
    setActiveSection('memo');

    if (!canUseGrade(targetGrade.id)) {
      openActivationModalForGrade(targetGrade.id, 'teacher');
      return;
    }
    if (isGenerating) return;

    setCurrentMemo(null);
    const effectiveTeacher =
      teacherName.trim() || teacherState.displayName || 'الأستاذ(ة)';
    const effectiveSchool =
      schoolName.trim() || teacherState.schoolName || 'المؤسسة التربوية';

    const result = await callPedagogyApi<{
      identityCard: PedagogicalMemo['identityCard'];
      literalSourceText?: string;
      isSuggestedText?: boolean;
      isExactTextMissing?: boolean;
      sourceUrls?: PedagogicalMemo['sourceUrls'];
      lessonFlow: PedagogicalMemo['lessonFlow'];
      blackboardPlan?: PedagogicalMemo['blackboardPlan'];
      dailyLogSummary: string;
    }>('/api/pedagogy/memo', targetGrade.id, {
      subject: 'اللغة العربية',
      level: targetGrade.label,
      domain: 'فهم المنطوق',
      learningUnit: lesson.term,
      sessionNumber,
      weekNumber,
      title: lesson.title,
      sourceText: lesson.content,
      duration,
      country,
      teacherName: effectiveTeacher,
      schoolName: effectiveSchool,
      notes,
    });

    if (!result) return;
    const newMemo: PedagogicalMemo = {
      id: `memo_${teacherState.deviceId}_${Date.now()}`,
      userId: teacherState.deviceId,
      type: 'memo',
      gradeId: targetGrade.id,
      subject: 'اللغة العربية',
      level: targetGrade.label,
      title: lesson.title,
      duration: duration.trim() || '45 دقيقة',
      identityCard: {
        ...result.data.identityCard,
        date: new Date().toISOString().slice(0, 10),
        teacherName: effectiveTeacher,
        schoolName: effectiveSchool,
      },
      literalSourceText: result.data.literalSourceText,
      isSuggestedText: result.data.isSuggestedText,
      isExactTextMissing: result.data.isExactTextMissing,
      sourceUrls: result.data.sourceUrls,
      lessonFlow: result.data.lessonFlow.slice(0, 14),
      blackboardPlan: result.data.blackboardPlan,
      dailyLogSummary: result.data.dailyLogSummary.slice(0, 4000),
    };
    setCurrentMemo(newMemo);
    saveMemoLocally(newMemo);
    if (result.usedTrialNow) {
      handleTrialConsumed(targetGrade.id);
    }
  };

  const handleListeningGenerateAssessment = (lesson: OfficialLessonText) => {
    const targetGrade = resolveGradeForOfficialLesson(lesson);
    selectActiveGrade(targetGrade);
    setExamPrefill({
      gradeId: targetGrade.id,
      subject: 'اللغة العربية',
      assessmentType: 'تقويم مرحلي',
      term: lesson.term,
      lessonsCovered: lesson.title,
      officialLessonsContext: `[${lesson.term}] ${lesson.title}:\n${lesson.content}`,
      requestId: Date.now(),
    });
    setActiveSection('exam');
  };

  const handleListeningGenerateRemedial = async (lesson: OfficialLessonText) => {
    const targetGrade = resolveGradeForOfficialLesson(lesson);
    selectActiveGrade(targetGrade);
    setRemedialPosterMode('remedial');
    setActiveSection('remedial_poster');
    if (!canUseGrade(targetGrade.id)) {
      openActivationModalForGrade(targetGrade.id, 'teacher');
      return;
    }
    await handleGenerateRemedialPlan({
      gradeId: targetGrade.id,
      subject: 'اللغة العربية',
      level: targetGrade.label,
      title: lesson.title,
      content: lesson.content,
    });
  };

  const handleListeningGenerateWallPoster = async (lesson: OfficialLessonText) => {
    const targetGrade = resolveGradeForOfficialLesson(lesson);
    selectActiveGrade(targetGrade);
    setRemedialPosterMode('poster');
    setActiveSection('remedial_poster');
    if (!canUseGrade(targetGrade.id)) {
      openActivationModalForGrade(targetGrade.id, 'teacher');
      return;
    }
    await handleGenerateWallPoster({
      gradeId: targetGrade.id,
      subject: 'اللغة العربية',
      level: targetGrade.label,
      title: lesson.title,
      content: lesson.content,
    });
  };

  const currentSubjects = getSubjectsForGrade(selectedGrade.id);
  const isPrepSelected = selectedGrade.id === 'prep';
  const isInGradeTools =
    activeSection === 'memo' ||
    activeSection === 'lesson_guide' ||
    activeSection === 'daily_log' ||
    activeSection === 'exam' ||
    activeSection === 'remedial_poster' ||
    activeSection === 'inspector';

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'grades',
      label: 'المستويات (13)',
      shortLabel: 'المستويات',
      icon: <GraduationCap className="w-5 h-5" />,
    },
    {
      id: 'memo',
      label: 'المذكرة',
      shortLabel: 'المذكرة',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'lesson_guide',
      label: 'الشرح والتلخيص',
      shortLabel: 'الشرح',
      icon: <BookOpenText className="w-5 h-5" />,
    },
    {
      id: 'exam',
      label: 'الاختبارات والفروض',
      shortLabel: 'الاختبارات',
      icon: <FileSpreadsheet className="w-5 h-5" />,
    },
    {
      id: 'remedial_poster',
      label: 'المعالجة والمعلقات',
      shortLabel: 'المعالجة',
      icon: <HeartHandshake className="w-5 h-5" />,
    },
    {
      id: 'daily_log',
      label: 'الكراس اليومي',
      shortLabel: 'الكراس',
      icon: <BookOpen className="w-5 h-5" />,
    },
    {
      id: 'inspector',
      label: 'طوارئ المفتش',
      shortLabel: 'الطوارئ',
      icon: <ShieldAlert className="w-5 h-5" />,
    },
    {
      id: 'archive',
      label: 'الأرشيف',
      shortLabel: 'الأرشيف',
      icon: <Archive className="w-5 h-5" />,
    },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'الإدارة',
      shortLabel: 'الإدارة',
      icon: <ShieldCheck className="w-5 h-5" />,
    });
  }

  const switchSpace = (space: SpaceScope) => {
    setActiveSpace(space);
    setErrorBanner('');
    setIsStudentDrillDown(false);
    if (activeSection === 'admin' || activeSection === 'reading') {
      setActiveSection('grades');
    }
    if (space === 'student' && !isStudentGradeUnlocked(selectedGrade.id) && unlockedStudentGrades.length > 0) {
      const nextStudentGrade = getGradeById(unlockedStudentGrades[0]);
      if (nextStudentGrade) {
        selectActiveGrade(nextStudentGrade);
      }
    } else if (space === 'teacher' && !isGradeUnlocked(selectedGrade.id) && unlockedGrades.length > 0) {
      const nextTeacherGrade = getGradeById(unlockedGrades[0]);
      if (nextTeacherGrade) {
        selectActiveGrade(nextTeacherGrade);
      }
    }
  };

  const hideStudentTopChrome =
    activeSpace === 'student' &&
    activeSection !== 'admin' &&
    activeSection !== 'reading' &&
    isStudentDrillDown;

  return (
    <div dir="rtl" className="min-h-screen relative bg-[#FAF8F5] text-[#1A2421] flex flex-col pb-20 md:pb-8 print:pb-0">
      <SchoolPatternBackground />
      {/* Top Bar Contract: Wordmark + Dual-Space Switcher + Teacher Nav + Primary Action */}
      <header className="no-print sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-[#E5DFD3]">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={handleLogoClick}
              className="font-serif text-base sm:text-lg font-bold text-[#065F46] whitespace-nowrap shrink-0 select-none"
            >
              رفيق الأستاذ الذكي
            </button>

            {/* Top Header Dual-Space Switcher */}
            <div
              role="group"
              aria-label="تبديل الفضاء"
              className="inline-flex items-center p-0.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl shrink-0"
            >
              <button
                type="button"
                onClick={() => switchSpace('teacher')}
                className={`min-h-[32px] px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeSpace === 'teacher' && activeSection !== 'admin'
                    ? 'bg-[#065F46] text-white'
                    : 'text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                👨‍🏫 فضاء الأستاذ
              </button>
              <button
                type="button"
                onClick={() => switchSpace('student')}
                className={`min-h-[32px] px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeSpace === 'student' && activeSection !== 'admin'
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                🎓 فضاء التلميذ
              </button>
            </div>
          </div>

          {activeSpace === 'teacher' && (
            <nav className="hidden lg:flex items-center gap-3.5 text-xs xl:text-sm font-medium text-[#52605B]">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    activeSection === item.id
                      ? 'border-[#065F46] text-[#065F46] font-semibold'
                      : 'border-transparent hover:text-[#1A2421]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveSection(activeSection === 'reading' ? 'grades' : 'reading')
              }
              className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-black rounded-xl border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'reading'
                  ? 'bg-[#047857] text-white border-[#047857] shadow-sm'
                  : 'bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border-[#A7F3D0]'
              }`}
              title="ركن المطالعة والثقافة العامة"
            >
              <span aria-hidden="true">📚</span>
              <span className="hidden sm:inline">مكتبة المطالعة</span>
            </button>

            <PWAInstallButton variant="subtle" />

            {isVerifiedOwnerDevice && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenOwnerPanelClick}
                  className="min-h-[38px] px-2.5 sm:px-3.5 py-1.5 bg-gradient-to-r from-[#F59E0B] via-[#D97706] to-[#B45309] hover:from-[#D97706] hover:to-[#92400E] text-white text-xs font-bold rounded-xl shadow-sm border border-[#FCD34D]/60 transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Crown className="w-4 h-4 text-[#FEF3C7] shrink-0" />
                  <span>إدارة الأكواد</span>
                </button>
                {isAdmin && (adminUser || ownerSessionToken) && (
                  <button
                    type="button"
                    onClick={handleAdminSignOut}
                    title="إغلاق جلسة المالك"
                    aria-label="إغلاق جلسة المالك"
                    className="min-h-[38px] min-w-[38px] px-2 text-[#52605B] hover:text-[#1A2421] hover:bg-[#FAF8F5] rounded-xl inline-flex items-center justify-center shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {(!isAdmin || !isVerifiedOwnerDevice) && (
              <button
                type="button"
                onClick={() => openActivationModalForGrade(selectedGrade.id, activeSpace)}
                className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  hasActiveSpaceProLicense
                    ? 'bg-[#065F46] hover:bg-[#047857]'
                    : activeSpace === 'student'
                    ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                    : 'bg-[#065F46] hover:bg-[#047857]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>+ تفعيل سنة أخرى</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        className={`relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 space-y-4 ${
          hideStudentTopChrome ? 'py-3 sm:py-4' : 'py-5 sm:py-7 space-y-5'
        }`}
      >
        {errorBanner && (
          <div
            role="alert"
            className="no-print p-4 rounded-2xl bg-[#FEF2F2] border border-[#DC2626]/30 text-sm text-[#991B1B] flex items-center justify-between gap-3"
          >
            <span className="break-words select-text min-w-0 flex-1">{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner('')}
              className="text-xs font-semibold underline shrink-0"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* Prominent Main Interface Space Switcher Banner (hidden during student step drill-down) */}
        {!hideStudentTopChrome && (
        <div className="no-print grid grid-cols-2 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => switchSpace('teacher')}
            className={`min-h-[52px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 text-center ${
              activeSpace === 'teacher' && activeSection !== 'admin'
                ? 'bg-[#065F46] text-white border-[#065F46] shadow-sm'
                : 'bg-white text-[#52605B] border-[#E5DFD3] hover:text-[#1A2421] hover:border-[#065F46]/40'
            }`}
          >
            <span>👨‍🏫 فضاء الأستاذ</span>
            <span className="hidden md:inline text-[11px] font-normal opacity-85">
              (المذكرات، الاختبارات، الكراس اليومي)
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchSpace('student')}
            className={`min-h-[52px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 text-center ${
              activeSpace === 'student' && activeSection !== 'admin'
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                : 'bg-white text-[#52605B] border-[#E5DFD3] hover:text-[#1A2421] hover:border-[#1D4ED8]/40'
            }`}
          >
            <span>🎓 فضاء التلميذ</span>
            <span className="hidden md:inline text-[11px] font-normal opacity-85">
              (ملخصات الحفظ، تمارين بالحل، اشرح لي بصورة)
            </span>
          </button>
        </div>
        )}

        {/* Compact Status Strip (adapts to activeSpace, hidden during student step drill-down) */}
        {activeSection !== 'admin' && !hideStudentTopChrome && (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            {activeSpace === 'student' ? (
              <div className="flex flex-wrap items-center gap-2 text-[#52605B]">
                <span className="font-semibold text-[#1A2421]">
                  {teacherState.studentName
                    ? `التلميذ(ة): ${teacherState.studentName}`
                    : 'مرحباً بك في فضاء التلميذ والمراجعة المنزلية'}
                </span>
                <span aria-hidden="true">·</span>
                {isAdmin ? (
                  <span className="font-semibold text-[#1D4ED8]">
                    وضع الإدارة — جميع المستويات الـ 9 مفتوحة (🔓)
                  </span>
                ) : unlockedStudentGrades.length > 0 ? (
                  <span className="font-semibold text-[#1D4ED8]">
                    المستويات المفعلة للتلميذ ({unlockedStudentGrades.length}/9):{' '}
                    {unlockedStudentGrades
                      .map((id) => getGradeById(id)?.shortLabel || id)
                      .join('، ')}
                  </span>
                ) : (
                  <span className="font-semibold text-[#B45309]">
                    جميع المستويات الـ 9 مقفلة افتراضياً 🔒 — أدخل كود التفعيل لفتح السنة المطلوبة
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[#52605B]">
                <span className="font-semibold text-[#1A2421]">
                  {teacherState.displayName
                    ? `الأستاذ(ة): ${teacherState.displayName}`
                    : 'مرحباً بك في فضاء الأستاذ'}
                  {teacherState.schoolName ? ` · ${teacherState.schoolName}` : ''}
                </span>
                <span aria-hidden="true">·</span>
                {isAdmin ? (
                  <span className="font-semibold text-[#065F46]">
                    وضع الإدارة — جميع المستويات الـ 9 مفتوحة (🔓)
                  </span>
                ) : unlockedGrades.length > 0 ? (
                  <span className="font-semibold text-[#065F46]">
                    المستويات المفعلة ({unlockedGrades.length}/9):{' '}
                    {unlockedGrades
                      .map((id) => getGradeById(id)?.shortLabel || id)
                      .join('، ')}
                  </span>
                ) : (
                  <span className="font-semibold text-[#B45309]">
                    جميع المستويات الـ 9 مقفلة افتراضياً 🔒 — اختر المستوى وأدخل كود التفعيل
                  </span>
                )}
              </div>
            )}

            {!isAdmin && (
              <button
                type="button"
                onClick={() => openActivationModalForGrade(selectedGrade.id, activeSpace)}
                className={`min-h-[36px] px-3 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer ${
                  activeSpace === 'student' ? 'text-[#1D4ED8]' : 'text-[#065F46]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>+ تفعيل سنة أخرى</span>
              </button>
            )}
          </div>
        )}

        {/* Immediate Post-Trial Lock Notice */}
        {activeSpace === 'teacher' &&
          justConsumedTrial &&
          !isAdmin &&
          unlockedGrades.length === 0 && (
            <div className="no-print p-4 rounded-2xl bg-[#FEF3C7]/60 border border-[#F59E0B]/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#78350F]">
                <Lock className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <span>
                  تم توليد وثيقتك المجانية باسمك واستهلاك التجربة الواحدة لفضاء الأستاذ. يمكنك معاينتها وتحميلها بصيغة PDF الآن أو تفعيل سنتك بكود التفعيل.
                </span>
              </div>
              <button
                type="button"
                onClick={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
                className="min-h-[38px] px-3.5 py-1.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>إدخال كود التفعيل الآن</span>
              </button>
            </div>
          )}

        {activeSpace === 'student' &&
          justConsumedStudentTrial &&
          !isAdmin &&
          unlockedStudentGrades.length === 0 && (
            <div className="no-print p-4 rounded-2xl bg-[#EFF6FF] border border-[#1D4ED8]/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#1E3A8A]">
                <Lock className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                <span>
                  تم توليد وثيقة المراجعة المجانية في فضاء التلميذ! يمكنك طباعتها PDF الآن أو إدخال كود التلميذ لفتح السنة طوال العام.
                </span>
              </div>
              <button
                type="button"
                onClick={() => openActivationModalForGrade(selectedGrade.id, 'student')}
                className="min-h-[38px] px-3.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>إدخال كود التلميذ الآن</span>
              </button>
            </div>
          )}

        {/* Student Space Workspace */}
        {activeSpace === 'student' && activeSection !== 'admin' && activeSection !== 'reading' && (
          <StudentSpaceView
            selectedGrade={selectedGrade}
            onSelectGrade={selectActiveGrade}
            studentName={teacherState.studentName || ''}
            onChangeStudentName={(name) =>
              setTeacherState((prev) => ({
                ...prev,
                studentName: name,
              }))
            }
            isGradeUnlocked={isStudentGradeUnlocked(selectedGrade.id)}
            trialAvailable={studentTrialAvailable}
            isAdmin={isAdmin}
            onUnlockGrade={() => openActivationModalForGrade(selectedGrade.id, 'student')}
            onGenerateSummary={handleGenerateStudentSummary}
            onGeneratePractice={handleGenerateStudentPractice}
            onGenerateTutor={handleGenerateStudentTutor}
            onGenerateStudyPlan={handleGenerateStudentStudyPlan}
            isSubmitting={isGenerating}
            latestSummary={latestStudentSummary}
            latestPractice={latestStudentPractice}
            latestTutor={latestStudentTutor}
            latestStudyPlan={latestStudentStudyPlan}
            savedSummaries={studentSummaries}
            savedPractices={studentPractices}
            savedTutors={studentTutors}
            savedStudyPlans={studentStudyPlans}
            onSelectSummary={(item) => {
              const matched = getGradeById(item.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestStudentSummary(item);
            }}
            onSelectPractice={(item) => {
              const matched = getGradeById(item.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestStudentPractice(item);
            }}
            onSelectTutor={(item) => {
              const matched = getGradeById(item.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestStudentTutor(item);
            }}
            onSelectStudyPlan={(item) => {
              const matched = getGradeById(item.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestStudentStudyPlan(item);
            }}
            onDeleteSummary={(id) => {
              setStudentSummaries((prev) => prev.filter((x) => x.id !== id));
              if (latestStudentSummary?.id === id) setLatestStudentSummary(null);
            }}
            onDeletePractice={(id) => {
              setStudentPractices((prev) => prev.filter((x) => x.id !== id));
              if (latestStudentPractice?.id === id) setLatestStudentPractice(null);
            }}
            onDeleteTutor={(id) => {
              setStudentTutors((prev) => prev.filter((x) => x.id !== id));
              if (latestStudentTutor?.id === id) setLatestStudentTutor(null);
            }}
            onDeleteStudyPlan={(id) => {
              setStudentStudyPlans((prev) => prev.filter((x) => x.id !== id));
              if (latestStudentStudyPlan?.id === id) setLatestStudentStudyPlan(null);
            }}
            studentPoints={teacherState.studentPoints ?? 0}
            onAddPoints={handleAddStudentPoints}
            studentStars={teacherState.studentStars ?? 0}
            onAddStars={handleAddStudentStars}
            studentCompletedQuizzes={teacherState.studentCompletedQuizzes ?? []}
            onMarkQuizCompleted={handleMarkQuizCompleted}
            studentUnlockedBadges={teacherState.studentUnlockedBadges ?? []}
            unlockedGradeIds={unlockedStudentGrades}
            onGenerateQuestChallenge={handleGenerateStudentQuestChallenge}
            onGenerateQuestFlashcards={handleGenerateStudentQuestFlashcards}
            onGenerateLessonInteractive={handleGenerateStudentLessonInteractive}
            onGenerateWorkedExample={handleGenerateStudentWorkedExample}
            onGenerateSimpleExplanation={handleFetchSimpleLessonExplanation}
            onFetchReadingStory={handleFetchStudentReadingStory}
            onDrillDownChange={setIsStudentDrillDown}
          />
        )}

        {/* Grade Workspace Tools Quick Switcher (Teacher Space) */}
        {activeSpace === 'teacher' && isInGradeTools && (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSection('memo')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'memo'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>المذكرة البيداغوجية</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('lesson_guide')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'lesson_guide'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <BookOpenText className="w-4 h-4" />
                <span>شرح الدرس الكامل والتلخيص</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('exam')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'exam'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>مولّد الاختبارات والفروض والتقويمات</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('daily_log')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'daily_log'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>الكراس اليومي</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('remedial_poster')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'remedial_poster'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <HeartHandshake className="w-4 h-4" />
                <span>المعالجة والمعلقات A4</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('inspector')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSection === 'inspector'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>طوارئ المفتش</span>
              </button>
            </div>

            <span className="text-xs font-semibold text-[#065F46] px-2">
              {selectedGrade.label}
            </span>
          </div>
        )}

        {/* Section 0: Personalization Card + 13 Grades Hub */}
        {activeSpace === 'teacher' && activeSection === 'grades' && (
          <div className="space-y-6">
            <form
              onSubmit={handleSaveTeacherProfile}
              className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 space-y-3.5"
            >
              <div>
                <h2 className="font-serif text-lg font-bold text-[#065F46] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>بيانات الأستاذ والمؤسسة التربوية</span>
                </h2>
                <p className="text-xs text-[#52605B]">
                  اكتب اسمك ولقبك واسم مؤسستك ليُحفظا في جهازك ويظهرا تلقائياً في رأس كل مذكرة واختبار وملف PDF دون الحاجة لتسجيل الدخول.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1">
                    الاسم واللقب الكامل للأستاذ(ة)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={profileNameInput}
                    onChange={(e) => setProfileNameInput(e.target.value)}
                    placeholder="مثال: الأستاذ محمد بن علي"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-[#52605B]" />
                    <span>اسم المؤسسة التربوية</span>
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={profileSchoolInput}
                    onChange={(e) => setProfileSchoolInput(e.target.value)}
                    placeholder="مثال: مدرسة الشهيد... / متوسطة..."
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>حفظ في الجهاز</span>
                  </button>
                </div>
              </div>

              {profileSavedMsg && (
                <p className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#065F46]/25 rounded-xl px-3 py-2">
                  {profileSavedMsg}
                </p>
              )}
            </form>

            <GradesHub
              unlockedGrades={unlockedGrades}
              trialAvailable={trialAvailable}
              isAdmin={isAdmin}
              selectedGradeId={selectedGrade.id}
              onSelectGrade={(grade) => {
                selectActiveGrade(grade);
                setActiveSection('memo');
              }}
              onUnlockGrade={(grade) => {
                setSelectedGrade(grade);
                openActivationModalForGrade(grade.id);
              }}
              onOpenReadingLibrary={() => setActiveSection('reading')}
            />
          </div>
        )}

        {/* Section 1: Pedagogical Memo Generator */}
        {activeSpace === 'teacher' && activeSection === 'memo' && (
          <div className="space-y-6">
            {subject === 'اللغة العربية' && (
              <ListeningComprehensionPanel
                selectedGrade={selectedGrade}
                isGenerating={isGenerating}
                onGenerateOfficialMemo={handleListeningGenerateOfficialMemo}
                onGenerateAssessment={handleListeningGenerateAssessment}
                onGenerateRemedialPlan={handleListeningGenerateRemedial}
                onGenerateWallPoster={handleListeningGenerateWallPoster}
              />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleGenerateMemo}
              className="no-print lg:col-span-5 bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="pb-3 border-b border-[#E5DFD3] space-y-1">
                <h1 className="font-serif text-xl font-bold text-[#065F46]">
                  {isPrepSelected
                    ? 'مولد مذكرات القسم التحضيري'
                    : 'مولد المذكرات البيداغوجية (الجيل الثاني)'}
                </h1>
                <p className="text-xs text-[#52605B]">
                  {isPrepSelected
                    ? 'الأنشطة السبعة المعتمدة في المنهاج الجزائري للتحضيري مع بطاقة الهوية وسير النشاط.'
                    : 'أدخل معطيات الحصة لتوليد بطاقة هوية وجدول سير الحصة بـ 4 أعمدة.'}
                </p>
              </div>

              {/* Active Grade Selector & Lock Indicator */}
              <div
                className={`p-3 rounded-xl border space-y-2.5 ${
                  isGradeUnlocked(selectedGrade.id)
                    ? 'bg-[#ECFDF5] border-[#065F46]/30'
                    : trialAvailable
                    ? 'bg-[#FAF8F5] border-[#D6CFC0]'
                    : 'bg-[#FEF3C7]/50 border-[#F59E0B]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isGradeUnlocked(selectedGrade.id) ? (
                      <Unlock className="w-4 h-4 text-[#065F46] shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className="block text-[11px] text-[#52605B]">
                        المستوى الدراسي المختار
                      </span>
                      <span className="text-sm font-bold text-[#1A2421] truncate block">
                        {selectedGrade.label}{' '}
                        {isGradeUnlocked(selectedGrade.id)
                          ? '— مفتوحة'
                          : trialAvailable
                          ? '— تجربة مجانية متاحة'
                          : '— مقفل - يتطلب كود خاص بهذا المستوى'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('grades')}
                    className="min-h-[36px] px-3 py-1 bg-white hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-lg inline-flex items-center gap-1 shrink-0"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>تغيير المستوى</span>
                  </button>
                </div>

                <div>
                  <select
                    aria-label="تبديل السنة الدراسية"
                    value={selectedGrade.id}
                    onChange={(e) => {
                      const nextGrade = getGradeById(e.target.value);
                      if (nextGrade) {
                        selectActiveGrade(nextGrade);
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold text-[#1A2421] focus:outline-none focus:border-[#065F46]"
                  >
                    {SCHOOL_GRADES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label} {isGradeUnlocked(g.id) ? '🔓 مفعّل' : trialAvailable ? '✨ تجربة' : '🔒 مقفل - يتطلب كود خاص بهذا المستوى'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  {isPrepSelected
                    ? 'النشاط المعتمد (منهاج التحضيري الجزائري)'
                    : 'المادة الدراسية'}
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                >
                  {currentSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  {isPrepSelected
                    ? 'عنوان النشاط / الحصة'
                    : 'عنوان الدرس / الحصة التعلمية'}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isPrepSelected
                      ? 'مثال: حرف الألف، الأعداد من 1 إلى 5، أركان الإسلام...'
                      : 'مثال: البدل وأنواعه، أو الدالة الخطية...'
                  }
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                />
              </div>

              {/* Camera / Gallery Image Upload + Paste Box + Google Search for 100% Exact Textbook Match */}
              <div className="space-y-2">
                <input
                  ref={lessonImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLessonImageSelect}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => lessonImageInputRef.current?.click()}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#ECFDF5]/60 hover:bg-[#ECFDF5] border border-dashed border-[#065F46]/45 rounded-xl text-xs sm:text-sm font-semibold text-[#065F46] cursor-pointer transition-colors flex items-center justify-center gap-2 text-center"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>📷 التقط صورة من الكتاب أو أرفق لقطة شاشة</span>
                </button>

                {lessonImageDataUrl && (
                  <div className="flex items-center justify-between gap-3 p-2.5 bg-[#FAF8F5] border border-[#065F46]/30 rounded-xl">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={lessonImageDataUrl}
                        alt="معاينة صفحة الدرس المرفقة"
                        className="w-12 h-12 rounded-lg object-cover border border-[#D6CFC0] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#065F46] truncate">
                          {lessonImageName || 'صورة صفحة الكتاب / دليل المعلم'}
                        </p>
                        <p className="text-[11px] text-[#52605B]">
                          سيتم استخراج النص الحرفي بدقة 100% وبناء المذكرة والأسئلة حوله
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearLessonImage}
                      aria-label="حذف الصورة المرفقة"
                      className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#991B1B]/25 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#1A2421]">
                    📋 الصق النص الحرفي هنا (اختياري)
                  </label>
                  <button
                    type="button"
                    onClick={handleSearchLessonSource}
                    disabled={isSearchingSource || isGenerating}
                    className="min-h-[34px] px-2.5 py-1 bg-[#FAF8F5] hover:bg-[#ECFDF5] disabled:opacity-60 border border-[#065F46]/35 rounded-lg text-[11px] sm:text-xs font-semibold text-[#065F46] transition-colors inline-flex items-center gap-1.5 shrink-0"
                  >
                    {isSearchingSource ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>جاري البحث...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-3.5 h-3.5" />
                        <span>🔍 ابحث عن النص في جوجل</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#52605B] leading-relaxed">
                  في نصوص القراءة وفهم المنطوق والمحفوظات، التقط صورة الصفحة أو الصق النص الحرفي لتفريغ الأسئلة والأحداث حوله بدقة 100% دون تأليف.
                </p>
                <textarea
                  rows={3}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="الصق هنا النص الحرفي من الكتاب المدرسي أو دليل المعلم (اختياري)..."
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                />

                {sourceSearchInfo && (
                  <div
                    className={`rounded-xl p-2.5 text-xs space-y-1.5 border ${
                      sourceSearchInfo.found
                        ? 'bg-[#ECFDF5] border-[#065F46]/30 text-[#065F46]'
                        : 'bg-[#FEF3C7]/60 border-[#D97706]/35 text-[#92400E]'
                    }`}
                  >
                    <p className="font-medium leading-relaxed">{sourceSearchInfo.message}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={sourceSearchInfo.googleSearchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-[#FAF8F5] border border-current/25 rounded-lg font-semibold text-[11px] transition-colors"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>فتح البحث في جوجل للمواقع الجزائرية</span>
                      </a>
                      {sourceSearchInfo.urls.map((src, idx) => {
                        let safeHref = '';
                        try {
                          const parsed = new URL(src.uri);
                          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                            safeHref = parsed.toString();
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
                            className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#FAF8F5] border border-[#065F46]/25 rounded-lg text-[11px] text-[#065F46] max-w-[200px]"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{src.title || safeHref}</span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    الميدان (اختياري)
                  </label>
                  <input
                    type="text"
                    list="algerian-domain-options"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder={
                      isPrepSelected
                        ? 'مثال: التخطيط والكتابة'
                        : 'مثال: فهم المنطوق / فهم المكتوب (القراءة)'
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                  <datalist id="algerian-domain-options">
                    <option value="فهم المنطوق" />
                    <option value="فهم المكتوب / القراءة" />
                    <option value="الظواهر اللغوية" />
                    <option value="التعبير الشفوي" />
                    <option value="الإنتاج الكتابي" />
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    المقطع / الوحدة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={learningUnit}
                    onChange={(e) => setLearningUnit(e.target.value)}
                    placeholder="مثال: المقطع 02 - الحياة المدرسية"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    رقم الحصة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={sessionNumber}
                    onChange={(e) => setSessionNumber(e.target.value)}
                    placeholder="مثال: الحصة 01 (تلقائي)"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    الأسبوع (اختياري)
                  </label>
                  <input
                    type="text"
                    value={weekNumber}
                    onChange={(e) => setWeekNumber(e.target.value)}
                    placeholder="مثال: الأسبوع 04 (تلقائي)"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>
              </div>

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
                    <option value="30 دقيقة">30 دقيقة</option>
                    <option value="45 دقيقة">45 دقيقة</option>
                    <option value="60 دقيقة">60 دقيقة</option>
                    <option value="90 دقيقة">90 دقيقة</option>
                    <option value="120 دقيقة">ساعتان (120 د)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    المنهاج المعتمد
                  </label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  >
                    <option value="الجزائر">الجزائر (الجيل الثاني)</option>
                    <option value="المغرب العربي">المغرب العربي</option>
                    <option value="العالم العربي">المناهج العربية العامة</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    اسم الأستاذ(ة)
                  </label>
                  <input
                    type="text"
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    placeholder="الأستاذ(ة)..."
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                    المؤسسة التربوية
                  </label>
                  <input
                    type="text"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="مدرسة / متوسطة / ثانوية..."
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  توجيهات إضافية أو أمثلة مطلوبة (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isPrepSelected
                      ? 'مثال: إدراج لعبة تربوية أو نشيد مناسب للأطفال...'
                      : 'مثال: التركيز على العمل بالأفواج أو إدراج وضعية إدماجية...'
                  }
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                />
              </div>

              {!canUseGrade(selectedGrade.id) ? (
                <button
                  type="button"
                  onClick={() => openActivationModalForGrade(selectedGrade.id)}
                  className="w-full min-h-[48px] px-5 py-3 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>مقفل - يتطلب كود خاص بهذا المستوى ({selectedGrade.shortLabel})</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="w-full min-h-[48px] px-5 py-3 bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري بناء المذكرة البيداغوجية...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>توليد المذكرة البيداغوجية</span>
                    </>
                  )}
                </button>
              )}
            </form>

            <div className="lg:col-span-7 print:col-span-12">
              {currentMemo ? (
                <MemoPreview
                  memo={currentMemo}
                  defaultTeacherName={teacherName || teacherState.displayName}
                  defaultSchoolName={schoolName || teacherState.schoolName}
                  onGenerateInspector={handleTriggerInspectorFromMemo}
                  isGeneratingExtra={isGenerating}
                />
              ) : isGenerating ? (
                <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#065F46]/25 text-[#065F46] flex items-center justify-center mx-auto">
                    <Loader2 className="w-7 h-7 animate-spin" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="font-serif text-xl font-bold text-[#065F46]">
                      جاري بناء المذكرة البيداغوجية لـ {selectedGrade.label}...
                    </h2>
                    <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                      يتم الآن إعداد بطاقة الهوية البيداغوجية وجدول سير الحصة لمادة {subject}. يرجى الانتظار بضع ثوانٍ.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 sm:p-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#FAF8F5] border border-[#E5DFD3] text-[#065F46] flex items-center justify-center mx-auto">
                    <FileText className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="font-serif text-xl font-bold text-[#1A2421]">
                      معاينة المذكرة البيداغوجية ({selectedGrade.shortLabel})
                    </h2>
                    <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                      املأ معطيات الدرس في النموذج واضغط «توليد المذكرة البيداغوجية» لتظهر لك بطاقة الهوية البيداغوجية وجدول سير الحصة من 4 أعمدة مع زر التحميل بصيغة PDF.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        )}

        {/* Section 2: Lesson Explanation & Chalkboard Summary */}
        {activeSpace === 'teacher' && activeSection === 'lesson_guide' && (
          <LessonExplainView
            selectedGrade={selectedGrade}
            teacherName={teacherName || teacherState.displayName}
            schoolName={schoolName || teacherState.schoolName}
            isGradeUnlocked={isGradeUnlocked(selectedGrade.id)}
            trialAvailable={trialAvailable}
            onChangeGrade={() => setActiveSection('grades')}
            onSelectGrade={selectActiveGrade}
            onBuyGrade={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
            onGenerate={handleGenerateLessonGuideStandalone}
            isSubmitting={isGenerating}
            latestGuide={latestLessonGuide}
            savedGuides={lessonGuides}
            onSelectSavedGuide={(guide) => {
              const matched = getGradeById(guide.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestLessonGuide(guide);
            }}
            onDeleteSavedGuide={handleDeleteLessonGuide}
          />
        )}

        {/* Section 3: Daily Log Generator */}
        {activeSpace === 'teacher' && activeSection === 'daily_log' && (
          <DailyLogView
            selectedGrade={selectedGrade}
            teacherName={teacherName || teacherState.displayName}
            schoolName={schoolName || teacherState.schoolName}
            isGradeUnlocked={isGradeUnlocked(selectedGrade.id)}
            trialAvailable={trialAvailable}
            onChangeGrade={() => setActiveSection('grades')}
            onSelectGrade={selectActiveGrade}
            onBuyGrade={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
            onGenerate={handleGenerateDailyLogStandalone}
            isSubmitting={isGenerating}
            latestLog={latestDailyLog}
          />
        )}

        {/* Section 3: Exam & Assessment Generator */}
        {activeSpace === 'teacher' && activeSection === 'exam' && (
          <ExamGeneratorView
            selectedGrade={selectedGrade}
            teacherName={teacherName || teacherState.displayName}
            schoolName={schoolName || teacherState.schoolName}
            isGradeUnlocked={isGradeUnlocked(selectedGrade.id)}
            trialAvailable={trialAvailable}
            onChangeGrade={() => setActiveSection('grades')}
            onSelectGrade={selectActiveGrade}
            onBuyGrade={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
            onGenerate={handleGenerateExamStandalone}
            isSubmitting={isGenerating}
            latestExam={latestExam}
            savedExams={exams}
            prefillRequest={examPrefill}
            onSelectSavedExam={(ex) => {
              const matched = getGradeById(ex.gradeId);
              if (matched) selectActiveGrade(matched);
              setLatestExam(ex);
            }}
            onDeleteSavedExam={handleDeleteExam}
            onOpenRemedialPlan={(ctx) => {
              const matched = getGradeById(ctx.gradeId);
              if (matched) selectActiveGrade(matched);
              setRemedialPosterPrefill({
                requestId: `rem_${Date.now()}`,
                gradeId: ctx.gradeId,
                subject: ctx.subject,
                title: ctx.title,
                content: ctx.content,
              });
              setRemedialPosterMode('remedial');
              setActiveSection('remedial_poster');
            }}
            onOpenWallPoster={(ctx) => {
              const matched = getGradeById(ctx.gradeId);
              if (matched) selectActiveGrade(matched);
              setRemedialPosterPrefill({
                requestId: `poster_${Date.now()}`,
                gradeId: ctx.gradeId,
                subject: ctx.subject,
                title: ctx.title,
                content: ctx.content,
              });
              setRemedialPosterMode('poster');
              setActiveSection('remedial_poster');
            }}
          />
        )}

        {/* Section 3b: Remedial Pedagogy Plan & Classroom Wall Poster A4 Studio */}
        {activeSpace === 'teacher' && activeSection === 'remedial_poster' && (
          <TeacherRemedialAndPosterView
            selectedGrade={selectedGrade}
            teacherName={teacherName || teacherState.displayName}
            schoolName={schoolName || teacherState.schoolName}
            isGradeUnlocked={isGradeUnlocked(selectedGrade.id)}
            trialAvailable={trialAvailable}
            onChangeGrade={() => setActiveSection('grades')}
            onSelectGrade={selectActiveGrade}
            onBuyGrade={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
            isSubmitting={isGenerating}
            activeStudioMode={remedialPosterMode}
            onChangeStudioMode={setRemedialPosterMode}
            latestRemedialPlan={latestRemedialPlan}
            latestWallPoster={latestWallPoster}
            prefillRequest={remedialPosterPrefill}
            onGenerateRemedialPlan={handleGenerateRemedialPlan}
            onGenerateWallPoster={handleGenerateWallPoster}
          />
        )}

        {/* Section 4: Inspector Emergency Mode */}
        {activeSpace === 'teacher' && activeSection === 'inspector' && (
          <InspectorEmergencyView
            selectedGrade={selectedGrade}
            isGradeUnlocked={isGradeUnlocked(selectedGrade.id)}
            trialAvailable={trialAvailable}
            onChangeGrade={() => setActiveSection('grades')}
            onSelectGrade={selectActiveGrade}
            onBuyGrade={() => openActivationModalForGrade(selectedGrade.id, 'teacher')}
            onGenerate={handleGenerateInspectorStandalone}
            isSubmitting={isGenerating}
            latestPack={latestInspectorPack}
          />
        )}

        {/* Section 5: Local Device Archive */}
        {activeSpace === 'teacher' && activeSection === 'archive' && (
          <ArchiveView
            memos={memos}
            onSelectMemo={(m) => {
              const matchedGrade =
                (m.gradeId && getGradeById(m.gradeId)) ||
                SCHOOL_GRADES.find((g) => g.label === m.level);
              if (matchedGrade) {
                setSelectedGrade(matchedGrade);
              }
              setCurrentMemo(m);
              setActiveSection('memo');
            }}
            onDeleteMemo={handleDeleteMemo}
          />
        )}

        {/* Reading & Culture Library ("ركن المطالعة والثقافة العامة 📚🌟") */}
        {activeSection === 'reading' && (
          <ReadingLibraryView
            initialLevel={
              selectedGrade.id === 'prep'
                ? '4AP'
                : String(gradeIdToLevelCode(selectedGrade.id) || '4AP')
            }
            studentName={teacherState.studentName}
            onBack={() => setActiveSection('grades')}
            onAddStudentPoints={handleAddStudentPoints}
            onFetchStory={handleFetchStudentReadingStory}
          />
        )}

        {/* Section 6: Owner / Admin Dashboard (Code Generator & Settings) */}
        {activeSection === 'admin' && isAdmin && (adminUser || ownerSessionToken) && (
          <AdminDashboard
            adminUid={adminUser?.uid || 'owner_pin'}
            ownerAuthToken={ownerSessionToken}
            firebaseAdminUser={adminUser}
            hasAdminFirestoreDoc={hasAdminDoc}
            initialSupabaseRows={supabaseCodes}
            ownerRefreshKey={ownerPanelRefreshKey}
            onSupabaseCodesSynced={setSupabaseCodes}
            users={legacyUsers}
            paymentSettings={paymentSettings}
          />
        )}
      </main>

      {/* Subtle Discreet Footer with Messenger Contact */}
      <footer className="no-print relative z-10 border-t border-[#E5DFD3] bg-white/70 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#52605B]">
          <span>رفيق الأستاذ الذكي — مناهج الجيل الثاني</span>

          <div className="flex items-center gap-3">
            <a
              href="https://m.me"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0084FF] hover:bg-[#0073E6] text-white text-xs font-bold shadow-sm transition-colors inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>اطلب كود التفعيل عبر مسنجر الصفحة</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>

            {isAdmin && (adminUser || ownerSessionToken) && (
              <button
                type="button"
                onClick={() => {
                  setActiveSection('admin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                title="فتح لوحة المالك"
                aria-label="فتح لوحة المالك"
                className="min-h-[36px] min-w-[36px] px-2.5 py-1 rounded-lg text-[#065F46] hover:bg-[#FAF8F5] transition-colors inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="text-[11px]">لوحة المالك</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (Teacher Space) */}
      {activeSpace === 'teacher' && (
        <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#E5DFD3] px-1">
          <div
            className={`grid h-full items-center ${
              navItems.length >= 9
                ? 'grid-cols-9'
                : navItems.length === 8
                ? 'grid-cols-8'
                : 'grid-cols-7'
            }`}
          >
            {navItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active ? 'text-[#065F46] font-semibold' : 'text-[#52605B]'
                  }`}
                >
                  {item.icon}
                  <span className="text-[10px] leading-tight whitespace-nowrap truncate max-w-[54px]">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Instant Activation Code Modal */}
      <SubscriptionModal
        isOpen={activationModalOpen}
        onClose={() => setActivationModalOpen(false)}
        deviceId={teacherState.deviceId}
        codeScope={modalScope}
        teacherName={
          modalScope === 'student'
            ? teacherState.studentName || 'تلميذ(ة)'
            : teacherName || teacherState.displayName
        }
        schoolName={
          modalScope === 'student' ? '' : schoolName || teacherState.schoolName
        }
        unlockedGrades={
          modalScope === 'student' ? unlockedStudentGrades : unlockedGrades
        }
        proLicense={rawTeacherLicense}
        studentProLicense={rawStudentLicense}
        unlockedTeacherLicenses={teacherState.unlockedTeacherLicenses}
        unlockedStudentLicenses={teacherState.unlockedStudentLicenses}
        paymentSettings={paymentSettings}
        initialGradeId={modalGradeId || selectedGrade.id}
        justConsumedTrial={
          modalScope === 'student'
            ? justConsumedStudentTrial && !isAdmin && !hasStudentProLicense && unlockedStudentGrades.length === 0
            : justConsumedTrial && !isAdmin && !hasTeacherProLicense && unlockedGrades.length === 0
        }
        onCodeActivated={handleCodeActivated}
        onProLicenseActivated={handleProLicenseActivated}
        onOwnerUnlocked={handleOwnerPinAuthenticated}
      />

      {/* ?owner=access Device-Bound Owner Master PIN Modal */}
      <OwnerPinModal
        isOpen={ownerPinModalOpen}
        onClose={() => setOwnerPinModalOpen(false)}
        onAuthenticated={handleOwnerPinAuthenticated}
        onGoogleAdminLogin={handleFooterAdminClick}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
