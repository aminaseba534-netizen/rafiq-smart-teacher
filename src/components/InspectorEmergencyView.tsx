import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Target,
  LayoutGrid,
  HelpCircle,
  Users,
  Loader2,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  ArrowRight,
} from 'lucide-react';
import {
  PREPARATORY_ACTIVITIES,
  SCHOOL_GRADES,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';
import type { InspectorEmergencyPack } from '../types';

interface InspectorEmergencyViewProps {
  selectedGrade: GradeDefinition;
  isGradeUnlocked: boolean;
  trialAvailable: boolean;
  onChangeGrade: () => void;
  onSelectGrade?: (grade: GradeDefinition) => void;
  onBuyGrade: () => void;
  onGenerate: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    currentStage: string;
  }) => Promise<InspectorEmergencyPack | null>;
  isSubmitting: boolean;
  latestPack: (InspectorEmergencyPack & { subject: string; level: string; title: string }) | null;
}

export const InspectorEmergencyView: React.FC<InspectorEmergencyViewProps> = ({
  selectedGrade,
  isGradeUnlocked,
  trialAvailable,
  onChangeGrade,
  onSelectGrade,
  onBuyGrade,
  onGenerate,
  isSubmitting,
  latestPack,
}) => {
  const isPrep = selectedGrade.id === 'prep';
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);

  const [subject, setSubject] = useState(availableSubjects[0]);
  const [customSubject, setCustomSubject] = useState('');
  const [title, setTitle] = useState('');
  const [currentStage, setCurrentStage] = useState('وضعية بناء التعلمات');
  const [openQuestionIdx, setOpenQuestionIdx] = useState<number | null>(0);

  useEffect(() => {
    const validList = getSubjectsForGrade(selectedGrade.id);
    if (!validList.includes(subject) && subject !== '__custom__') {
      setSubject(validList[0]);
    }
  }, [selectedGrade.id, subject]);

  const canUseSelectedGrade = isGradeUnlocked || trialAvailable;
  const effectiveSubject =
    subject === '__custom__' ? customSubject.trim() : subject.trim() || availableSubjects[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!effectiveSubject || !title.trim() || isSubmitting) return;
    await onGenerate({
      gradeId: selectedGrade.id,
      subject: effectiveSubject,
      level: selectedGrade.label,
      title,
      currentStage,
    });
  };

  return (
    <div className="space-y-6">
      {/* Alert Header Banner */}
      <div className="bg-[#FEF3C7]/70 border border-[#F59E0B]/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B45309] text-white flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-bold text-[#78350F]">
              وضع طوارئ المفتش — خطة الإنقاذ السريعة
            </h2>
            <p className="text-xs sm:text-sm text-[#92400E]">
              بطاقة فورية مقروءة خلال 10 ثوانٍ على الهاتف: الأهداف، السبورة المنظمة، وإجابات أسئلة المفتش المتوقعة.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Rapid Input Card */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4"
        >
          <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isGradeUnlocked ? (
                  <Unlock className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
                )}
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#52605B]">المستوى الدراسي</span>
                  <span className="text-sm font-bold text-[#1A2421] truncate block">
                    {selectedGrade.label}
                  </span>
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

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              {isPrep ? 'النشاط التربوي (منهاج التحضيري)' : 'المادة الدراسية'}
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            >
              {(isPrep ? PREPARATORY_ACTIVITIES : availableSubjects).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {!isPrep && <option value="__custom__">مادة أخرى (إدخال يدوي)...</option>}
            </select>

            {!isPrep && subject === '__custom__' && (
              <input
                type="text"
                required
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="اكتب اسم المادة..."
                className="mt-2 w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              عنوان الدرس / النشاط الحالي
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="أدخل عنوان الدرس الآن..."
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              المرحلة الحالية من الحصة
            </label>
            <select
              value={currentStage}
              onChange={(e) => setCurrentStage(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
            >
              <option value="وضعية الانطلاق">وضعية الانطلاق</option>
              <option value="وضعية بناء التعلمات">وضعية بناء التعلمات</option>
              <option value="وضعية الاستثمار والتقويم">وضعية الاستثمار والتقويم</option>
            </select>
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
              disabled={isSubmitting || !title.trim()}
              className="w-full min-h-[48px] px-5 py-3 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري تجهيز خطة الإنقاذ...</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4" />
                  <span>تفعيل بطاقة الطوارئ الآن</span>
                </>
              )}
            </button>
          )}
        </form>

        {/* Rapid Brief Output */}
        <div className="lg:col-span-8 space-y-4">
          {latestPack ? (
            <>
              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#065F46] font-bold text-sm">
                  <Target className="w-4 h-4 shrink-0" />
                  <span>1. صرّح بهذه الأهداف الإجرائية فوراً ({latestPack.title})</span>
                </div>
                <ul className="space-y-2 text-sm text-[#1A2421]">
                  {latestPack.quickObjectives.map((obj, idx) => (
                    <li
                      key={idx}
                      dir="auto"
                      className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] leading-relaxed"
                    >
                      <span className="font-mono font-bold text-[#065F46] mx-1.5">
                        0{idx + 1}.
                      </span>
                      {obj}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-[#065F46] text-white rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <LayoutGrid className="w-4 h-4 shrink-0" />
                  <span>2. نموذج تنظيم السبورة المثالي</span>
                </div>
                <div
                  dir="auto"
                  className="p-4 rounded-xl bg-black/20 border border-white/15 text-sm leading-relaxed whitespace-pre-line"
                >
                  {latestPack.boardSummary}
                </div>
              </div>

              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#B45309] font-bold text-sm">
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  <span>3. الأسئلة المتوقعة من المفتش وإجاباتها النموذجية</span>
                </div>
                <div className="divide-y divide-[#E5DFD3] border border-[#E5DFD3] rounded-xl overflow-hidden">
                  {latestPack.predictedQuestions.map((qa, idx) => {
                    const isOpen = openQuestionIdx === idx;
                    return (
                      <div key={idx} className="bg-white">
                        <button
                          type="button"
                          onClick={() => setOpenQuestionIdx(isOpen ? null : idx)}
                          className="w-full min-h-[48px] p-3.5 text-right flex items-center justify-between gap-3 hover:bg-[#FAF8F5] transition-colors"
                        >
                          <span dir="auto" className="text-sm font-semibold text-[#1A2421]">
                            {qa.question}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-[#52605B] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#52605B] shrink-0" />
                          )}
                        </button>
                        {isOpen && (
                          <div
                            dir="auto"
                            className="px-4 pb-4 pt-1 text-sm text-[#065F46] bg-[#FAF8F5] leading-relaxed whitespace-pre-line"
                          >
                            {qa.modelAnswer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#065F46] font-bold text-sm">
                  <Users className="w-4 h-4 shrink-0" />
                  <span>4. إجراءات البيداغوجيا الفارقية وإشراك المتعلمين الآن</span>
                </div>
                <ul className="space-y-2 text-sm text-[#1A2421]">
                  {latestPack.differentiationTips.map((tip, idx) => (
                    <li
                      key={idx}
                      dir="auto"
                      className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] leading-relaxed"
                    >
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : isSubmitting ? (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <h3 className="font-serif text-lg font-bold text-[#B45309]">
                جاري تجهيز خطة طوارئ المفتش لـ {selectedGrade.label}...
              </h3>
              <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                يتم إعداد الأهداف والسبورة وإجابات الأسئلة لمادة {subject}. يرجى الانتظار بضع ثوانٍ.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-lg font-bold text-[#1A2421]">
                جاهز لدعمك في الزيارات المفاجئة
              </h3>
              <p className="text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
                أدخل عنوان الدرس الحالي واضغط على زر الطوارئ للحصول على الأهداف الإجرائية، تخطيط السبورة، وإجابات الأسئلة البيداغوجية فوراً.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
