import type {
  OfficialLessonText,
  QuestQuestion,
  StudentFlashcardItem,
  StudentQuestProgressState,
  WeeklyEvaluationSummary,
} from '../types';

const QUEST_PROGRESS_STORAGE_KEY = 'rafiq_student_quest_progress_v1';
const QUEST_QUESTIONS_CACHE_KEY = 'rafiq_student_quest_questions_cache_v1';
const QUEST_FLASHCARDS_CACHE_KEY = 'rafiq_student_quest_flashcards_cache_v1';
export const DEFAULT_WEEKLY_TARGET = 5;

export function getCurrentWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createInitialQuestProgress(): StudentQuestProgressState {
  return {
    weekKey: getCurrentWeekKey(),
    weeklyTarget: DEFAULT_WEEKLY_TARGET,
    weeklyCompletedIds: [],
    completedLessons: {},
    totalCorrect: 0,
    totalAnswered: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function loadStudentQuestProgress(): StudentQuestProgressState {
  const currentWeek = getCurrentWeekKey();
  try {
    const raw = localStorage.getItem(QUEST_PROGRESS_STORAGE_KEY);
    if (!raw) return createInitialQuestProgress();
    const parsed = JSON.parse(raw) as Partial<StudentQuestProgressState>;
    const storedWeek = typeof parsed.weekKey === 'string' ? parsed.weekKey : currentWeek;
    const isSameWeek = storedWeek === currentWeek;

    const completedLessons =
      parsed.completedLessons && typeof parsed.completedLessons === 'object'
        ? parsed.completedLessons
        : {};

    return {
      weekKey: currentWeek,
      weeklyTarget:
        typeof parsed.weeklyTarget === 'number' && parsed.weeklyTarget > 0
          ? parsed.weeklyTarget
          : DEFAULT_WEEKLY_TARGET,
      weeklyCompletedIds:
        isSameWeek && Array.isArray(parsed.weeklyCompletedIds)
          ? parsed.weeklyCompletedIds.filter((id): id is string => typeof id === 'string')
          : [],
      completedLessons,
      totalCorrect:
        isSameWeek && typeof parsed.totalCorrect === 'number' && parsed.totalCorrect >= 0
          ? parsed.totalCorrect
          : 0,
      totalAnswered:
        isSameWeek && typeof parsed.totalAnswered === 'number' && parsed.totalAnswered >= 0
          ? parsed.totalAnswered
          : 0,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createInitialQuestProgress();
  }
}

export function saveStudentQuestProgress(progress: StudentQuestProgressState): void {
  try {
    localStorage.setItem(QUEST_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordQuestLessonCompletion(
  prev: StudentQuestProgressState,
  lesson: OfficialLessonText,
  correctCount: number,
  totalCount: number,
  wonChallenge: boolean
): {
  nextProgress: StudentQuestProgressState;
  justReachedWeeklyGoal: boolean;
  starsEarned: number;
} {
  const currentWeek = getCurrentWeekKey();
  const base: StudentQuestProgressState =
    prev.weekKey === currentWeek
      ? prev
      : {
          ...prev,
          weekKey: currentWeek,
          weeklyCompletedIds: [],
          totalCorrect: 0,
          totalAnswered: 0,
        };

  const safeTotal = Math.max(1, totalCount);
  const safeCorrect = Math.max(0, Math.min(safeTotal, correctCount));
  const accuracy = Math.round((safeCorrect / safeTotal) * 100);
  const starsEarned = wonChallenge ? (accuracy >= 90 ? 3 : accuracy >= 70 ? 2 : 1) : 0;

  const existingRecord = base.completedLessons[lesson.id];
  const nextCompletedLessons = wonChallenge
    ? {
        ...base.completedLessons,
        [lesson.id]: {
          lessonId: lesson.id,
          level: lesson.level,
          subject: lesson.subject,
          title: lesson.title,
          bestAccuracy: existingRecord
            ? Math.max(existingRecord.bestAccuracy, accuracy)
            : accuracy,
          stars: existingRecord ? Math.max(existingRecord.stars, starsEarned) : starsEarned,
          correctCount: safeCorrect,
          totalCount: safeTotal,
          completedAt: new Date().toISOString(),
        },
      }
    : base.completedLessons;

  const hadReachedGoalBefore = base.weeklyCompletedIds.length >= base.weeklyTarget;
  const nextWeeklyIds =
    wonChallenge && !base.weeklyCompletedIds.includes(lesson.id)
      ? [...base.weeklyCompletedIds, lesson.id]
      : base.weeklyCompletedIds;

  const nextProgress: StudentQuestProgressState = {
    ...base,
    weeklyCompletedIds: nextWeeklyIds,
    completedLessons: nextCompletedLessons,
    totalCorrect: base.totalCorrect + safeCorrect,
    totalAnswered: base.totalAnswered + safeTotal,
    updatedAt: new Date().toISOString(),
  };

  saveStudentQuestProgress(nextProgress);

  return {
    nextProgress,
    justReachedWeeklyGoal:
      !hadReachedGoalBefore && nextProgress.weeklyCompletedIds.length >= nextProgress.weeklyTarget,
    starsEarned,
  };
}

export function computeWeeklyEvaluation(
  progress: StudentQuestProgressState
): WeeklyEvaluationSummary {
  const hasAttempts = progress.totalAnswered > 0;
  const accuracyPercent = hasAttempts
    ? Math.round((progress.totalCorrect / progress.totalAnswered) * 100)
    : 0;

  if (accuracyPercent >= 85) {
    return {
      tier: 'excellent',
      badge: '👑',
      label: 'ممتاز',
      accuracyPercent,
      hasAttempts,
    };
  }

  if (accuracyPercent >= 60) {
    return {
      tier: 'average',
      badge: '⭐',
      label: 'متوسط',
      accuracyPercent,
      hasAttempts,
    };
  }

  return {
    tier: 'needs_effort',
    badge: '🔥',
    label: 'يحتاج لمجهود',
    accuracyPercent,
    hasAttempts,
  };
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextClass();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export type StudentGameSoundTone = 'click' | 'flip' | 'correct' | 'combo' | 'wrong' | 'fanfare';

export function playStudentGameAudio(tone: StudentGameSoundTone): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (tone === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.055);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (tone === 'flip') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.09);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (tone === 'correct') {
      const freqs = [523.25, 659.25, 783.99];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.connect(gain);
        gain.connect(ctx.destination);

        const start = now + idx * 0.075;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.16, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

        osc.start(start);
        osc.stop(start + 0.29);
      });
    } else if (tone === 'combo') {
      const freqs = [587.33, 739.99, 880, 1174.66];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.connect(gain);
        gain.connect(ctx.destination);

        const start = now + idx * 0.06;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.18, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);

        osc.start(start);
        osc.stop(start + 0.33);
      });
    } else if (tone === 'wrong') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.frequency.setValueAtTime(230, now);
      osc.frequency.linearRampToValueAtTime(155, now + 0.24);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.start(now);
      osc.stop(now + 0.29);
    } else {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.connect(gain);
        gain.connect(ctx.destination);

        const start = now + idx * 0.11;
        const dur = idx === notes.length - 1 ? 0.72 : 0.2;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.2, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.start(start);
        osc.stop(start + dur);
      });
    }
  } catch {
    // Ignore audio errors
  }
}

export function getCachedLessonQuestions(lessonId: string): QuestQuestion[] | null {
  try {
    const raw = localStorage.getItem(QUEST_QUESTIONS_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, QuestQuestion[]>;
    const list = map[lessonId];
    return Array.isArray(list) && list.length >= 5 ? list.slice(0, 5) : null;
  } catch {
    return null;
  }
}

export function cacheLessonQuestions(lessonId: string, questions: QuestQuestion[]): void {
  if (!lessonId || questions.length < 5) return;
  try {
    const raw = localStorage.getItem(QUEST_QUESTIONS_CACHE_KEY);
    const map: Record<string, QuestQuestion[]> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(map);
    if (keys.length > 40) {
      delete map[keys[0]];
    }
    map[lessonId] = questions.slice(0, 5);
    localStorage.setItem(QUEST_QUESTIONS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore cache quota errors
  }
}

function splitSentences(raw: string): string[] {
  return raw
    .replace(/\r/g, '\n')
    .split(/[\n.!؟?؛:]+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 8);
}

export function extractSecretCardPoints(lesson: OfficialLessonText): {
  summaryBullets: string[];
  goldenTip: string;
} {
  const sentences = splitSentences(lesson.content || '');
  const cleaned = sentences.slice(0, 4).map((s) => (s.length > 130 ? `${s.slice(0, 127)}...` : s));

  const summaryBullets =
    cleaned.length > 0
      ? cleaned
      : [
          `موضوع الدرس الأساسي: ${lesson.title}`,
          `يندرج هذا الدرس ضمن مادة ${lesson.subject} (${lesson.term}).`,
          'اقرأ النص جيداً وركز على الكلمات المفتاحية قبل بدء التحدي.',
        ];

  const lastSentence = sentences[sentences.length - 1];
  const goldenTip =
    lastSentence && lastSentence.length <= 120
      ? `الخلاصة الذهبية: ${lastSentence}`
      : `تذكّر دائماً الربط بين عنوان الدرس «${lesson.title}» والأمثلة الواردة في البطاقة!`;

  return { summaryBullets, goldenTip };
}

export function buildFallbackQuestQuestions(lesson: OfficialLessonText): QuestQuestion[] {
  const sentences = splitSentences(lesson.content || '');
  const cleanTitle = lesson.title.trim();
  const cleanSubject = lesson.subject.trim();
  const cleanTerm = lesson.term.trim() || 'المنهاج الرسمي';

  const firstFact = sentences[0] || `يتناول درس ${cleanTitle} مفاهيم أساسية في ${cleanSubject}.`;
  const secondFact =
    sentences[1] || `يُدرّس محتوى «${cleanTitle}» لتلاميذ السنة ${lesson.level}.`;
  const thirdFact =
    sentences[2] || firstFact;

  const snippet = (txt: string, max = 72) => (txt.length > max ? `${txt.slice(0, max - 3)}...` : txt);

  const distractorSubjects = ['الموسيقى والتربية الفنية', 'التربية البدنية', 'الفلسفة'].filter(
    (s) => s !== cleanSubject
  );

  const allSentencesWords = (lesson.content || cleanTitle)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  const keyword = allSentencesWords[Math.min(3, Math.max(0, allSentencesWords.length - 1))] || cleanTitle;

  return [
    {
      id: `${lesson.id}_q1`,
      type: 'mcq',
      question: `إلى أي مادة دراسية ينتمي درس «${cleanTitle}»؟`,
      options: [
        cleanSubject,
        distractorSubjects[0] || 'الموسيقى',
        distractorSubjects[1] || 'التربية البدنية',
        'الرياضة المدرسية',
      ],
      correctAnswer: cleanSubject,
      explanation: `هذا الدرس مقرر رسمياً ضمن مادة ${cleanSubject} للمستوى ${lesson.level}.`,
    },
    {
      id: `${lesson.id}_q2`,
      type: 'true_false',
      question: `صح أم خطأ: وردت الفكرة التالية في درس «${cleanTitle}»: "${snippet(firstFact, 85)}"`,
      options: ['صحيح', 'خطأ'],
      correctAnswer: 'صحيح',
      explanation: `نعم، هذه الفكرة مأخوذة مباشرة من نص الدرس الرسمي في بطاقة الأسرار.`,
    },
    {
      id: `${lesson.id}_q3`,
      type: 'mcq',
      question: `ما العنوان الدقيق لبطاقة الأسرار التي قرأتها للتو؟`,
      options: [
        cleanTitle,
        'درس الكواكب والفضاء الخارجي',
        'قواعد السباحة الأولمبية',
        'تاريخ الاختراعات الحديثة',
      ],
      correctAnswer: cleanTitle,
      explanation: `بطاقة الأسرار التي استكشفتها تحمل عنوان «${cleanTitle}».`,
    },
    {
      id: `${lesson.id}_q4`,
      type: 'true_false',
      question: `صح أم خطأ: هذا الدرس مخصص لتلاميذ مستوى ${lesson.level === '5AP' ? '1AP (السنة الأولى)' : 'السنة الخامسة جامعي'}.`,
      options: ['صحيح', 'خطأ'],
      correctAnswer: 'خطأ',
      explanation: `العبارة خاطئة؛ لأن هذا الدرس مبرمج رسمياً لمستوى ${lesson.level} (${cleanTerm}).`,
    },
    {
      id: `${lesson.id}_q5`,
      type: 'mcq',
      question: `أي عبارة مما يلي تتوافق مع ما تعلمته في درس «${cleanTitle}»؟`,
      options: [
        snippet(secondFact !== firstFact ? secondFact : thirdFact, 78),
        `لا علاقة لهذا الدرس بكلمة (${keyword}) إطلاقاً`,
        'هذا المحتوى خاص بالمرحلة الجامعية فقط',
        'كل العبارات السابقة غير صحيحة',
      ],
      correctAnswer: snippet(secondFact !== firstFact ? secondFact : thirdFact, 78),
      explanation: `ممتاز! العبارة المختارة مستخلصة مباشرة من محتوى درس «${cleanTitle}».`,
    },
  ];
}

export function getCachedLessonFlashcards(lessonId: string): StudentFlashcardItem[] | null {
  try {
    const raw = localStorage.getItem(QUEST_FLASHCARDS_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StudentFlashcardItem[]>;
    const list = map[lessonId];
    return Array.isArray(list) && list.length >= 3 ? list : null;
  } catch {
    return null;
  }
}

export function cacheLessonFlashcards(lessonId: string, cards: StudentFlashcardItem[]): void {
  if (!lessonId || cards.length < 3) return;
  try {
    const raw = localStorage.getItem(QUEST_FLASHCARDS_CACHE_KEY);
    const map: Record<string, StudentFlashcardItem[]> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(map);
    if (keys.length > 40) {
      delete map[keys[0]];
    }
    map[lessonId] = cards.slice(0, 8);
    localStorage.setItem(QUEST_FLASHCARDS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildFallbackLessonFlashcards(lesson: OfficialLessonText): StudentFlashcardItem[] {
  const sentences = splitSentences(lesson.content || '');
  const cleanTitle = lesson.title.trim();
  const cards: StudentFlashcardItem[] = [
    {
      id: `${lesson.id}_fc_1`,
      front: `ما هو الموضوع الرئيسي لدرس «${cleanTitle}»؟`,
      back: sentences[0] || `يتناول هذا الدرس محاور أساسية في مادة ${lesson.subject}.`,
      tip: `يندرج هذا الدرس ضمن ${lesson.term}.`,
    },
    {
      id: `${lesson.id}_fc_2`,
      front: `ما هي الفكرة الأساسية الثانية في درس «${cleanTitle}»؟`,
      back: sentences[1] || sentences[0] || `مراجعة المفاهيم الأساسية لمادة ${lesson.subject}.`,
      tip: 'اقرأ الفكرة بصوت مسموع لترسيخها.',
    },
    {
      id: `${lesson.id}_fc_3`,
      front: `أكمل الفكرة التالية من الدرس: ما أهم ما يميز «${cleanTitle}»؟`,
      back: sentences[2] || sentences[sentences.length - 1] || `تطبيق القاعدة على أمثلة الدرس.`,
      tip: 'تذكّر الكلمات المفتاحية عند الإجابة.',
    },
    {
      id: `${lesson.id}_fc_4`,
      front: `متى يُستعمل أو يُطبّق ما تعلمناه في «${cleanTitle}»؟`,
      back: sentences[3] || `عند حل التمارين والوضعيات التطبيقية في مادة ${lesson.subject}.`,
      tip: `المستوى المستهدف: ${lesson.level}`,
    },
  ];
  return cards;
}

export interface SurpriseMiniCard {
  id: string;
  label: string;
  emoji: string;
  fact: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
}

export interface MatchingGamePair {
  id: string;
  leftPrompt: string;
  rightAnswer: string;
}

export function buildLessonSurpriseCards(lesson: OfficialLessonText): SurpriseMiniCard[] {
  const sentences = splitSentences(lesson.content || '');
  const cleanTitle = lesson.title.trim();
  const trimFact = (txt: string) => (txt.length > 105 ? `${txt.slice(0, 102)}...` : txt);

  const facts = [
    trimFact(sentences[0] || `يدور درس «${cleanTitle}» حول فكرة ممتعة في مادة ${lesson.subject}.`),
    trimFact(sentences[1] || `تذكّر دائماً تطبيق ما تعلمته في «${cleanTitle}» أثناء حل التمارين.`),
    trimFact(sentences[2] || `هذا الدرس مبرمج خصيصاً لتلاميذ مستوى ${lesson.level} (${lesson.term}).`),
    trimFact(sentences[sentences.length - 1] || `الخلاصة الذهبية: فهم المثال البسيط يفتح لك كل أسئلة الدرس!`),
  ];

  const palette = [
    { label: 'مفاجأة الاكتشاف', emoji: '🎁', accentBg: '#EFF6FF', accentBorder: '#60A5FA', accentText: '#1D4ED8' },
    { label: 'سر التفوق', emoji: '🌟', accentBg: '#ECFDF5', accentBorder: '#34D399', accentText: '#047857' },
    { label: 'معلومة سريعة', emoji: '💡', accentBg: '#FFFBEB', accentBorder: '#FBBF24', accentText: '#B45309' },
    { label: 'كنز الدرس', emoji: '🏆', accentBg: '#FDF2F8', accentBorder: '#F472B6', accentText: '#BE185D' },
  ];

  return palette.map((theme, idx) => ({
    id: `${lesson.id}_sc_${idx + 1}`,
    label: theme.label,
    emoji: theme.emoji,
    fact: facts[idx],
    accentBg: theme.accentBg,
    accentBorder: theme.accentBorder,
    accentText: theme.accentText,
  }));
}

export function buildLessonMatchingPairs(
  lesson: OfficialLessonText,
  flashcards?: StudentFlashcardItem[]
): MatchingGamePair[] {
  const shortText = (s: string, max = 56) => {
    const cleaned = s.replace(/\s+/g, ' ').trim();
    return cleaned.length > max ? `${cleaned.slice(0, max - 3)}...` : cleaned;
  };

  if (Array.isArray(flashcards) && flashcards.length >= 4) {
    return flashcards.slice(0, 4).map((fc, idx) => ({
      id: `${lesson.id}_mp_${idx + 1}`,
      leftPrompt: shortText(fc.front, 58),
      rightAnswer: shortText(fc.back, 58),
    }));
  }

  const sentences = splitSentences(lesson.content || '');
  const cleanTitle = lesson.title.trim();
  const s1 = shortText(sentences[0] || `مفهوم درس ${cleanTitle}`, 56);
  const s2 = shortText(sentences[1] || `تطبيقات ${lesson.subject}`, 56);

  const pairs: MatchingGamePair[] = [
    {
      id: `${lesson.id}_mp_1`,
      leftPrompt: 'عنوان الدرس',
      rightAnswer: shortText(cleanTitle, 52),
    },
    {
      id: `${lesson.id}_mp_2`,
      leftPrompt: 'المادة الدراسية',
      rightAnswer: shortText(lesson.subject, 48),
    },
    {
      id: `${lesson.id}_mp_3`,
      leftPrompt: 'الفكرة الأولى',
      rightAnswer: s1,
    },
    {
      id: `${lesson.id}_mp_4`,
      leftPrompt: sentences[1] ? 'الفكرة الثانية' : 'المستوى الدراسي',
      rightAnswer: sentences[1] ? s2 : `${lesson.level} · ${lesson.term}`,
    },
  ];

  // Ensure all rightAnswer values remain distinguishable if s1 == cleanTitle
  if (pairs[2].rightAnswer === pairs[0].rightAnswer) {
    pairs[2].rightAnswer = `شرح: ${pairs[2].rightAnswer}`;
  }
  return pairs;
}
