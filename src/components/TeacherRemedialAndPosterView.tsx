import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HeartHandshake,
  LayoutTemplate,
  Loader2,
  Lock,
  Printer,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  SCHOOL_GRADES,
  detectForeignLanguage,
  getGradeById,
  getSubjectsForGrade,
  type GradeDefinition,
  type GradeId,
} from '../constants/grades';
import { supabase, type OfficialTextRow } from '../supabase';
import type {
  ClassroomWallPoster,
  OfficialLessonText,
  RemedialPedagogyPlan,
} from '../types';
import { getSubjectTheme } from '../utils/subjectTheme';
import { SvgDiagramFrame } from './SvgDiagramFrame';

const OFFICIAL_CODES = new Set([
  '1AP',
  '2AP',
  '3AP',
  '4AP',
  '5AP',
  '1AM',
  '2AM',
  '3AM',
  '4AM',
]);

function getMappedSubjects(subject: string): string[] {
  const s = subject.trim();
  if (!s) return [];
  if (s === 'التاريخ والجغرافيا' || s === 'التاريخ' || s === 'الجغرافيا') {
    return ['التاريخ', 'الجغرافيا', 'التاريخ والجغرافيا'];
  }
  if (s === 'التربية العلمية والتكنولوجية') {
    return ['التربية العلمية', 'التربية العلمية والتكنولوجية'];
  }
  if (s.includes('الطبيعية') || s.includes('الطبيعة')) {
    return ['العلوم الطبيعية', 'علوم الطبيعة والحياة'];
  }
  if (s.includes('الفيزيائ') || s.includes('الفيزياء')) {
    return ['العلوم الفيزيائية', 'العلوم الفيزيائية والتكنولوجيا', 'الفيزياء'];
  }
  if (s === 'اللغة العربية') return ['اللغة العربية', 'قواعد اللغة والأساليب'];
  return [s];
}

export interface RemedialPosterPrefill {
  requestId: string;
  gradeId?: GradeId;
  subject?: string;
  title?: string;
  content?: string;
}

interface TeacherRemedialAndPosterViewProps {
  selectedGrade: GradeDefinition;
  teacherName?: string;
  schoolName?: string;
  isGradeUnlocked: boolean;
  trialAvailable: boolean;
  onChangeGrade: () => void;
  onSelectGrade: (grade: GradeDefinition) => void;
  onBuyGrade: () => void;
  isSubmitting: boolean;
  activeStudioMode: 'remedial' | 'poster';
  onChangeStudioMode: (mode: 'remedial' | 'poster') => void;
  latestRemedialPlan: RemedialPedagogyPlan | null;
  latestWallPoster: ClassroomWallPoster | null;
  prefillRequest?: RemedialPosterPrefill | null;
  onGenerateRemedialPlan: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    content?: string;
  }) => Promise<RemedialPedagogyPlan | null>;
  onGenerateWallPoster: (payload: {
    gradeId: GradeId;
    subject: string;
    level: string;
    title: string;
    content?: string;
  }) => Promise<ClassroomWallPoster | null>;
}

export const TeacherRemedialAndPosterView: React.FC<TeacherRemedialAndPosterViewProps> = ({
  selectedGrade,
  teacherName,
  schoolName,
  isGradeUnlocked,
  trialAvailable: _trialAvailable,
  onChangeGrade,
  onSelectGrade,
  onBuyGrade,
  isSubmitting,
  activeStudioMode,
  onChangeStudioMode,
  latestRemedialPlan,
  latestWallPoster,
  prefillRequest,
  onGenerateRemedialPlan,
  onGenerateWallPoster,
}) => {
  const availableSubjects = getSubjectsForGrade(selectedGrade.id);
  const [subject, setSubject] = useState<string>(availableSubjects[0]);
  const [title, setTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [officialLessons, setOfficialLessons] = useState<OfficialLessonText[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(false);

  useEffect(() => {
    const valid = getSubjectsForGrade(selectedGrade.id);
    if (!valid.includes(subject)) {
      setSubject(valid[0]);
    }
  }, [selectedGrade.id, subject]);

  useEffect(() => {
    if (!prefillRequest) return;
    if (prefillRequest.subject) {
      const valid = getSubjectsForGrade(prefillRequest.gradeId || selectedGrade.id);
      if (valid.includes(prefillRequest.subject)) {
        setSubject(prefillRequest.subject);
      }
    }
    if (prefillRequest.title) setTitle(prefillRequest.title);
    if (prefillRequest.content !== undefined) setLessonContent(prefillRequest.content);
  }, [prefillRequest?.requestId]);

  useEffect(() => {
    if (!OFFICIAL_CODES.has(selectedGrade.codePrefix)) {
      setOfficialLessons([]);
      return;
    }
    const candidates = getMappedSubjects(subject);
    if (candidates.length === 0) return;

    let cancelled = false;
    setLoadingLessons(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('official_texts')
          .select('*')
          .eq('level', selectedGrade.codePrefix)
          .in('subject', candidates)
          .range(0, 2000)
          .order('lesson_order', { ascending: true });

        if (cancelled) return;
        if (error || !data) {
          setOfficialLessons([]);
          return;
        }
        const rows: OfficialLessonText[] = (data as OfficialTextRow[]).map((r) => ({
          id: String(r.id),
          level: String(r.level || selectedGrade.codePrefix),
          subject: String(r.subject || subject),
          term: String(r.term || ''),
          lesson_order: Number(r.lesson_order) || 1,
          title: String(r.title || '').trim(),
          content: String(r.content || '').trim(),
          created_at: r.created_at ?? null,
        }));
        setOfficialLessons(rows);
      } finally {
        if (!cancelled) setLoadingLessons(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedGrade.codePrefix, subject]);

  const canUseSelectedGrade = isGradeUnlocked;
  const activeTheme = getSubjectTheme(subject);

  const handleTriggerRemedial = async () => {
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!title.trim() || isSubmitting) return;
    onChangeStudioMode('remedial');
    await onGenerateRemedialPlan({
      gradeId: selectedGrade.id,
      subject,
      level: selectedGrade.label,
      title: title.trim(),
      content: lessonContent.trim() || undefined,
    });
  };

  const handleTriggerPoster = async () => {
    if (!canUseSelectedGrade) {
      onBuyGrade();
      return;
    }
    if (!title.trim() || isSubmitting) return;
    onChangeStudioMode('poster');
    await onGenerateWallPoster({
      gradeId: selectedGrade.id,
      subject,
      level: selectedGrade.label,
      title: title.trim(),
      content: lessonContent.trim() || undefined,
    });
  };

  const handlePrintActive = () => {
    const prev = document.title;
    const activeDoc = activeStudioMode === 'poster' ? latestWallPoster : latestRemedialPlan;
    if (activeDoc) {
      document.title = `${activeStudioMode === 'poster' ? 'معلقة-جدارية' : 'خطة-معالجة'}-${activeDoc.title}`
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim();
    }
    window.print();
    window.setTimeout(() => {
      document.title = prev;
    }, 500);
  };

  const resolvedTeacher = teacherName?.trim() || 'الأستاذ(ة)';
  const resolvedSchool = schoolName?.trim() || 'المؤسسة التربوية';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Form Column */}
      <div className="no-print lg:col-span-5 bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="pb-3 border-b border-[#E5DFD3] space-y-1">
          <h2 className="font-serif text-xl font-bold text-[#065F46]">
            المعالجة البيداغوجية والمعلقات الجدارية A4
          </h2>
          <p className="text-xs text-[#52605B]">
            أدوات ذكية إضافية للأستاذ: خطط معالجة للتلاميذ المتعثرين ومعلقات جدارية ملونة للطباعة والتعليق في القسم.
          </p>
        </div>

        {/* Grade Picker */}
        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isGradeUnlocked ? (
                <Unlock className="w-4 h-4 text-[#065F46] shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
              )}
              <span className="text-sm font-bold text-[#1A2421] truncate">
                {selectedGrade.label}
              </span>
            </div>
            <button
              type="button"
              onClick={onChangeGrade}
              className="min-h-[34px] px-2.5 py-1 bg-white border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-lg inline-flex items-center gap-1 shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>تغيير</span>
            </button>
          </div>
          <select
            aria-label="اختيار المستوى الدراسي"
            value={selectedGrade.id}
            onChange={(e) => {
              const g = getGradeById(e.target.value);
              if (g) onSelectGrade(g);
            }}
            className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#065F46]"
          >
            {SCHOOL_GRADES.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </div>

        {/* Subject */}
        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">المادة الدراسية</label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
          >
            {availableSubjects.map((s) => (
              <option key={s} value={s}>
                {getSubjectTheme(s).icon} {s}
              </option>
            ))}
          </select>
        </div>

        {/* Official Lessons Quick Picker from Supabase official_texts */}
        {OFFICIAL_CODES.has(selectedGrade.codePrefix) && (
          <div
            style={{
              backgroundColor: activeTheme.pastelHex,
              borderColor: activeTheme.borderHex,
            }}
            className="border rounded-xl p-3 space-y-2"
          >
            <span
              style={{ color: activeTheme.darkHex }}
              className="text-xs font-bold inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>اختر درساً جاهزاً من المنهاج ({selectedGrade.codePrefix})</span>
            </span>

            {loadingLessons ? (
              <div className="text-xs text-[#52605B] flex items-center gap-1.5 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>جارٍ تحميل دروس المادة...</span>
              </div>
            ) : officialLessons.length === 0 ? (
              <p className="text-[11px] text-[#52605B]">
                لا توجد دروس مسجلة في القاعدة لهذه المادة — اكتب عنوان الدرس أدناه.
              </p>
            ) : (
              <select
                aria-label="اختيار درس من المنهاج الرسمي"
                value=""
                onChange={(e) => {
                  const chosen = officialLessons.find((l) => l.id === e.target.value);
                  if (chosen) {
                    setTitle(chosen.title);
                    setLessonContent(chosen.content);
                  }
                }}
                className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#D6CFC0] rounded-xl text-xs font-semibold text-[#1A2421]"
              >
                <option value="">-- اختر درساً لتعبئته تلقائياً ({officialLessons.length}) --</option>
                {officialLessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.term ? `[${l.term}] ` : ''}
                    {l.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Lesson Title */}
        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">عنوان الدرس</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: الجملة الفعلية، القسمة الإقليدية، الحواس الخمس..."
            className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
          />
        </div>

        {/* Optional Reference Content */}
        <div>
          <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
            محتوى أو خلاصة الدرس (اختياري)
          </label>
          <textarea
            rows={3}
            value={lessonContent}
            onChange={(e) => setLessonContent(e.target.value)}
            placeholder="يُملأ تلقائياً عند اختيار درس رسمي، أو الصق محتوى الدرس هنا..."
            className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
          />
        </div>

        {/* Two Action Buttons */}
        {!canUseSelectedGrade ? (
          <button
            type="button"
            onClick={onBuyGrade}
            className="w-full min-h-[48px] px-5 py-3 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>مقفل - يتطلب كود خاص بهذا المستوى ({selectedGrade.shortLabel})</span>
          </button>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting || !title.trim()}
              onClick={handleTriggerRemedial}
              className="w-full min-h-[48px] px-4 py-3 bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isSubmitting && activeStudioMode === 'remedial' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إعداد خطة المعالجة البيداغوجية...</span>
                </>
              ) : (
                <>
                  <HeartHandshake className="w-4 h-4" />
                  <span>توليد خطة معالجة بيداغوجية</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isSubmitting || !title.trim()}
              onClick={handleTriggerPoster}
              className="w-full min-h-[48px] px-4 py-3 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isSubmitting && activeStudioMode === 'poster' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري تصميم المعلقة الجدارية A4...</span>
                </>
              ) : (
                <>
                  <LayoutTemplate className="w-4 h-4" />
                  <span>تصميم معلقة جدارية A4</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Right Preview Column */}
      <div className="lg:col-span-7 print:col-span-12 space-y-4">
        {/* Studio Output Switcher + Print */}
        <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeStudioMode('remedial')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeStudioMode === 'remedial'
                  ? 'bg-[#6D28D9] text-white'
                  : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              <HeartHandshake className="w-4 h-4" />
              <span>خطة المعالجة البيداغوجية</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeStudioMode('poster')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeStudioMode === 'poster'
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-[#FAF8F5] text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              <LayoutTemplate className="w-4 h-4" />
              <span>المعلقة الجدارية A4</span>
            </button>
          </div>

          {((activeStudioMode === 'remedial' && latestRemedialPlan) ||
            (activeStudioMode === 'poster' && latestWallPoster)) && (
            <button
              type="button"
              onClick={handlePrintActive}
              className="min-h-[40px] px-4 py-1.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
          )}
        </div>

        {/* REMEDIAL PEDAGOGY SHEET PREVIEW */}
        {activeStudioMode === 'remedial' ? (
          latestRemedialPlan ? (
            (() => {
              const planTheme = getSubjectTheme(latestRemedialPlan.subject);
              const isForeign = detectForeignLanguage(latestRemedialPlan.subject) !== null;
              return (
                <article
                  style={{ borderColor: planTheme.primaryHex }}
                  className="print-exam-sheet print-only-area bg-white border-2 rounded-2xl p-5 sm:p-8 shadow-sm space-y-5"
                >
                  <div className="text-center space-y-1 border-b border-[#E5DFD3] pb-3 print-avoid-break">
                    <p className="font-serif text-sm font-bold text-[#1A2421]">
                      الجمهورية الجزائرية الديمقراطية الشعبية — وزارة التربية الوطنية
                    </p>
                    <h3
                      style={{ color: planTheme.darkHex }}
                      className="font-serif text-xl sm:text-2xl font-black"
                    >
                      بطاقة المعالجة البيداغوجية الرسمية للتلاميذ المتعثرين
                    </h3>
                    <p className="text-xs text-[#52605B]">
                      {latestRemedialPlan.schoolName || resolvedSchool} · الأستاذ(ة):{' '}
                      {latestRemedialPlan.teacherName || resolvedTeacher} · {latestRemedialPlan.level} ·{' '}
                      {latestRemedialPlan.subject}
                    </p>
                  </div>

                  <div
                    style={{
                      backgroundColor: planTheme.pastelHex,
                      borderColor: planTheme.borderHex,
                    }}
                    className="border-2 rounded-xl p-4 space-y-1.5 print-avoid-break"
                  >
                    <div className="text-sm font-black text-[#0F172A]">
                      الدرس المعني بالمعالجة: {latestRemedialPlan.title}
                    </div>
                    <div className="text-xs sm:text-sm text-[#334155]">
                      <strong>الكفاءة المستهدفة: </strong>
                      {latestRemedialPlan.targetCompetency}
                    </div>
                  </div>

                  {/* Diagnosis Section */}
                  <section className="space-y-2.5 print-avoid-break">
                    <h4 className="font-serif text-base font-bold text-[#6D28D9] border-b border-[#E5DFD3] pb-1">
                      1. تشخيص أسباب التعثر ومؤشراته في القسم
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {latestRemedialPlan.difficultyDiagnosis.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] space-y-1"
                        >
                          <div className="text-xs font-bold text-[#5B21B6]">{item.cause}</div>
                          <div className="text-xs text-[#334155] leading-relaxed">
                            المؤشر: {item.indicator}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Student Groups */}
                  <section className="space-y-2.5 print-avoid-break">
                    <h4 className="font-serif text-base font-bold text-[#065F46] border-b border-[#E5DFD3] pb-1">
                      2. تفويج التلاميذ المتعثرين
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {latestRemedialPlan.studentGroups.map((grp, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-[#FAF8F5] border border-[#D6CFC0] space-y-1"
                        >
                          <div className="text-xs font-black text-[#065F46]">{grp.groupName}</div>
                          <p className="text-[11px] text-[#52605B]">{grp.profile}</p>
                          <p className="text-xs font-semibold text-[#1A2421]">الهدف: {grp.focusGoal}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Graded Remedial Activities */}
                  <section className="space-y-3">
                    <h4 className="font-serif text-base font-bold text-[#1D4ED8] border-b border-[#E5DFD3] pb-1">
                      3. الأنشطة العلاجية المبسطة المتدرجة
                    </h4>
                    <div className="space-y-3">
                      {latestRemedialPlan.remedialActivities.map((act, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl border border-[#CBD5E1] bg-white space-y-2 print-avoid-break"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold">
                              النشاط {act.stepNumber || idx + 1}: {act.activityTitle}
                            </span>
                          </div>
                          <p
                            dir={isForeign ? 'auto' : 'rtl'}
                            className="text-xs sm:text-sm text-[#1A2421] leading-relaxed"
                          >
                            <strong>التبسيط والشرح: </strong>
                            {act.simplifiedExplanation}
                          </p>
                          <div
                            dir={isForeign ? 'auto' : 'rtl'}
                            className="p-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs sm:text-sm font-semibold text-[#1E3A8A] whitespace-pre-line"
                          >
                            <strong>التمرين العلاجي: </strong>
                            {act.gradedExercise}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#475569]">
                            <div>
                              <strong>مرافقة الأستاذ: </strong>
                              {act.teacherSupport}
                            </div>
                            <div className="text-[#065F46]">
                              <strong>مؤشر النجاح: </strong>
                              {act.successIndicator}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#6EE7B7] text-xs sm:text-sm text-[#065F46] flex items-start gap-2 print-avoid-break">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>مرافقة الولي في المنزل: </strong>
                      {latestRemedialPlan.homeAdvice}
                    </span>
                  </div>

                  <p className="text-center text-[10px] sm:text-[11px] font-semibold text-[#64748B]">
                    تم الإعداد بواسطة تطبيق رفيق الأستاذ الذكي
                  </p>
                </article>
              );
            })()
          ) : isSubmitting ? (
            <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#6D28D9] mx-auto" />
              <h3 className="font-serif text-lg font-bold text-[#6D28D9]">
                جاري إعداد بطاقة المعالجة البيداغوجية...
              </h3>
            </div>
          ) : (
            <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
              <HeartHandshake className="w-10 h-10 text-[#6D28D9] mx-auto opacity-80" />
              <h3 className="font-serif text-xl font-bold text-[#1A2421]">
                بطاقة المعالجة البيداغوجية للتلاميذ المتعثرين
              </h3>
              <p className="text-sm text-[#52605B] max-w-md mx-auto">
                اختر درساً واضغط «توليد خطة معالجة بيداغوجية» للحصول على تشخيص دقيق وأنشطة علاجية متدرجة جاهزة للطباعة.
              </p>
            </div>
          )
        ) : /* A4 WALL POSTER PREVIEW */ latestWallPoster ? (
          (() => {
            const posterTheme = getSubjectTheme(latestWallPoster.subject);
            return (
              <article
                style={{
                  borderColor: posterTheme.primaryHex,
                  borderStyle: 'double',
                  borderWidth: '8px',
                }}
                className="print-exam-sheet print-only-area bg-white rounded-3xl p-6 sm:p-9 shadow-md space-y-6"
              >
                {/* Big Bold Poster Header */}
                <div
                  style={{
                    backgroundColor: posterTheme.pastelHex,
                    borderColor: posterTheme.primaryHex,
                  }}
                  className="border-2 rounded-2xl p-5 text-center space-y-2 print-avoid-break"
                >
                  <div className="text-xs sm:text-sm font-black tracking-wide text-[#475569]">
                    {posterTheme.icon} {latestWallPoster.subject} · {latestWallPoster.level}
                  </div>
                  <h2
                    dir="auto"
                    style={{ color: posterTheme.darkHex }}
                    className="font-serif text-2xl sm:text-4xl font-black leading-tight"
                  >
                    {latestWallPoster.posterTitle}
                  </h2>
                  <p dir="auto" className="text-sm sm:text-lg font-bold text-[#1E293B]">
                    {latestWallPoster.subtitle}
                  </p>
                </div>

                {/* SVG Diagram Banner */}
                {latestWallPoster.svgDiagram && (
                  <SvgDiagramFrame
                    svg={latestWallPoster.svgDiagram}
                    caption={latestWallPoster.svgCaption}
                  />
                )}

                {/* Visual Large-Font Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {latestWallPoster.visualBlocks.map((block, idx) => (
                    <div
                      key={idx}
                      style={{
                        borderColor: posterTheme.primaryHex,
                        backgroundColor: idx % 2 === 0 ? posterTheme.pastelHex : '#FFFFFF',
                      }}
                      className="border-2 rounded-2xl p-4 sm:p-5 space-y-2.5 print-avoid-break"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-2xl leading-none" aria-hidden="true">
                          {block.icon || '✨'}
                        </span>
                        <h3
                          dir="auto"
                          style={{ color: posterTheme.darkHex }}
                          className="font-serif text-lg sm:text-xl font-black"
                        >
                          {block.heading}
                        </h3>
                      </div>
                      <p
                        dir="auto"
                        className="text-base sm:text-xl font-black text-[#0F172A] leading-snug"
                      >
                        {block.largeText}
                      </p>
                      <div
                        dir="auto"
                        style={{ borderColor: posterTheme.borderHex }}
                        className="p-2.5 rounded-xl bg-white border text-sm sm:text-base font-bold text-[#334155]"
                      >
                        مثال: {block.example}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Golden Rule Giant Box */}
                <div className="border-4 border-[#F59E0B] bg-[#FEF3C7] rounded-2xl p-4 sm:p-5 text-center space-y-1 print-avoid-break">
                  <div className="text-xs sm:text-sm font-black text-[#B45309] inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>القاعدة الذهبية للحفظ</span>
                  </div>
                  <p dir="auto" className="font-serif text-lg sm:text-2xl font-black text-[#78350F]">
                    {latestWallPoster.goldenRule}
                  </p>
                </div>

                <p className="text-center text-[10px] sm:text-[11px] font-semibold text-[#64748B]">
                  تم الإعداد بواسطة تطبيق رفيق الأستاذ الذكي
                </p>
              </article>
            );
          })()
        ) : isSubmitting ? (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-[#EA580C] mx-auto" />
            <h3 className="font-serif text-lg font-bold text-[#EA580C]">
              جاري تصميم المعلقة الجدارية الملونة A4...
            </h3>
          </div>
        ) : (
          <div className="no-print bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
            <LayoutTemplate className="w-10 h-10 text-[#EA580C] mx-auto opacity-80" />
            <h3 className="font-serif text-xl font-bold text-[#1A2421]">
              تصميم معلقة جدارية تعليمية بصيغة A4
            </h3>
            <p className="text-sm text-[#52605B] max-w-md mx-auto">
              حوّل أي درس إلى معلقة بصرية بخط عريض جداً وإطارات ملونة ورسوم SVG جاهزة للطباعة والتعليق داخل القسم.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
