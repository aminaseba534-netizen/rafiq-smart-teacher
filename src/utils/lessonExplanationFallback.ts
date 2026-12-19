import {
  LessonExplanationSectionData,
  LessonWorkedExample,
  OfficialLessonText,
} from '../types';

const EXPLANATION_CACHE_PREFIX = 'rafiq_lesson_explanation_v2_';

export interface ParsedLessonContentBlock {
  id: string;
  kind: 'labeled' | 'numbered' | 'bullet' | 'paragraph';
  label?: string;
  text: string;
}

export function parseLessonContentBlocks(rawContent: string): ParsedLessonContentBlock[] {
  const normalized = (rawContent || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) return [];

  const rawLines = normalized
    .split(/\n+/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  const blocks: ParsedLessonContentBlock[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Check bullet lines (-, •, *, ▪, ✓)
    const bulletMatch = line.match(/^[-•*▪✓●►]+\s+(.+)$/);
    if (bulletMatch) {
      const body = bulletMatch[1].trim();
      const colonIdx = findShortLabelColonIndex(body);
      if (colonIdx > 0) {
        blocks.push({
          id: `blk_${i}`,
          kind: 'labeled',
          label: body.slice(0, colonIdx).trim(),
          text: body.slice(colonIdx + 1).trim(),
        });
      } else {
        blocks.push({
          id: `blk_${i}`,
          kind: 'bullet',
          text: body,
        });
      }
      continue;
    }

    // Check numbered lines (1., 1-, 1), ١., أولا:)
    const numberedMatch = line.match(/^(\d+|[١-٩][٠-٩]?)\s*[.\-)\]]\s+(.+)$/);
    if (numberedMatch) {
      const body = numberedMatch[2].trim();
      const colonIdx = findShortLabelColonIndex(body);
      if (colonIdx > 0) {
        blocks.push({
          id: `blk_${i}`,
          kind: 'labeled',
          label: `${numberedMatch[1]}. ${body.slice(0, colonIdx).trim()}`,
          text: body.slice(colonIdx + 1).trim(),
        });
      } else {
        blocks.push({
          id: `blk_${i}`,
          kind: 'numbered',
          label: numberedMatch[1],
          text: body,
        });
      }
      continue;
    }

    // Check labeled line ("التعريف: ...", "القاعدة: ...", "مثال: ...", "La règle : ...")
    const colonIdx = findShortLabelColonIndex(line);
    if (colonIdx > 0) {
      blocks.push({
        id: `blk_${i}`,
        kind: 'labeled',
        label: line.slice(0, colonIdx).trim(),
        text: line.slice(colonIdx + 1).trim(),
      });
      continue;
    }

    // If a single long paragraph exceeds ~260 chars with multiple sentences, split cleanly into readable paragraphs
    if (line.length > 260 && rawLines.length <= 2) {
      const subSentences = line
        .split(/(?<=[.!?؟])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (subSentences.length >= 2) {
        subSentences.forEach((sentence, sIdx) => {
          const sColon = findShortLabelColonIndex(sentence);
          if (sColon > 0) {
            blocks.push({
              id: `blk_${i}_${sIdx}`,
              kind: 'labeled',
              label: sentence.slice(0, sColon).trim(),
              text: sentence.slice(sColon + 1).trim(),
            });
          } else {
            blocks.push({
              id: `blk_${i}_${sIdx}`,
              kind: 'paragraph',
              text: sentence,
            });
          }
        });
        continue;
      }
    }

    blocks.push({
      id: `blk_${i}`,
      kind: 'paragraph',
      text: line,
    });
  }

  return blocks;
}

function findShortLabelColonIndex(text: string): number {
  const idx = text.indexOf(':');
  if (idx <= 1 || idx > 42) return -1;
  const after = text.slice(idx + 1).trim();
  if (!after || after.length < 3) return -1;
  // Avoid breaking time like 10:30 or URLs like http://
  if (/^\d/.test(after) || after.startsWith('//')) return -1;
  return idx;
}

function extractSentencesFromContent(content: string): string[] {
  return (content || '')
    .replace(/\r/g, '\n')
    .split(/[\n.!؟?؛]+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 12);
}

export function loadCachedLessonExplanation(
  lessonId: string
): LessonExplanationSectionData | null {
  try {
    const raw = window.localStorage.getItem(`${EXPLANATION_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LessonExplanationSectionData;
    if (parsed && parsed.goldenRule && Array.isArray(parsed.examples)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedLessonExplanation(
  lessonId: string,
  data: LessonExplanationSectionData
): void {
  try {
    window.localStorage.setItem(
      `${EXPLANATION_CACHE_PREFIX}${lessonId}`,
      JSON.stringify(data)
    );
  } catch {
    // Ignore storage quota
  }
}

function pickGoldenRuleFromContent(lesson: OfficialLessonText): string {
  const blocks = parseLessonContentBlocks(lesson.content || '');
  const ruleKeywords = ['القاعدة', 'الخلاصة', 'أستنتج', 'تذكر', 'ملاحظة', 'التعريف', 'المفهوم', 'règle', 'retenir', 'remember', 'summary'];

  const labeledRule = blocks.find(
    (b) =>
      b.label &&
      ruleKeywords.some((kw) => b.label!.toLowerCase().includes(kw.toLowerCase()))
  );
  if (labeledRule) {
    return `${labeledRule.label}: ${labeledRule.text}`;
  }

  const sentences = extractSentencesFromContent(lesson.content || '');
  if (sentences.length > 0) {
    // Prefer a concise, self-contained summary/closing or opening sentence from the real DB content
    const concise =
      sentences.find((s) => s.length >= 25 && s.length <= 180) || sentences[0];
    return concise;
  }

  return `ملخص درس «${lesson.title.trim()}» (${lesson.subject} — ${lesson.level}).`;
}

export function buildFallbackLessonExplanation(
  lesson: OfficialLessonText
): LessonExplanationSectionData {
  const goldenRule = pickGoldenRuleFromContent(lesson);
  const blocks = parseLessonContentBlocks(lesson.content || '');

  // Build content-grounded focal items strictly from the real DB `content` (zero canned boilerplate)
  const meaningfulBlocks = blocks.filter((b) => {
    const full = b.label ? `${b.label}: ${b.text}` : b.text;
    return full.trim().length >= 10 && full.trim() !== goldenRule.trim();
  });

  const examples: LessonWorkedExample[] = meaningfulBlocks.slice(0, 3).map((blk, idx) => {
    const focusTitle = blk.label || `العنصر الأساسي ${idx + 1}`;
    return {
      id: `${lesson.id}_content_item_${idx + 1}`,
      title: focusTitle,
      badge: `من نص الدرس`,
      question: blk.label
        ? `ما المقصود بـ «${blk.label}» في درس «${lesson.title.trim()}»؟`
        : `تأمل هذه الفكرة الأساسية من درس «${lesson.title.trim()}»:`,
      thoughtProcess: `ورد هذا العنصر في النص الرسمي للدرس ضمن مادة ${lesson.subject} (${lesson.term}). اقرأ العبارة بتركيز واربطها بعنوان الدرس.`,
      finalAnswer: blk.text,
    };
  });

  return {
    lessonId: lesson.id,
    goldenRule,
    examples,
  };
}

export function buildFallbackExtraWorkedExample(
  _lesson: OfficialLessonText,
  _count: number
): LessonWorkedExample | null {
  // Never fabricate generic boilerplate examples when AI generation is unavailable
  return null;
}
