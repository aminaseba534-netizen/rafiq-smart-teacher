import type {
  CanonicalTermName,
  OfficialLessonText,
  ParentDashboardStats,
  StudentQuestProgressState,
  SubjectRankingSummary,
  TermExamQuestion,
  TermExamSubmissionResult,
} from '../types';
import type { GradeId } from '../constants/grades';

export type { CanonicalTermName };

const EXAM_RESULTS_STORAGE_KEY = 'rafiq_term_exam_results_v1';

export const OFFICIAL_TERMS: CanonicalTermName[] = [
  'الفصل الأول',
  'الفصل الثاني',
  'الفصل الثالث',
];

export const TERM_METADATA: Record<
  CanonicalTermName,
  {
    season: string;
    icon: string;
    accentBg: string;
    accentBorder: string;
    accentText: string;
    badgeHex: string;
  }
> = {
  'الفصل الأول': {
    season: 'فصل الخريف والانطلاق',
    icon: '🍁',
    accentBg: 'bg-[#EFF6FF]',
    accentBorder: 'border-[#3B82F6]',
    accentText: 'text-[#1D4ED8]',
    badgeHex: '#2563EB',
  },
  'الفصل الثاني': {
    season: 'فصل الشتاء وتعميق المعارف',
    icon: '❄️',
    accentBg: 'bg-[#F0FDF4]',
    accentBorder: 'border-[#22C55E]',
    accentText: 'text-[#15803D]',
    badgeHex: '#16A34A',
  },
  'الفصل الثالث': {
    season: 'فصل الربيع والتفوق النهائي',
    icon: '🌸',
    accentBg: 'bg-[#FFFBEB]',
    accentBorder: 'border-[#F59E0B]',
    accentText: 'text-[#B45309]',
    badgeHex: '#D97706',
  },
};

/**
 * Normalizes any database term string or index into the 3 official Algerian terms:
 * 'الفصل الأول' | 'الفصل الثاني' | 'الفصل الثالث'
 */
export function normalizeToCanonicalTerm(
  rawTerm?: string,
  lessonIndex = 0,
  totalLessons = 1
): CanonicalTermName {
  const s = (rawTerm || '').trim().toLowerCase();
  if (/1|الأول|الاول|أول|اول|term1|premier|premier_trimestre/.test(s)) {
    return 'الفصل الأول';
  }
  if (/2|الثاني|الثانى|ثاني|ثانى|term2|deuxieme|deuxieme_trimestre/.test(s)) {
    return 'الفصل الثاني';
  }
  if (/3|الثالث|ثالث|term3|troisieme|troisieme_trimestre/.test(s)) {
    return 'الفصل الثالث';
  }

  // Fallback partition based on order in subject
  const safeTotal = Math.max(1, totalLessons);
  const ratio = lessonIndex / safeTotal;
  if (ratio < 0.34) return 'الفصل الأول';
  if (ratio < 0.67) return 'الفصل الثاني';
  return 'الفصل الثالث';
}

/**
 * Storage helpers for interactive term exams
 */
export function loadAllTermExamResults(): TermExamSubmissionResult[] {
  try {
    const raw = localStorage.getItem(EXAM_RESULTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TermExamSubmissionResult[]) : [];
  } catch {
    return [];
  }
}

export function saveTermExamResult(result: TermExamSubmissionResult): void {
  try {
    const existing = loadAllTermExamResults();
    const filtered = existing.filter((item) => item.id !== result.id);
    const updated = [result, ...filtered].slice(0, 30);
    localStorage.setItem(EXAM_RESULTS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota
  }
}

export function getLatestExamForSubjectAndTerm(
  subject: string,
  term: string
): TermExamSubmissionResult | null {
  const all = loadAllTermExamResults();
  const matched = all.find(
    (item) => item.subject === subject && item.term === term
  );
  return matched || null;
}

function cleanSentence(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/["'«»]/g, '').trim();
}

/**
 * Generates an interactive 5-question Algerian Term Exam (2.0 pts each = 10 pts total)
 * rooted in the official curriculum lessons of that term.
 */
export function buildTermExamQuestions(
  lessonsInTerm: OfficialLessonText[],
  subject: string,
  term: CanonicalTermName,
  level: string
): TermExamQuestion[] {
  const count = lessonsInTerm.length;
  const sampleLessons =
    count > 0
      ? lessonsInTerm
      : [
          {
            id: 'sample_1',
            level,
            subject,
            term,
            lesson_order: 1,
            title: `مفاهيم أساسية في ${subject}`,
            content: `يتعلم التلميذ في ${subject} قواعد منهجية لحل المسائل واستيعاب النصوص وفهم الظواهر الطبيعية.`,
            created_at: null,
          },
        ];

  const l1 = sampleLessons[0];
  const l2 = sampleLessons[1 % sampleLessons.length];
  const l3 = sampleLessons[2 % sampleLessons.length];
  const l4 = sampleLessons[Math.floor(sampleLessons.length / 2)];
  const l5 = sampleLessons[sampleLessons.length - 1];

  const isMath = subject.includes('رياضيات');
  const isSci =
    subject.includes('علوم') ||
    subject.includes('علمي') ||
    subject.includes('فيزياء');

  const questions: TermExamQuestion[] = [
    // Question 1 (2.0 pts) - Concept & Definition
    {
      id: `exam_${term}_${subject}_q1`,
      lessonId: l1.id,
      type: 'mcq',
      question: `في سياق درس «${l1.title}» المقرر في ${term}، ما هو المفهوم أو القاعدة الأساسية التي يعتمد عليها التلميذ؟`,
      options: [
        `تطبيق قواعد ${l1.title} بدقة مع الاستدلال المنظم`,
        'إهمال خطوات الحل والاعتماد على التخمين العشوائي',
        `تطبيق محتوى يخص مادة مغايرة تماماً عن ${subject}`,
        'عدم التحقق من صحة النتائج المحصل عليها',
      ],
      correctAnswer: `تطبيق قواعد ${l1.title} بدقة مع الاستدلال المنظم`,
      explanation: `الاستيعاب السليم لدرس «${l1.title}» يتطلب فهم القاعدة خطوة بخطوة وتبرير النتيجة.`,
      stepByStepCorrection: `الخطوة 1: استخرج المعطيات من نص درس «${l1.title}».\nالخطوة 2: حدد المطلوب بدقة.\nالخطوة 3: طبق القاعدة المقررة دون تسرع لتصل للإجابة الصحيحة.`,
      points: 2.0,
      svgIllustration: isMath
        ? `<svg viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg"><rect x="15" y="15" width="170" height="90" rx="10" fill="#EFF6FF" stroke="#2563EB" stroke-width="2.5"/><text x="100" y="55" font-size="14" font-weight="bold" fill="#1D4ED8" text-anchor="middle">الرياضيات والمنطق</text><text x="100" y="80" font-size="12" fill="#52605B" text-anchor="middle">${l1.title.slice(0, 24)}</text></svg>`
        : isSci
          ? `<svg viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg"><rect x="15" y="15" width="170" height="90" rx="10" fill="#F5F3FF" stroke="#7C3AED" stroke-width="2.5"/><circle cx="100" cy="50" r="24" fill="#DDD6FE" stroke="#6D28D9" stroke-width="2"/><text x="100" y="95" font-size="12" font-weight="bold" fill="#6D28D9" text-anchor="middle">${subject}</text></svg>`
          : undefined,
    },

    // Question 2 (2.0 pts) - True / False with reasoning
    {
      id: `exam_${term}_${subject}_q2`,
      lessonId: l2.id,
      type: 'true_false',
      question: `صح أم خطأ: درس «${l2.title}» هو أحد الدروس الرسمية المبرمجة لتلاميذ (${level}) خلال ${term}.`,
      options: ['صحيح', 'خطأ'],
      correctAnswer: 'صحيح',
      explanation: `العبارة صحيحة تماماً؛ حيث ورد درس «${l2.title}» ضمن التوزيع السنوي الرسمي لمناهج الجيل الثاني.`,
      stepByStepCorrection: `عند الإجابة على أسئلة (صحيح/خطأ)، قارن عنوان الدرس بالمخطط السنوي للتأكد من انتمائه للفصل الدراسي (${term}).`,
      points: 2.0,
    },

    // Question 3 (2.0 pts) - Application & Analysis
    {
      id: `exam_${term}_${subject}_q3`,
      lessonId: l3.id,
      type: 'mcq',
      question: `عند مواجهة تمرين تطبيقي متعلق بدرس «${l3.title}»، ما هي الخطوة المنهجية الأولى للحل النموذجي؟`,
      options: [
        'قراءة السند والتعليمات بتمعن وتحديد المعطيات والكلمات المفتاحية',
        'كتابة الحل مباشرة بدون قراءة الوضعية',
        'الانتقال للأسئلة الأخيرة وترك البداية',
        'الاستعانة بحلول غير مبررة رياضياً أو لغوياً',
      ],
      correctAnswer:
        'قراءة السند والتعليمات بتمعن وتحديد المعطيات والكلمات المفتاحية',
      explanation:
        'المنهجية الرسمية المعتمدة في الاختبارات الجزائرية تبدأ دائماً بتحليل السند وتحديد الكلمات الدالة.',
      stepByStepCorrection: `في كل اختبار، خصص أول 3 دقائق لقراءة النص والسؤال مرتين كاملتين، وضع سطراً تحت الكلمات المفتاحية مثل: (احسب، علل، استخرج، صنف).`,
      points: 2.0,
    },

    // Question 4 (2.0 pts) - Synthesis & Link
    {
      id: `exam_${term}_${subject}_q4`,
      lessonId: l4.id,
      type: 'mcq',
      question: `ما هي الفائدة العلمية والتطبيقية التي يكتسبها التلميذ من استيعاب موضوع «${l4.title}»؟`,
      options: [
        `توظيف المعارف المكتسبة لحل المشكلات والوضعيات الإدماجية في ${subject}`,
        'حفظ الكلمات دون فهم معناها الحقيقي',
        'عدم الحاجة لمراجعة هذا المحور قبل الامتحان النهائي',
        'الاقتصار على النظريات وتجاهل التمارين المحلولة',
      ],
      correctAnswer: `توظيف المعارف المكتسبة لحل المشكلات والوضعيات الإدماجية في ${subject}`,
      explanation:
        'الغاية من منهاج الجيل الثاني هي بناء كفاءات ختامية تمكن التلميذ من حل وضعيات مركبة بنجاح.',
      stepByStepCorrection: `لضمان العلامة الكاملة 2/2 في هذا السؤال: بيّن دائماً الرابط بين القاعدة النظرية والتطبيق العملي في الحياة اليومية.`,
      points: 2.0,
    },

    // Question 5 (2.0 pts) - Evaluation & Final Mastery
    {
      id: `exam_${term}_${subject}_q5`,
      lessonId: l5.id,
      type: 'mcq',
      question: `ما النصيحة النموذجية للحصول على علامة 10/10 في اختبار ${subject} (${term}) وفق معايير التقييم الرسمية؟`,
      options: [
        'تنظيم ورقة الإجابة، كتابة الخطوات بالتسلسل، ومراجعة الحسابات قبل التسليم',
        'التسرع في الإجابة وتسليم الورقة في أول خمس دقائق',
        'كتابة النتيجة النهائية بدون أي تبرير أو تفصيل للخطوات',
        'ترك الأسئلة الصعبة فارغة دون محاولة التفكير فيها',
      ],
      correctAnswer:
        'تنظيم ورقة الإجابة، كتابة الخطوات بالتسلسل، ومراجعة الحسابات قبل التسليم',
      explanation:
        'سلم التنقيط الجزائري يمنح نقاطاً معتبرة على منهجية الحل ونظافة الورقة ودقة الاستدلال.',
      stepByStepCorrection: `تذكّر قاعدة التميز: خط واضح + ترقيم الأسئلة + تسطير النتائج النهائية + استغلال كامل وقت الامتحان (15 دقيقة) في المراجعة.`,
      points: 2.0,
    },
  ];

  return questions;
}

/**
 * Computes Parent Dashboard metrics:
 * 1. Estimated GPA out of 10 based on Quest accuracy and Exam Simulator trials
 * 2. Strongest to Weakest subject rankings with tailored parental tips
 * 3. Smart actionable parental recommendation for the upcoming week
 */
export function computeParentDashboardStats(
  progress: StudentQuestProgressState,
  allLessons: OfficialLessonText[],
  availableSubjects: string[],
  examResults: TermExamSubmissionResult[]
): ParentDashboardStats {
  const totalCompleted = Object.keys(progress.completedLessons || {}).length;
  const totalAvailable = Math.max(1, allLessons.length);
  const overallProgressPercent = Math.min(
    100,
    Math.round((totalCompleted / totalAvailable) * 100)
  );

  // Group lessons by subject
  const subjectMap = new Map<
    string,
    { total: number; completed: number; sumAccuracy: number; countAccuracy: number }
  >();

  for (const s of availableSubjects) {
    subjectMap.set(s, {
      total: 0,
      completed: 0,
      sumAccuracy: 0,
      countAccuracy: 0,
    });
  }

  for (const lesson of allLessons) {
    const prev = subjectMap.get(lesson.subject) || {
      total: 0,
      completed: 0,
      sumAccuracy: 0,
      countAccuracy: 0,
    };
    prev.total += 1;
    const completedRecord = progress.completedLessons[lesson.id];
    if (completedRecord) {
      prev.completed += 1;
      prev.sumAccuracy += completedRecord.bestAccuracy || 70;
      prev.countAccuracy += 1;
    }
    subjectMap.set(lesson.subject, prev);
  }

  // Calculate subject rankings
  const rankings: SubjectRankingSummary[] = [];

  for (const [subjectName, data] of subjectMap.entries()) {
    if (data.total === 0) continue;

    const baseAccuracy =
      data.countAccuracy > 0 ? data.sumAccuracy / data.countAccuracy : 50;

    // Check recent exams for this subject
    const subjectExams = examResults.filter((e) => e.subject === subjectName);
    const avgExamScore =
      subjectExams.length > 0
        ? subjectExams.reduce((acc, curr) => acc + curr.score, 0) /
          subjectExams.length
        : null;

    // Combined score out of 10
    let scoreOutOf10 = (baseAccuracy / 100) * 10;
    if (avgExamScore !== null) {
      scoreOutOf10 = scoreOutOf10 * 0.6 + avgExamScore * 0.4;
    }

    // Round to 1 decimal place
    scoreOutOf10 = Math.round(scoreOutOf10 * 10) / 10;
    const progressPercent = Math.round((data.completed / data.total) * 100);

    let status: 'strong' | 'good' | 'needs_focus' = 'good';
    let statusLabel = 'أداء جيد';
    let statusBadge = '⭐';
    let advice = `ينصح بحل تمرينين إضافيين لترسيخ المفاهيم.`;

    if (scoreOutOf10 >= 8.5) {
      status = 'strong';
      statusLabel = 'نقطة قوة ممتازة';
      statusBadge = '👑';
      advice = `التلميذ متفوق في ${subjectName}! حافظ على هذا الحماس وشجعه على مساعدة زملائه.`;
    } else if (scoreOutOf10 < 6.5) {
      status = 'needs_focus';
      statusLabel = 'تحتاج متابعة ودعم';
      statusBadge = '🔥';
      advice = `خصص 15 دقيقة يومياً لمراجعة دروس ${subjectName} وحل الأمثلة المشروحة لرفع المعدل.`;
    } else {
      status = 'good';
      statusLabel = 'مستوى متوازن';
      statusBadge = '🌟';
      advice = `تقدم مستمر في ${subjectName}. اجتياز اختبار الفصل سيعزز الثقة قبل الامتحانات.`;
    }

    rankings.push({
      subject: subjectName,
      scoreOutOf10,
      accuracyPercent: Math.round(baseAccuracy),
      completedLessonsCount: data.completed,
      totalLessonsCount: data.total,
      progressPercent,
      status,
      statusLabel,
      statusBadge,
      advice,
    });
  }

  // Sort from strongest to weakest
  rankings.sort((a, b) => b.scoreOutOf10 - a.scoreOutOf10);

  // Compute Overall Estimated GPA
  const totalScore = rankings.reduce((acc, curr) => acc + curr.scoreOutOf10, 0);
  const estimatedGpa =
    rankings.length > 0
      ? Math.round((totalScore / rankings.length) * 10) / 10
      : 7.5;

  let gpaLabel = 'معدل تقديري جيد';
  let gpaBadge = '⭐';
  let gpaDescription =
    'أداء متوازن ومثابرة واضحة. خطوة واحدة نحو الصدارة مع تنظيم أوقات المراجعة!';

  if (estimatedGpa >= 8.8) {
    gpaLabel = 'معدل تقديري ممتاز (فوق 8.8)';
    gpaBadge = '👑';
    gpaDescription =
      'ما شاء الله! التلميذ في مرتبة شرفية تؤهله للمركز الأول. استمر في التحفيز الإيجابي.';
  } else if (estimatedGpa >= 7.0) {
    gpaLabel = 'معدل تقديري جيد جداً';
    gpaBadge = '🌟';
    gpaDescription =
      'استيعاب جيد للمناهج. مع حل اختبارات الفصول سيتجاوز التلميذ حاجز 9 من 10 بإذن الله.';
  } else {
    gpaLabel = 'معدل تقديري يحتاج تدعيماً';
    gpaBadge = '🔥';
    gpaDescription =
      'التلميذ يمتلك قدرات جيدة ويحتاج خطة مراجعة منتظمة مع التركيز على المادة الأقل نقطة.';
  }

  // Find weakest subject needing attention
  const weakest = [...rankings].reverse().find((r) => r.totalLessonsCount > 0);
  const recommendedSubject = weakest ? weakest.subject : 'الرياضيات';

  const smartParentAdvice = weakest
    ? `نصيحة الأسبوع للأولياء: نوصي بإعطاء أولوية لمادة «${weakest.subject}» (معدلها الحالي ${weakest.scoreOutOf10}/10) عبر فتح محطة واحدة يومياً واجتياز اختبار الفصل التجريبي.`
    : 'نصيحة الأسبوع للأولياء: راقب تقدم ابنك(ابنتك) أسبوعياً وشجعه بحوافز لطيفة عند إتمام 5 دروس!';

  const latestExam = examResults[0] || null;

  return {
    estimatedGpa,
    gpaLabel,
    gpaBadge,
    gpaDescription,
    totalLessonsCompleted: totalCompleted,
    totalLessonsAvailable: totalAvailable,
    overallProgressPercent,
    subjectRankings: rankings,
    recommendedSubjectToFocus: recommendedSubject,
    smartParentAdvice,
    totalExamsTaken: examResults.length,
    latestExamResult: latestExam,
    totalCertificatesCount:
      (progress.weeklyCompletedIds?.length >= progress.weeklyTarget ? 1 : 0) +
      examResults.filter((e) => e.passed).length,
  };
}
