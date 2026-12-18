export type SupportedSpeechLang = 'ar-SA' | 'fr-FR' | 'en-US';

/**
 * Strips emojis, markdown symbols (*, #, _, `, ~), decorative bullets,
 * and extra whitespace while strictly preserving Arabic letters,
 * full Arabic diacritics (Tashkeel), and natural pause punctuation (، . ؛ ؟ !).
 */
export function cleanTextForSpeech(rawText: string): string {
  if (!rawText) return '';
  let text = String(rawText);

  // Remove emojis & pictographs (including ZWJ sequences and variation selectors)
  try {
    text = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu, ' ');
  } catch {
    // Fallback range removal for older JS engines
    text = text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ');
  }

  text = text
    .replace(/[\u200D\uFE0F\u2600-\u27BF]/g, ' ')
    // Remove markdown headings, bold/italic markers, code ticks, list symbols
    .replace(/[*#_`~^|>]+/g, ' ')
    .replace(/[•▪▫◦◆◇■□●○★☆✓✔✕✖✗✘←→↑↓]/g, ' ')
    // Replace decorative long dashes or repeated punctuation with gentle pauses
    .replace(/[—–]+/g, '، ')
    .replace(/\s*[:：]\s*/g, '، ')
    .replace(/\n+/g, '. ')
    // Clean orphaned parentheses/brackets while keeping their inner spoken words
    .replace(/[()[\]{}«»"“”]/g, ' ')
    // Normalize spacing around punctuation
    .replace(/\s+([،.؛؟!,;?])/g, '$1')
    .replace(/([،.؛؟!,;?]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

/**
 * Splits spoken text along natural pause boundaries (. ! ? ؟ ، ؛) into
 * browser-friendly chunks so speechSynthesis never cuts off and keeps natural rhythm.
 */
export function splitTextIntoSpeechChunks(rawText: string, maxChunkLen = 190): string[] {
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) return [];

  const rawSegments = cleaned.split(/(?<=[.!?؟،؛,;])\s+/);
  const chunks: string[] = [];
  let buffer = '';

  for (const seg of rawSegments) {
    const piece = seg.trim();
    if (!piece) continue;

    if ((buffer + ' ' + piece).trim().length <= maxChunkLen) {
      buffer = buffer ? `${buffer} ${piece}` : piece;
    } else {
      if (buffer) chunks.push(buffer);
      if (piece.length <= maxChunkLen) {
        buffer = piece;
      } else {
        const words = piece.split(' ');
        let wordBuf = '';
        for (const w of words) {
          if ((wordBuf + ' ' + w).trim().length <= maxChunkLen) {
            wordBuf = wordBuf ? `${wordBuf} ${w}` : w;
          } else {
            if (wordBuf) chunks.push(wordBuf);
            wordBuf = w;
          }
        }
        buffer = wordBuf;
      }
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

function scoreVoiceQuality(voice: SpeechSynthesisVoice, targetLang: SupportedSpeechLang): number {
  const vLang = (voice.lang || '').toLowerCase();
  const vName = (voice.name || '').toLowerCase();
  const prefix = targetLang.slice(0, 2).toLowerCase();

  if (!vLang.startsWith(prefix)) return -1;

  let score = 10;

  // Strongly prefer Google / Natural / Neural / Online / Enhanced voices
  if (vName.includes('natural')) score += 60;
  if (vName.includes('google')) score += 55;
  if (vName.includes('neural') || vName.includes('wavenet') || vName.includes('online')) score += 45;
  if (vName.includes('enhanced') || vName.includes('premium') || vName.includes('siri')) score += 35;

  if (targetLang === 'ar-SA') {
    if (vLang === 'ar-sa') score += 30;
    else if (vLang === 'ar-eg') score += 26;
    else if (vLang === 'ar-dz' || vLang === 'ar-ae' || vLang === 'ar-jo') score += 18;
    // Named high-quality Arabic voices across Windows / macOS / ChromeOS
    if (/(salma|zariyah|hamed|shakir|maged|laila|mariam|tarik|naayf)/.test(vName)) {
      score += 22;
    }
  } else if (vLang === targetLang.toLowerCase()) {
    score += 25;
  }

  if (voice.default) score += 4;
  return score;
}

/**
 * Selects the highest-quality available voice on the user's device,
 * prioritizing Google / Natural / ar-SA / ar-EG voices for Arabic.
 */
export function pickBestSpeechVoice(langCode: SupportedSpeechLang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const score = scoreVoiceQuality(voice, langCode);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

export const SPEECH_RATE = 0.9;
export const SPEECH_PITCH = 1.05;
