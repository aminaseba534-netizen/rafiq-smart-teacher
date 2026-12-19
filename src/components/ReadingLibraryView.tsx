import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Loader2,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  ReadingCategoryKey,
  ReadingStoryItem,
} from '../types';
import {
  READING_CATEGORIES,
  buildFallbackReadingStory,
  loadReadingHistory,
  loadReadingXp,
  saveReadingXp,
  saveToReadingHistory,
} from '../utils/readingLibraryFallback';
import { playStudentGameAudio } from '../utils/studentQuestProgress';
import { OFFICIAL_LEVEL_CODES, type OfficialLevelCode } from '../constants/grades';

interface ReadingLibraryViewProps {
  initialLevel?: string;
  studentName?: string;
  onBack: () => void;
  onAddStudentPoints?: (points: number, reason: string) => void;
  onFetchStory?: (category: ReadingCategoryKey, level: string, seed: number) => Promise<ReadingStoryItem | null>;
}

export const ReadingLibraryView: React.FC<ReadingLibraryViewProps> = ({
  initialLevel = '4AP',
  studentName,
  onBack,
  onAddStudentPoints,
  onFetchStory,
}) => {
  const [selectedLevel, setSelectedLevel] = useState<string>(initialLevel);
  const [selectedCategory, setSelectedCategory] = useState<ReadingCategoryKey>('heritage');
  const [currentStory, setCurrentStory] = useState<ReadingStoryItem | null>(null);
  const [isLoadingStory, setIsLoadingStory] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isChallengeSubmitted, setIsChallengeSubmitted] = useState(false);
  const [fontSizeLevel, setFontSizeLevel] = useState<'normal' | 'large' | 'xlarge'>('large');
  const [readingXp, setReadingXp] = useState<number>(() => loadReadingXp());
  const [copiedShareMsg, setCopiedShareMsg] = useState(false);
  const [generationCount, setGenerationCount] = useState(0);

  const activeCategoryMeta =
    READING_CATEGORIES.find((c) => c.key === selectedCategory) || READING_CATEGORIES[0];

  const displayName = studentName?.trim() || 'بطل المطالعة';

  const fetchOrGenerateStory = async (
    category: ReadingCategoryKey,
    level: string,
    seedNum: number
  ) => {
    setIsLoadingStory(true);
    setSelectedAnswer(null);
    setIsChallengeSubmitted(false);

    try {
      let story: ReadingStoryItem | null = null;
      if (onFetchStory) {
        story = await onFetchStory(category, level, seedNum);
      }
      if (!story) {
        story = buildFallbackReadingStory(category, level, seedNum);
      }

      setCurrentStory(story);
      saveToReadingHistory(story);
    } catch {
      const fallback = buildFallbackReadingStory(category, level, seedNum);
      setCurrentStory(fallback);
    } finally {
      setIsLoadingStory(false);
    }
  };

  useEffect(() => {
    fetchOrGenerateStory(selectedCategory, selectedLevel, generationCount);
  }, [selectedCategory, selectedLevel]);

  const handleNextStory = () => {
    playStudentGameAudio('click');
    setGenerationCount((c) => c + 1);
    fetchOrGenerateStory(selectedCategory, selectedLevel, generationCount + 1);
  };

  const handleAnswerSelect = (option: string) => {
    if (isChallengeSubmitted) return;
    playStudentGameAudio('click');
    setSelectedAnswer(option);
  };

  const handleSubmitChallenge = () => {
    if (!currentStory || !selectedAnswer || isChallengeSubmitted) return;
    setIsChallengeSubmitted(true);
    const isCorrect = selectedAnswer.trim() === currentStory.challenge.correctAnswer.trim();

    if (isCorrect) {
      playStudentGameAudio('fanfare');
      const reward = currentStory.challenge.xpReward || 15;
      const nextXp = readingXp + reward;
      setReadingXp(nextXp);
      saveReadingXp(nextXp);

      if (onAddStudentPoints) {
        onAddStudentPoints(reward, `تحدي مطالعة: ${currentStory.title}`);
      }
    } else {
      playStudentGameAudio('wrong');
    }
  };

  const handlePrintStory = () => {
    if (!currentStory) return;
    const prevTitle = document.title;
    document.title = `مطالعة-${currentStory.title}-${selectedLevel}`.replace(/[\\/:*?"<>|]/g, '-');
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleShareStory = () => {
    if (!currentStory) return;
    const text = `📖 قرأت للتو قصة رائعة بعنوان: «${currentStory.title}» في مكتبة المطالعة الذكية!\nالمستوى: ${selectedLevel}\nالقسم: ${currentStory.categoryLabel}\nالعبرة: ${currentStory.moralLesson || ''}`;

    if (navigator.share) {
      navigator.share({ title: currentStory.title, text }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedShareMsg(true);
        setTimeout(() => setCopiedShareMsg(false), 3000);
      });
    }
  };

  const fontClass =
    fontSizeLevel === 'xlarge'
      ? 'text-lg sm:text-2xl leading-[2.6]'
      : fontSizeLevel === 'large'
        ? 'text-base sm:text-xl leading-[2.3]'
        : 'text-sm sm:text-base leading-[2.1]';

  return (
    <div dir="rtl" className="space-y-6">
      {/* Top Header & Breadcrumb */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] px-3.5 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة للرئيسية</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/50 text-xs font-black text-[#92400E] shadow-2xs tabular-nums">
            <Trophy className="w-4 h-4 text-[#D97706]" />
            <span>رصيد المطالعة:</span>
            <span className="text-sm font-black">{readingXp} XP</span>
          </div>

          <button
            type="button"
            onClick={handleShareStory}
            className="min-h-[38px] px-3 py-1.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border border-[#93C5FD] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{copiedShareMsg ? 'تم النسخ!' : 'مشاركة'}</span>
          </button>
        </div>
      </div>

      {/* Hero Welcome Banner */}
      <div className="bg-gradient-to-r from-[#065F46] via-[#047857] to-[#1E3A8A] text-white rounded-3xl p-6 sm:p-8 shadow-lg relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-12 -left-12 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-12 -right-12 w-48 h-48 bg-amber-400/20 rounded-full blur-2xl pointer-events-none"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-xs font-bold text-white/95">
              <span>📚🌟 ركن المطالعة والثقافة العامة</span>
              <span aria-hidden="true">·</span>
              <span>نصوص مشكولة وقاموس البطل وتحديات تفاعلية</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-black leading-tight">
              أهلاً بك يا {displayName} في واحة القراءة الذكية!
            </h1>
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
              اختر قسمك المفضل واستمتع بقراءة حكايات ومقالات متجددة بلا نهاية، مشكولة بالحركات لتنمية فصاحة اللسان وإثراء الرصيد اللغوي للتعبير الكتابي.
            </p>
          </div>

          {/* Quick Level Selector Bar */}
          <div className="bg-white/10 backdrop-blur-md border border-white/25 rounded-2xl p-4 text-center shrink-0 space-y-2">
            <span className="text-xs font-semibold text-white/90 block">
              اختر المستوى الدراسي المناسب:
            </span>
            <div className="grid grid-cols-5 gap-1.5 max-w-[280px]">
              {OFFICIAL_LEVEL_CODES.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSelectedLevel(lvl)}
                  className={`py-1 rounded-lg text-xs font-black transition-all cursor-pointer tabular-nums ${
                    selectedLevel === lvl
                      ? 'bg-white text-[#065F46] shadow-sm scale-105'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 4 CATEGORY CARDS                                                 */}
      {/* ================================================================= */}
      <div className="space-y-2">
        <h2 className="text-xs sm:text-sm font-bold text-[#1A2421] flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#065F46]" />
          <span>الأقسام المعرفية الأربعة (اضغط للدخول):</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {READING_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => {
                  playStudentGameAudio('click');
                  setSelectedCategory(cat.key);
                }}
                className={`p-4 rounded-2xl border-2 text-right transition-all flex flex-col justify-between gap-3 cursor-pointer shadow-xs ${
                  isSelected
                    ? `bg-gradient-to-br ${cat.gradient} ${cat.activeBorderClass} shadow-md scale-[1.01]`
                    : 'bg-white border-[#E5DFD3] hover:border-[#94A3B8] hover:bg-[#FAF8F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl" aria-hidden="true">
                    {cat.icon}
                  </span>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      isSelected ? cat.pillColor : 'bg-[#FAF8F5] text-[#52605B]'
                    }`}
                  >
                    {cat.badge}
                  </span>
                </div>

                <div>
                  <h3
                    className={`font-serif text-sm sm:text-base font-black leading-snug ${
                      isSelected ? cat.accentText : 'text-[#1A2421]'
                    }`}
                  >
                    {cat.title}
                  </h3>
                  <p className="text-[11px] text-[#52605B] mt-1 line-clamp-2 leading-relaxed">
                    {cat.description}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] font-bold pt-1 border-t border-black/5">
                  <span className={isSelected ? cat.accentText : 'text-[#52605B]'}>
                    {isSelected ? 'القسم المفتوح حالياً ✔️' : 'تصفح هذا القسم'}
                  </span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* STORY VIEWER & ARTICLE CANVAS                                     */}
      {/* ================================================================= */}
      <div className="bg-white border-2 border-[#E5DFD3] rounded-3xl p-5 sm:p-8 space-y-6 shadow-sm relative">
        {/* Story Top Controls Strip */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-black shadow-2xs ${activeCategoryMeta.pillColor}`}
            >
              {activeCategoryMeta.title}
            </span>
            <span className="text-xs font-semibold text-[#52605B] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#52605B]" />
              <span>{currentStory?.readingTimeMinutes || 3} دقائق قراءة</span>
            </span>
            <span className="text-xs font-semibold text-[#52605B]">
              · المستوى: {selectedLevel}
            </span>
          </div>

          {/* Reading Font Size & New Story Trigger */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl p-0.5 text-xs font-bold text-[#52605B]">
              <span className="px-2 text-[11px]">حجم الخط:</span>
              <button
                type="button"
                onClick={() => setFontSizeLevel('normal')}
                className={`px-2 py-1 rounded-lg ${fontSizeLevel === 'normal' ? 'bg-[#1D4ED8] text-white' : 'hover:text-[#1A2421]'}`}
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontSizeLevel('large')}
                className={`px-2 py-1 rounded-lg ${fontSizeLevel === 'large' ? 'bg-[#1D4ED8] text-white' : 'hover:text-[#1A2421]'}`}
              >
                A+
              </button>
              <button
                type="button"
                onClick={() => setFontSizeLevel('xlarge')}
                className={`px-2 py-1 rounded-lg ${fontSizeLevel === 'xlarge' ? 'bg-[#1D4ED8] text-white' : 'hover:text-[#1A2421]'}`}
              >
                A++
              </button>
            </div>

            <button
              type="button"
              disabled={isLoadingStory}
              onClick={handleNextStory}
              className="min-h-[38px] px-3.5 py-1.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs font-black rounded-xl inline-flex items-center gap-1.5 transition-transform hover:scale-[1.02] cursor-pointer shadow-xs disabled:opacity-50"
            >
              {isLoadingStory ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>قصة / مقال جديد 🔄</span>
            </button>
          </div>
        </div>

        {/* Loading Overlay State */}
        {isLoadingStory ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#065F46]">
            <Loader2 className="w-8 h-8 animate-spin" />
            <strong className="text-sm sm:text-base font-bold">
              جارٍ إبداع نص مشكول بالحركات وتجهيز الرسم التوضيحي...
            </strong>
            <span className="text-xs text-[#52605B]">
              يتم استخراج المفردات الفصيحة وتحدي الفهم تلقائياً ✨
            </span>
          </div>
        ) : currentStory ? (
          <div className="space-y-6">
            {/* Story Header */}
            <div className="text-center space-y-2 max-w-3xl mx-auto">
              <h2 className="font-serif text-2xl sm:text-3xl font-black text-[#1A2421] leading-snug">
                {currentStory.title}
              </h2>
              {currentStory.moralLesson && (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ECFDF5] border border-[#059669]/30 text-xs font-bold text-[#065F46]">
                  <Sparkles className="w-3.5 h-3.5 text-[#059669]" />
                  <span>{currentStory.moralLesson}</span>
                </div>
              )}
            </div>

            {/* SVG Illustration */}
            {currentStory.svgIllustration && (
              <div
                className="max-w-md mx-auto rounded-2xl border-2 border-[#E5DFD3] overflow-hidden shadow-xs [&_svg]:w-full [&_svg]:h-auto bg-[#FAF8F5] p-2"
                dangerouslySetInnerHTML={{ __html: currentStory.svgIllustration }}
              />
            )}

            {/* Diacritized Story Text */}
            <div className="bg-[#FAF8F5]/80 border border-[#E5DFD3] rounded-2xl p-5 sm:p-8 shadow-2xs">
              <div className={`font-serif text-[#1A2421] whitespace-pre-line text-justify ${fontClass}`}>
                {currentStory.content}
              </div>
            </div>

            {/* ============================================================= */}
            {/* 1. HERO'S DICTIONARY ("قاموس البطل 📖")                       */}
            {/* ============================================================= */}
            <div className="bg-gradient-to-br from-[#FFFBEB] via-white to-[#FEF3C7]/40 border-2 border-[#F59E0B]/70 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#F59E0B]/25 pb-3">
                <div className="flex items-center gap-2">
                  <BookMarked className="w-5 h-5 text-[#D97706]" />
                  <h3 className="font-serif text-base sm:text-lg font-black text-[#92400E]">
                    قاموس البطل 📖 (3 مفردات لغوية وردت في النص):
                  </h3>
                </div>
                <span className="text-xs text-[#B45309] font-bold">
                  وظفها في تعبيرك الكتابي!
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {currentStory.heroDictionary.map((item, idx) => (
                  <div
                    key={idx}
                    className="bg-white border-2 border-[#FDE68A] rounded-xl p-3.5 space-y-2 shadow-2xs hover:border-[#F59E0B] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#FEF3C7] pb-1.5">
                      <span className="font-serif text-base sm:text-lg font-black text-[#B45309]">
                        {item.word}
                      </span>
                      <span className="w-5 h-5 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>

                    <p className="text-xs text-[#1A2421] leading-relaxed">
                      <strong className="text-[#92400E]">المعنى: </strong>
                      {item.meaning}
                    </p>

                    {item.synonyms && item.synonyms.length > 0 && (
                      <div className="text-xs text-[#52605B]">
                        <strong className="text-[#065F46]">المرادفات: </strong>
                        <span>{item.synonyms.join(' · ')}</span>
                      </div>
                    )}

                    {item.exampleSentence && (
                      <p className="text-[11px] text-[#52605B] italic bg-[#FAF8F5] p-2 rounded-lg border border-[#E5DFD3]">
                        «{item.exampleSentence}»
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* ============================================================= */}
            {/* 2. QUICK CHALLENGE QUESTION (+15 XP)                          */}
            {/* ============================================================= */}
            <div className="bg-gradient-to-br from-[#EFF6FF] via-white to-[#DBEAFE]/40 border-2 border-[#3B82F6]/60 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#3B82F6]/25 pb-3">
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-[#2563EB]" />
                  <h3 className="font-serif text-base sm:text-lg font-black text-[#1E3A8A]">
                    تحدي الفهم السريع (+15 XP) 🎯
                  </h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#2563EB] text-white text-xs font-black tabular-nums">
                  +15 نقطة تميز
                </span>
              </div>

              <div className="space-y-3">
                <p className="font-serif text-sm sm:text-base font-bold text-[#1A2421]">
                  {currentStory.challenge.question}
                </p>

                {/* Options List */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {currentStory.challenge.options.map((opt, oIdx) => {
                    const isSelected = selectedAnswer === opt;
                    const isCorrectAnswer =
                      opt.trim() === currentStory.challenge.correctAnswer.trim();

                    let optionStyle =
                      'bg-white border-[#CBD5E1] text-[#1A2421] hover:bg-[#FAF8F5] hover:border-[#94A3B8]';

                    if (isChallengeSubmitted) {
                      if (isCorrectAnswer) {
                        optionStyle = 'bg-[#ECFDF5] border-[#059669] text-[#065F46] font-bold';
                      } else if (isSelected && !isCorrectAnswer) {
                        optionStyle = 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B]';
                      } else {
                        optionStyle = 'bg-white border-[#E2E8F0] text-[#94A3B8] opacity-60';
                      }
                    } else if (isSelected) {
                      optionStyle =
                        'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8] ring-2 ring-[#2563EB]/25 font-bold';
                    }

                    return (
                      <button
                        key={oIdx}
                        type="button"
                        disabled={isChallengeSubmitted}
                        onClick={() => handleAnswerSelect(opt)}
                        className={`p-3.5 rounded-xl border-2 text-right text-xs sm:text-sm font-semibold transition-all flex items-center justify-between gap-3 cursor-pointer ${optionStyle}`}
                      >
                        <span className="leading-snug">{opt}</span>
                        {isChallengeSubmitted && isCorrectAnswer && (
                          <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
                        )}
                        {isChallengeSubmitted && isSelected && !isCorrectAnswer && (
                          <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Submit challenge button */}
                {!isChallengeSubmitted ? (
                  <div className="pt-2 text-left">
                    <button
                      type="button"
                      disabled={!selectedAnswer}
                      onClick={handleSubmitChallenge}
                      className="min-h-[42px] px-6 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-black rounded-xl shadow-xs inline-flex items-center gap-1.5 transition-transform hover:scale-[1.02] cursor-pointer disabled:opacity-40"
                    >
                      <span>تأكيد الإجابة وكسب +15 XP 🚀</span>
                    </button>
                  </div>
                ) : (
                  <div
                    className={`p-3.5 rounded-xl border text-xs sm:text-sm ${
                      selectedAnswer?.trim() === currentStory.challenge.correctAnswer.trim()
                        ? 'bg-[#ECFDF5] border-[#059669]/40 text-[#065F46]'
                        : 'bg-[#FFF7ED] border-[#EA580C]/40 text-[#9A3412]'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5 mb-1">
                      {selectedAnswer?.trim() === currentStory.challenge.correctAnswer.trim() ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                          <span>إجابة صحيحة! أحسنت يا بطل (+15 XP) 🎉</span>
                        </>
                      ) : (
                        <>
                          <HelpCircle className="w-4 h-4 text-[#EA580C]" />
                          <span>توضيح الإجابة النموذجية:</span>
                        </>
                      )}
                    </div>
                    <p className="pr-5 leading-relaxed">
                      {currentStory.challenge.explanation}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Bar */}
            <div className="no-print pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={handlePrintStory}
                className="min-h-[42px] px-4 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#1A2421] border border-[#D6CFC0] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة القصة لتعليقها أو قراءتها ورَقياً 🖨️</span>
              </button>

              <button
                type="button"
                disabled={isLoadingStory}
                onClick={handleNextStory}
                className="min-h-[46px] px-8 py-2.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-black rounded-xl shadow-md inline-flex items-center gap-2 transition-transform hover:scale-[1.02] cursor-pointer disabled:opacity-50"
              >
                {isLoadingStory ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>قصة / مقال جديد بلا حدود 🔄</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
