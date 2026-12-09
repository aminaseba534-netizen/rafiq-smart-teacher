import React, { useMemo, useState } from 'react';
import {
  Download,
  Copy,
  Check,
  BookOpen,
  ShieldAlert,
  ExternalLink,
} from 'lucide-react';
import type { LessonFlowRow, PedagogicalMemo } from '../types';
import { detectForeignLanguage } from '../constants/grades';
import { SvgDiagramFrame } from './SvgDiagramFrame';

interface MemoPreviewProps {
  memo: PedagogicalMemo;
  defaultTeacherName?: string;
  defaultSchoolName?: string;
  onGenerateInspector?: () => void;
  onGenerateDailyLog?: () => void;
  isGeneratingExtra?: boolean;
}

interface StageGroup {
  stageName: string;
  rows: LessonFlowRow[];
}

const EMBLEM_SRC = '/src/assets/images/scholar_emerald_emblem_1795556083691.jpg';

const normalizeStageName = (row: LessonFlowRow): string => {
  const raw = (row.stage || row.phase || '').trim();
  return raw || 'مرحلة الدرس';
};

const toSafeExternalUrl = (rawUri?: string): string => {
  const trimmed = (rawUri || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
};

export const MemoPreview: React.FC<MemoPreviewProps> = ({
  memo,
  defaultTeacherName,
  defaultSchoolName,
  onGenerateInspector,
  onGenerateDailyLog,
  isGeneratingExtra = false,
}) => {
  const [copiedDailyLog, setCopiedDailyLog] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  const resolvedTeacherName =
    (memo.identityCard.teacherName && memo.identityCard.teacherName !== 'الأستاذ(ة)'
      ? memo.identityCard.teacherName
      : defaultTeacherName || memo.identityCard.teacherName) || 'الأستاذ(ة)';
  const resolvedSchoolName =
    (memo.identityCard.schoolName && memo.identityCard.schoolName !== 'المؤسسة التربوية'
      ? memo.identityCard.schoolName
      : defaultSchoolName || memo.identityCard.schoolName) || 'المؤسسة التربوية';

  const isForeignMemo = Boolean(detectForeignLanguage(memo.subject));

  const stageGroups = useMemo<StageGroup[]>(() => {
    const groups: StageGroup[] = [];
    for (const row of memo.lessonFlow) {
      const stageName = normalizeStageName(row);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.stageName === stageName) {
        lastGroup.rows.push(row);
      } else {
        groups.push({ stageName, rows: [row] });
      }
    }
    return groups;
  }, [memo.lessonFlow]);

  const handlePrintPdf = () => {
    const previousTitle = document.title;
    const safeTitle = `مذكرة-${memo.title}`.replace(/[\\/:*?"<>|]/g, '-').trim();
    document.title = safeTitle || 'مذكرة-بيداغوجية';
    window.print();
    setTimeout(() => {
      document.title = previousTitle;
    }, 500);
  };

  const handleCopyDailyLog = async () => {
    if (!memo.dailyLogSummary) return;
    try {
      await navigator.clipboard.writeText(memo.dailyLogSummary);
      setCopiedDailyLog(true);
      setTimeout(() => setCopiedDailyLog(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const resolvedSection =
    memo.identityCard.learningSection?.trim() || memo.identityCard.learningUnit || '—';
  const resolvedUnit = memo.identityCard.learningUnit?.trim() || '—';
  const resolvedSession = memo.identityCard.sessionNumber?.trim() || 'الحصة 01';
  const resolvedWeek = memo.identityCard.weekNumber?.trim() || '—';
  const resolvedObjective =
    memo.identityCard.learningObjective?.trim() || memo.identityCard.targetCompetency || '—';

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Action Toolbar (Hidden in Print / Save as PDF) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5DFD3] rounded-2xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="min-h-[44px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>تحميل PDF / طباعة A4</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onGenerateDailyLog && !memo.dailyLogSummary && (
            <button
              type="button"
              onClick={onGenerateDailyLog}
              disabled={isGeneratingExtra}
              className="min-h-[44px] px-3.5 py-2 bg-[#FAF8F5] hover:bg-[#F3EFE6] text-[#065F46] border border-[#D6CFC0] text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              <span>ملخص الكراس اليومي</span>
            </button>
          )}

          {onGenerateInspector && (
            <button
              type="button"
              onClick={onGenerateInspector}
              disabled={isGeneratingExtra}
              className="min-h-[44px] px-3.5 py-2 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B]/40 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>وضع طوارئ المفتش</span>
            </button>
          )}
        </div>
      </div>

      {/* Printable Official Algerian A4 Pedagogical Memo Document */}
      <div
        dir="rtl"
        className="w-full min-w-0 bg-white text-[#111827] rounded-2xl border border-[#1F2937] p-2.5 sm:p-6 shadow-sm print-only-area"
      >
        {/* Official Ministry & School Banner */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-4 pb-3 mb-3.5 border-b-2 border-[#1F2937] print-avoid-break">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-bold text-[#1F2937] break-words">
              الجمهورية الجزائرية الديمقراطية الشعبية — وزارة التربية الوطنية
            </p>
            <h2 className="font-serif text-base sm:text-xl font-bold text-[#991B1B] leading-snug break-words">
              مذكرة بيداغوجية مفصلة (منهاج الجيل الثاني)
            </h2>
            <p className="text-xs font-semibold text-[#065F46] break-words">
              المؤسسة: {resolvedSchoolName}
              {memo.identityCard.date ? ` · التاريخ: ${memo.identityCard.date}` : ''}
            </p>
          </div>

          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg border border-[#1F2937] bg-[#FAF8F5] overflow-hidden shrink-0 flex items-center justify-center">
            {!emblemError ? (
              <img
                src={EMBLEM_SRC}
                alt="شعار رفيق الأستاذ الذكي"
                referrerPolicy="no-referrer"
                onError={() => setEmblemError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <BookOpen className="w-5 h-5 text-[#065F46]" />
            )}
          </div>
        </div>

        {/* Section 1: Official Bordered Top Pedagogical Header Table */}
        <div className="mb-5 w-full print-avoid-break">
          <div className="w-full print-table-wrapper">
            <table className="w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse border border-[#1F2937] text-xs sm:text-sm print-table">
              <tbody>
                {/* Row 1: المستوى | المقطع التعلمي | الوحدة التعلمية */}
                <tr className="bg-white">
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-1/3 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#991B1B] block sm:inline sm:ml-1">
                      المستوى:
                    </span>
                    <span className="font-semibold text-[#111827]">{memo.level}</span>
                  </td>
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-1/3 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#991B1B] block sm:inline sm:ml-1">
                      المقطع التعلمي:
                    </span>
                    <span dir="auto" className="font-semibold text-[#111827]">
                      {resolvedSection}
                    </span>
                  </td>
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-1/3 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#991B1B] block sm:inline sm:ml-1">
                      الوحدة التعلمية:
                    </span>
                    <span dir="auto" className="font-semibold text-[#111827]">
                      {resolvedUnit}
                    </span>
                  </td>
                </tr>

                {/* Row 2: النشاط | الميدان | الموضوع / المحتوى */}
                <tr className="bg-[#F9FAFB]">
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#065F46] block sm:inline sm:ml-1">
                      النشاط / المادة:
                    </span>
                    <span className="font-semibold text-[#111827]">{memo.subject}</span>
                  </td>
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#065F46] block sm:inline sm:ml-1">
                      الميدان:
                    </span>
                    <span dir="auto" className="font-semibold text-[#111827]">
                      {memo.identityCard.domain || '—'}
                    </span>
                  </td>
                  <td className="border border-[#1F2937] px-2 py-2 sm:p-2.5 align-top break-words [overflow-wrap:anywhere] whitespace-normal">
                    <span className="font-bold text-[#065F46] block sm:inline sm:ml-1">
                      الموضوع / المحتوى:
                    </span>
                    <span dir="auto" className="font-bold text-[#111827]">
                      {memo.title}
                    </span>
                  </td>
                </tr>

                {/* Row 3: الحصة | الأسبوع | المدة الزمنية | الأستاذ(ة) */}
                <tr className="bg-white">
                  <td colSpan={3} className="border border-[#1F2937] p-0">
                    <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 divide-y sm:divide-y-0 print:divide-y-0 divide-x divide-x-reverse divide-[#1F2937]">
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#991B1B] ml-1">الحصة:</span>
                        <span className="font-semibold text-[#111827]">{resolvedSession}</span>
                      </div>
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#991B1B] ml-1">الأسبوع:</span>
                        <span className="font-semibold text-[#111827]">{resolvedWeek}</span>
                      </div>
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#991B1B] ml-1">المدة الزمنية:</span>
                        <span className="font-mono tabular-nums font-semibold text-[#111827]">
                          {memo.duration}
                        </span>
                      </div>
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#991B1B] ml-1">الأستاذ(ة):</span>
                        <span className="font-semibold text-[#111827]">{resolvedTeacherName}</span>
                      </div>
                    </div>
                  </td>
                </tr>

                {/* Row 4: الهدف التعلمي */}
                <tr className="bg-[#FEF2F2]/60">
                  <td
                    colSpan={3}
                    className="border border-[#1F2937] px-2 py-2 sm:p-3 break-words [overflow-wrap:anywhere] whitespace-normal"
                  >
                    <span className="font-bold text-[#991B1B] ml-1.5">الهدف التعلمي:</span>
                    <span dir="auto" className="font-medium text-[#111827] leading-relaxed">
                      {resolvedObjective}
                    </span>
                  </td>
                </tr>

                {/* Row 5: القيم والمواقف & الوسائل والسندات البيداغوجية */}
                <tr className="bg-white">
                  <td colSpan={3} className="border border-[#1F2937] p-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 divide-y sm:divide-y-0 print:divide-y-0 sm:divide-x print:divide-x sm:divide-x-reverse print:divide-x-reverse divide-[#1F2937]">
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#065F46] ml-1">القيم والمواقف:</span>
                        <span dir="auto" className="text-[#111827] leading-relaxed">
                          {memo.identityCard.values || '—'}
                        </span>
                      </div>
                      <div className="px-2 py-2 sm:p-2.5 break-words [overflow-wrap:anywhere] whitespace-normal">
                        <span className="font-bold text-[#065F46] ml-1">
                          الوسائل والسندات البيداغوجية:
                        </span>
                        <span dir="auto" className="text-[#111827] leading-relaxed">
                          {memo.identityCard.teachingAids || '—'}
                        </span>
                      </div>
                    </div>
                  </td>
                </tr>

                {/* Row 6: الكفاءة الختامية ومركبات الكفاءة والعرضية */}
                {(memo.identityCard.targetCompetency ||
                  memo.identityCard.competencyComponents ||
                  memo.identityCard.crossCurricular) && (
                  <tr className="bg-[#ECFDF5]/40">
                    <td
                      colSpan={3}
                      className="border border-[#1F2937] px-2 py-2 sm:p-2.5 text-xs sm:text-sm break-words [overflow-wrap:anywhere] whitespace-normal space-y-1"
                    >
                      {memo.identityCard.targetCompetency && (
                        <div>
                          <span className="font-bold text-[#065F46] ml-1">الكفاءة الختامية:</span>
                          <span dir="auto" className="text-[#111827]">
                            {memo.identityCard.targetCompetency}
                          </span>
                        </div>
                      )}
                      {memo.identityCard.competencyComponents && (
                        <div>
                          <span className="font-bold text-[#991B1B] ml-1">مركبات الكفاءة:</span>
                          <span dir="auto" className="text-[#111827]">
                            {memo.identityCard.competencyComponents}
                          </span>
                        </div>
                      )}
                      {memo.identityCard.crossCurricular && (
                        <div>
                          <span className="font-bold text-[#065F46] ml-1">الكفاءات العرضية:</span>
                          <span dir="auto" className="text-[#111827]">
                            {memo.identityCard.crossCurricular}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 1.5: Dedicated Curriculum / Textbook Source Text Box */}
        {memo.literalSourceText?.trim() && (
          <div className="mb-5 w-full print-avoid-break">
            <div className="border-2 border-[#065F46] rounded-xl bg-[#ECFDF5]/25 p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#065F46]/25">
                <h3 className="text-xs sm:text-sm font-bold text-[#065F46]">
                  {memo.isExactTextMissing || memo.literalSourceText.trim().startsWith('📌')
                    ? 'السند / النص الحرفي المعتمد للدرس'
                    : !memo.isSuggestedText
                      ? 'النص الحرفي المعتمد (مستخرج بدقة 100% من المنهاج)'
                      : 'السند / النص الحرفي المعتمد للدرس'}
                </h3>
              </div>
              {memo.isExactTextMissing || memo.literalSourceText.trim().startsWith('📌') ? (
                <div className="bg-[#FEF3C7]/75 print:bg-white border border-[#D97706]/35 print:border-[#111827] rounded-lg p-3 sm:p-3.5 text-xs sm:text-sm font-medium text-[#92400E] print:text-[#000000] leading-relaxed">
                  {memo.literalSourceText}
                </div>
              ) : (
                <div
                  dir="auto"
                  className="text-sm sm:text-base text-[#111827] leading-loose whitespace-pre-line break-words [overflow-wrap:anywhere] font-serif"
                >
                  {memo.literalSourceText}
                </div>
              )}
              {memo.sourceUrls && memo.sourceUrls.length > 0 && (
                <div className="no-print mt-3 pt-2.5 border-t border-[#065F46]/20 space-y-1.5">
                  <p className="text-[11px] sm:text-xs font-bold text-[#065F46]">
                    روابط المصادر المعتمدة:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {memo.sourceUrls.map((src, idx) => {
                      const safeHref = toSafeExternalUrl(src.uri);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={idx}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-[#065F46] bg-white hover:bg-[#ECFDF5] border border-[#065F46]/30 rounded-lg px-2.5 py-1 transition-colors max-w-full"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title || safeHref}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 2: Official 3-Column Pedagogical Lesson Flow Table (100% Mobile-Responsive & Print A4) */}
        <div className="mb-5 w-full">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-sm font-bold text-[#065F46]">
              جدول سير الحصة التعلمية (وفق التدرج البيداغوجي)
            </h3>
          </div>

          <div className="w-full print-table-wrapper">
            <table
              dir={isForeignMemo ? 'ltr' : 'rtl'}
              className={`w-full table-fixed break-words [overflow-wrap:anywhere] border-collapse border border-[#1F2937] print-table ${
                isForeignMemo ? 'text-left' : 'text-right'
              }`}
            >
              <thead>
                <tr className="bg-[#F3F4F6] text-xs sm:text-sm font-bold">
                  <th className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-[20%] sm:w-[16%] print:w-[16%] text-center text-[#991B1B] break-words whitespace-normal">
                    {isForeignMemo ? 'Stages' : 'المراحل'}
                  </th>
                  <th className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-[54%] sm:w-[60%] print:w-[60%] text-center text-[#065F46] break-words whitespace-normal">
                    {isForeignMemo
                      ? 'Learning Situations & Activities'
                      : 'الوضعيات التعليمية التعلمية والأنشطة المقترحة'}
                  </th>
                  <th className="border border-[#1F2937] px-2 py-2 sm:p-2.5 w-[26%] sm:w-[24%] print:w-[24%] text-center text-[#991B1B] break-words whitespace-normal">
                    {isForeignMemo
                      ? 'Assessment / Indicators'
                      : 'التقويم / مؤشرات الكفاءة'}
                  </th>
                </tr>
              </thead>

              <tbody className="text-xs sm:text-sm">
                {stageGroups.map((group, groupIdx) =>
                  group.rows.map((row, rowIdx) => {
                    const indicatorText =
                      row.assessmentIndicator?.trim() || row.learnerActivity?.trim() || '—';
                    const stepTitleText = row.stepTitle?.trim();

                    return (
                      <tr
                        key={`${group.stageName}-${groupIdx}-${rowIdx}`}
                        className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-[#FAFAFA]'}
                      >
                        {rowIdx === 0 && (
                          <td
                            rowSpan={group.rows.length}
                            dir="auto"
                            className="border border-[#1F2937] px-2 py-2 sm:p-2.5 align-middle text-center bg-[#FEF2F2]/45 font-bold text-[#991B1B] break-words [overflow-wrap:anywhere] whitespace-normal"
                          >
                            <div className="leading-snug">{group.stageName}</div>
                            {group.rows.length === 1 && row.duration && (
                              <div className="mt-1.5 inline-block px-1.5 py-0.5 rounded border border-[#1F2937]/30 bg-white text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-[#1F2937]">
                                {row.duration}
                              </div>
                            )}
                          </td>
                        )}

                        <td
                          dir="auto"
                          className="border border-[#1F2937] px-2 py-2 sm:p-3 align-top text-[#111827] leading-relaxed break-words [overflow-wrap:anywhere] whitespace-normal"
                        >
                          {stepTitleText && (
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 pb-1 border-b border-[#E5E7EB]">
                              <span className="font-bold text-[#065F46] text-xs sm:text-sm break-words">
                                • {stepTitleText}
                              </span>
                              {row.duration && (
                                <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-semibold text-[#4B5563] shrink-0">
                                  ({row.duration})
                                </span>
                              )}
                            </div>
                          )}
                          {!stepTitleText && row.phase && group.rows.length > 1 && (
                            <div className="mb-1 font-bold text-[#065F46] text-xs break-words">
                              • {row.phase}
                            </div>
                          )}
                          <div className="whitespace-pre-line break-words [overflow-wrap:anywhere]">
                            {row.teacherActivity}
                          </div>
                          {row.svgDiagram && (
                            <div className="mt-2.5">
                              <SvgDiagramFrame svg={row.svgDiagram} caption={row.svgCaption} />
                            </div>
                          )}
                        </td>

                        <td
                          dir="auto"
                          className="border border-[#1F2937] px-2 py-2 sm:p-3 align-top text-[#111827] leading-relaxed break-words [overflow-wrap:anywhere] whitespace-normal bg-[#ECFDF5]/20"
                        >
                          <div className="font-medium text-[#1F2937] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                            {indicatorText}
                          </div>
                          {row.assessmentIndicator &&
                            row.learnerActivity &&
                            row.learnerActivity.trim() !== row.assessmentIndicator.trim() && (
                              <div className="mt-1.5 pt-1.5 border-t border-dashed border-[#D1D5DB] text-[11px] text-[#4B5563] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                                <span className="font-semibold text-[#065F46]">نشاط المتعلم: </span>
                                {row.learnerActivity}
                              </div>
                            )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 3: Independent Classroom Blackboard Plan */}
        {memo.blackboardPlan && (
          <div className="mb-5 w-full print-avoid-break">
            <h3 className="text-sm font-bold text-[#991B1B] mb-2">
              ثالثاً: مخطط السبورة (ما يُدوّن أثناء الحصة)
            </h3>
            <div
              dir={isForeignMemo ? 'ltr' : 'rtl'}
              className="border border-[#1F2937] rounded-xl overflow-hidden bg-white"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 print:grid-cols-3 divide-y md:divide-y-0 print:divide-y-0 md:divide-x print:divide-x md:divide-x-reverse print:divide-x-reverse divide-[#1F2937]">
                <div className="p-2.5 sm:p-3 bg-[#FEF2F2]/30 break-words [overflow-wrap:anywhere]">
                  <div className="text-xs font-bold text-[#991B1B] pb-1 mb-1.5 border-b border-[#1F2937]/25">
                    {isForeignMemo ? 'Right Side / الجانب الأيمن' : 'الجانب الأيمن من السبورة'}
                  </div>
                  <div
                    dir="auto"
                    className="text-xs sm:text-sm text-[#111827] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]"
                  >
                    {memo.blackboardPlan.rightSide}
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 bg-[#ECFDF5]/30 break-words [overflow-wrap:anywhere]">
                  <div className="text-xs font-bold text-[#065F46] pb-1 mb-1.5 border-b border-[#1F2937]/25">
                    {isForeignMemo ? 'Center / وسط السبورة' : 'وسط السبورة (الخلاصة / القاعدة)'}
                  </div>
                  <div
                    dir="auto"
                    className="text-xs sm:text-sm text-[#111827] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]"
                  >
                    {memo.blackboardPlan.centerSide}
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 bg-[#F9FAFB] break-words [overflow-wrap:anywhere]">
                  <div className="text-xs font-bold text-[#991B1B] pb-1 mb-1.5 border-b border-[#1F2937]/25">
                    {isForeignMemo ? 'Left Side / الجانب الأيسر' : 'الجانب الأيسر من السبورة'}
                  </div>
                  <div
                    dir="auto"
                    className="text-xs sm:text-sm text-[#111827] leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere]"
                  >
                    {memo.blackboardPlan.leftSide}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section 4: Daily Log Summary */}
        {memo.dailyLogSummary && (
          <div className="p-3 sm:p-3.5 rounded-xl bg-[#FAF8F5] border border-[#1F2937] print-avoid-break">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h4 className="text-xs font-bold text-[#065F46]">ملخص الكراس اليومي الجاهز</h4>
              <button
                type="button"
                onClick={handleCopyDailyLog}
                className="no-print min-h-[36px] px-2.5 py-1 text-xs font-medium text-[#065F46] hover:bg-[#065F46]/10 rounded-lg transition-colors inline-flex items-center gap-1.5"
              >
                {copiedDailyLog ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ الملخص</span>
                  </>
                )}
              </button>
            </div>
            <p
              dir="auto"
              className="text-xs sm:text-sm text-[#111827] leading-relaxed whitespace-pre-line break-words"
            >
              {memo.dailyLogSummary}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
