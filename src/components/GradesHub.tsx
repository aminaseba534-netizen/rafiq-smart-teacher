import React from 'react';
import { Lock, Unlock, Sparkles, ArrowLeft, ShieldCheck } from 'lucide-react';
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
}

const CYCLES: GradeCycle[] = [
  'التعليم التحضيري',
  'الطور الابتدائي',
  'الطور المتوسط',
  'الطور الثانوي',
];

export const GradesHub: React.FC<GradesHubProps> = ({
  unlockedGrades,
  trialAvailable,
  isAdmin,
  selectedGradeId,
  onSelectGrade,
  onUnlockGrade,
}) => {
  return (
    <div className="space-y-6">
      {/* Top Status Banner */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#065F46]">
            المستويات والسنوات الدراسية (13 مستوى مستقلاً)
          </h1>
          <p className="text-xs sm:text-sm text-[#52605B]">
            {isAdmin ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#065F46]">
                <ShieldCheck className="w-4 h-4" />
                <span>وضع الإدارة: جميع المستويات الـ 13 مفتوحة تلقائياً للمعاينة والاختبار.</span>
              </span>
            ) : trialAvailable ? (
              <span>
                <strong>التجربة المجانية الواحدة بدون كود مفعّلة:</strong> اختر أي سنة دراسية أدناه لتوليد{' '}
                <strong>وثيقة واحدة مجانية</strong> (مذكرة بيداغوجية أو اختبار رسمي) باسمك، وبعدها تُقفل جميع السنوات الـ 13 وتُفتح بكود التفعيل.
              </span>
            ) : (
              <span>
                المستويات المفتوحة (🔓) مفعلة على جهازك بالكامل، بينما تبقى باقي المستويات مقفلة (🔒) ويمكنك فتح أي مستوى عبر إدخال كود التفعيل الخاص به.
              </span>
            )}
          </p>
        </div>

        <div className="text-xs font-medium text-[#52605B] shrink-0 flex items-center gap-2">
          <span className="font-mono tabular-nums font-bold text-[#065F46]">
            {isAdmin ? '13 / 13' : `${unlockedGrades.length} / 13`}
          </span>
          <span>مستويات مفعلة</span>
        </div>
      </div>

      {/* 4 Cycles Grid (Preparatory + Primary + Middle + High) */}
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
                      if (isUnlocked || trialAvailable) {
                        onSelectGrade(grade);
                      } else {
                        onUnlockGrade(grade);
                      }
                    }}
                    className={`min-h-[112px] text-right rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#ECFDF5] border-[#065F46] ring-2 ring-[#065F46]/20'
                        : isUnlocked
                        ? 'bg-white border-[#065F46]/35 hover:border-[#065F46]'
                        : trialAvailable
                        ? 'bg-white border-[#065F46]/25 hover:border-[#065F46]'
                        : 'bg-white border-[#E5DFD3] hover:border-[#065F46]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div>
                        <span className="font-serif text-base font-bold text-[#1A2421] leading-snug block">
                          {grade.label}
                        </span>
                        {grade.id === 'prep' && (
                          <span className="text-[11px] text-[#52605B] mt-0.5 block">
                            7 أنشطة رسمية معتمدة
                          </span>
                        )}
                      </div>

                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isUnlocked || trialAvailable
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'bg-[#FAF8F5] text-[#52605B] border border-[#E5DFD3]'
                        }`}
                        aria-label={
                          isUnlocked
                            ? 'مفتوحة'
                            : trialAvailable
                            ? 'تجربة مجانية متاحة'
                            : 'مقفلة'
                        }
                      >
                        {isUnlocked ? (
                          <Unlock className="w-4 h-4" />
                        ) : trialAvailable ? (
                          <Sparkles className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 w-full text-xs">
                      {isUnlocked ? (
                        <span className="font-semibold text-[#065F46] inline-flex items-center gap-1">
                          <span>🔓 مفتوحة — دخول</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </span>
                      ) : trialAvailable ? (
                        <span className="font-semibold text-[#065F46] inline-flex items-center gap-1">
                          <span>تجربة مجانية (مذكرة أو اختبار)</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#B45309] bg-[#FEF3C7]/70 border border-[#F59E0B]/35 px-2 py-0.5 rounded-lg text-[11px]">
                          🔒 مقفل - يتطلب كود خاص بهذا المستوى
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
