import React from 'react';
import { Lock, Unlock, ArrowLeft, ShieldCheck } from 'lucide-react';
import {
  SCHOOL_GRADES,
  type GradeCycle,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';

interface GradesHubProps {
  unlockedGrades: GradeId[];
  trialAvailable: boolean;
  isAdmin: boolean;
  selectedGradeId: GradeId | null;
  onSelectGrade: (grade: GradeDefinition) => void;
  onUnlockGrade: (grade: GradeDefinition) => void;
  onOpenReadingLibrary?: () => void;
}

const CYCLES: GradeCycle[] = [
  'الطور الابتدائي',
  'الطور المتوسط',
];

export const GradesHub: React.FC<GradesHubProps> = ({
  unlockedGrades,
  trialAvailable: _trialAvailable,
  isAdmin,
  selectedGradeId,
  onSelectGrade,
  onUnlockGrade,
  onOpenReadingLibrary,
}) => {
  return (
    <div className="space-y-6">
      {/* Prominent Reading Library Entrance Banner */}
      {onOpenReadingLibrary && (
        <div className="bg-gradient-to-r from-[#065F46] via-[#047857] to-[#1D4ED8] text-white rounded-3xl p-5 sm:p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <span className="text-3xl sm:text-4xl shrink-0 p-2.5 bg-white/15 rounded-2xl backdrop-blur-xs" aria-hidden="true">
              📚
            </span>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-black">
                <span>جديد ومميز 🌟</span>
                <span aria-hidden="true">·</span>
                <span>جميع المستويات (1AP إلى 4AM)</span>
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-black">
                مكتبة المطالعة والثقافة العامة 📚🌟
              </h2>
              <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-xl">
                قصص تراثية، مجلة علمية، عالم الحيوانات، وحِكم عربية مشكولة بالحركات مع قاموس البطل وتحديات تفاعلية (+15 XP).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenReadingLibrary}
            className="min-h-[44px] px-6 py-2.5 bg-white hover:bg-[#F0FDF4] text-[#065F46] text-xs sm:text-sm font-black rounded-xl shadow-xs transition-transform hover:scale-[1.02] cursor-pointer inline-flex items-center justify-center gap-2 shrink-0"
          >
            <span>ادخل مكتبة المطالعة الآن 📚</span>
            <span aria-hidden="true">←</span>
          </button>
        </div>
      )}

      {/* Top Status Banner */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#065F46]">
            المستويات والسنوات الدراسية (9 مستويات: الابتدائي والمتوسط)
          </h1>
          <p className="text-xs sm:text-sm text-[#52605B]">
            {isAdmin ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#065F46]">
                <ShieldCheck className="w-4 h-4" />
                <span>وضع الإدارة: جميع المستويات الـ 9 مفتوحة تلقائياً للمعاينة والاختبار.</span>
              </span>
            ) : (
              <span>
                جميع المستويات الـ 9 مقفلة افتراضياً (🔒). أدخل كود التفعيل لفتح السنة المخصصة للكود (🔓)، ويمكنك إضافة كود لسنة ثانية من زر «+ تفعيل سنة أخرى» في الأعلى دون فقدان الأولى.
              </span>
            )}
          </p>
        </div>

        <div className="text-xs font-medium text-[#52605B] shrink-0 flex items-center gap-2">
          <span className="font-mono tabular-nums font-bold text-[#065F46]">
            {isAdmin ? '9 / 9' : `${unlockedGrades.length} / 9`}
          </span>
          <span>مستويات مفتوحة</span>
        </div>
      </div>

      {/* Primary (1AP-5AP) + Middle (1AM-4AM) Cycles Grid */}
      {CYCLES.map((cycle) => {
        const gradesInCycle = SCHOOL_GRADES.filter((g) => g.cycle === cycle);
        return (
          <section key={cycle} className="space-y-3">
            <h2 className="text-sm font-bold text-[#065F46] px-1">{cycle}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              {gradesInCycle.map((grade) => {
                const isUnlocked = isAdmin || unlockedGrades.includes(grade.id);
                const isSelected = selectedGradeId === grade.id;

                return (
                  <button
                    key={grade.id}
                    type="button"
                    onClick={() => {
                      if (isUnlocked) {
                        onSelectGrade(grade);
                      } else {
                        onUnlockGrade(grade);
                      }
                    }}
                    className={`min-h-[112px] text-right rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                      isSelected && isUnlocked
                        ? 'bg-[#ECFDF5] border-[#065F46] ring-2 ring-[#065F46]/20'
                        : isUnlocked
                        ? 'bg-white border-[#065F46]/35 hover:border-[#065F46]'
                        : 'bg-white border-[#E5DFD3] hover:border-[#D97706]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div>
                        <span className="font-mono text-[11px] font-bold text-[#52605B] block mb-0.5">
                          {grade.codePrefix}
                        </span>
                        <span className="font-serif text-base font-bold text-[#1A2421] leading-snug block">
                          {grade.label}
                        </span>
                      </div>

                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isUnlocked
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'bg-[#FEF3C7]/80 text-[#B45309] border border-[#F59E0B]/40'
                        }`}
                        aria-label={isUnlocked ? 'مفتوحة' : 'مقفلة'}
                      >
                        {isUnlocked ? (
                          <Unlock className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 w-full text-xs">
                      {isUnlocked ? (
                        <span className="font-semibold text-[#065F46] inline-flex items-center gap-1">
                          <span>🔓 مفتوح — دخول</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#B45309] bg-[#FEF3C7]/70 border border-[#F59E0B]/35 px-2 py-0.5 rounded-lg text-[11px]">
                          🔒 مقفل - يتطلب كود التفعيل
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};
