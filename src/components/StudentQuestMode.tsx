import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Flame,
  Gamepad2,
  Heart,
  Lightbulb,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Star,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import { supabase, type OfficialTextRow } from '../supabase';
import type { GradeId, OfficialLevelCode } from '../constants/grades';
import type {
  InteractiveLessonVisualData,
  LessonExplanationSectionData,
  LessonWorkedExample,
  OfficialLessonText,
  QuestQuestion,
  StudentFlashcardItem,
  StudentQuestProgressState,
} from '../types';
import {
  buildFallbackLessonFlashcards,
  buildFallbackQuestQuestions,
  buildLessonMatchingPairs,
  buildLessonSurpriseCards,
  cacheLessonFlashcards,
  cacheLessonQuestions,
  extractSecretCardPoints,
  getCachedLessonFlashcards,
  getCachedLessonQuestions,
  type MatchingGamePair,
  playStudentGameAudio,
  type SurpriseMiniCard,
} from '../utils/studentQuestProgress';
import {
  buildFallbackLessonExplanation,
  buildFallbackExtraWorkedExample,
  loadCachedLessonExplanation,
  saveCachedLessonExplanation,
} from '../utils/lessonExplanationFallback';
import { sanitizeSvgDiagram } from '../utils/sanitizeSvg';
import { getSubjectTheme } from '../utils/subjectTheme';
import { InteractiveLessonVisual } from './InteractiveLessonVisual';
import {
  type CanonicalTermName,
  normalizeToCanonicalTerm,
  OFFICIAL_TERMS,
  TERM_METADATA,
  getLatestExamForSubjectAndTerm,
} from '../utils/termExamSimulator';

type QuestViewStage =
  | 'map'
  | 'secret_card'
  | 'matching'
  | 'flashcards'
  | 'playing'
  | 'victory'
  | 'game_over';

interface StudentQuestModeProps {
  activeLevelCode: OfficialLevelCode;
  activeGradeId: GradeId;
  canUseGrade: boolean;
  onUnlockGrade: () => void;
  questProgress: StudentQuestProgressState;
  onCompleteLessonQuest: (
    lesson: OfficialLessonText,
    correctCount: number,
    totalCount: number,
    wonChallenge: boolean
  ) => void;
  onFetchAiChallenge: (lesson: OfficialLessonText) => Promise<QuestQuestion[] | null>;
  onFetchAiFlashcards?: (lesson: OfficialLessonText) => Promise<StudentFlashcardItem[] | null>;
  onFetchLessonInteractive?: (
    lesson: OfficialLessonText
  ) => Promise<InteractiveLessonVisualData | null>;
  onFetchWorkedExample?: (
    lesson: OfficialLessonText,
    exampleIndex: number
  ) => Promise<LessonWorkedExample | null>;
  studentName?: string;
  onOpenExamSimulator?: (
    subject: string,
    term: CanonicalTermName | string,
    lessonsInTerm: OfficialLessonText[]
  ) => void;
}

export const StudentQuestMode: React.FC<StudentQuestModeProps> = ({
  activeLevelCode,
  activeGradeId,
  canUseGrade,
  onUnlockGrade,
  questProgress,
  studentName,
  onCompleteLessonQuest,
  onFetchAiChallenge,
  onFetchAiFlashcards,
  onFetchLessonInteractive,
  onFetchWorkedExample,
  onOpenExamSimulator,
}) => {
  const [lessons, setLessons] = useState<OfficialLessonText[]>([]);
  const [isLoadingLessons, setIsLoadingLessons] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedTerm, setSelectedTerm] = useState<CanonicalTermName | 'ALL'>('الفصل الأول');

  const [stage, setStage] = useState<QuestViewStage>('map');
  const [activeLesson, setActiveLesson] = useState<OfficialLessonText | null>(null);
  const [showFullLessonText, setShowFullLessonText] = useState(false);

  // Quiz Play State (Stage 3: 3 fast Hero questions + 3 hearts)
  const [isPreparingQuiz, setIsPreparingQuiz] = useState(false);
  const [questions, setQuestions] = useState<QuestQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [heartLostShake, setHeartLostShake] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [lastVictoryAccuracy, setLastVictoryAccuracy] = useState(0);
  const [lastVictoryStars, setLastVictoryStars] = useState(0);

  // 3-Stage Mini-Game State: XP, Stage 1 Surprise Cards, Stage 2 Speed Matching
  const [lessonXp, setLessonXp] = useState(0);
  const [surpriseCards, setSurpriseCards] = useState<SurpriseMiniCard[]>([]);
  const [flippedSurpriseIds, setFlippedSurpriseIds] = useState<string[]>([]);
  const [matchingPairs, setMatchingPairs] = useState<MatchingGamePair[]>([]);
  const [shuffledRightPairs, setShuffledRightPairs] = useState<MatchingGamePair[]>([]);
  const [selectedLeftPairId, setSelectedLeftPairId] = useState<string | null>(null);
  const [selectedRightPairId, setSelectedRightPairId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<string[]>([]);
  const [matchCombo, setMatchCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [mismatchPairFlash, setMismatchPairFlash] = useState<{ left: string; right: string } | null>(
    null
  );

  // Flashcards State ("المراجعة السريعة")
  const [isPreparingFlashcards, setIsPreparingFlashcards] = useState(false);
  const [flashcards, setFlashcards] = useState<StudentFlashcardItem[]>([]);
  const [flashcardIdx, setFlashcardIdx] = useState(0);
  const [isFlashcardFlipped, setIsFlashcardFlipped] = useState(false);
  const [masteredCardIds, setMasteredCardIds] = useState<string[]>([]);

  // "الشرح المبسط والأمثلة المحلولة 💡" State
  const [explanationData, setExplanationData] = useState<LessonExplanationSectionData | null>(null);
  const [extraExamples, setExtraExamples] = useState<LessonWorkedExample[]>([]);
  const [isGeneratingExtraExample, setIsGeneratingExtraExample] = useState(false);

  useEffect(() => {
    if (!activeLesson) {
      setExplanationData(null);
      setExtraExamples([]);
      return;
    }
    const cached = loadCachedLessonExplanation(activeLesson.id);
    if (cached) {
      setExplanationData(cached);
    } else {
      const fallback = buildFallbackLessonExplanation(activeLesson);
      saveCachedLessonExplanation(activeLesson.id, fallback);
      setExplanationData(fallback);
    }
    setExtraExamples([]);
  }, [activeLesson?.id]);

  const handleRequestExtraExample = async () => {
    if (!activeLesson) return;
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    playStudentGameAudio('click');
    setIsGeneratingExtraExample(true);
    try {
      const currentCount =
        (explanationData?.examples.length || 3) + extraExamples.length;
      let newEx: LessonWorkedExample | null = null;
      if (onFetchWorkedExample) {
        newEx = await onFetchWorkedExample(activeLesson, currentCount);
      }
      if (!newEx) {
        newEx = buildFallbackExtraWorkedExample(activeLesson, currentCount);
      }
      setExtraExamples((prev) => [...prev, newEx!]);
      playStudentGameAudio('correct');
    } catch {
      const fallbackEx = buildFallbackExtraWorkedExample(
        activeLesson,
        (explanationData?.examples.length || 3) + extraExamples.length
      );
      setExtraExamples((prev) => [...prev, fallbackEx]);
    } finally {
      setIsGeneratingExtraExample(false);
    }
  };

  const loadLessonsForLevel = async (levelCode: string) => {
    setIsLoadingLessons(true);
    setFetchError('');
    try {
      const { data, error } = await supabase
        .from('official_texts')
        .select('*')
        .eq('level', levelCode)
        .order('lesson_order', { ascending: true });

      if (error) {
        setFetchError('تعذر تحميل دروس هذا المستوى من قاعدة البيانات. يرجى المحاولة مجدداً.');
        setLessons([]);
        return;
      }

      const normalized: OfficialLessonText[] = ((data || []) as OfficialTextRow[]).map((row) => ({
        id: String(row.id),
        level: String(row.level || levelCode),
        subject: String(row.subject || 'مادة دراسية').trim(),
        term: String(row.term || 'المنهاج الرسمي').trim(),
        lesson_order: Number(row.lesson_order) || 1,
        title: String(row.title || 'درس').trim(),
        content: String(row.content || '').trim(),
        created_at: row.created_at ?? null,
      }));

      setLessons(normalized);
    } catch {
      setFetchError('حدث خطأ في الاتصال أثناء جلب محطات الدروس.');
      setLessons([]);
    } finally {
      setIsLoadingLessons(false);
    }
  };

  useEffect(() => {
    setStage('map');
    setActiveLesson(null);
    setSelectedTerm('الفصل الأول');
    loadLessonsForLevel(activeLevelCode);
  }, [activeLevelCode]);

  const subjectSummaries = useMemo(() => {
    const map = new Map<string, { subject: string; total: number; completed: number }>();
    for (const item of lessons) {
      const prev = map.get(item.subject) || { subject: item.subject, total: 0, completed: 0 };
      prev.total += 1;
      if (questProgress.completedLessons[item.id]) {
        prev.completed += 1;
      }
      map.set(item.subject, prev);
    }
    return Array.from(map.values());
  }, [lessons, questProgress.completedLessons]);

  useEffect(() => {
    if (subjectSummaries.length === 0) {
      setSelectedSubject('');
      return;
    }
    if (!subjectSummaries.some((s) => s.subject === selectedSubject)) {
      setSelectedSubject(subjectSummaries[0].subject);
      setSelectedTerm('الفصل الأول');
    }
  }, [subjectSummaries, selectedSubject]);

  const subjectLessons = useMemo(
    () => lessons.filter((l) => l.subject === selectedSubject),
    [lessons, selectedSubject]
  );

  // Partition subject lessons into the 3 Canonical Terms
  const subjectCanonicalTerms = useMemo(() => {
    const map: Record<
      CanonicalTermName,
      { term: CanonicalTermName; lessons: OfficialLessonText[]; completedCount: number }
    > = {
      'الفصل الأول': { term: 'الفصل الأول', lessons: [], completedCount: 0 },
      'الفصل الثاني': { term: 'الفصل الثاني', lessons: [], completedCount: 0 },
      'الفصل الثالث': { term: 'الفصل الثالث', lessons: [], completedCount: 0 },
    };

    subjectLessons.forEach((l, idx) => {
      const canonical = normalizeToCanonicalTerm(l.term, idx, subjectLessons.length);
      map[canonical].lessons.push(l);
      if (questProgress.completedLessons[l.id]) {
        map[canonical].completedCount += 1;
      }
    });

    return map;
  }, [subjectLessons, questProgress.completedLessons]);

  const displayedStations = useMemo(() => {
    if (selectedTerm === 'ALL') return subjectLessons;
    const termObj = subjectCanonicalTerms[selectedTerm];
    if (termObj && termObj.lessons.length > 0) {
      return termObj.lessons;
    }
    return subjectLessons;
  }, [subjectLessons, selectedTerm, subjectCanonicalTerms]);

  const activeCanonicalTerm: CanonicalTermName =
    selectedTerm === 'ALL' ? 'الفصل الأول' : selectedTerm;

  const currentTermLessons = useMemo(() => {
    return subjectCanonicalTerms[activeCanonicalTerm]?.lessons || subjectLessons;
  }, [subjectCanonicalTerms, activeCanonicalTerm, subjectLessons]);

  const latestTermExam = useMemo(() => {
    if (!selectedSubject) return null;
    return getLatestExamForSubjectAndTerm(selectedSubject, activeCanonicalTerm);
  }, [selectedSubject, activeCanonicalTerm]);

  const handleOpenStation = (lesson: OfficialLessonText) => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    playStudentGameAudio('click');
    setActiveLesson(lesson);
    setShowFullLessonText(false);
    setLessonXp(0);
    setSurpriseCards(buildLessonSurpriseCards(lesson));
    setFlippedSurpriseIds([]);
    setMatchedPairIds([]);
    setMatchCombo(0);
    setBestCombo(0);
    setStage('secret_card');
  };

  const handleToggleSurpriseCard = (cardId: string) => {
    playStudentGameAudio('flip');
    setFlippedSurpriseIds((prev) => {
      if (prev.includes(cardId)) {
        return prev;
      }
      setLessonXp((xp) => xp + 5);
      return [...prev, cardId];
    });
  };

  const startMatchingMiniGame = (lesson: OfficialLessonText) => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    playStudentGameAudio('click');
    const cachedFlashcards = getCachedLessonFlashcards(lesson.id) || undefined;
    const pairs = buildLessonMatchingPairs(lesson, cachedFlashcards);
    const rightShuffled = [...pairs];
    for (let i = rightShuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rightShuffled[i], rightShuffled[j]] = [rightShuffled[j], rightShuffled[i]];
    }
    // Avoid trivial identical row order if possible
    if (
      rightShuffled.length > 1 &&
      rightShuffled.every((item, idx) => item.id === pairs[idx].id)
    ) {
      [rightShuffled[0], rightShuffled[rightShuffled.length - 1]] = [
        rightShuffled[rightShuffled.length - 1],
        rightShuffled[0],
      ];
    }

    setMatchingPairs(pairs);
    setShuffledRightPairs(rightShuffled);
    setSelectedLeftPairId(null);
    setSelectedRightPairId(null);
    setMatchedPairIds([]);
    setMatchCombo(0);
    setMismatchPairFlash(null);
    setStage('matching');
  };

  const evaluateMatchingSelection = (leftId: string, rightId: string) => {
    if (leftId === rightId) {
      const nextCombo = matchCombo + 1;
      setMatchCombo(nextCombo);
      setBestCombo((prev) => Math.max(prev, nextCombo));
      setLessonXp((xp) => xp + 10 + nextCombo * 5);
      const nextMatched = [...matchedPairIds, leftId];
      setMatchedPairIds(nextMatched);
      setSelectedLeftPairId(null);
      setSelectedRightPairId(null);

      if (nextMatched.length >= matchingPairs.length) {
        playStudentGameAudio('fanfare');
      } else {
        playStudentGameAudio(nextCombo >= 2 ? 'combo' : 'correct');
      }
      return;
    }

    playStudentGameAudio('wrong');
    setMatchCombo(0);
    setMismatchPairFlash({ left: leftId, right: rightId });
    window.setTimeout(() => {
      setMismatchPairFlash(null);
      setSelectedLeftPairId(null);
      setSelectedRightPairId(null);
    }, 420);
  };

  const handleSelectLeftPair = (pairId: string) => {
    if (matchedPairIds.includes(pairId) || mismatchPairFlash) return;
    playStudentGameAudio('click');
    if (selectedRightPairId) {
      evaluateMatchingSelection(pairId, selectedRightPairId);
    } else {
      setSelectedLeftPairId((prev) => (prev === pairId ? null : pairId));
    }
  };

  const handleSelectRightPair = (pairId: string) => {
    if (matchedPairIds.includes(pairId) || mismatchPairFlash) return;
    playStudentGameAudio('click');
    if (selectedLeftPairId) {
      evaluateMatchingSelection(selectedLeftPairId, pairId);
    } else {
      setSelectedRightPairId((prev) => (prev === pairId ? null : pairId));
    }
  };

  const startLessonChallenge = async (lesson: OfficialLessonText) => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }

    playStudentGameAudio('click');
    setIsPreparingQuiz(true);
    setCurrentIdx(0);
    setHearts(3);
    setSelectedOption(null);
    setIsAnswerChecked(false);
    setCorrectCount(0);

    try {
      let quizQuestions = getCachedLessonQuestions(lesson.id);
      if (!quizQuestions) {
        const aiQuestions = await onFetchAiChallenge(lesson);
        if (aiQuestions && aiQuestions.length >= 3) {
          cacheLessonQuestions(lesson.id, aiQuestions);
          quizQuestions = aiQuestions;
        } else {
          quizQuestions = buildFallbackQuestQuestions(lesson);
        }
      }
      setQuestions(quizQuestions.slice(0, 3));
      setStage('playing');
    } catch {
      setQuestions(buildFallbackQuestQuestions(lesson).slice(0, 3));
      setStage('playing');
    } finally {
      setIsPreparingQuiz(false);
    }
  };

  const openLessonFlashcards = async (lesson: OfficialLessonText) => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }

    playStudentGameAudio('click');
    setIsPreparingFlashcards(true);
    setFlashcardIdx(0);
    setIsFlashcardFlipped(false);
    setMasteredCardIds([]);

    try {
      let cards = getCachedLessonFlashcards(lesson.id);
      if (!cards && onFetchAiFlashcards) {
        const aiCards = await onFetchAiFlashcards(lesson);
        if (aiCards && aiCards.length >= 3) {
          cards = aiCards;
          cacheLessonFlashcards(lesson.id, aiCards);
        }
      }
      if (!cards || cards.length === 0) {
        cards = buildFallbackLessonFlashcards(lesson);
      }
      setFlashcards(cards);
      setStage('flashcards');
    } catch {
      setFlashcards(buildFallbackLessonFlashcards(lesson));
      setStage('flashcards');
    } finally {
      setIsPreparingFlashcards(false);
    }
  };

  const shuffleFlashcards = () => {
    playStudentGameAudio('flip');
    setFlashcards((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setFlashcardIdx(0);
    setIsFlashcardFlipped(false);
  };

  const handleSelectOption = (optionText: string) => {
    if (isAnswerChecked || !questions[currentIdx]) return;
    const currentQ = questions[currentIdx];
    const isCorrect = optionText.trim() === currentQ.correctAnswer.trim();

    setSelectedOption(optionText);
    setIsAnswerChecked(true);

    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      setLessonXp((xp) => xp + 20);
      playStudentGameAudio('correct');
    } else {
      playStudentGameAudio('wrong');
      setHearts((prev) => Math.max(0, prev - 1));
      setHeartLostShake(true);
      window.setTimeout(() => setHeartLostShake(false), 380);
    }
  };

  const handleNextQuestion = () => {
    if (!activeLesson) return;

    if (hearts <= 0) {
      onCompleteLessonQuest(activeLesson, correctCount, questions.length, false);
      setStage('game_over');
      return;
    }

    if (currentIdx + 1 < questions.length) {
      playStudentGameAudio('click');
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption(null);
      setIsAnswerChecked(false);
      return;
    }

    const total = Math.max(1, questions.length);
    const accuracy = Math.round((correctCount / total) * 100);
    const stars = accuracy >= 90 ? 3 : accuracy >= 65 ? 2 : 1;
    setLastVictoryAccuracy(accuracy);
    setLastVictoryStars(stars);
    playStudentGameAudio('fanfare');
    onCompleteLessonQuest(activeLesson, correctCount, total, true);
    setStage('victory');
  };

  const secretCard = activeLesson ? extractSecretCardPoints(activeLesson) : null;
  const activeQuestion = questions[currentIdx] || null;
  const activeSubjectTheme = getSubjectTheme(selectedSubject || activeLesson?.subject || '');

  return (
    <div className="space-y-5" data-grade-id={activeGradeId}>
      {/* Locked Level Banner inside Quest Mode */}
      {!canUseGrade && (
        <div className="bg-[#FEF3C7] border border-[#F59E0B]/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#92400E]">
            <Lock className="w-5 h-5 shrink-0 text-[#D97706]" />
            <span>
              مستوى {activeLevelCode} مقفل حالياً — يتطلب كود تفعيل خاص بهذا المستوى لبدء التحديات.
            </span>
          </div>
          <button
            type="button"
            onClick={onUnlockGrade}
            className="min-h-[42px] px-4 py-2 bg-[#D97706] hover:bg-[#B45309] text-white text-xs sm:text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            فتح مستوى {activeLevelCode} الآن
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 1: QUEST MAP — Subject Tabs & Sequential Adventure Stations */}
      {/* ================================================================= */}
      {stage === 'map' && (
        <div className="space-y-5">
          {/* Subject Tabs Bar */}
          <div className="bg-white border border-[#DBEAFE] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1D4ED8] flex items-center gap-2">
                  <Compass className="w-5 h-5 shrink-0" />
                  <span>خريطة مغامرة الدروس ({activeLevelCode})</span>
                </h2>
                <p className="text-xs sm:text-sm text-[#52605B] mt-0.5">
                  اختر مادة ثم افتح أي محطة لتقرأ بطاقة الأسرار وتكسب نجوم التحدي!
                </p>
              </div>
              <span className="text-xs font-semibold text-[#52605B] tabular-nums">
                {lessons.length} محطة رسمية
              </span>
            </div>

            {isLoadingLessons ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-[#1D4ED8]">
                <Loader2 className="w-7 h-7 animate-spin" />
                <span className="text-xs sm:text-sm font-semibold">
                  جارٍ تجهيز محطات مغامرة {activeLevelCode}...
                </span>
              </div>
            ) : fetchError ? (
              <div className="p-5 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/25 text-center space-y-3">
                <p className="text-xs sm:text-sm font-semibold text-[#991B1B]">{fetchError}</p>
                <button
                  type="button"
                  onClick={() => loadLessonsForLevel(activeLevelCode)}
                  className="min-h-[40px] px-4 py-2 bg-[#1D4ED8] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة التحميل</span>
                </button>
              </div>
            ) : subjectSummaries.length === 0 ? (
              <div className="p-6 text-center text-xs sm:text-sm text-[#52605B] bg-[#FAF8F5] rounded-xl border border-[#E5DFD3]">
                لا توجد محطات مسجلة لهذا المستوى حالياً.
              </div>
            ) : (
              <>
                {/* Cycle Banner: Primary vs Middle */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-gradient-to-r from-[#EFF6FF] via-white to-[#F0FDF4] border border-[#BFDBFE] rounded-xl text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#1E3A8A]">
                    <span className="text-base" aria-hidden="true">
                      {activeLevelCode.endsWith('AP') ? '🎒' : '🎓'}
                    </span>
                    <span>
                      {activeLevelCode.endsWith('AP')
                        ? 'الطور الابتدائي (1AP إلى 5AP) · مناهج الجيل الثاني'
                        : 'الطور المتوسط (1AM إلى 4AM) · مناهج الجيل الثاني'}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#52605B]">
                    المستوى: {activeLevelCode}
                  </span>
                </div>

                {/* 1. Rich Subject Cards with Progress Bars (0% to 100%) */}
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-[#1A2421]">
                    اختر المادة الدراسية (مع نسبة إنجاز الدروس):
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {subjectSummaries.map((sub) => {
                      const active = sub.subject === selectedSubject;
                      const theme = getSubjectTheme(sub.subject);
                      const percent =
                        sub.total > 0 ? Math.round((sub.completed / sub.total) * 100) : 0;

                      return (
                        <button
                          key={sub.subject}
                          type="button"
                          onClick={() => {
                            setSelectedSubject(sub.subject);
                            setSelectedTerm('الفصل الأول');
                          }}
                          className={`p-3 rounded-2xl border-2 text-right transition-all flex flex-col justify-between gap-2 cursor-pointer shadow-xs ${
                            active
                              ? `${theme.activeButtonClass} shadow-md scale-[1.01]`
                              : 'bg-white border-[#E5DFD3] hover:border-[#94A3B8] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xl" aria-hidden="true">
                              {theme.icon}
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                                active ? 'bg-white/20 text-white' : 'bg-[#FAF8F5] text-[#52605B]'
                              }`}
                            >
                              {percent}%
                            </span>
                          </div>

                          <div>
                            <span
                              className={`block font-serif text-xs sm:text-sm font-black leading-snug truncate ${
                                active ? 'text-white' : 'text-[#1A2421]'
                              }`}
                            >
                              {sub.subject}
                            </span>
                            <span
                              className={`text-[10px] tabular-nums block ${
                                active ? 'text-white/80' : 'text-[#52605B]'
                              }`}
                            >
                              {sub.completed} / {sub.total} محطات
                            </span>
                          </div>

                          {/* Progress bar under each subject */}
                          <div
                            className={`w-full h-1.5 rounded-full overflow-hidden ${
                              active ? 'bg-white/30' : 'bg-[#E2E8F0]'
                            }`}
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                active ? 'bg-white' : theme.badgeBgClass
                              }`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Clear 3-Terms Organization (الفصل الأول، الفصل الثاني، الفصل الثالث) */}
                <div className="pt-3 border-t border-[#E5DFD3] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1A2421] flex items-center gap-1.5">
                      <span>الفصول الدراسية لمادة {selectedSubject}:</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTerm('ALL')}
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        selectedTerm === 'ALL'
                          ? 'bg-[#1D4ED8] text-white'
                          : 'text-[#52605B] hover:text-[#1A2421]'
                      }`}
                    >
                      عرض جميع الفصول ({subjectLessons.length})
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {OFFICIAL_TERMS.map((tName) => {
                      const isSelected = selectedTerm === tName;
                      const meta = TERM_METADATA[tName];
                      const termData = subjectCanonicalTerms[tName];
                      const tTotal = termData?.lessons.length || 0;
                      const tCompleted = termData?.completedCount || 0;
                      const tPercent = tTotal > 0 ? Math.round((tCompleted / tTotal) * 100) : 0;

                      return (
                        <button
                          key={tName}
                          type="button"
                          onClick={() => setSelectedTerm(tName)}
                          className={`p-3.5 rounded-2xl border-2 text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-gradient-to-br from-[#EFF6FF] via-white to-[#DBEAFE]/40 border-[#1D4ED8] shadow-sm ring-1 ring-[#1D4ED8]'
                              : 'bg-white border-[#E5DFD3] hover:border-[#94A3B8] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-lg" aria-hidden="true">
                              {meta.icon}
                            </span>
                            <span className="text-[11px] font-black text-[#1D4ED8] tabular-nums">
                              {tCompleted} / {tTotal} محطة ({tPercent}%)
                            </span>
                          </div>

                          <div>
                            <strong className="block text-xs sm:text-sm font-black text-[#1A2421]">
                              {tName}
                            </strong>
                            <span className="text-[11px] text-[#52605B] block">
                              {meta.season}
                            </span>
                          </div>

                          {/* Term Progress Bar */}
                          <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-l from-[#059669] to-[#1D4ED8] rounded-full transition-all duration-500"
                              style={{ width: `${tPercent}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Adventure Stations Path */}
          {!isLoadingLessons && !fetchError && displayedStations.length > 0 && (
            <div className="relative pr-4 sm:pr-6 space-y-3">
              {/* Vertical Quest Trail Rail */}
              <div
                aria-hidden="true"
                className="absolute top-6 bottom-6 right-[27px] sm:right-[35px] w-0.5 bg-[#DBEAFE]"
              />

              {displayedStations.map((lesson, idx) => {
                const completedRecord = questProgress.completedLessons[lesson.id];
                const isCompleted = Boolean(completedRecord);
                const stationNumber = lesson.lesson_order || idx + 1;
                const isNextSpotlight =
                  !isCompleted &&
                  displayedStations
                    .slice(0, idx)
                    .every((prevLesson) => Boolean(questProgress.completedLessons[prevLesson.id]));

                return (
                  <div key={lesson.id} className="relative flex items-stretch gap-3 sm:gap-4">
                    {/* Station Node Marker */}
                    <div
                      className={`relative z-10 w-10 h-10 sm:w-12 sm:h-12 rounded-2xl border-2 flex items-center justify-center font-black text-sm sm:text-base tabular-nums shrink-0 mt-2 transition-transform ${
                        isCompleted
                          ? 'bg-[#ECFDF5] border-[#059669] text-[#059669] shadow-xs'
                          : isNextSpotlight
                            ? `${activeSubjectTheme.activeButtonClass} shadow-sm`
                            : 'bg-white border-[#CBD5E1] text-[#52605B]'
                      }`}
                    >
                      {isCompleted ? <CheckCircle2 className="w-5 h-5" /> : stationNumber}
                    </div>

                    {/* Station Card */}
                    <button
                      type="button"
                      onClick={() => handleOpenStation(lesson)}
                      className={`flex-1 text-right rounded-2xl border p-4 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer ${
                        isCompleted
                          ? 'bg-white border-[#059669]/35 hover:border-[#059669]'
                          : isNextSpotlight
                            ? `${activeSubjectTheme.pastelBgClass} ${activeSubjectTheme.borderClass} shadow-xs`
                            : 'bg-white border-[#E5DFD3] hover:border-[#94A3B8] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] font-semibold text-[#52605B] flex flex-wrap items-center gap-1.5">
                          <span>المحطة {stationNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{lesson.term}</span>
                          {isCompleted && completedRecord && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#059669] font-bold tabular-nums">
                                أفضل نتيجة {completedRecord.bestAccuracy}%
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-serif text-base sm:text-lg font-bold text-[#1A2421] group-hover:text-[#1D4ED8] leading-snug">
                          {lesson.title}
                        </h3>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        {isCompleted && completedRecord ? (
                          <div className="flex items-center gap-0.5" aria-label={`${completedRecord.stars} نجوم`}>
                            {[1, 2, 3].map((starIdx) => (
                              <Star
                                key={starIdx}
                                className={`w-4 h-4 ${
                                  starIdx <= completedRecord.stars
                                    ? 'text-[#F59E0B] fill-[#F59E0B]'
                                    : 'text-[#CBD5E1]'
                                }`}
                              />
                            ))}
                          </div>
                        ) : null}

                        <span
                          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                            !canUseGrade
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : isCompleted
                                ? 'bg-[#ECFDF5] text-[#065F46] group-hover:bg-[#059669] group-hover:text-white'
                                : 'bg-[#1D4ED8] text-white group-hover:bg-[#1E40AF]'
                          }`}
                        >
                          {!canUseGrade ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>مقفل</span>
                            </>
                          ) : (
                            <>
                              <Gamepad2 className="w-4 h-4" />
                              <span>{isCompleted ? 'إعادة اللعب' : 'افتح البطاقة'}</span>
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}

              {/* ============================================================= */}
              {/* TERM EXAM SIMULATOR TRIGGER (15-Minute Official Term Exam)    */}
              {/* ============================================================= */}
              <div className="pt-4 pr-1 sm:pr-2">
                <div className="bg-gradient-to-br from-[#EFF6FF] via-white to-[#F0FDF4] border-2 border-[#1D4ED8]/30 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 max-w-lg">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1D4ED8] text-white text-[11px] font-black">
                          محاكي الامتحانات الفصلية ⏱️
                        </span>
                        {latestTermExam && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/50 text-[11px] font-bold tabular-nums">
                            آخر نتيجة: {latestTermExam.score.toFixed(1)} / 10 🏆
                          </span>
                        )}
                      </div>
                      <h3 className="font-serif text-lg sm:text-xl font-black text-[#1A2421]">
                        اجتز اختبار {activeCanonicalTerm} التجريبي لمادة {selectedSubject} 📝
                      </h3>
                      <p className="text-xs text-[#52605B] leading-relaxed">
                        اختبار شامل بمؤقت 15 دقيقة وتنقيط فوري من 10 نقاط مع تقرير مفصل بالأخطاء والتصحيح النموذجي خطوة بخطوة لمرافقة الأولياء والتلاميذ.
                      </p>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenExamSimulator) {
                            onOpenExamSimulator(
                              selectedSubject,
                              activeCanonicalTerm,
                              currentTermLessons
                            );
                          }
                        }}
                        className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-black rounded-xl shadow-md inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.02] cursor-pointer"
                      >
                        <span>اجتز اختبار الفصل التجريبي 📝</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 2: STAGE 1 — SURPRISE FLIP CARDS + VOICE + REAL SVG SCENE   */}
      {/* ================================================================= */}
      {stage === 'secret_card' && activeLesson && secretCard && (
        <div className="bg-white border-2 border-[#DBEAFE] rounded-3xl p-5 sm:p-8 space-y-6 shadow-sm max-w-3xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] pb-4">
            <button
              type="button"
              onClick={() => {
                playStudentGameAudio('click');
                setStage('map');
              }}
              className="min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة إلى الخريطة</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="text-xs font-black text-[#D97706] tabular-nums">
                ⚡ {lessonXp} XP
              </span>
              <span className="text-xs font-semibold text-[#52605B]">
                {activeLesson.subject} · {activeLesson.level}
              </span>
            </div>
          </div>

          {/* 3-Stage Mini-Game Progress Strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-[#1D4ED8] text-white rounded-xl px-3 py-2 text-center">
              <span className="block text-[11px] opacity-90">المرحلة 1</span>
              <strong className="text-xs sm:text-sm font-black">بطاقات المفاجآت</strong>
            </div>
            <button
              type="button"
              onClick={() => startMatchingMiniGame(activeLesson)}
              className="bg-[#FAF8F5] hover:bg-[#EFF6FF] border border-[#D6CFC0] text-[#52605B] rounded-xl px-3 py-2 text-center cursor-pointer transition-colors"
            >
              <span className="block text-[11px]">المرحلة 2</span>
              <strong className="text-xs sm:text-sm font-bold">المطابقة السريعة</strong>
            </button>
            <button
              type="button"
              disabled={isPreparingQuiz}
              onClick={() => startLessonChallenge(activeLesson)}
              className="bg-[#FAF8F5] hover:bg-[#EFF6FF] border border-[#D6CFC0] text-[#52605B] rounded-xl px-3 py-2 text-center cursor-pointer transition-colors"
            >
              <span className="block text-[11px]">المرحلة 3</span>
              <strong className="text-xs sm:text-sm font-bold">اختبار البطل</strong>
            </button>
          </div>

          {/* Mini-Game Stage 1: Surprise Flip Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-[#B45309] block">
                  المرحلة الأولى — المس البطاقات لتكتشف أسرار الدرس
                </span>
                <h2 className="font-serif text-xl sm:text-2xl font-black text-[#1A2421]">
                  {activeLesson.title}
                </h2>
              </div>
              <span className="text-xs font-bold text-[#059669] tabular-nums">
                مكتشفة: {flippedSurpriseIds.length} / {surpriseCards.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {surpriseCards.map((sCard) => {
                const isRevealed = flippedSurpriseIds.includes(sCard.id);
                return (
                  <div key={sCard.id} className="flashcard-scene">
                    <button
                      type="button"
                      onClick={() => handleToggleSurpriseCard(sCard.id)}
                      className={`flashcard-inner w-full min-h-[136px] text-right cursor-pointer select-none ${
                        isRevealed ? 'is-flipped' : ''
                      }`}
                    >
                      {/* Front Mystery Face */}
                      <div className="flashcard-face absolute inset-0 rounded-2xl border-2 border-[#93C5FD] bg-gradient-to-br from-[#EFF6FF] via-white to-[#FFFBEB] p-4 flex flex-col items-center justify-center gap-2 text-center shadow-xs hover:border-[#1D4ED8]">
                        <span className="text-3xl leading-none">{sCard.emoji}</span>
                        <span className="text-sm font-black text-[#1E3A8A]">{sCard.label}</span>
                        <span className="text-[11px] font-bold text-[#D97706]">
                          اضغط للفتح (+5 XP)
                        </span>
                      </div>

                      {/* Back Fact Face */}
                      <div className="flashcard-face flashcard-face-back absolute inset-0 rounded-2xl border-2 border-[#34D399] bg-[#ECFDF5] p-4 flex flex-col justify-between text-right">
                        <div className="flex items-center justify-between gap-2 text-xs font-black text-[#065F46]">
                          <span>
                            {sCard.emoji} {sCard.label}
                          </span>
                          <span className="text-[#059669]">تم الكشف ✓</span>
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-[#1A2421] leading-relaxed my-auto">
                          {sCard.fact}
                        </p>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-xl p-3 text-xs sm:text-sm font-bold text-[#92400E] flex items-start gap-2">
              <Star className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <span className="leading-relaxed">{secretCard.goldenTip}</span>
            </div>
          </div>

          {/* ============================================================= */}
          {/* Section: "الشرح المبسط والأمثلة المحلولة 💡"                     */}
          {/* ============================================================= */}
          <div className="bg-gradient-to-b from-[#FFFDF9] via-white to-[#F8FAFC] border-2 border-[#F59E0B]/40 rounded-3xl p-5 sm:p-7 space-y-6 shadow-sm">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/50 text-[#D97706] flex items-center justify-center shrink-0">
                  <Lightbulb className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-serif text-lg sm:text-xl font-black text-[#1A2421]">
                    الشرح المبسط والأمثلة المحلولة 💡
                  </h3>
                  <p className="text-xs text-[#52605B]">
                    طالع القاعدة الذهبية وخطوات التفكير والحل قبل خوض التحدي
                  </p>
                </div>
              </div>

              <span className="text-xs font-bold text-[#B45309] bg-[#FEF3C7] border border-[#F59E0B]/30 px-3 py-1 rounded-xl">
                درس: {activeLesson.title}
              </span>
            </div>

            {/* 1. القاعدة الذهبية (The Golden Rule) */}
            {explanationData?.goldenRule && (
              <div className="bg-gradient-to-r from-[#FEF3C7]/90 via-[#FFFBEB] to-[#FEF9C3]/80 border-2 border-[#F59E0B] rounded-2xl p-4 sm:p-5 shadow-xs space-y-2">
                <div className="flex items-center gap-2 font-black text-xs sm:text-sm text-[#92400E]">
                  <span className="text-lg leading-none">📜</span>
                  <span>القاعدة الذهبية للدرس (احفظها بذكاء)</span>
                </div>
                <p
                  dir="auto"
                  className="font-serif text-base sm:text-lg font-bold text-[#78350F] leading-relaxed whitespace-pre-line"
                >
                  {explanationData.goldenRule}
                </p>
              </div>
            )}

            {/* 2. أمثلة تطبيقية محلولة خطوة بخطوة */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm sm:text-base font-black text-[#1E3A8A] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                  <span>أمثلة تطبيقية محلولة خطوة بخطوة</span>
                </h4>
                <span className="text-xs text-[#52605B] font-semibold tabular-nums">
                  {((explanationData?.examples.length || 0) + extraExamples.length)} أمثلة متوفرة
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {[...(explanationData?.examples || []), ...extraExamples].map((ex, exIdx) => (
                  <div
                    key={ex.id || exIdx}
                    className="bg-white border-2 border-[#BFDBFE]/80 hover:border-[#3B82F6] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs transition-colors"
                  >
                    {/* Card Top: Title & Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                          {exIdx + 1}
                        </span>
                        <h5 className="font-serif text-base font-black text-[#1A2421]">
                          {ex.title}
                        </h5>
                      </div>
                      {ex.badge && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                          {ex.badge}
                        </span>
                      )}
                    </div>

                    {/* SVG Illustration if Math/Science */}
                    {ex.svgIllustration && (
                      <div
                        className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-2 max-w-sm mx-auto overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[160px] [&_svg]:mx-auto select-none"
                        dangerouslySetInnerHTML={{ __html: sanitizeSvgDiagram(ex.svgIllustration) }}
                      />
                    )}

                    {/* Step 1: Question */}
                    <div className="bg-[#EFF6FF]/70 border border-[#BFDBFE] rounded-xl p-3 space-y-1">
                      <span className="text-xs font-black text-[#1D4ED8] flex items-center gap-1">
                        <span>❓ السؤال المطروح:</span>
                      </span>
                      <p dir="auto" className="font-serif text-sm sm:text-base font-bold text-[#1E3A8A] leading-relaxed">
                        {ex.question}
                      </p>
                    </div>

                    {/* Step 2: Thought Process */}
                    <div className="bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl p-3 space-y-1">
                      <span className="text-xs font-black text-[#B45309] flex items-center gap-1">
                        <span>🧠 طريقة التفكير خطوة بخطوة:</span>
                      </span>
                      <p dir="auto" className="text-xs sm:text-sm text-[#451A03] leading-relaxed whitespace-pre-line font-medium">
                        {ex.thoughtProcess}
                      </p>
                    </div>

                    {/* Step 3: Final Solution */}
                    <div className="bg-[#ECFDF5] border border-[#059669]/40 rounded-xl p-3.5 space-y-1">
                      <span className="text-xs font-black text-[#065F46] flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                        <span>✅ الحل النهائي النموذجي:</span>
                      </span>
                      <p dir="auto" className="font-serif text-sm sm:text-base font-bold text-[#065F46] leading-relaxed whitespace-pre-line">
                        {ex.finalAnswer}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Action Buttons Area: "مثال إضافي للتدريب 🔄" + "انتقل للألعاب والتحديات 🎮" */}
            <div className="pt-2 border-t border-[#E5DFD3] flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                disabled={isGeneratingExtraExample}
                onClick={handleRequestExtraExample}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 bg-white hover:bg-[#EFF6FF] border-2 border-[#1D4ED8] text-[#1D4ED8] text-xs sm:text-sm font-black rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-65 shadow-xs"
              >
                {isGeneratingExtraExample ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ إعداد مثال جديد...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>مثال إضافي للتدريب 🔄</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => startMatchingMiniGame(activeLesson)}
                className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-black rounded-xl inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>انتقل للألعاب والتحديات 🎮</span>
              </button>
            </div>
          </div>

          {/* Real Interactive SVG Illustration Stage */}
          <InteractiveLessonVisual
            lesson={activeLesson}
            canUseGrade={canUseGrade}
            onUnlockGrade={onUnlockGrade}
            onFetchAiVisual={onFetchLessonInteractive}
          />

          {/* Expandable Full Official Lesson Text */}
          <div className="border border-[#E5DFD3] rounded-2xl overflow-hidden">
            <div className="w-full min-h-[46px] px-4 py-2 bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowFullLessonText((prev) => !prev)}
                className="flex-1 text-right text-xs sm:text-sm font-bold text-[#1A2421] inline-flex items-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                <span>قراءة النص الرسمي الكامل للدرس</span>
                {showFullLessonText ? (
                  <ChevronUp className="w-4 h-4 text-[#52605B]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#52605B]" />
                )}
              </button>
            </div>

            {showFullLessonText && (
              <div
                dir="auto"
                className="p-4 sm:p-5 bg-white font-serif text-sm sm:text-base text-[#1A2421] leading-[2] whitespace-pre-line border-t border-[#E5DFD3]"
              >
                {activeLesson.content}
              </div>
            )}
          </div>

          {/* Mini-Game Stage Progression Footer */}
          <div className="pt-2 flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => startMatchingMiniGame(activeLesson)}
                className="min-h-[52px] px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm sm:text-base font-black rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Zap className="w-5 h-5" />
                <span>المرحلة 2: تحدي المطابقة السريعة</span>
              </button>

              <button
                type="button"
                disabled={isPreparingFlashcards || isPreparingQuiz}
                onClick={() => openLessonFlashcards(activeLesson)}
                className="min-h-[52px] px-5 py-3 bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#F59E0B] text-[#92400E] text-sm sm:text-base font-black rounded-2xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isPreparingFlashcards ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>جارٍ تجهيز البطاقات...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5 text-[#D97706]" />
                    <span>مراجعة البطاقات الموسعة</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 2A: STAGE 2 — SPEED MATCHING GAME (4 PAIRS + XP + COMBO 🔥)  */}
      {/* ================================================================= */}
      {stage === 'matching' && activeLesson && (
        <div className="bg-white border-2 border-[#DBEAFE] rounded-3xl p-5 sm:p-8 space-y-6 shadow-sm max-w-3xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] pb-4">
            <button
              type="button"
              onClick={() => {
                playStudentGameAudio('click');
                setStage('secret_card');
              }}
              className="min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>المرحلة 1</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs sm:text-sm font-black text-[#D97706] tabular-nums">
                ⚡ {lessonXp} XP
              </span>
              <span
                className={`text-xs sm:text-sm font-black tabular-nums ${
                  matchCombo >= 2 ? 'text-[#EA580C]' : 'text-[#52605B]'
                }`}
              >
                Combo 🔥 x{matchCombo}
              </span>
              <span className="text-xs font-bold text-[#059669] tabular-nums">
                {matchedPairIds.length} / {matchingPairs.length} أزواج
              </span>
            </div>
          </div>

          <div className="text-center space-y-1">
            <span className="text-xs font-bold text-[#1D4ED8]">
              المرحلة 2 — تحدي المطابقة السريعة
            </span>
            <h3 className="font-serif text-xl sm:text-2xl font-black text-[#1A2421]">
              طابق كل عنصر بما يناسبه لتختفي البطاقات!
            </h3>
          </div>

          {matchedPairIds.length < matchingPairs.length ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Column A: Left Prompts */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#52605B] px-1">
                  المفهوم أو السؤال
                </div>
                {matchingPairs.map((pair) => {
                  const isMatched = matchedPairIds.includes(pair.id);
                  const isSelected = selectedLeftPairId === pair.id;
                  const isMismatch = mismatchPairFlash?.left === pair.id;

                  return (
                    <button
                      key={`left_${pair.id}`}
                      type="button"
                      disabled={isMatched}
                      onClick={() => handleSelectLeftPair(pair.id)}
                      className={`w-full min-h-[64px] p-3.5 rounded-2xl border-2 text-right text-xs sm:text-sm font-bold transition-all duration-300 cursor-pointer ${
                        isMatched
                          ? 'opacity-0 scale-75 pointer-events-none border-transparent'
                          : isMismatch
                            ? 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B] quest-heart-shake'
                            : isSelected
                              ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1E3A8A] shadow-xs scale-[1.01]'
                              : 'bg-[#FAF8F5] hover:bg-[#EFF6FF]/60 border-[#D6CFC0] text-[#1A2421]'
                      }`}
                    >
                      <span dir="auto" className="leading-snug block">
                        {pair.leftPrompt}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Column B: Shuffled Answers */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#52605B] px-1">
                  الإجابة المطابقة
                </div>
                {shuffledRightPairs.map((pair) => {
                  const isMatched = matchedPairIds.includes(pair.id);
                  const isSelected = selectedRightPairId === pair.id;
                  const isMismatch = mismatchPairFlash?.right === pair.id;

                  return (
                    <button
                      key={`right_${pair.id}`}
                      type="button"
                      disabled={isMatched}
                      onClick={() => handleSelectRightPair(pair.id)}
                      className={`w-full min-h-[64px] p-3.5 rounded-2xl border-2 text-right text-xs sm:text-sm font-bold transition-all duration-300 cursor-pointer ${
                        isMatched
                          ? 'opacity-0 scale-75 pointer-events-none border-transparent'
                          : isMismatch
                            ? 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B] quest-heart-shake'
                            : isSelected
                              ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46] shadow-xs scale-[1.01]'
                              : 'bg-white hover:bg-[#ECFDF5]/60 border-[#CBD5E1] text-[#1A2421]'
                      }`}
                    >
                      <span dir="auto" className="leading-snug block">
                        {pair.rightAnswer}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-gradient-to-br from-[#ECFDF5] via-white to-[#FFFBEB] border-2 border-[#34D399] rounded-2xl p-6 text-center space-y-4">
              <div className="text-4xl leading-none">🔥🏆</div>
              <h4 className="font-serif text-xl sm:text-2xl font-black text-[#065F46]">
                رائع! طابقت كل البطاقات بنجاح
              </h4>
              <p className="text-xs sm:text-sm text-[#52605B]">
                أعلى سلسلة انتصارات: <strong className="text-[#EA580C]">x{bestCombo} Combo</strong>{' '}
                · رصيدك الآن <strong className="text-[#D97706]">{lessonXp} XP</strong>
              </p>
              <button
                type="button"
                disabled={isPreparingQuiz}
                onClick={() => startLessonChallenge(activeLesson)}
                className="min-h-[50px] px-7 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm sm:text-base font-black rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                {isPreparingQuiz ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>جارٍ تجهيز اختبار البطل...</span>
                  </>
                ) : (
                  <>
                    <Trophy className="w-5 h-5" />
                    <span>المرحلة 3: اختبار البطل النهائي (3 أسئلة)</span>
                  </>
                )}
              </button>
            </div>
          )}

          {matchedPairIds.length < matchingPairs.length && (
            <div className="flex justify-end pt-2 border-t border-[#E5DFD3]">
              <button
                type="button"
                disabled={isPreparingQuiz}
                onClick={() => startLessonChallenge(activeLesson)}
                className="min-h-[42px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#EFF6FF] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1D4ED8] cursor-pointer"
              >
                الانتقال لاختبار البطل النهائي →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 2B: QUICK REVIEW FLASHCARDS ("بطاقات المراجعة السريعة")    */}
      {/* ================================================================= */}
      {stage === 'flashcards' && activeLesson && flashcards[flashcardIdx] && (() => {
        const currentCard = flashcards[flashcardIdx];
        const isMastered = masteredCardIds.includes(currentCard.id);
        return (
          <div className="bg-white border-2 border-[#FDE68A] rounded-3xl p-5 sm:p-8 space-y-5 shadow-sm max-w-3xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] pb-4">
              <button
                type="button"
                onClick={() => setStage('secret_card')}
                className="min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#1A2421] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة لبطاقة الأسرار</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#B45309] tabular-nums">
                  بطاقة {flashcardIdx + 1} من {flashcards.length}
                </span>
                <span className="text-xs font-semibold text-[#059669] bg-[#ECFDF5] border border-[#6EE7B7] px-2.5 py-0.5 rounded-lg tabular-nums">
                  متقنة: {masteredCardIds.length}/{flashcards.length}
                </span>
              </div>
            </div>

            {/* Interactive 3D Flippable Card */}
            <div className="flashcard-scene">
              <div
                onClick={() => setIsFlashcardFlipped((prev) => !prev)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsFlashcardFlipped((prev) => !prev);
                  }
                }}
                aria-label="اضغط لقلب البطاقة وإظهار الإجابة"
                className={`flashcard-inner min-h-[250px] sm:min-h-[280px] cursor-pointer select-none ${
                  isFlashcardFlipped ? 'is-flipped' : ''
                }`}
              >
                {/* Front Face (Question) */}
                <div
                  style={{
                    borderColor: activeSubjectTheme.borderHex,
                    backgroundColor: activeSubjectTheme.pastelHex,
                  }}
                  className="flashcard-face absolute inset-0 rounded-3xl border-2 p-6 sm:p-8 flex flex-col justify-between shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      style={{
                        backgroundColor: activeSubjectTheme.primaryHex,
                        color: '#FFFFFF',
                      }}
                      className="px-3 py-1 rounded-xl text-xs font-black"
                    >
                      ❓ السؤال — {activeLesson.subject}
                    </span>
                    <span className="text-[11px] font-bold text-[#52605B]">
                      اضغط على البطاقة لقلبها 🔄
                    </span>
                  </div>

                  <p
                    dir="auto"
                    className="font-serif text-xl sm:text-2xl font-black text-[#1A2421] text-center leading-relaxed my-auto py-4"
                  >
                    {currentCard.front}
                  </p>

                  <div className="flex items-center justify-center">
                    <span className="text-xs font-bold text-[#1D4ED8] bg-white px-4 py-1.5 rounded-xl border border-[#DBEAFE]">
                      إظهار الإجابة في الخلف 👆
                    </span>
                  </div>
                </div>

                {/* Back Face (Answer) */}
                <div className="flashcard-face flashcard-face-back absolute inset-0 rounded-3xl border-2 border-[#059669] bg-gradient-to-br from-[#ECFDF5] via-white to-[#FFFBEB] p-6 sm:p-8 flex flex-col justify-between shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-3 py-1 rounded-xl bg-[#059669] text-white text-xs font-black">
                      ✅ الإجابة النموذجية
                    </span>
                    <span className="text-[11px] font-bold text-[#52605B]">
                      اضغط للعودة للسؤال 🔄
                    </span>
                  </div>

                  <div className="my-auto py-3 space-y-2.5 text-center">
                    <p
                      dir="auto"
                      className="font-serif text-lg sm:text-2xl font-bold text-[#065F46] leading-relaxed"
                    >
                      {currentCard.back}
                    </p>
                    {currentCard.tip && (
                      <p className="text-xs font-semibold text-[#92400E] bg-[#FEF3C7]/75 border border-[#F59E0B]/30 rounded-xl px-3 py-1.5 inline-block">
                        💡 {currentCard.tip}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-center">
                    <span className="text-xs font-bold text-[#065F46]">
                      هل استوعبت هذه الفكرة؟
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={flashcardIdx === 0}
                  onClick={() => {
                    setFlashcardIdx((prev) => Math.max(0, prev - 1));
                    setIsFlashcardFlipped(false);
                  }}
                  className="min-h-[42px] px-3.5 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] disabled:opacity-45 border border-[#D6CFC0] rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFlashcardFlipped((prev) => !prev)}
                  className="min-h-[42px] px-4 py-2 bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#93C5FD] text-[#1D4ED8] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>اقلب البطاقة</span>
                </button>

                <button
                  type="button"
                  disabled={flashcardIdx + 1 >= flashcards.length}
                  onClick={() => {
                    setFlashcardIdx((prev) => Math.min(flashcards.length - 1, prev + 1));
                    setIsFlashcardFlipped(false);
                  }}
                  className="min-h-[42px] px-3.5 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] disabled:opacity-45 border border-[#D6CFC0] rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">

                <button
                  type="button"
                  onClick={shuffleFlashcards}
                  className="min-h-[36px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#52605B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>خلط</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMasteredCardIds((prev) =>
                      prev.includes(currentCard.id)
                        ? prev.filter((id) => id !== currentCard.id)
                        : [...prev, currentCard.id]
                    );
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    isMastered
                      ? 'bg-[#059669] text-white border-[#059669]'
                      : 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7] hover:bg-[#D1FAE5]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isMastered ? 'تم حفظها ✓' : 'حفظتها'}</span>
                </button>
              </div>
            </div>

            {/* Jump straight to Quiz CTA */}
            <div className="pt-2 border-t border-[#E5DFD3] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#52605B]">
                أنهيت المراجعة السريعة؟ اختبر معلوماتك الآن واربح النجوم!
              </span>
              <button
                type="button"
                disabled={isPreparingQuiz}
                onClick={() => startLessonChallenge(activeLesson)}
                className="min-h-[44px] px-5 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-black rounded-xl inline-flex items-center gap-2 cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>ابدأ التحدي الآن</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* STATE 3: STAGE 3 — HERO QUIZ (3 QUESTIONS & 3 HEARTS)             */}
      {/* ================================================================= */}
      {stage === 'playing' && activeLesson && activeQuestion && (
        <div className="bg-white border-2 border-[#DBEAFE] rounded-3xl p-5 sm:p-8 space-y-6 shadow-sm max-w-3xl mx-auto">
          {/* Top Game HUD: Progress + XP + 3 Hearts */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  playStudentGameAudio('click');
                  setStage('matching');
                }}
                className="min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] rounded-xl text-xs font-bold text-[#52605B] cursor-pointer"
              >
                المرحلة 2
              </button>
              <div className="text-xs sm:text-sm font-bold text-[#1D4ED8] tabular-nums">
                اختبار البطل · {currentIdx + 1} من {questions.length}
              </div>
              <span className="text-xs font-black text-[#D97706] tabular-nums">
                ⚡ {lessonXp} XP
              </span>
            </div>

            {/* 3 Hearts Display */}
            <div
              className={`flex items-center gap-1.5 bg-[#FEF2F2] border border-[#DC2626]/20 px-3 py-1.5 rounded-xl ${
                heartLostShake ? 'quest-heart-shake' : ''
              }`}
              aria-label={`الأرواح المتبقية: ${hearts} من 3`}
            >
              {[1, 2, 3].map((heartNum) => (
                <Heart
                  key={heartNum}
                  className={`w-5 h-5 transition-transform duration-200 ${
                    heartNum <= hearts
                      ? 'text-[#DC2626] fill-[#DC2626] scale-100'
                      : 'text-[#CBD5E1] scale-90'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Segmented Progress Bar */}
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className={`h-2.5 rounded-full transition-colors ${
                  idx < currentIdx
                    ? 'bg-[#059669]'
                    : idx === currentIdx
                      ? 'bg-[#1D4ED8]'
                      : 'bg-[#E5DFD3]'
                }`}
              />
            ))}
          </div>

          {/* Question Stem */}
          <div className="space-y-4">
            <h3
              dir="auto"
              className="font-serif text-lg sm:text-2xl font-bold text-[#1A2421] leading-relaxed"
            >
              {activeQuestion.question}
            </h3>

            {/* Answer Choices */}
            <div
              className={`grid gap-3 ${
                activeQuestion.type === 'true_false'
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1'
              }`}
            >
              {activeQuestion.options.map((opt, oIdx) => {
                const isSelected = selectedOption === opt;
                const isCorrectOpt = opt.trim() === activeQuestion.correctAnswer.trim();

                let optionClasses =
                  'bg-[#FAF8F5] border-[#D6CFC0] text-[#1A2421] hover:bg-[#EFF6FF] hover:border-[#1D4ED8]';
                if (isAnswerChecked) {
                  if (isCorrectOpt) {
                    optionClasses = 'bg-[#ECFDF5] border-[#059669] text-[#065F46] font-bold';
                  } else if (isSelected) {
                    optionClasses = 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B] font-bold';
                  } else {
                    optionClasses = 'bg-[#FAF8F5] border-[#E5DFD3] text-[#71717A] opacity-65';
                  }
                }

                return (
                  <button
                    key={oIdx}
                    type="button"
                    disabled={isAnswerChecked}
                    onClick={() => handleSelectOption(opt)}
                    className={`min-h-[54px] w-full text-right p-4 rounded-2xl border-2 text-sm sm:text-base font-semibold transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${optionClasses}`}
                  >
                    <span dir="auto" className="leading-snug">
                      {opt}
                    </span>
                    {isAnswerChecked && isCorrectOpt && (
                      <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
                    )}
                    {isAnswerChecked && isSelected && !isCorrectOpt && (
                      <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Instant Answer Feedback + Next Button */}
          {isAnswerChecked && (
            <div
              className={`rounded-2xl p-4 border space-y-3 ${
                selectedOption?.trim() === activeQuestion.correctAnswer.trim()
                  ? 'bg-[#ECFDF5] border-[#059669]/35 text-[#065F46]'
                  : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]'
              }`}
            >
              <div className="font-bold text-sm sm:text-base">
                {selectedOption?.trim() === activeQuestion.correctAnswer.trim()
                  ? 'أحسنت! إجابة صحيحة (+20 XP) 🎉'
                  : hearts <= 0
                    ? 'انتهت القلوب الثلاثة! يمكنك إعادة المحاولة لتتقن الدرس 💪'
                    : 'إجابة غير موفقة — خسرت قلباً واحداً 💔'}
              </div>
              <p className="text-xs sm:text-sm leading-relaxed opacity-95">
                {activeQuestion.explanation}
              </p>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="min-h-[44px] px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  <span>
                    {hearts <= 0
                      ? 'عرض النتيجة'
                      : currentIdx + 1 < questions.length
                        ? 'السؤال التالي'
                        : 'إنهاء التحدي وإظهار النتيجة'}
                  </span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 4: VICTORY — Confetti Celebration + Stars & Total XP         */}
      {/* ================================================================= */}
      {stage === 'victory' && activeLesson && (
        <div className="bg-gradient-to-b from-[#FFFBEB] via-white to-[#ECFDF5]/40 border-2 border-[#F59E0B] rounded-3xl p-6 sm:p-10 text-center space-y-6 shadow-md max-w-2xl mx-auto relative overflow-hidden">
          {/* Falling Confetti & Stars Celebration */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="quest-confetti-piece absolute top-0 left-[8%] text-xl">🌟</span>
            <span className="quest-confetti-piece absolute top-0 left-[22%] text-lg delay-150">✨</span>
            <span className="quest-confetti-piece absolute top-0 left-[38%] text-xl delay-300">🎉</span>
            <span className="quest-confetti-piece absolute top-0 left-[54%] text-lg delay-75">⭐</span>
            <span className="quest-confetti-piece absolute top-0 left-[70%] text-xl delay-500">🏆</span>
            <span className="quest-confetti-piece absolute top-0 left-[86%] text-lg delay-200">🎊</span>
          </div>

          <div className="relative z-10 space-y-2 pt-2">
            <div className="w-16 h-16 rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/50 flex items-center justify-center mx-auto text-[#D97706]">
              <Trophy className="w-9 h-9" />
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-black text-[#92400E]">
              أبدعت يا بطل! فزت بمغامرة الدرس
            </h2>
            <p className="text-xs sm:text-sm text-[#52605B]">
              أنهيت مراحل «{activeLesson.title}» بنجاح وحافظت على {hearts} من القلوب!
            </p>
          </div>

          {/* Earned Stars */}
          <div className="relative z-10 flex items-center justify-center gap-2">
            {[1, 2, 3].map((idx) => (
              <Star
                key={idx}
                className={`w-10 h-10 ${
                  idx <= lastVictoryStars
                    ? 'text-[#F59E0B] fill-[#F59E0B] quest-float-star'
                    : 'text-[#CBD5E1]'
                }`}
              />
            ))}
          </div>

          <div className="relative z-10 grid grid-cols-3 gap-3 max-w-md mx-auto">
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3">
              <span className="text-[11px] text-[#52605B] block">الإجابات الصحيحة</span>
              <strong className="text-lg font-black text-[#059669] tabular-nums">
                {correctCount}/{questions.length}
              </strong>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3">
              <span className="text-[11px] text-[#52605B] block">نسبة الدقة</span>
              <strong className="text-lg font-black text-[#1D4ED8] tabular-nums">
                {lastVictoryAccuracy}%
              </strong>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3">
              <span className="text-[11px] text-[#52605B] block">مجموع النقاط</span>
              <strong className="text-lg font-black text-[#D97706] tabular-nums">
                +{Math.max(20, lessonXp)} XP
              </strong>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                playStudentGameAudio('click');
                setStage('map');
              }}
              className="min-h-[46px] px-6 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-bold rounded-xl inline-flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Award className="w-4 h-4" />
              <span>متابعة المغامرة</span>
            </button>
            <button
              type="button"
              onClick={() => startLessonChallenge(activeLesson)}
              className="min-h-[46px] px-5 py-2.5 bg-white hover:bg-[#FAF8F5] border border-[#D6CFC0] text-[#1A2421] text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة اختبار البطل</span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* STATE 5: GAME OVER — 0 Hearts Recovery                            */}
      {/* ================================================================= */}
      {stage === 'game_over' && activeLesson && (
        <div className="bg-white border-2 border-[#EA580C]/40 rounded-3xl p-6 sm:p-10 text-center space-y-5 shadow-sm max-w-xl mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-[#FFF7ED] border border-[#EA580C]/35 flex items-center justify-center mx-auto text-[#EA580C]">
            <Flame className="w-9 h-9" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl font-black text-[#9A3412]">
              انتهت الأرواح الثلاثة هذه المرة!
            </h2>
            <p className="text-xs sm:text-sm text-[#52605B] leading-relaxed">
              لا بأس أبداً — الأبطال يتعلمون من المحاولة! راجع بطاقة أسرار «{activeLesson.title}» بسرعة وجرّب التحدي من جديد.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => startLessonChallenge(activeLesson)}
              className="min-h-[46px] px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>حاول مجدداً بـ 3 قلوب</span>
            </button>
            <button
              type="button"
              onClick={() => setStage('secret_card')}
              className="min-h-[46px] px-5 py-2.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#1A2421] text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>مراجعة بطاقة الأسرار</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
