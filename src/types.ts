import type { GradeId } from './constants/grades';

export type UserRole = 'teacher' | 'admin';

export type SubscriptionStatus = 'free' | 'pending' | 'active' | 'expired' | 'rejected';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  schoolName?: string;
  subjectSpecialty?: string;
  role: UserRole;
  trialUsed: boolean;
  memosCount: number;
  subscriptionStatus: SubscriptionStatus;
  unlockedGrades: GradeId[];
  subscriptionExpiresAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SpaceScope = 'teacher' | 'student';

export type LicenseAccountType = 'teacher' | 'student' | 'all';

export type LicenseDuration = '1_month' | '3_months' | '1_year' | 'lifetime';

export type ProLicenseStatus = 'unused' | 'active' | 'revoked';

export interface ActiveProLicense {
  code: string;
  accountType?: LicenseAccountType;
  allowed_level?: GradeId | 'all';
  allowedLevelLabel?: string;
  duration: LicenseDuration;
  durationLabel: string;
  activatedAt: string;
  expiresAt: string | null;
  boundEmail?: string;
  proof?: string;
}

export interface ActivatedSessionRecord {
  activated: boolean;
  device_id: string;
  code: string;
  account_type: LicenseAccountType;
  unlocked_level: GradeId | 'all';
  unlocked_level_label?: string;
  activated_at: string;
  expires_at: string | null;
  updated_at: string;
  unlockedCodes: Partial<Record<GradeId, string>>;
  studentUnlockedCodes: Partial<Record<GradeId, string>>;
  unlockedTeacherLicenses: Partial<Record<GradeId, ActiveProLicense>>;
  unlockedStudentLicenses: Partial<Record<GradeId, ActiveProLicense>>;
  proLicense?: ActiveProLicense | null;
  studentProLicense?: ActiveProLicense | null;
}

export interface ProLicenseCode {
  code: string;
  accountType?: LicenseAccountType;
  allowed_level?: GradeId | 'all';
  allowedLevelLabel?: string;
  duration: LicenseDuration;
  durationLabel: string;
  status: ProLicenseStatus;
  buyerName?: string;
  buyerNote?: string;
  boundDeviceId?: string;
  boundEmail?: string;
  createdAt: string;
  activatedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
}

export interface LocalTeacherState {
  deviceId: string;
  displayName: string;
  schoolName: string;
  trialUsed: boolean;
  unlockedCodes: Partial<Record<GradeId, string>>;
  proLicense?: ActiveProLicense | null;
  unlockedTeacherLicenses?: Partial<Record<GradeId, ActiveProLicense>>;
  studentName?: string;
  studentTrialUsed?: boolean;
  studentUnlockedCodes?: Partial<Record<GradeId, string>>;
  studentProLicense?: ActiveProLicense | null;
  unlockedStudentLicenses?: Partial<Record<GradeId, ActiveProLicense>>;
  studentPoints?: number;
  studentStars?: number;
  studentCompletedQuizzes?: string[];
  studentUnlockedBadges?: string[];
}

export interface ActivationCode {
  code: string;
  gradeId: GradeId;
  gradeLabel: string;
  codeScope?: SpaceScope;
  status: 'available' | 'used';
  createdBy: string;
  createdAt?: unknown;
  usedAt?: unknown;
  usedByName?: string;
  usedBySchool?: string;
  usedByDeviceId?: string;
}

export interface PedagogicalIdentityCard {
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
  date: string;
  teacherName: string;
  schoolName: string;
}

export interface LessonFlowRow {
  stage?: string;
  stepTitle?: string;
  phase: string;
  teacherActivity: string;
  learnerActivity: string;
  assessmentIndicator?: string;
  svgDiagram?: string;
  svgCaption?: string;
  duration: string;
}

export interface InspectorEmergencyPack {
  quickObjectives: string[];
  boardSummary: string;
  predictedQuestions: {
    question: string;
    modelAnswer: string;
  }[];
  differentiationTips: string[];
}

export type MemoType = 'memo' | 'daily_log' | 'inspector_pack';

export interface PedagogicalMemo {
  id: string;
  userId: string;
  type: MemoType;
  gradeId?: GradeId;
  subject: string;
  level: string;
  title: string;
  duration: string;
  identityCard: PedagogicalIdentityCard;
  literalSourceText?: string;
  isSuggestedText?: boolean;
  isExactTextMissing?: boolean;
  workerFetchFailed?: boolean;
  sourceUrls?: {
    title: string;
    uri: string;
  }[];
  lessonFlow: LessonFlowRow[];
  blackboardPlan?: {
    rightSide: string;
    centerSide: string;
    leftSide: string;
  };
  dailyLogSummary?: string;
  inspectorPack?: InspectorEmergencyPack;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssessmentType =
  | 'تقويم تشخيصي'
  | 'تقويم مرحلي'
  | 'فرض محروس'
  | 'اختبار الفصل الأول'
  | 'اختبار الفصل الثاني'
  | 'اختبار الفصل الثالث';

export interface ExamAnswerSpace {
  questionIndex: number;
  kind: 'lines' | 'box' | 'table';
  lineCount?: number;
  boxHeight?: 'sm' | 'md' | 'lg';
  tableHeaders?: string[];
  tableRows?: number;
}

export interface ExamExercise {
  title: string;
  points: number;
  instructions: string;
  questions: string[];
  answerSpaces?: ExamAnswerSpace[];
  svgDiagram?: string;
  svgCaption?: string;
}

export interface ExamReadingPassage {
  title: string;
  body: string;
  attribution?: string;
}

export interface ExamSituationIntegration {
  title: string;
  points: number;
  context: string;
  support?: string;
  task: string;
  criteria?: string[];
  answerLines?: number;
  svgDiagram?: string;
  svgCaption?: string;
}

export interface ExamCorrectionStep {
  answer: string;
  pointsBreakdown: string;
}

export interface ExamCorrectionExercise {
  exerciseTitle: string;
  totalPoints: number;
  steps: ExamCorrectionStep[];
}

export interface ExamGradingCriterion {
  criterion: string;
  points: string;
}

export interface ExamPrefillRequest {
  gradeId?: GradeId;
  subject?: string;
  assessmentType?: AssessmentType;
  term?: string;
  lessonsCovered?: string;
  officialLessonsContext?: string;
  requestId: number;
}

export interface GeneratedExam {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  assessmentType: AssessmentType;
  term?: string;
  academicYear: string;
  duration: string;
  totalPoints: number;
  lessonsCovered: string;
  teacherName: string;
  schoolName: string;
  readingText?: string;
  text?: string;
  readingPassage?: ExamReadingPassage;
  exercises: ExamExercise[];
  situationIntegration: ExamSituationIntegration;
  correction: {
    exercises: ExamCorrectionExercise[];
    situationCorrection: {
      modelAnswer: string;
      gradingGrid: ExamGradingCriterion[];
    };
  };
  sourceUrls?: {
    title: string;
    uri: string;
  }[];
  createdAt: string;
}

export type LessonGuideMode = 'detailed_explain' | 'board_summary';

export interface LessonConceptItem {
  title: string;
  explanation: string;
  example: string;
}

export interface LessonTeachingStep {
  stepTitle: string;
  howToPresent: string;
}

export interface LessonStudentQuestion {
  question: string;
  answer: string;
}

export interface LessonSummaryTable {
  tableTitle: string;
  headers: string[];
  rows: string[][];
}

export interface GeneratedLessonGuide {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  mode: LessonGuideMode;
  teacherName: string;
  schoolName: string;
  // Detailed explanation fields (for new teacher)
  overview?: string;
  concepts?: LessonConceptItem[];
  teachingSteps?: LessonTeachingStep[];
  studentQuestions?: LessonStudentQuestion[];
  // Chalkboard & notebook summary fields
  titleHeader?: string;
  keyPoints?: string[];
  summaryTables?: LessonSummaryTable[];
  conclusionRule?: string;
  createdAt: string;
}

export type GameQuestionType = 'mcq' | 'true_false' | 'fill_blank';

export interface InteractiveGameQuestion {
  id: string;
  type: GameQuestionType;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  hint?: string;
}

export interface StudentPracticeExerciseItem {
  title: string;
  instructions: string;
  questions: string[];
  modelSolution: {
    step: string;
    explanationWhy: string;
  }[];
}

export interface StudentSummaryResult {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  term?: string;
  studentName?: string;
  learningGoals: string[];
  verbatimSourceText?: string;
  isSuggestedText?: boolean;
  workerFetchFailed?: boolean;
  sourceUrls?: {
    title: string;
    uri: string;
  }[];
  keyConcepts: {
    term: string;
    explanation: string;
    example?: string;
  }[];
  structuredSummary: {
    sectionTitle: string;
    bullets: string[];
  }[];
  comparisonTable?: {
    tableTitle: string;
    headers: string[];
    rows: string[][];
  };
  rulesToMemorize: string[];
  quickSelfCheck: {
    question: string;
    answer: string;
  }[];
  svgDiagram?: string;
  svgCaption?: string;
  practiceExercises?: StudentPracticeExerciseItem[];
  interactiveQuiz?: InteractiveGameQuestion[];
  createdAt: string;
}

export interface StudentPracticeResult {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  practiceType: string;
  totalPoints: number;
  studentName?: string;
  readingText?: string;
  text?: string;
  readingPassage?: ExamReadingPassage;
  exercises: ExamExercise[];
  situationIntegration: ExamSituationIntegration;
  solutions: {
    exerciseTitle: string;
    stepByStep: string[];
    pointsLabel?: string;
  }[];
  situationSolution: {
    modelAnswer: string;
    tips: string[];
  };
  sourceUrls?: {
    title: string;
    uri: string;
  }[];
  createdAt: string;
}

export interface StudentTutorResult {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  hasImage: boolean;
  studentName?: string;
  extractedProblemText: string;
  simpleIntro: string;
  stepByStepExplanation: {
    stepTitle: string;
    detail: string;
    keyFormulaOrRule?: string;
  }[];
  finalAnswerSummary: string;
  commonMistakesToAvoid: string[];
  svgDiagram?: string;
  svgCaption?: string;
  miniPractice: {
    question: string;
    hint: string;
    answer: string;
  };
  createdAt: string;
}

export type StudyPlanPeriod = 'weekly' | 'monthly' | 'term';

export interface StudyPlanDay {
  dayName: string;
  timeSlot: string;
  subject: string;
  topicGoal: string;
  taskType: string;
  durationMinutes: number;
  tip: string;
}

export interface StudentStudyPlanResult {
  id: string;
  gradeId: GradeId;
  level: string;
  period: StudyPlanPeriod;
  periodLabel: string;
  studentName?: string;
  weeklyGoal: string;
  dailyMotivationQuote: string;
  focusHabitAdvice: string[];
  schedule: StudyPlanDay[];
  examPrepTips: string[];
  createdAt: string;
}

export interface MilestoneBadge {
  id: string;
  thresholdPoints: number;
  title: string;
  symbol: string;
  description: string;
  colorScheme: 'gold' | 'emerald' | 'blue' | 'purple' | 'amber';
}

export type SubscriptionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionRequest {
  id: string;
  userId: string;
  userEmail: string;
  contactEmail?: string;
  userName: string;
  targetGradeId: GradeId;
  targetGradeLabel: string;
  amountDzd: number;
  paymentMethod: 'BaridiMob' | 'DirectDM';
  ripReference?: string;
  receiptDataUrl?: string;
  status: SubscriptionRequestStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentSettings {
  priceDzd: number;
  instructions: string;
  facebookUrl?: string;
  whatsappUrl?: string;
  updatedAt?: unknown;
}

export interface OfficialLessonText {
  id: string;
  level: '1AP' | '2AP' | '3AP' | '4AP' | '5AP' | string;
  subject: string;
  term: string;
  lesson_order: number;
  title: string;
  content: string;
  created_at?: string | null;
}

export type QuestQuestionType = 'mcq' | 'true_false';

export interface QuestQuestion {
  id: string;
  type: QuestQuestionType;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface CompletedQuestLessonRecord {
  lessonId: string;
  level: string;
  subject: string;
  title: string;
  bestAccuracy: number;
  stars: number;
  correctCount: number;
  totalCount: number;
  completedAt: string;
}

export interface StudentQuestProgressState {
  weekKey: string;
  weeklyTarget: number;
  weeklyCompletedIds: string[];
  completedLessons: Record<string, CompletedQuestLessonRecord>;
  totalCorrect: number;
  totalAnswered: number;
  updatedAt: string;
}

export type WeeklyEvaluationTier = 'excellent' | 'average' | 'needs_effort';

export interface WeeklyEvaluationSummary {
  tier: WeeklyEvaluationTier;
  badge: string;
  label: string;
  accuracyPercent: number;
  hasAttempts: boolean;
}

export interface StudentFlashcardItem {
  id: string;
  front: string;
  back: string;
  tip?: string;
}

export interface RemedialPedagogyPlan {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  teacherName: string;
  schoolName: string;
  targetCompetency: string;
  difficultyDiagnosis: Array<{
    cause: string;
    indicator: string;
  }>;
  studentGroups: Array<{
    groupName: string;
    profile: string;
    focusGoal: string;
  }>;
  remedialActivities: Array<{
    stepNumber: number;
    activityTitle: string;
    simplifiedExplanation: string;
    gradedExercise: string;
    teacherSupport: string;
    successIndicator: string;
  }>;
  homeAdvice: string;
  createdAt: string;
}

export interface ClassroomWallPoster {
  id: string;
  gradeId: GradeId;
  level: string;
  subject: string;
  title: string;
  posterTitle: string;
  subtitle: string;
  visualBlocks: Array<{
    icon: string;
    heading: string;
    largeText: string;
    example: string;
  }>;
  goldenRule: string;
  svgDiagram?: string;
  svgCaption?: string;
  createdAt: string;
}

export type InteractiveSvgMode =
  | 'anatomy_hotspots'
  | 'electric_circuit'
  | 'math_fraction_geometry'
  | 'geography_map'
  | 'grammar_structure'
  | 'general_hotspots';

export interface InteractiveSvgHotspot {
  id: string;
  label: string;
  shortTitle: string;
  explanation: string;
  example?: string;
  xPercent: number;
  yPercent: number;
  colorHex?: string;
}

export interface InteractiveLessonVisualData {
  lessonId: string;
  title: string;
  caption: string;
  interactionMode: InteractiveSvgMode;
  svgDiagram: string;
  hotspots: InteractiveSvgHotspot[];
  circuitInfo?: {
    switchLabel: string;
    closedStateText: string;
    openStateText: string;
    bulbXPercent: number;
    bulbYPercent: number;
    switchXPercent: number;
    switchYPercent: number;
  };
  teacherVoiceScript: string;
}

export interface LessonVoiceExplanationData {
  lessonId: string;
  title: string;
  language: 'ar-SA' | 'fr-FR' | 'en-US';
  voiceScript: string;
  keyTakeaway?: string;
}

export interface LessonWorkedExample {
  id: string;
  title: string;
  question: string;
  thoughtProcess: string;
  finalAnswer: string;
  svgIllustration?: string;
  badge?: string;
  isAiGenerated?: boolean;
}

export interface LessonExplanationSectionData {
  lessonId: string;
  goldenRule: string;
  examples: LessonWorkedExample[];
}

export type CanonicalTermName = 'الفصل الأول' | 'الفصل الثاني' | 'الفصل الثالث';

export interface TermExamQuestion {
  id: string;
  lessonId?: string;
  type: 'mcq' | 'true_false' | 'fill';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  stepByStepCorrection: string;
  points: number; // e.g., 2.0 or 2.5
  svgIllustration?: string;
}

export interface TermExamSubmissionResult {
  id: string;
  level: string;
  gradeId: GradeId;
  subject: string;
  term: CanonicalTermName | string;
  score: number; // Out of 10, e.g. 8.5
  totalScore: number; // Always 10
  percentage: number; // e.g. 85
  passed: boolean;
  timeSpentSeconds: number;
  answers: Record<string, string>;
  questionResults: Array<{
    question: TermExamQuestion;
    studentAnswer: string;
    isCorrect: boolean;
    pointsEarned: number;
    correction: string;
  }>;
  submittedAt: string;
}

export interface SubjectRankingSummary {
  subject: string;
  scoreOutOf10: number;
  accuracyPercent: number;
  completedLessonsCount: number;
  totalLessonsCount: number;
  progressPercent: number;
  status: 'strong' | 'good' | 'needs_focus';
  statusLabel: string;
  statusBadge: string;
  advice: string;
}

export interface ParentDashboardStats {
  estimatedGpa: number; // 0.0 to 10.0
  gpaLabel: string;
  gpaBadge: string;
  gpaDescription: string;
  totalLessonsCompleted: number;
  totalLessonsAvailable: number;
  overallProgressPercent: number;
  subjectRankings: SubjectRankingSummary[];
  recommendedSubjectToFocus: string;
  smartParentAdvice: string;
  totalExamsTaken: number;
  latestExamResult: TermExamSubmissionResult | null;
  totalCertificatesCount: number;
}

export type ReadingCategoryKey = 'heritage' | 'science' | 'nature' | 'wisdom';

export interface ReadingVocabItem {
  word: string;
  meaning: string;
  synonyms: string[];
  exampleSentence?: string;
}

export interface ReadingChallengeQuestion {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  xpReward: number;
}

export interface ReadingStoryItem {
  id: string;
  category: ReadingCategoryKey;
  categoryLabel: string;
  level: string;
  title: string;
  readingTimeMinutes: number;
  content: string;
  svgIllustration?: string;
  heroDictionary: ReadingVocabItem[];
  challenge: ReadingChallengeQuestion;
  moralLesson?: string;
  isAiGenerated?: boolean;
  createdAt: string;
}

export interface SimpleDetailedExample {
  title: string;
  question: string;
  detailedSolutionSteps: string[];
  finalAnswer: string;
}

export interface SimplePracticeExercise {
  question: string;
  hint: string;
  modelAnswer: string;
}

export interface SimpleLessonExplanation {
  lessonId: string;
  simpleIdea: string;
  everydayIntro?: string;
  howToUnderstandAndApply: {
    analogy: string;
    steps: string[];
  };
  solvedExample: {
    question: string;
    steps: string[];
    finalAnswer: string;
  };
  detailedExamples?: SimpleDetailedExample[];
  practiceExercise?: SimplePracticeExercise;
  isAiGenerated?: boolean;
}
