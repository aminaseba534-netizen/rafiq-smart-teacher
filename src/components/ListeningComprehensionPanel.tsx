import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  FileText,
  HeartHandshake,
  LayoutTemplate,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { supabase, type OfficialTextRow } from '../supabase';
import type { GradeDefinition, GradeId } from '../constants/grades';
import type { OfficialLessonText } from '../types';
import { SpeechReadAloudButton } from './SpeechReadAloudButton';

interface ListeningComprehensionPanelProps {
  selectedGrade: GradeDefinition;
  isGenerating: boolean;
  onGenerateOfficialMemo: (lesson: OfficialLessonText) => void;
  onGenerateAssessment: (lesson: OfficialLessonText) => void;
  onGenerateRemedialPlan?: (lesson: OfficialLessonText) => void;
  onGenerateWallPoster?: (lesson: OfficialLessonText) => void;
}

const OFFICIAL_LEVEL_CODES: Array<{
  code: '1AP' | '2AP' | '3AP' | '4AP' | '5AP' | '1AM' | '2AM' | '3AM' | '4AM';
  gradeId: GradeId;
}> = [
  { code: '1AP', gradeId: 'p1' },
  { code: '2AP', gradeId: 'p2' },
  { code: '3AP', gradeId: 'p3' },
  { code: '4AP', gradeId: 'p4' },
  { code: '5AP', gradeId: 'p5' },
  { code: '1AM', gradeId: 'm1' },
  { code: '2AM', gradeId: 'm2' },
  { code: '3AM', gradeId: 'm3' },
  { code: '4AM', gradeId: 'm4' },
];

export const ListeningComprehensionPanel: React.FC<ListeningComprehensionPanelProps> = ({
  selectedGrade,
  isGenerating,
  onGenerateOfficialMemo,
  onGenerateAssessment,
  onGenerateRemedialPlan,
  onGenerateWallPoster,
}) => {
  const matchedLevel = OFFICIAL_LEVEL_CODES.find(
    (item) => item.gradeId === selectedGrade.id || item.code === selectedGrade.codePrefix
  );
  const [activeLevel, setActiveLevel] = useState<
    '1AP' | '2AP' | '3AP' | '4AP' | '5AP' | '1AM' | '2AM' | '3AM' | '4AM'
  >(matchedLevel?.code || '1AP');
  const [texts, setTexts] = useState<OfficialLessonText[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLesson, setSelectedLesson] = useState<OfficialLessonText | null>(null);

  // Classroom Magnified Read-Aloud Modal State
  const [isClassroomReaderOpen, setIsClassroomReaderOpen] = useState(false);
  const [readerFontPx, setReaderFontPx] = useState(32);
  const [readerBoardTheme, setReaderBoardTheme] = useState<'paper' | 'chalkboard'>('paper');

  useEffect(() => {
    if (matchedLevel) {
      setActiveLevel(matchedLevel.code);
    }
  }, [matchedLevel?.code]);

  const fetchArabicTexts = async (levelCode: string) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const { data, error } = await supabase
        .from('official_texts')
        .select('*')
        .eq('level', levelCode)
        .eq('subject', 'اللغة العربية')
        .range(0, 2000)
        .order('lesson_order', { ascending: true });

      if (error) {
        setErrorMsg('تعذر جلب نصوص فهم المنطوق من قاعدة البيانات.');
        setTexts([]);
        return;
      }

      const normalized: OfficialLessonText[] = ((data || []) as OfficialTextRow[]).map((row) => ({
        id: String(row.id),
        level: String(row.level || levelCode),
        subject: String(row.subject || 'اللغة العربية'),
        term: String(row.term || 'المنهاج الرسمي'),
        lesson_order: Number(row.lesson_order) || 1,
        title: String(row.title || '').trim(),
        content: String(row.content || '').trim(),
        created_at: row.created_at ?? null,
      }));

      setTexts(normalized);
      setSelectedLesson(normalized[0] || null);
      setSelectedTerm('ALL');
    } catch {
      setErrorMsg('حدث خطأ في الاتصال أثناء جلب النصوص الرسمية.');
      setTexts([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchArabicTexts(activeLevel);
  }, [activeLevel]);

  const termOptions = useMemo(() => {
    const unique = new Set<string>();
    texts.forEach((t) => {
      if (t.term) unique.add(t.term);
    });
    return Array.from(unique);
  }, [texts]);

  const filteredTexts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return texts.filter((t) => {
      const termOk = selectedTerm === 'ALL' || t.term === selectedTerm;
      const queryOk =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.term.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q);
      return termOk && queryOk;
    });
  }, [texts, selectedTerm, searchQuery]);

  return (
    <section className="no-print bg-white border-2 border-[#86EFAC] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DCFCE7] pb-3.5">
        <div className="space-y-0.5">
          <h2 className="font-serif text-lg sm:text-xl font-bold text-[#15803D] flex items-center gap-2">
            <Volume2 className="w-5 h-5 shrink-0 text-[#16A34A]" />
            <span>نصوص فهم المنطوق الرسمية — اللغة العربية</span>
          </h2>
          <p className="text-xs text-[#52605B]">
            اختر نصاً من المنهاج الرسمي لتوليد مذكرته البيداغوجية فوراً أو تقويمه أو عرضه بالقراءة الصفية المكبرة.
          </p>
        </div>

        {/* 1AP - 5AP & 1AM - 4AM Quick Level Selector */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {OFFICIAL_LEVEL_CODES.map((lvl) => (
            <button
              key={lvl.code}
              type="button"
              onClick={() => setActiveLevel(lvl.code)}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs font-black tabular-nums transition-colors cursor-pointer ${
                activeLevel === lvl.code
                  ? 'bg-[#16A34A] text-white border-[#16A34A]'
                  : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]'
              }`}
            >
              {lvl.code}
            </button>
          ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-6 relative">
          <Search className="w-4 h-4 text-[#52605B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن نص فهم المنطوق أو المقطع..."
            className="w-full min-h-[40px] pr-9 pl-3 py-1.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#16A34A]"
          />
        </div>

        <div className="sm:col-span-6">
          <select
            aria-label="تصفية حسب المقطع"
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="w-full min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#16A34A]"
          >
            <option value="ALL">جميع المقاطع ({texts.length} نص)</option>
            {termOptions.map((term) => (
              <option key={term} value={term}>
                {term}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Content Area */}
      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-[#16A34A] text-xs sm:text-sm font-semibold">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>جارٍ تحميل نصوص فهم المنطوق ({activeLevel})...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/25 flex items-center justify-between gap-3">
          <span className="text-xs sm:text-sm font-semibold text-[#991B1B]">{errorMsg}</span>
          <button
            type="button"
            onClick={() => fetchArabicTexts(activeLevel)}
            className="min-h-[36px] px-3 py-1 bg-[#16A34A] text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Scrollable Texts List */}
          <div className="lg:col-span-5 space-y-1.5 max-h-[300px] overflow-y-auto pl-1">
            {filteredTexts.length === 0 ? (
              <p className="text-xs text-[#52605B] p-4 text-center bg-[#FAF8F5] rounded-xl">
                لا توجد نصوص مطابقة لبحثك.
              </p>
            ) : (
              filteredTexts.map((item) => {
                const isSelected = selectedLesson?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedLesson(item)}
                    className={`w-full text-right p-3 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F0FDF4] border-[#16A34A] text-[#15803D]'
                        : 'bg-[#FAF8F5] border-[#E5DFD3] hover:bg-[#F0FDF4]/60 text-[#1A2421]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-[#52605B] flex items-center gap-1.5">
                      <span className="tabular-nums">نص {item.lesson_order}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.term}</span>
                    </div>
                    <div className="font-bold text-xs sm:text-sm mt-0.5 leading-snug">
                      {item.title}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Active Text Preview + 3 Smart Action Buttons */}
          <div className="lg:col-span-7">
            {selectedLesson ? (
              <div className="bg-[#FAF8F5] border border-[#BBF7D0] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCFCE7] pb-2.5">
                  <div>
                    <span className="text-[11px] font-bold text-[#16A34A] block">
                      {selectedLesson.level} · {selectedLesson.term}
                    </span>
                    <h3 className="font-serif text-lg font-bold text-[#1A2421]">
                      {selectedLesson.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <SpeechReadAloudButton
                      text={selectedLesson.content}
                      subject={selectedLesson.subject}
                      label="استمع للنص 🔊"
                      compact
                    />
                    <BookOpen className="w-5 h-5 text-[#16A34A] shrink-0" />
                  </div>
                </div>

                <div className="bg-white border border-[#E5DFD3] rounded-xl p-3.5 max-h-[170px] overflow-y-auto font-serif text-sm sm:text-base leading-[1.95] text-[#1A2421] whitespace-pre-line">
                  {selectedLesson.content}
                </div>

                {/* Smart Pedagogical Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onGenerateOfficialMemo(selectedLesson)}
                    className="min-h-[44px] px-3 py-2 bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>توليد مذكرة بيداغوجية رسمية</span>
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onGenerateAssessment(selectedLesson)}
                    className="min-h-[44px] px-3 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4 shrink-0" />
                    <span>توليد تقويم</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsClassroomReaderOpen(true)}
                    className="min-h-[44px] px-3 py-2 bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/50 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4 shrink-0 text-[#D97706]" />
                    <span>وضع القراءة الصفية المكبرة</span>
                  </button>
                </div>

                {(onGenerateRemedialPlan || onGenerateWallPoster) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {onGenerateRemedialPlan && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => onGenerateRemedialPlan(selectedLesson)}
                        className="min-h-[42px] px-3 py-2 bg-[#F5F3FF] hover:bg-[#EDE9FE] disabled:opacity-60 text-[#6D28D9] border border-[#C4B5FD] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <HeartHandshake className="w-4 h-4 shrink-0" />
                        <span>توليد خطة معالجة بيداغوجية</span>
                      </button>
                    )}

                    {onGenerateWallPoster && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => onGenerateWallPoster(selectedLesson)}
                        className="min-h-[42px] px-3 py-2 bg-[#FFF7ED] hover:bg-[#FFEDD5] disabled:opacity-60 text-[#C2410C] border border-[#FDBA74] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <LayoutTemplate className="w-4 h-4 shrink-0" />
                        <span>تصميم معلقة جدارية A4</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center text-xs sm:text-sm text-[#52605B] bg-[#FAF8F5] rounded-2xl border border-[#E5DFD3]">
                <FileText className="w-8 h-8 mx-auto mb-2 text-[#16A34A]/50" />
                <span>اختر نصاً من القائمة لعرضه وتفعيل الأدوات البيداغوجية الثلاث.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen Magnified Classroom Reading Mode Modal */}
      {isClassroomReaderOpen && selectedLesson && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="classroom-reader-title"
          className={`fixed inset-0 z-50 flex flex-col p-4 sm:p-8 overflow-y-auto ${
            readerBoardTheme === 'chalkboard'
              ? 'bg-[#0F291E] text-[#F8FAFC]'
              : 'bg-[#FFFDF7] text-[#1A2421]'
          }`}
        >
          {/* Top Classroom Control Bar */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b ${
              readerBoardTheme === 'chalkboard' ? 'border-white/15' : 'border-[#E5DFD3]'
            }`}
          >
            <div>
              <span
                className={`text-xs font-bold block ${
                  readerBoardTheme === 'chalkboard' ? 'text-[#86EFAC]' : 'text-[#16A34A]'
                }`}
              >
                وضع القراءة الصفية المكبرة · {selectedLesson.level} · {selectedLesson.term}
              </span>
              <h2 id="classroom-reader-title" className="font-serif text-xl sm:text-2xl font-black">
                {selectedLesson.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SpeechReadAloudButton
                text={selectedLesson.content}
                subject={selectedLesson.subject}
                label="استمع للنص 🔊"
                compact
                darkSurface={readerBoardTheme === 'chalkboard'}
              />

              <div className="inline-flex items-center gap-1 rounded-xl border border-current/20 p-1">
                <button
                  type="button"
                  onClick={() => setReaderFontPx((p) => Math.max(20, p - 4))}
                  aria-label="تصغير الخط"
                  className="w-9 h-9 rounded-lg hover:bg-black/10 flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs font-bold tabular-nums">{readerFontPx}px</span>
                <button
                  type="button"
                  onClick={() => setReaderFontPx((p) => Math.min(54, p + 4))}
                  aria-label="تكبير الخط"
                  className="w-9 h-9 rounded-lg hover:bg-black/10 flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setReaderBoardTheme((prev) => (prev === 'paper' ? 'chalkboard' : 'paper'))
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-current/25 text-xs font-bold cursor-pointer"
              >
                {readerBoardTheme === 'paper' ? 'نمط السبورة الخضراء' : 'نمط الورق الدافئ'}
              </button>

              <button
                type="button"
                onClick={() => setIsClassroomReaderOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>إغلاق العرض</span>
              </button>
            </div>
          </div>

          {/* Magnified Vocalized Passage */}
          <div className="flex-1 max-w-5xl w-full mx-auto flex items-center">
            <article
              style={{ fontSize: `${readerFontPx}px` }}
              className="w-full font-serif leading-[2.1] whitespace-pre-line break-words text-justify p-6 sm:p-10 rounded-3xl border border-current/15 shadow-sm"
            >
              {selectedLesson.content}
            </article>
          </div>
        </div>
      )}
    </section>
  );
};
