import React, { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Lightbulb,
  Loader2,
  MousePointerClick,
  Power,
  RefreshCw,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  InteractiveLessonVisualData,
  InteractiveSvgHotspot,
  OfficialLessonText,
} from '../types';
import { sanitizeSvgDiagram } from '../utils/sanitizeSvg';
import {
  buildFallbackInteractiveVisual,
  loadCachedLessonVisual,
  saveCachedLessonVisual,
} from '../utils/interactiveLessonFallback';
import { playStudentGameAudio } from '../utils/studentQuestProgress';

interface InteractiveLessonVisualProps {
  lesson: OfficialLessonText;
  canUseGrade: boolean;
  onUnlockGrade: () => void;
  onFetchAiVisual?: (lesson: OfficialLessonText) => Promise<InteractiveLessonVisualData | null>;
}

const MODE_LABELS: Record<InteractiveLessonVisualData['interactionMode'], string> = {
  electric_circuit: 'محاكاة الدارة الكهربائية التفاعلية',
  anatomy_hotspots: 'المشهد العلمي التفاعلي للدرس',
  math_fraction_geometry: 'مختبر الرياضيات والأشكال التفاعلي',
  geography_map: 'الخريطة والمشهد الجغرافي التفاعلي',
  grammar_structure: 'المشهد التوضيحي التفاعلي للغة',
  general_hotspots: 'الرسم التوضيحي التفاعلي للدرس',
};

const HOTSPOT_BUTTON_COLORS = [
  { active: 'bg-[#1D4ED8] text-white border-[#1D4ED8]', idle: 'bg-white text-[#1A2421] border-[#CBD5E1] hover:bg-[#EFF6FF] hover:border-[#60A5FA]' },
  { active: 'bg-[#059669] text-white border-[#059669]', idle: 'bg-white text-[#1A2421] border-[#CBD5E1] hover:bg-[#ECFDF5] hover:border-[#34D399]' },
  { active: 'bg-[#D97706] text-white border-[#D97706]', idle: 'bg-white text-[#1A2421] border-[#CBD5E1] hover:bg-[#FFFBEB] hover:border-[#FBBF24]' },
  { active: 'bg-[#7C3AED] text-white border-[#7C3AED]', idle: 'bg-white text-[#1A2421] border-[#CBD5E1] hover:bg-[#F5F3FF] hover:border-[#A78BFA]' },
];

export const InteractiveLessonVisual: React.FC<InteractiveLessonVisualProps> = ({
  lesson,
  canUseGrade,
  onUnlockGrade,
  onFetchAiVisual,
}) => {
  const [visualData, setVisualData] = useState<InteractiveLessonVisualData>(() => {
    return loadCachedLessonVisual(lesson.id) || buildFallbackInteractiveVisual(lesson);
  });
  const [selectedHotspotId, setSelectedHotspotId] = useState<string>('h1');
  const [circuitClosed, setCircuitClosed] = useState<boolean>(false);
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);

  useEffect(() => {
    const cached = loadCachedLessonVisual(lesson.id);
    if (cached) {
      setVisualData(cached);
      setSelectedHotspotId(cached.hotspots[0]?.id || 'h1');
      setCircuitClosed(false);
      return;
    }

    const fallback = buildFallbackInteractiveVisual(lesson);
    setVisualData(fallback);
    setSelectedHotspotId(fallback.hotspots[0]?.id || 'h1');
    setCircuitClosed(false);

    if (!canUseGrade || !onFetchAiVisual) {
      return;
    }

    let cancelled = false;
    setIsLoadingAi(true);
    onFetchAiVisual(lesson)
      .then((aiData) => {
        if (cancelled) return;
        if (aiData && aiData.svgDiagram && aiData.hotspots.length > 0) {
          saveCachedLessonVisual(lesson.id, aiData);
          setVisualData(aiData);
          setSelectedHotspotId(aiData.hotspots[0]?.id || 'h1');
          setCircuitClosed(false);
        }
      })
      .catch(() => {
        // Fallback illustration stays rendered cleanly
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAi(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lesson.id]);

  const cleanSvg = useMemo(
    () => sanitizeSvgDiagram(visualData.svgDiagram),
    [visualData.svgDiagram]
  );

  const activeHotspot: InteractiveSvgHotspot | undefined = useMemo(
    () =>
      visualData.hotspots.find((h) => h.id === selectedHotspotId) || visualData.hotspots[0],
    [visualData.hotspots, selectedHotspotId]
  );

  const modeTitle = MODE_LABELS[visualData.interactionMode] || MODE_LABELS.general_hotspots;

  const handleSelectHotspot = (spot: InteractiveSvgHotspot) => {
    setSelectedHotspotId(spot.id);
    if (
      visualData.interactionMode === 'electric_circuit' &&
      (spot.shortTitle.includes('قاطعة') || spot.id === 'h2')
    ) {
      setCircuitClosed((prev) => {
        const next = !prev;
        playStudentGameAudio(next ? 'correct' : 'click');
        return next;
      });
    } else {
      playStudentGameAudio('click');
    }
  };

  const handleSvgDirectClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element | null;
    const group = target?.closest('[data-hotspot]');
    const spotId = group?.getAttribute('data-hotspot');
    if (!spotId) return;
    const found = visualData.hotspots.find((h) => h.id === spotId);
    if (found) {
      handleSelectHotspot(found);
    }
  };

  const handleToggleCircuit = () => {
    setCircuitClosed((prev) => {
      const next = !prev;
      playStudentGameAudio(next ? 'correct' : 'click');
      return next;
    });
  };

  const handleRegenerateVisual = async () => {
    if (!canUseGrade) {
      onUnlockGrade();
      return;
    }
    if (!onFetchAiVisual || isLoadingAi) return;
    playStudentGameAudio('click');
    setIsLoadingAi(true);
    try {
      const aiData = await onFetchAiVisual(lesson);
      if (aiData && aiData.svgDiagram && aiData.hotspots.length > 0) {
        saveCachedLessonVisual(lesson.id, aiData);
        setVisualData(aiData);
        setSelectedHotspotId(aiData.hotspots[0]?.id || 'h1');
      }
    } finally {
      setIsLoadingAi(false);
    }
  };

  return (
    <div className="bg-white border border-[#BFDBFE] rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-black text-[#1E3A8A]">{modeTitle}</h4>
            <p className="text-xs text-[#52605B] font-medium mt-0.5">{visualData.caption}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onFetchAiVisual && (
            <button
              type="button"
              onClick={handleRegenerateVisual}
              disabled={isLoadingAi}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-bold text-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              title="رسم توضيحي جديد بالذكاء الاصطناعي"
            >
              {isLoadingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isLoadingAi ? 'جارٍ الرسم...' : 'رسم جديد'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Electric Circuit Live Switch Controls */}
      {visualData.interactionMode === 'electric_circuit' && (
        <div
          className={`rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3 transition-colors ${
            circuitClosed
              ? 'bg-[#FEF9C3]/85 border-[#F59E0B] text-[#78350F]'
              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
            <span className="text-xl leading-none">{circuitClosed ? '💡' : '🔌'}</span>
            <span>
              {circuitClosed
                ? visualData.circuitInfo?.closedStateText ||
                  'الدارة مغلقة — التيار الكهربائي يمر والمصباح متوهج!'
                : visualData.circuitInfo?.openStateText ||
                  'الدارة مفتوحة — اضغط على زر القاطعة لغلق الدارة وإشعال المصباح.'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleCircuit}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-black text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              circuitClosed
                ? 'bg-[#059669] hover:bg-[#047857] text-white'
                : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
            }`}
          >
            <Power className="w-4 h-4 shrink-0" />
            <span>{circuitClosed ? 'فتح القاطعة (إطفاء)' : 'غلق القاطعة (إشعال 💡)'}</span>
          </button>
        </div>
      )}

      {/* Clean Illustrated SVG Stage — Zero overlapping internal text pins */}
      <div
        data-active-hotspot={activeHotspot?.id || ''}
        onClick={handleSvgDirectClick}
        className="relative bg-[#F8FAFC] border border-[#DBEAFE] rounded-2xl p-2 sm:p-4 overflow-hidden"
      >
        {cleanSvg ? (
          <div
            className="w-full [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[330px] [&_svg]:mx-auto [&_svg]:block select-none"
            dangerouslySetInnerHTML={{ __html: cleanSvg }}
          />
        ) : (
          <div className="h-52 flex items-center justify-center text-xs text-[#52605B]">
            جارٍ تهيئة الرسم التوضيحي...
          </div>
        )}

        {/* Dynamic Live Circuit Glow & Switch Overlay SVG when electric_circuit is closed */}
        {visualData.interactionMode === 'electric_circuit' && (
          <svg
            viewBox="0 0 560 320"
            className="pointer-events-none absolute inset-0 w-full h-full p-2 sm:p-4"
            aria-hidden="true"
          >
            {circuitClosed ? (
              <>
                <path
                  d="M96 140 L96 76 L464 76 L464 134 M96 208 L96 254 L464 254 L464 210"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="4"
                  strokeDasharray="10 8"
                  opacity="0.92"
                />
                <circle cx="464" cy="158" r="52" fill="#FDE047" opacity="0.36" />
                <circle cx="464" cy="158" r="32" fill="#FEF08A" opacity="0.72" />
                <line
                  x1="248"
                  y1="76"
                  x2="312"
                  y2="76"
                  stroke="#059669"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <line
                x1="248"
                y1="76"
                x2="306"
                y2="46"
                stroke="#DC2626"
                strokeWidth="7"
                strokeLinecap="round"
              />
            )}
          </svg>
        )}

        {isLoadingAi && (
          <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#1D4ED8]">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            <span>جارٍ تخصيص الرسم التوضيحي بالذكاء الاصطناعي...</span>
          </div>
        )}
      </div>

      {/* Clear Interactive Buttons BELOW the Illustration (Mobile-safe, zero text overlap) */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-[#52605B] flex items-center gap-1.5">
          <MousePointerClick className="w-4 h-4 text-[#1D4ED8] shrink-0" />
          <span>اضغط على أي عنصر أسفل الرسم ليضيء وتظهر معلومته:</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {visualData.hotspots.map((spot, idx) => {
            const isSelected = activeHotspot?.id === spot.id;
            const palette = HOTSPOT_BUTTON_COLORS[idx % HOTSPOT_BUTTON_COLORS.length];
            return (
              <button
                key={spot.id}
                type="button"
                onClick={() => handleSelectHotspot(spot)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center text-center leading-snug ${
                  isSelected ? `${palette.active} shadow-xs scale-[1.02]` : palette.idle
                }`}
              >
                <span>{spot.shortTitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Joyful Explanation Card for the Highlighted Part */}
      {activeHotspot && (
        <div className="bg-[#FFFBEB]/70 border border-[#FCD34D] rounded-xl p-3.5 sm:p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-black text-sm text-[#92400E]">
              <Zap className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>{activeHotspot.shortTitle}</span>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed font-medium">
            {activeHotspot.explanation}
          </p>
          {activeHotspot.example && (
            <div className="flex items-start gap-1.5 text-xs text-[#065F46] bg-[#ECFDF5] border border-[#059669]/20 rounded-lg px-3 py-2 font-semibold">
              <Lightbulb className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
              <span>{activeHotspot.example}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
