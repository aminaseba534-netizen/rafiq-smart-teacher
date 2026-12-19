import dotenv from 'dotenv';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function loadEnvFiles() {
  const candidates =
    process.env.NODE_ENV === 'production'
      ? ['.env.production.local', '.env.production', '.env.local', '.env']
      : ['.env.local', '.env', '.env.production'];
  for (const filename of candidates) {
    const filePath = path.resolve(process.cwd(), filename);
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false });
    }
  }
}

loadEnvFiles();

const PORT = 3000;

function resolveSuperAdminEmail(): string {
  return (
    process.env.SUPER_ADMIN_EMAIL ||
    process.env.VITE_SUPER_ADMIN_EMAIL ||
    ''
  )
    .trim()
    .toLowerCase();
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const firebaseConfig = loadFirebaseConfig();

const PRIMARY_GEMINI_MODEL = 'gemini-3.8-flash';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
] as const;

function resolveGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return '';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    const err = new Error('MISSING_GEMINI_API_KEY');
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiJson<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('EMPTY_GEMINI_RESPONSE');
  }
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('INVALID_GEMINI_JSON');
  }
}

function sleepMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAuthOrKeyError(err: unknown): boolean {
  const status = (err as { status?: number; statusCode?: number })?.statusCode ??
    (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg === 'MISSING_GEMINI_API_KEY' ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('API key not valid') ||
    status === 401 ||
    status === 403
  );
}

const TOTAL_GEMINI_DEADLINE_MS = 60000;
const PER_ATTEMPT_TIMEOUT_MS = 28000;

async function withTimeout<T>(promise: Promise<T>, ms: number, errorCode: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error(errorCode);
          (timeoutErr as Error & { statusCode?: number }).statusCode = 504;
          reject(timeoutErr);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractCleanErrorMessage(error: unknown): string {
  if (!error) return 'Unknown error';
  const status =
    (error as { statusCode?: number; status?: number })?.statusCode ??
    (error as { status?: number })?.status;
  let rawMsg = error instanceof Error ? error.message : String(error);

  // Extract readable upstream message if @google/genai embedded JSON in error.message
  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMsg.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      const innerMsg = parsed?.error?.message || parsed?.message;
      const innerCode = parsed?.error?.code;
      const innerStatus = parsed?.error?.status;
      if (innerMsg) {
        const prefix = [innerCode ?? status, innerStatus].filter(Boolean).join(' ');
        rawMsg = prefix ? `[${prefix}] ${innerMsg}` : innerMsg;
      }
    } catch {
      // Keep original rawMsg if not valid JSON
    }
  } else if (status && !rawMsg.includes(String(status))) {
    rawMsg = `[${status}] ${rawMsg}`;
  }

  // Never leak any API key pattern in error strings
  const sanitized = rawMsg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').trim();
  return sanitized.length > 360 ? `${sanitized.slice(0, 360)}...` : sanitized;
}

type GeminiContentInput =
  | string
  | {
      parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      >;
    };

async function generateStructuredContent(params: {
  contents: GeminiContentInput;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}) {
  const ai = getGeminiClient();
  const modelsToTry = [PRIMARY_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS];
  const startedAt = Date.now();
  let lastError: unknown;
  const attemptSummaries: string[] = [];

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remainingMs = TOTAL_GEMINI_DEADLINE_MS - (Date.now() - startedAt);
      if (remainingMs < 1500) {
        const detail = attemptSummaries.length
          ? `GEMINI_TIMEOUT: ${attemptSummaries.join(' | ')}`
          : 'GEMINI_TIMEOUT: Exceeded server deadline';
        const timeoutErr = new Error(detail);
        (timeoutErr as Error & { statusCode?: number }).statusCode = 504;
        throw timeoutErr;
      }

      try {
        const config: Record<string, unknown> = {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
          maxOutputTokens: 8192,
        };
        if (model === 'gemini-3.8-flash' || model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const attemptMs = Math.min(PER_ATTEMPT_TIMEOUT_MS, remainingMs);
        const res = await withTimeout(
          ai.models.generateContent({
            model,
            contents: params.contents,
            config,
          }),
          attemptMs,
          `GEMINI_TIMEOUT (${model} > ${Math.round(attemptMs / 1000)}s)`
        );

        if (!res.text || !res.text.trim()) {
          throw new Error(`EMPTY_GEMINI_RESPONSE (${model})`);
        }
        return res;
      } catch (err) {
        lastError = err;
        if (isAuthOrKeyError(err)) {
          throw err;
        }
        const status = (err as { status?: number })?.status;
        const msg = err instanceof Error ? err.message : String(err);
        const shortErr = extractCleanErrorMessage(err);
        attemptSummaries.push(`${model}: ${shortErr}`);
        console.warn(
          `Gemini request failed (model=${model}, attempt=${attempt + 1}, status=${status ?? 'n/a'}): ${shortErr}`
        );

        // If model itself is missing/deprecated or experiencing a 503 overload spike, move immediately to fallback model
        if (
          status === 404 ||
          status === 503 ||
          msg.includes('NOT_FOUND') ||
          msg.includes('UNAVAILABLE')
        ) {
          break;
        }

        // On per-attempt timeout, move immediately to next fallback model if time remains
        if (msg.startsWith('GEMINI_TIMEOUT')) {
          break;
        }

        const isRetryableParseOrNet =
          status === 500 ||
          msg.includes('EMPTY_GEMINI_RESPONSE') ||
          msg.includes('INVALID_GEMINI_JSON') ||
          msg.includes('fetch failed') ||
          msg.includes('ECONNRESET');

        const timeAfterError = TOTAL_GEMINI_DEADLINE_MS - (Date.now() - startedAt);
        if (isRetryableParseOrNet && attempt === 0 && timeAfterError > 4000) {
          await sleepMs(250);
          continue;
        }
        break;
      }
    }
  }

  const lastStatus =
    (lastError as { statusCode?: number; status?: number })?.statusCode ??
    (lastError as { status?: number })?.status ??
    503;
  const summaryMsg =
    attemptSummaries.length > 0
      ? attemptSummaries.join(' | ')
      : lastError instanceof Error
        ? lastError.message
        : 'GEMINI_GENERATION_FAILED';
  const combinedErr = new Error(summaryMsg);
  (combinedErr as Error & { statusCode?: number }).statusCode = lastStatus;
  throw combinedErr;
}

type PedagogicalActivityKind =
  | 'music_anthem'
  | 'oral_comprehension'
  | 'reading_comprehension'
  | 'general';

function detectPedagogicalActivityType(
  subject: string,
  domain: string,
  title: string
): PedagogicalActivityKind {
  const domainNorm = domain.trim();
  const combined = `${domain} ${subject} ${title}`;

  if (/موسيق|موسيقي|أنشود|انشود|نشيد|محفوظات|محفوظ/i.test(domainNorm) || /موسيق|أنشود|انشود|نشيد|محفوظات/i.test(subject)) {
    return 'music_anthem';
  }
  if (/فهم\s*المكتوب|المكتوب|قراءة|مطالعة|أفهم\s*النص/i.test(domainNorm)) {
    return 'reading_comprehension';
  }
  if (/فهم\s*المنطوق|المنطوق|تعبير\s*شفوي|تسميع/i.test(domainNorm)) {
    return 'oral_comprehension';
  }
  if (/موسيق|أنشود|انشود|نشيد|محفوظات|محفوظ/i.test(combined)) {
    return 'music_anthem';
  }
  if (/فهم\s*المنطوق|المنطوق/i.test(combined)) {
    return 'oral_comprehension';
  }
  if (/فهم\s*المكتوب|قراءة|أفهم\s*النص|مطالعة/i.test(combined)) {
    return 'reading_comprehension';
  }
  return 'general';
}

const EXACT_TEXT_GUIDE_NOTICE =
  '📌 للحصول على التطابق الحرفي 100% مع الكتاب المدرسي ودليل المعلم، يرجى التقاط صورة للصفحة أو لصق النص في الخانة أعلاه وسيتكفل التطبيق بتفريغ المذكرة حوله فوراً.';

function stripRoboticAiPhrases(text: string): string {
  return text
    .replace(
      /(?:^|\n)\s*(?:بصفتي\s+(?:ذكاءً\s*اصطناعياً|مساعداً\s*ذكياً|أستاذاً|مفتشاً)[^\n]*|إليك\s+(?:هذا\s+)?(?:الاختبار|الفرض|النص|الموضوع|التصحيح)[^\n]*|بالطبع[،,!]?\s*(?:إليك|يسعدني)[^\n]*|يسعدني\s+(?:مساعدتك|تقديم)[^\n]*|فيما\s+يلي\s+(?:موضوع|اختبار|فرض)[^\n]*|As an AI[^\n]*|Here is (?:the|your) (?:exam|test)[^\n]*|Voici (?:le|votre) (?:sujet|devoir|examen)[^\n]*)\s*(?:\n|$)/gi,
      '\n'
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeStudentQuestionText(rawQuestion: unknown): string {
  const text = typeof rawQuestion === 'string' ? stripRoboticAiPhrases(rawQuestion.trim()) : '';
  if (!text) return '';
  // Strip any accidental inline answer/hint annotations appended by the model
  return text
    .replace(/\s*[(\[]\s*(?:الإجابة|الجواب|الحل|Réponse|Answer)\s*[:：][^)\]]*[)\]]\s*/gi, ' ')
    .replace(/\s*(?:الإجابة النموذجية|الجواب النموذجي|الحل المقترح)\s*[:：].*$/gim, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeVoiceScriptForSpeech(raw: unknown): string {
  const base = sanitizeStudentQuestionText(raw);
  if (!base) return '';
  let text = base;
  try {
    text = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}]/gu, ' ');
  } catch {
    text = text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ');
  }
  return text
    .replace(/[\u200D\uFE0F\u2600-\u27BF]/g, ' ')
    .replace(/[*#_`~^|>]+/g, ' ')
    .replace(/[•▪▫◦◆◇■□●○★☆✓✔✕✖✗✘]/g, ' ')
    .replace(/[—–]+/g, '، ')
    .replace(/\s*[:：]\s*/g, '، ')
    .replace(/\n+/g, '. ')
    .replace(/[()[\]{}«»"“”]/g, ' ')
    .replace(/\s+([،.؛؟!,;?])/g, '$1')
    .replace(/([،.؛؟!,;?]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeStudentPassageText(raw: unknown): string {
  const text = typeof raw === 'string' ? stripRoboticAiPhrases(raw) : '';
  if (!text) return '';
  return text
    .replace(/[ \t]*[(\[]\s*(?:الإجابة|الجواب|الحل|Réponse|Answer)\s*[:：][^)\]]*[)\]][ \t]*/gi, ' ')
    .replace(/^[ \t]*(?:الإجابة النموذجية|الجواب النموذجي|الحل المقترح)\s*[:：].*$/gim, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function roundToHalf(val: number): number {
  return Math.round(val * 2) / 2;
}

function normalizeExamPointsAndCorrection(
  parsed: Record<string, unknown>,
  totalPoints: number
) {
  const exercises = Array.isArray(parsed.exercises)
    ? (parsed.exercises as Array<Record<string, unknown>>)
    : [];
  const situation =
    parsed.situationIntegration && typeof parsed.situationIntegration === 'object'
      ? (parsed.situationIntegration as Record<string, unknown>)
      : null;

  if (exercises.length > 0 && situation) {
    const rawExPoints = exercises.map((ex) => {
      const n = Number(ex.points);
      return Number.isFinite(n) && n > 0 ? roundToHalf(n) : 0;
    });
    const rawSitPoints = Number(situation.points);
    let sitPoints =
      Number.isFinite(rawSitPoints) && rawSitPoints > 0
        ? roundToHalf(rawSitPoints)
        : totalPoints === 10
        ? 4
        : 8;

    const currentSum = rawExPoints.reduce((acc, p) => acc + p, 0) + sitPoints;
    if (Math.abs(currentSum - totalPoints) > 0.01) {
      // Deterministically rebalance to match exact official scale (10 or 20)
      sitPoints = Math.min(
        totalPoints - exercises.length * 1.5,
        Math.max(2, totalPoints === 10 ? 4 : 8)
      );
      const remaining = totalPoints - sitPoints;
      const basePerEx = roundToHalf(Math.floor((remaining / exercises.length) * 2) / 2);
      let assignedSum = 0;
      for (let i = 0; i < exercises.length; i++) {
        if (i === exercises.length - 1) {
          rawExPoints[i] = roundToHalf(Math.max(1, remaining - assignedSum));
        } else {
          rawExPoints[i] = Math.max(1, basePerEx);
          assignedSum += rawExPoints[i];
        }
      }
      const diff = roundToHalf(
        totalPoints - (rawExPoints.reduce((a, b) => a + b, 0) + sitPoints)
      );
      if (Math.abs(diff) > 0.01) {
        sitPoints = roundToHalf(sitPoints + diff);
      }
    }

    exercises.forEach((ex, idx) => {
      ex.points = rawExPoints[idx];
    });
    situation.points = sitPoints;

    if (parsed.correction && typeof parsed.correction === 'object') {
      const corr = parsed.correction as Record<string, unknown>;
      if (Array.isArray(corr.exercises)) {
        corr.exercises = (corr.exercises as Array<Record<string, unknown>>).map((ce, idx) => ({
          ...ce,
          exerciseTitle:
            typeof ce.exerciseTitle === 'string' && ce.exerciseTitle.trim()
              ? ce.exerciseTitle.trim()
              : String(exercises[idx]?.title || `التمرين ${idx + 1}`),
          totalPoints:
            typeof rawExPoints[idx] === 'number'
              ? rawExPoints[idx]
              : Number(ce.totalPoints) || 0,
        }));
      }
    }
  }
}

type ExamSubjectKind = 'language' | 'humanities' | 'science';

function classifyExamSubjectKind(subject: string): ExamSubjectKind {
  const s = subject.trim().toLowerCase();
  if (
    /عربي|فرنسي|إنجليز|انجليز|أمازيغ|امازيغ|إسبان|اسبان|ألمان|المان|إيطال|ايطال|قراءة|تعبير|français|francais|french|english|anglais|tamazight/.test(
      s
    )
  ) {
    return 'language';
  }
  if (
    /إسلامي|اسلامي|تاريخ|جغرافيا|مدني|فلسف|اجتماعيات/.test(s)
  ) {
    return 'humanities';
  }
  return 'science';
}

interface GroundingSourceLink {
  title: string;
  uri: string;
}

const DEFAULT_CURRICULUM_WORKER_URL = 'https://workers.dev';

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal' ||
    lower === '169.254.169.254'
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^172\.(1[6-9]|2\d|3[01])\./.test(lower)) {
    return true;
  }
  return false;
}

function resolveCurriculumWorkerUrl(): string {
  const raw = (process.env.CURRICULUM_WORKER_URL || DEFAULT_CURRICULUM_WORKER_URL).trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

type CurriculumSearchKind = 'lesson' | 'exam';

function buildSiteRestrictedSearchQuery(params: {
  searchKind: CurriculumSearchKind;
  title: string;
  subject: string;
  resolvedLevel: string;
}): string {
  const cleanLevel = params.resolvedLevel.trim();
  if (params.searchKind === 'exam') {
    const cleanSubject = params.subject.trim();
    return `site:dzexams.com OR site:ency-education.com OR site:eddirasa.com اختبار "${cleanSubject}" "${cleanLevel}"`;
  }
  const cleanTitle = params.title.trim();
  return `site:eddirasa.com OR site:ency-education.com OR site:ta3lime.com "${cleanTitle}" "${cleanLevel}"`;
}

interface WorkerFetchResult {
  fullText: string;
  sourceUrl: string;
  workerFailed: boolean;
  failReason: string;
}

async function fetchCurriculumFullTextFromWorker(
  query: string
): Promise<WorkerFetchResult> {
  const workerUrl = resolveCurriculumWorkerUrl();
  if (!workerUrl || !query.trim()) {
    return { fullText: '', sourceUrl: '', workerFailed: true, failReason: 'عنوان خادم البحث غير متاح' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(workerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        fullText: '',
        sourceUrl: '',
        workerFailed: true,
        failReason: `HTTP ${response.status}`,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {
        fullText: '',
        sourceUrl: '',
        workerFailed: true,
        failReason: 'CORS أو خطأ شبكة (استجابة ليست JSON)',
      };
    }

    const payload = (await response.json()) as {
      fullText?: unknown;
      text?: unknown;
      content?: unknown;
      sourceUrl?: unknown;
      uri?: unknown;
    };
    const candidate =
      typeof payload?.fullText === 'string'
        ? payload.fullText
        : typeof payload?.text === 'string'
          ? payload.text
          : typeof payload?.content === 'string'
            ? payload.content
            : '';
    const sourceUrl =
      typeof payload?.sourceUrl === 'string'
        ? payload.sourceUrl
        : typeof payload?.uri === 'string'
          ? payload.uri
          : '';

    const trimmed = candidate.trim();
    if (!trimmed) {
      return { fullText: '', sourceUrl: '', workerFailed: true, failReason: 'لا يوجد نص كامل في نتائج البحث' };
    }
    return { fullText: trimmed.slice(0, 18000), sourceUrl: sourceUrl.trim(), workerFailed: false, failReason: '' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      fullText: '',
      sourceUrl: '',
      workerFailed: true,
      failReason: msg.includes('aborted') ? 'انتهت مهلة الطلب (Timeout)' : msg,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function sanitizeExternalUri(rawUri: string): string {
  const trimmed = rawUri.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function isSufficientCurriculumText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 60) return false;
  if (/^(?:NOT_FOUND|لم يتم العثور|تعذر العثور|عذراً.*لا تتوفر)/i.test(trimmed)) {
    return false;
  }
  return true;
}

interface CurriculumSourceResolution {
  retrievedText: string;
  sourceUrls: GroundingSourceLink[];
  hasVerifiedSource: boolean;
  sourceOrigin: 'google_search' | 'worker' | 'none';
}

async function fetchCurriculumViaGoogleSearchGrounding(params: {
  searchKind: CurriculumSearchKind;
  siteQuery: string;
  title: string;
  activityKind: PedagogicalActivityKind;
  subject: string;
  domain: string;
  resolvedLevel: string;
}): Promise<{ fullText: string; sourceUrls: GroundingSourceLink[]; succeeded: boolean }> {
  const activityLabel =
    params.activityKind === 'oral_comprehension'
      ? 'فهم المنطوق (من دليل المعلم الجزائري)'
      : params.activityKind === 'reading_comprehension'
        ? 'القراءة / فهم المكتوب (من كتاب التلميذ الجزائري)'
        : params.activityKind === 'music_anthem'
          ? 'الأنشودة / المحفوظات'
          : params.domain.trim() || params.subject.trim();

  const searchPrompt =
    params.searchKind === 'exam'
      ? `نفّذ البحث التالي حصرياً عبر Google Search:
${params.siteQuery}

تفاصيل الاختبار / الفرض المطلوب:
- المادة: "${params.subject.trim()}"
- السنة الدراسية: "${params.resolvedLevel.trim()}"
- الدروس / المحاور: "${params.title.trim()}"

قواعد صارمة عند استخراج المحتوى:
1. ابحث حصرياً داخل المواقع التعليمية الجزائرية المحددة في الاستعلام (dzexams.com، ency-education.com، eddirasa.com).
2. انسخ محتوى الاختبار أو الفرض الحقيقي (النص أو السند، التمارين، الوضعية الإدماجية، والتصحيح النموذجي وسلّم التنقيط) كما ورد في تلك المواقع بالضبط دون تأليف أو تحريف.
3. يُمنع تأليف اختبار من خيالك؛ إذا لم تجد موضوع اختبار مطابقاً في نتائج البحث داخل تلك المواقع أعد كلمة NOT_FOUND فقط.`
      : `نفّذ البحث التالي حصرياً عبر Google Search:
${params.siteQuery}

تفاصيل الدرس المطلوب:
- عنوان الدرس: "${params.title.trim()}"
- النشاط / الميدان: "${activityLabel}"
- المادة: "${params.subject.trim()}"
- السنة الدراسية: "${params.resolvedLevel.trim()}"

قواعد صارمة عند استخراج المحتوى:
1. ابحث حصرياً داخل المواقع التعليمية الجزائرية المحددة في الاستعلام (eddirasa.com، ency-education.com، ta3lime.com).
2. انسخ النص الحرفي الكامل للدرس أو محتواه كما ورد في تلك المواقع بالضبط دون تأليف أو تحريف أو اختصار.
3. إذا كان النشاط "فهم المنطوق"، استخرج نص فهم المنطوق من دليل المعلم فقط ولا تخلطه بنص القراءة.
4. يُمنع تأليف أي نص من خيالك؛ إذا لم تجد النص الحقيقي في نتائج البحث داخل تلك المواقع أعد كلمة NOT_FOUND فقط.`;

  try {
    const ai = getGeminiClient();
    const modelsToTry = [PRIMARY_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS];
    for (const model of modelsToTry) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: searchPrompt,
            config: {
              tools: [{ googleSearch: {} }],
              systemInstruction:
                'أنت باحث دقيق في المناهج والاختبارات الجزائرية. استخدم أداة Google Search حصرياً داخل المواقع المحددة بـ site: واستخرج المحتوى الحرفي كما ورد بالضبط دون تأليف. أعد نصاً عادياً فقط بدون JSON.',
              maxOutputTokens: 4096,
            },
          }),
          20000,
          `GOOGLE_SEARCH_TIMEOUT (${model})`
        );

        const rawText = (response.text || '')
          .replace(/^```[\w]*\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();

        const rawChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const seenUris = new Set<string>();
        const sourceUrls: GroundingSourceLink[] = [];
        for (const chunk of rawChunks) {
          const safeUri = sanitizeExternalUri(chunk?.web?.uri || '');
          if (!safeUri || seenUris.has(safeUri)) continue;
          seenUris.add(safeUri);
          const title = (chunk?.web?.title || '').trim() || 'موقع تعليمي جزائري';
          sourceUrls.push({ title: title.slice(0, 120), uri: safeUri });
        }

        if (isSufficientCurriculumText(rawText)) {
          return {
            fullText: rawText.slice(0, 14000),
            sourceUrls: sourceUrls.slice(0, 8),
            succeeded: true,
          };
        }
      } catch (innerErr) {
        if (isAuthOrKeyError(innerErr)) throw innerErr;
        console.warn(
          `Google Search grounding attempt failed (model=${model}):`,
          extractCleanErrorMessage(innerErr)
        );
      }
    }
  } catch (err) {
    console.warn('Google Search grounding error:', extractCleanErrorMessage(err));
  }

  return { fullText: '', sourceUrls: [], succeeded: false };
}

async function resolveCurriculumSourceAutomatically(params: {
  searchKind?: CurriculumSearchKind;
  title: string;
  activityKind: PedagogicalActivityKind;
  subject: string;
  domain: string;
  resolvedLevel: string;
}): Promise<CurriculumSourceResolution> {
  const searchKind: CurriculumSearchKind = params.searchKind || 'lesson';
  const siteQuery = buildSiteRestrictedSearchQuery({
    searchKind,
    title: params.title,
    subject: params.subject,
    resolvedLevel: params.resolvedLevel,
  });

  // Tier 1: Official Gemini built-in Google Search grounding (plain-text, no JSON/schema)
  const googleResult = await fetchCurriculumViaGoogleSearchGrounding({
    ...params,
    searchKind,
    siteQuery,
  });
  if (googleResult.succeeded && googleResult.fullText) {
    return {
      retrievedText: googleResult.fullText,
      sourceUrls: googleResult.sourceUrls,
      hasVerifiedSource: true,
      sourceOrigin: 'google_search',
    };
  }

  // Tier 2: Backup search worker (https://workers.dev) with the exact same site: query inside safe try/catch
  const workerResult = await fetchCurriculumFullTextFromWorker(siteQuery);
  if (!workerResult.workerFailed && isSufficientCurriculumText(workerResult.fullText)) {
    const safeWorkerUri = sanitizeExternalUri(workerResult.sourceUrl);
    return {
      retrievedText: workerResult.fullText,
      sourceUrls: safeWorkerUri
        ? [{ title: 'موقع المصدر التعليمي', uri: safeWorkerUri }]
        : [],
      hasVerifiedSource: true,
      sourceOrigin: 'worker',
    };
  }

  return {
    retrievedText: '',
    sourceUrls: [],
    hasVerifiedSource: false,
    sourceOrigin: 'none',
  };
}

const teacherTrialLocks = new Set<string>();
const usedTeacherTrialDevices = new Set<string>();
const studentTrialLocks = new Set<string>();
const usedStudentTrialDevices = new Set<string>();

type SpaceScope = 'teacher' | 'student';

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseToken(idToken: string): Promise<VerifiedAuthUser> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!res.ok) {
    throw new Error('INVALID_TOKEN');
  }
  const data = (await res.json()) as {
    users?: Array<{ localId: string; email?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user || !user.localId || !user.email) {
    throw new Error('INVALID_TOKEN');
  }
  return {
    uid: user.localId,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
  };
}

const GRADE_LABELS: Record<string, string> = {
  prep: 'القسم التحضيري',
  p1: 'السنة الأولى ابتدائي',
  p2: 'السنة الثانية ابتدائي',
  p3: 'السنة الثالثة ابتدائي',
  p4: 'السنة الرابعة ابتدائي',
  p5: 'السنة الخامسة ابتدائي',
  m1: 'السنة الأولى متوسط',
  m2: 'السنة الثانية متوسط',
  m3: 'السنة الثالثة متوسط',
  m4: 'السنة الرابعة متوسط',
  s1: 'السنة الأولى ثانوي',
  s2: 'السنة الثانية ثانوي',
  s3: 'السنة الثالثة ثانوي',
};

const VALID_GRADE_IDS = new Set(Object.keys(GRADE_LABELS));

const PRIMARY_MIDDLE_CODE_TO_ID: Record<string, string> = {
  '1AP': 'p1',
  '2AP': 'p2',
  '3AP': 'p3',
  '4AP': 'p4',
  '5AP': 'p5',
  '1AM': 'm1',
  '2AM': 'm2',
  '3AM': 'm3',
  '4AM': 'm4',
};

const GRADE_ID_TO_OFFICIAL_CODE: Record<string, string> = {
  p1: '1AP',
  p2: '2AP',
  p3: '3AP',
  p4: '4AP',
  p5: '5AP',
  m1: '1AM',
  m2: '2AM',
  m3: '3AM',
  m4: '4AM',
};

function normalizeServerAllowedLevel(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'all';
  const upper = trimmed.toUpperCase();
  if (upper === 'ALL' || trimmed === 'جميع المستويات') return 'all';
  if (PRIMARY_MIDDLE_CODE_TO_ID[upper]) return PRIMARY_MIDDLE_CODE_TO_ID[upper];
  const lower = trimmed.toLowerCase();
  if (VALID_GRADE_IDS.has(lower)) return lower;
  return 'all';
}

function toSupabaseLevelCode(gradeIdOrAll?: string | null): string {
  const normalized = normalizeServerAllowedLevel(gradeIdOrAll);
  if (normalized === 'all') return 'ALL';
  return GRADE_ID_TO_OFFICIAL_CODE[normalized] || normalized.toUpperCase();
}

const VALID_ASSESSMENT_TYPES = new Set([
  'تقويم تشخيصي',
  'تقويم مرحلي',
  'فرض محروس',
  'اختبار الفصل الأول',
  'اختبار الفصل الثاني',
  'اختبار الفصل الثالث',
]);

type ForeignSubjectLang = 'fr' | 'en' | 'es' | 'de' | 'it' | null;

function detectForeignSubjectLanguage(subject: string): ForeignSubjectLang {
  const normalized = subject.trim().toLowerCase();
  if (!normalized) return null;
  if (
    normalized.includes('فرنسي') ||
    normalized.includes('الفرنسية') ||
    normalized.includes('français') ||
    normalized.includes('francais') ||
    normalized.includes('french')
  ) {
    return 'fr';
  }
  if (
    normalized.includes('إنجليز') ||
    normalized.includes('انجليز') ||
    normalized.includes('الإنجليزية') ||
    normalized.includes('الانجليزية') ||
    normalized.includes('english') ||
    normalized.includes('anglais')
  ) {
    return 'en';
  }
  if (
    normalized.includes('إسبان') ||
    normalized.includes('اسبان') ||
    normalized.includes('espagnol') ||
    normalized.includes('español') ||
    normalized.includes('spanish')
  ) {
    return 'es';
  }
  if (
    normalized.includes('ألمان') ||
    normalized.includes('المان') ||
    normalized.includes('allemand') ||
    normalized.includes('deutsch') ||
    normalized.includes('german')
  ) {
    return 'de';
  }
  if (
    normalized.includes('إيطال') ||
    normalized.includes('ايطال') ||
    normalized.includes('italien') ||
    normalized.includes('italiano') ||
    normalized.includes('italian')
  ) {
    return 'it';
  }
  return null;
}

function buildLanguageGuidance(
  foreignLang: ForeignSubjectLang,
  mode:
    | 'memo'
    | 'daily_log'
    | 'inspector'
    | 'exam'
    | 'detailed_explain'
    | 'board_summary'
    | 'student_summary'
    | 'student_practice'
    | 'student_tutor'
): { promptRule: string; systemInstruction: string } {
  if (foreignLang === 'fr') {
    const common =
      'CRITICAL LANGUAGE INSTRUCTION: The selected subject is French (اللغة الفرنسية). You MUST write ALL educational content in clear, natural, level-appropriate FRENCH matching the Algerian National Education curriculum (2e génération).';
    if (mode === 'exam' || mode === 'student_practice') {
      return {
        promptRule: `\n\n${common}
- Write ALL exercise titles (e.g. "Compréhension de l'écrit", "Activités de langue"), instructions, questions, "Situation d'intégration" (Contexte & Consigne), model answers, and grading criteria strictly in FRENCH.
- Keep "pointsBreakdown" numeric/French (e.g., "01 pt", "0.5 pt").`,
        systemInstruction:
          'Tu es un inspecteur pédagogique algérien expert en langue française. Réponds en français pédagogique clair et rigoureux conforme aux programmes algériens de 2e génération, et retourne uniquement un JSON valide selon le schéma demandé.',
      };
    }
    if (mode === 'board_summary' || mode === 'student_summary') {
      return {
        promptRule: `\n\n${common}
- Write ALL headings, key points, tables, grammar rules, examples, and self-check questions in clear, student-friendly FRENCH matching the Algerian curriculum.`,
        systemInstruction:
          'Tu es un enseignant formateur en français (programmes algériens). Produis une synthèse claire et structurée en français uniquement au format JSON.',
      };
    }
    return {
      promptRule: `\n\n${common}
- Write ALL lesson headings, rules, examples, explanations, steps, and Q&A in FRENCH (with brief simplified Arabic tips in parentheses only where helpful).`,
      systemInstruction:
        'Tu es un inspecteur et formateur pédagogique algérien de langue française. Rédige tout le contenu pédagogique en français clair adapté au niveau scolaire. Retourne uniquement un JSON valide.',
    };
  }

  if (foreignLang === 'en') {
    const common =
      'CRITICAL LANGUAGE INSTRUCTION: The selected subject is English (اللغة الإنجليزية). You MUST write ALL educational content in clear, natural, level-appropriate ENGLISH matching the Algerian National Education curriculum (2nd Generation).';
    if (mode === 'exam' || mode === 'student_practice') {
      return {
        promptRule: `\n\n${common}
- Write ALL exercise titles (e.g. "Part One: Reading Comprehension", "Mastery of Language"), instructions, questions, "Situation of Integration" (Context & Task), model answers, and rubric criteria strictly in ENGLISH.
- Keep "pointsBreakdown" numeric/English (e.g., "01 pt", "0.5 pt").`,
        systemInstruction:
          'You are an expert Algerian Ministry of National Education English inspector. Write the entire exam/practice and model answer key in clear, accurate pedagogical English matching Algerian 2nd Generation curricula, and return only valid JSON matching the schema.',
      };
    }
    if (mode === 'board_summary' || mode === 'student_summary') {
      return {
        promptRule: `\n\n${common}
- Write ALL headings, key points, tables, grammar rules, examples, and self-check questions in clear, level-appropriate ENGLISH.`,
        systemInstruction:
          'You are an experienced Algerian English teacher trainer. Produce a clear, structured summary in English only, returning strictly valid JSON.',
      };
    }
    return {
      promptRule: `\n\n${common}
- Write ALL lesson objectives, stages, rules, examples, explanations, and Q&A in ENGLISH (with brief simplified Arabic cues in parentheses only where helpful).`,
      systemInstruction:
        'You are an expert Algerian English teacher trainer and inspector. Write all pedagogical content in clear, level-appropriate English. Return strictly valid JSON.',
    };
  }

  if (foreignLang === 'es' || foreignLang === 'de' || foreignLang === 'it') {
    const langNames = {
      es: { name: 'SPANISH (Español)', label: 'اللغة الإسبانية' },
      de: { name: 'GERMAN (Deutsch)', label: 'اللغة الألمانية' },
      it: { name: 'ITALIAN (Italiano)', label: 'اللغة الإيطالية' },
    }[foreignLang];
    return {
      promptRule: `\n\nCRITICAL LANGUAGE INSTRUCTION: The selected subject is ${langNames.label}. Write ALL educational content, texts, rules, examples, questions, and answers in clear, level-appropriate ${langNames.name} matching the Algerian high school foreign-languages curriculum.`,
      systemInstruction: `You are an expert Algerian high-school ${langNames.name} inspector and teacher trainer. Write all pedagogical content in clear, accurate ${langNames.name}. Return strictly valid JSON.`,
    };
  }

  const arabicDefaults: Record<typeof mode, string> = {
    memo: 'تُجيب دائماً باللغة العربية الفصحى التربوية الدقيقة الموافقة لمناهج الجيل الثاني. أرجع JSON صالحاً فقط وفق المخطط المطلوب.',
    daily_log: 'أجب بالعربية الفصحى التربوية الرسمية الخاصة بالكراس اليومي للأستاذ بدون مقدمات أو زخرفة زائدة.',
    inspector: 'أنت مستشار مفتش تربية متمرس. قدّم إجابات عملية فائقة الوضوح والتركيز قابلة للتطبيق الفوري داخل القسم.',
    exam: 'تُجيب باللغة العربية الفصحى التربوية الرسمية الخاصة بوزارة التربية الوطنية الجزائرية. تأكد من صحة العمليات الحسابية ومطابقة مجموع النقاط للعلامة الإجمالية المطلوبة.',
    detailed_explain: 'تُجيب بالعربية الفصحى السلسة والتربوية الواضحة، مع تقديم أمثلة ملموسة مناسبة لمستوى التلاميذ في المدرسة الجزائرية والعربية.',
    board_summary: 'تُجيب بالعربية الفصحى التربوية الدقيقة والمركزة، بصياغة قصيرة منظمة صالحة مباشرة للكتابة على السبورة والنقل في كراس التلميذ.',
    student_summary: 'أنت أستاذ مكون خبير في المنهاج الجزائري وتعدّ ملخصاً ذهنياً رائعاً ومبسطاً للتلميذ للمراجعة والحفظ. أجب باللغة العربية الفصحى الواضحة وأرجع JSON صالحاً فقط.',
    student_practice: 'أنت أستاذ خبير في المنهاج الجزائري. صمّم تمارين وموضوع مراجعة منزلية مع الحل المفصل خطوة بخطوة للتلميذ. أرجع JSON صالحاً فقط.',
    student_tutor: 'أنت معلم خاص صبور ومشجع في المنهاج الجزائري. اشرح الدرس أو حل التمرين المرفق خطوة بخطوة بلغة بسيطة ومفهومة للتلميذ والولي. أرجع JSON صالحاً فقط.',
  };

  return { promptRule: '', systemInstruction: arabicDefaults[mode] };
}

interface FirestoreField {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  timestampValue?: string;
  arrayValue?: {
    values?: Array<{ stringValue?: string }>;
  };
}

async function fetchFirestoreDoc(
  collectionPath: string,
  docId: string,
  idToken?: string
): Promise<Record<string, FirestoreField> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch(url, { headers });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`FIRESTORE_LOOKUP_FAILED_${res.status}`);
  }
  const json = (await res.json()) as { fields?: Record<string, FirestoreField> };
  return json.fields ?? null;
}

type LicenseAccountType = 'teacher' | 'student' | 'all';
type LicenseDuration = '1_month' | '3_months' | '1_year' | 'lifetime';
type ProLicenseStatus = 'unused' | 'active' | 'revoked';

interface StoredProLicense {
  code: string;
  accountType?: LicenseAccountType;
  allowed_level?: string;
  allowedLevelLabel?: string;
  duration: LicenseDuration;
  durationLabel: string;
  status: ProLicenseStatus;
  buyerName?: string;
  buyerNote?: string;
  boundDeviceId?: string;
  boundEmail?: string;
  createdAt: string;
  activatedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
}

const LICENSE_DURATION_META: Record<LicenseDuration, { label: string; days: number | null }> = {
  '1_month': { label: 'شهر واحد', days: 30 },
  '3_months': { label: 'فصل دراسي', days: 90 },
  '1_year': { label: 'سنة دراسية كاملة', days: 365 },
  lifetime: { label: 'مدى الحياة', days: null },
};

const OWNER_DATA_DIR = path.resolve(process.cwd(), '.data');
const OWNER_PIN_FILE = path.join(OWNER_DATA_DIR, 'owner_pin.json');
const LICENSE_CODES_FILE = path.join(OWNER_DATA_DIR, 'license_codes.json');
const OWNER_SESSION_SIGNING_KEY =
  (process.env.OWNER_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const OWNER_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const pinFailureTracker = new Map<string, { count: number; resetAt: number }>();

const DEFAULT_SUPABASE_URL = 'https://agybiwypdejnmwdhpiqr.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_lhdFY816Ccai858-mgXS9A_wWMPasac';

function getServerSupabaseClient() {
  const url = (process.env.VITE_SUPABASE_URL || '').trim() || DEFAULT_SUPABASE_URL;
  const key =
    (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim() ||
    (process.env.VITE_SUPABASE_ANON_KEY || '').trim() ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  return createClient(url, key, { auth: { persistSession: false } });
}

interface SupabaseActivationCodeRow {
  id?: string | number;
  code: string;
  role?: string | null;
  level?: string | null;
  allowed_level?: string | null;
  status?: string | null;
  device_id?: string | null;
  created_at?: string | null;
}

function mapSupabaseRowToStoredLicense(
  row: SupabaseActivationCodeRow,
  localMatch?: StoredProLicense
): StoredProLicense {
  const normalizedCode = normalizeIncomingActivationCode(row.code);
  const rawRole = String(row.role || '').trim().toLowerCase();
  const accountType: LicenseAccountType =
    rawRole === 'student' || rawRole === 'تلميذ'
      ? 'student'
      : rawRole === 'teacher' || rawRole === 'أستاذ'
      ? 'teacher'
      : rawRole === 'all' || rawRole === 'الكل' || rawRole === 'all_spaces'
      ? 'all'
      : normalizedCode.startsWith('STUD-')
      ? 'student'
      : normalizedCode.startsWith('PROF-')
      ? 'teacher'
      : localMatch?.accountType || 'all';

  const rawLevel = String(row.allowed_level ?? row.level ?? '').trim();
  const normalizedRowLevel = rawLevel ? normalizeServerAllowedLevel(rawLevel) : '';
  const allowedLevel =
    rawLevel.toUpperCase() === 'ALL'
      ? 'all'
      : normalizedRowLevel && VALID_GRADE_IDS.has(normalizedRowLevel)
      ? normalizedRowLevel
      : localMatch?.allowed_level && VALID_GRADE_IDS.has(localMatch.allowed_level)
      ? localMatch.allowed_level
      : 'all';
  const allowedLevelLabel =
    allowedLevel !== 'all' ? GRADE_LABELS[allowedLevel] : 'جميع المستويات';

  const rawStatus = String(row.status || '').trim().toLowerCase();
  const status: ProLicenseStatus =
    rawStatus === 'revoked'
      ? 'revoked'
      : rawStatus === 'active' || rawStatus === 'used'
      ? 'active'
      : 'unused';

  const duration: LicenseDuration = localMatch?.duration || '1_year';
  const durationLabel =
    localMatch?.durationLabel || LICENSE_DURATION_META[duration].label;

  return {
    code: normalizedCode,
    accountType,
    allowed_level: allowedLevel,
    allowedLevelLabel,
    duration,
    durationLabel,
    status,
    buyerName: localMatch?.buyerName || '',
    buyerNote: localMatch?.buyerNote || '',
    boundDeviceId: row.device_id || localMatch?.boundDeviceId || undefined,
    boundEmail: localMatch?.boundEmail,
    createdAt: row.created_at || localMatch?.createdAt || new Date().toISOString(),
    activatedAt:
      localMatch?.activatedAt ||
      (status === 'active' ? row.created_at || new Date().toISOString() : null),
    expiresAt: localMatch?.expiresAt ?? null,
    revokedAt: status === 'revoked' ? localMatch?.revokedAt || new Date().toISOString() : null,
  };
}

async function fetchSupabaseCodeRow(
  code: string
): Promise<SupabaseActivationCodeRow | null> {
  try {
    const supabase = getServerSupabaseClient();
    const { data, error } = await supabase
      .from('activation_codes')
      .select('*')
      .eq('code', code)
      .maybeSingle();
    if (error || !data) return null;
    return data as SupabaseActivationCodeRow;
  } catch {
    return null;
  }
}

async function fetchAllSupabaseCodes(): Promise<{
  rows: SupabaseActivationCodeRow[];
  error: string | null;
}> {
  try {
    const supabase = getServerSupabaseClient();
    const { data, error } = await supabase
      .from('activation_codes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      return { rows: [], error: error.message };
    }
    return { rows: (data || []) as SupabaseActivationCodeRow[], error: null };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : 'SUPABASE_FETCH_ERROR',
    };
  }
}

async function insertSupabaseCodes(
  entries: StoredProLicense[]
): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = getServerSupabaseClient();
    const fullPayload = entries.map((e) => {
      const levelCode = toSupabaseLevelCode(e.allowed_level);
      return {
        code: e.code,
        role: e.accountType || 'all',
        level: levelCode,
        allowed_level: levelCode,
        status: e.status || 'unused',
        device_id: e.boundDeviceId || null,
      };
    });
    const { error } = await supabase.from('activation_codes').insert(fullPayload);
    if (!error) return { ok: true };

    const msgLower = error.message.toLowerCase();
    if (
      error.code === '42703' ||
      error.code === 'PGRST204' ||
      msgLower.includes('allowed_level')
    ) {
      const fallbackPayload = entries.map((e) => ({
        code: e.code,
        role: e.accountType || 'all',
        level: toSupabaseLevelCode(e.allowed_level),
        status: e.status || 'unused',
        device_id: e.boundDeviceId || null,
      }));
      const retry = await supabase.from('activation_codes').insert(fallbackPayload);
      if (!retry.error) return { ok: true };
      return { ok: false, error: retry.error.message };
    }

    return { ok: false, error: error.message };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SUPABASE_INSERT_ERROR',
    };
  }
}

async function updateSupabaseCodeStatus(
  code: string,
  patch: { status?: string; device_id?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = getServerSupabaseClient();
    const { error } = await supabase
      .from('activation_codes')
      .update(patch)
      .eq('code', code);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SUPABASE_UPDATE_ERROR',
    };
  }
}

async function deleteSupabaseCodeRow(
  code: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const supabase = getServerSupabaseClient();
    const { error } = await supabase
      .from('activation_codes')
      .delete()
      .eq('code', code);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SUPABASE_DELETE_ERROR',
    };
  }
}

function ensureOwnerDataDir() {
  if (!fs.existsSync(OWNER_DATA_DIR)) {
    fs.mkdirSync(OWNER_DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getEnvMasterPin(): string {
  return (process.env.OWNER_MASTER_PIN || '').trim();
}

const DEFAULT_MASTER_UNLOCK_DIGEST_HEX =
  '155ca860100af10ffb5a25ca4830fe54d66d11bc5df499258c2fca43ed6bf006';

function verifyOwnerMasterUnlockCode(rawCode: string): boolean {
  const normalized = rawCode.trim().toUpperCase();
  const envCode = (process.env.OWNER_MASTER_UNLOCK_CODE || '').trim().toUpperCase();
  if (envCode) {
    return timingSafeStringEqual(normalized, envCode);
  }
  const actualBuf = crypto.createHash('sha256').update(normalized).digest();
  const expectedBuf = Buffer.from(DEFAULT_MASTER_UNLOCK_DIGEST_HEX, 'hex');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function readClaimedPinRecord(): { salt: string; hash: string; createdAt: string } | null {
  try {
    if (!fs.existsSync(OWNER_PIN_FILE)) return null;
    const raw = fs.readFileSync(OWNER_PIN_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as { salt?: string; hash?: string; createdAt?: string };
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyOwnerMasterPin(pin: string): boolean {
  const envPin = getEnvMasterPin();
  if (envPin) {
    return timingSafeStringEqual(pin, envPin);
  }
  const claimed = readClaimedPinRecord();
  if (!claimed) return false;
  const derived = crypto.scryptSync(pin, claimed.salt, 64).toString('hex');
  const bufA = Buffer.from(derived, 'hex');
  const bufB = Buffer.from(claimed.hash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createOwnerSessionToken(actorId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: actorId,
      role: 'owner',
      exp: Date.now() + OWNER_SESSION_TTL_MS,
    }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', OWNER_SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `own_${payload}.${sig}`;
}

function verifyOwnerSessionToken(token: string): { actorId: string } | null {
  if (!token.startsWith('own_')) return null;
  const rest = token.slice(4);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = rest.slice(0, dotIdx);
  const sigB64 = rest.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', OWNER_SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeStringEqual(sigB64, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (
      parsed.role !== 'owner' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { actorId: parsed.sub };
  } catch {
    return null;
  }
}

function readLicenseCodes(): StoredProLicense[] {
  try {
    if (!fs.existsSync(LICENSE_CODES_FILE)) return [];
    const raw = fs.readFileSync(LICENSE_CODES_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredProLicense[]) : [];
  } catch {
    return [];
  }
}

function writeLicenseCodes(codes: StoredProLicense[]) {
  ensureOwnerDataDir();
  const tmpFile = `${LICENSE_CODES_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(codes, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpFile, LICENSE_CODES_FILE);
}

function isLicenseExpired(record: StoredProLicense): boolean {
  if (!record.expiresAt) return false;
  const ts = Date.parse(record.expiresAt);
  return Number.isFinite(ts) && Date.now() > ts;
}

function resolveLicenseAccountType(record: Pick<StoredProLicense, 'code' | 'accountType'>): LicenseAccountType {
  if (record.accountType === 'teacher' || record.accountType === 'student' || record.accountType === 'all') {
    return record.accountType;
  }
  if (record.code.startsWith('PROF-')) return 'teacher';
  if (record.code.startsWith('STUD-')) return 'student';
  return 'all';
}

interface SignedLicenseProofPayload {
  code: string;
  deviceId: string;
  accountType: LicenseAccountType;
  allowed_level: string;
  allowedLevelLabel?: string;
  duration: LicenseDuration;
  durationLabel: string;
  activatedAt: string;
  expiresAt: string | null;
}

function getLicenseProofSecret(): Buffer | string {
  const baseSecret = (
    process.env.LICENSE_PROOF_SECRET ||
    process.env.OWNER_SESSION_SECRET ||
    process.env.OWNER_MASTER_PIN ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
  if (baseSecret) {
    return crypto
      .createHmac('sha256', baseSecret)
      .update('rafiq:license-proof:v1')
      .digest();
  }
  return OWNER_SESSION_SIGNING_KEY;
}

function signLicenseProof(payload: SignedLicenseProofPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getLicenseProofSecret())
    .update(encoded)
    .digest('base64url');
  return `prf_${encoded}.${sig}`;
}

function verifyLicenseProof(
  proof: string,
  expectedCode: string,
  expectedDeviceId: string
): SignedLicenseProofPayload | null {
  if (!proof || !proof.startsWith('prf_')) return null;
  const rest = proof.slice(4);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = rest.slice(0, dotIdx);
  const sig = rest.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getLicenseProofSecret())
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as Partial<SignedLicenseProofPayload>;
    if (
      parsed.code !== expectedCode ||
      parsed.deviceId !== expectedDeviceId ||
      typeof parsed.duration !== 'string' ||
      typeof parsed.durationLabel !== 'string' ||
      typeof parsed.activatedAt !== 'string'
    ) {
      return null;
    }
    if (parsed.expiresAt) {
      const ts = Date.parse(parsed.expiresAt);
      if (Number.isFinite(ts) && Date.now() > ts) {
        return null;
      }
    }
    return {
      code: parsed.code,
      deviceId: parsed.deviceId,
      accountType: resolveLicenseAccountType({
        code: parsed.code,
        accountType: parsed.accountType,
      }),
      allowed_level:
        typeof parsed.allowed_level === 'string' && VALID_GRADE_IDS.has(parsed.allowed_level)
          ? parsed.allowed_level
          : 'all',
      allowedLevelLabel:
        typeof parsed.allowedLevelLabel === 'string' ? parsed.allowedLevelLabel : undefined,
      duration: parsed.duration,
      durationLabel: parsed.durationLabel,
      activatedAt: parsed.activatedAt,
      expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
    };
  } catch {
    return null;
  }
}

function normalizeIncomingActivationCode(raw: string): string {
  const stripped = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\s]+/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .toUpperCase();
  const compactMatch = stripped.match(/^(PROF|STUD|RAFIQ)-?([A-Z0-9]{4})-?([A-Z0-9]{4})$/);
  if (compactMatch) {
    return `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
  }
  const ownerMatch = stripped.match(/^OWNER-?([A-Z0-9]+)$/);
  if (ownerMatch) {
    return `OWNER-${ownerMatch[1]}`;
  }
  return stripped;
}

function generatePrefixedLicenseKey(
  prefix: 'PROF' | 'STUD' | 'RAFIQ',
  existing: Set<string>
): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = () => {
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    return out;
  };
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = `${prefix}-${block()}-${block()}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}-${block()}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

async function verifyAdminFromIdToken(
  idToken: string
): Promise<{ isAdmin: boolean; user: VerifiedAuthUser | null }> {
  try {
    const user = await verifyFirebaseToken(idToken);
    if (!user.emailVerified) {
      return { isAdmin: false, user };
    }
    const superAdminEmail = resolveSuperAdminEmail();
    if (superAdminEmail && user.email.trim().toLowerCase() === superAdminEmail) {
      return { isAdmin: true, user };
    }
    const adminDoc = await fetchFirestoreDoc('admins', user.uid, idToken);
    if (adminDoc) {
      return { isAdmin: true, user };
    }
    return { isAdmin: false, user };
  } catch {
    return { isAdmin: false, user: null };
  }
}

async function verifyOwnerBearerRequest(
  req: express.Request
): Promise<{ authorized: boolean; actorId: string }> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { authorized: false, actorId: '' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { authorized: false, actorId: '' };
  }
  const ownerSession = verifyOwnerSessionToken(token);
  if (ownerSession) {
    return { authorized: true, actorId: ownerSession.actorId };
  }
  const { isAdmin, user } = await verifyAdminFromIdToken(token);
  if (isAdmin && user) {
    return { authorized: true, actorId: user.uid };
  }
  return { authorized: false, actorId: '' };
}

async function assertUserEntitlement(
  req: express.Request,
  gradeId: string,
  requestedScope: SpaceScope = 'teacher'
): Promise<{ actorId: string; isAdmin: boolean; isFreeTrial: boolean; scope: SpaceScope }> {
  if (!VALID_GRADE_IDS.has(gradeId)) {
    const err = new Error('INVALID_GRADE');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  // 1. Check optional Owner PIN Bearer Token OR Admin Firebase Bearer Token
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      const ownerSession = verifyOwnerSessionToken(token);
      if (ownerSession) {
        return {
          actorId: ownerSession.actorId,
          isAdmin: true,
          isFreeTrial: false,
          scope: requestedScope,
        };
      }
      const { isAdmin, user } = await verifyAdminFromIdToken(token);
      if (isAdmin && user) {
        return { actorId: user.uid, isAdmin: true, isFreeTrial: false, scope: requestedScope };
      }
    }
  }

  // 2. No-Login Entitlement: Pro License Key (RAFIQ-XXXX-XXXX) OR Single-Grade Activation Code (DZ-*) OR Free Trial
  const body = (req.body ?? {}) as Record<string, unknown>;
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  const proLicenseCode =
    typeof body.proLicenseCode === 'string'
      ? normalizeIncomingActivationCode(body.proLicenseCode)
      : '';
  const proLicenseProof =
    typeof body.proLicenseProof === 'string' ? body.proLicenseProof.trim() : '';
  const rawCode =
    typeof body.activationCode === 'string'
      ? normalizeIncomingActivationCode(body.activationCode)
      : '';
  const clientTrialUsed = body.trialUsed === true || body.trialUsed === 'true';

  if (!deviceId || !/^[a-zA-Z0-9_-]{8,128}$/.test(deviceId)) {
    const err = new Error('DEVICE_REQUIRED');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const candidateProCode =
    proLicenseCode ||
    (rawCode && !rawCode.startsWith('DZ-') ? rawCode : '');
  if (candidateProCode) {
    const allLicenses = readLicenseCodes();
    const recordIdx = allLicenses.findIndex((c) => c.code === candidateProCode);
    const localRecord = recordIdx !== -1 ? allLicenses[recordIdx] : undefined;
    const supabaseRow = await fetchSupabaseCodeRow(candidateProCode);

    if (supabaseRow) {
      const mapped = mapSupabaseRowToStoredLicense(supabaseRow, localRecord);
      const accountType = resolveLicenseAccountType(mapped);
      const scopeMatches = accountType === 'all' || accountType === requestedScope;
      if (
        scopeMatches &&
        mapped.status === 'active' &&
        !isLicenseExpired(mapped) &&
        (!mapped.boundDeviceId || mapped.boundDeviceId === deviceId)
      ) {
        if (!mapped.boundDeviceId) {
          await updateSupabaseCodeStatus(candidateProCode, {
            status: 'active',
            device_id: deviceId,
          });
        }
        const allowedLevel =
          typeof mapped.allowed_level === 'string' && mapped.allowed_level.trim()
            ? mapped.allowed_level.trim()
            : 'all';
        if (allowedLevel !== 'all' && allowedLevel !== gradeId) {
          const err = new Error(`LEVEL_MISMATCH:${allowedLevel}`);
          (err as Error & { statusCode?: number }).statusCode = 402;
          throw err;
        }
        return { actorId: deviceId, isAdmin: false, isFreeTrial: false, scope: requestedScope };
      }
      const err = new Error('LICENSE_REVOKED');
      (err as Error & { statusCode?: number }).statusCode = 402;
      throw err;
    }

    if (localRecord) {
      const accountType = resolveLicenseAccountType(localRecord);
      const scopeMatches = accountType === 'all' || accountType === requestedScope;
      if (
        scopeMatches &&
        localRecord.status === 'active' &&
        !isLicenseExpired(localRecord) &&
        (!localRecord.boundDeviceId || localRecord.boundDeviceId === deviceId)
      ) {
        if (!localRecord.boundDeviceId) {
          allLicenses[recordIdx] = {
            ...localRecord,
            boundDeviceId: deviceId,
            activatedAt: localRecord.activatedAt || new Date().toISOString(),
          };
          writeLicenseCodes(allLicenses);
        }
        const allowedLevel =
          typeof localRecord.allowed_level === 'string' && localRecord.allowed_level.trim()
            ? localRecord.allowed_level.trim()
            : 'all';
        if (allowedLevel !== 'all' && allowedLevel !== gradeId) {
          const err = new Error(`LEVEL_MISMATCH:${allowedLevel}`);
          (err as Error & { statusCode?: number }).statusCode = 402;
          throw err;
        }
        return { actorId: deviceId, isAdmin: false, isFreeTrial: false, scope: requestedScope };
      }
      const err = new Error('LICENSE_REVOKED');
      (err as Error & { statusCode?: number }).statusCode = 402;
      throw err;
    }

    const verifiedProof = verifyLicenseProof(proLicenseProof, candidateProCode, deviceId);
    if (verifiedProof) {
      const scopeMatches =
        verifiedProof.accountType === 'all' || verifiedProof.accountType === requestedScope;
      if (scopeMatches) {
        if (verifiedProof.allowed_level !== 'all' && verifiedProof.allowed_level !== gradeId) {
          const err = new Error(`LEVEL_MISMATCH:${verifiedProof.allowed_level}`);
          (err as Error & { statusCode?: number }).statusCode = 402;
          throw err;
        }
        return { actorId: deviceId, isAdmin: false, isFreeTrial: false, scope: requestedScope };
      }
    }

    const err = new Error('LICENSE_REVOKED');
    (err as Error & { statusCode?: number }).statusCode = 402;
    throw err;
  }

  if (rawCode) {
    if (!/^[A-Z0-9-]{5,32}$/.test(rawCode)) {
      const err = new Error('GRADE_LOCKED');
      (err as Error & { statusCode?: number }).statusCode = 402;
      throw err;
    }

    const codeFields = await fetchFirestoreDoc('activation_codes', rawCode);
    if (!codeFields) {
      const err = new Error('GRADE_LOCKED');
      (err as Error & { statusCode?: number }).statusCode = 402;
      throw err;
    }

    const codeGradeId = codeFields.gradeId?.stringValue ?? '';
    const codeScope = (codeFields.codeScope?.stringValue as SpaceScope | undefined) || 'teacher';
    const codeStatus = codeFields.status?.stringValue ?? '';
    const codeDeviceId = codeFields.usedByDeviceId?.stringValue ?? '';

    if (
      codeGradeId === gradeId &&
      codeScope === requestedScope &&
      codeStatus === 'used' &&
      (!codeDeviceId || codeDeviceId === deviceId)
    ) {
      return { actorId: deviceId, isAdmin: false, isFreeTrial: false, scope: requestedScope };
    }

    const err = new Error('GRADE_LOCKED');
    (err as Error & { statusCode?: number }).statusCode = 402;
    throw err;
  }

  // All 9 levels are locked by default until activated via an activation code
  const err = new Error('GRADE_LOCKED');
  (err as Error & { statusCode?: number }).statusCode = 402;
  throw err;
}

function handleApiError(res: express.Response, error: unknown) {
  const rawStatus = (error as { status?: number; statusCode?: number })?.statusCode ??
    (error as { status?: number })?.status ??
    500;
  const code = error instanceof Error ? error.message : 'INTERNAL_ERROR';
  const debugError = extractCleanErrorMessage(error);

  if (code === 'INVALID_GRADE') {
    return res.status(400).json({ error: code, message: 'يرجى اختيار السنة الدراسية أولاً.' });
  }
  if (code === 'DEVICE_REQUIRED') {
    return res.status(400).json({
      error: code,
      message: 'تعذر التحقق من معرف الجهاز، يرجى تحديث الصفحة والمحاولة من جديد.',
    });
  }
  if (code.startsWith('LEVEL_MISMATCH:')) {
    const targetLevel = code.slice('LEVEL_MISMATCH:'.length);
    const targetLabel = GRADE_LABELS[targetLevel] || targetLevel;
    return res.status(402).json({
      error: 'GRADE_LOCKED',
      levelMismatch: true,
      allowed_level: targetLevel,
      message: `هذا الكود مخصص لمستوى (${targetLabel}) فقط ولا يفتح هذا المستوى — يتطلب كوداً خاصاً بهذا المستوى.`,
    });
  }
  if (code === 'LICENSE_REVOKED') {
    return res.status(402).json({
      error: 'GRADE_LOCKED',
      licenseRevoked: true,
      message:
        'انتهت صلاحية كود الاشتراك أو تم إيقافه من طرف الإدارة. يرجى إدخال كود تفعيل صالح للاستمرار.',
    });
  }
  if (code === 'TRIAL_EXHAUSTED' || code === 'GRADE_LOCKED') {
    return res.status(402).json({
      error: 'GRADE_LOCKED',
      message:
        'هذه السنة الدراسية مقفلة — يتطلب كوداً خاصاً بهذا المستوى لفتحه طوال العام.',
    });
  }
  if (
    code === 'MISSING_GEMINI_API_KEY' ||
    code.includes('API_KEY_INVALID') ||
    code.includes('API key') ||
    rawStatus === 401 ||
    rawStatus === 403
  ) {
    console.error('Gemini API key/permission error:', error);
    return res.status(500).json({
      error: 'GEMINI_KEY_ERROR',
      debugError,
      message: `مفتاح Gemini API غير مضبوط أو غير صالح (${debugError}). يرجى التحقق من GEMINI_API_KEY في إعدادات النشر.`,
    });
  }
  if (rawStatus === 429 || code.includes('RESOURCE_EXHAUSTED')) {
    console.error('Gemini quota error:', error);
    return res.status(429).json({
      error: 'GEMINI_QUOTA_EXCEEDED',
      debugError,
      message: `تم بلوغ الحد المؤقت لطلبات Gemini API: ${debugError}`,
    });
  }
  if (rawStatus === 504 || code.startsWith('GEMINI_TIMEOUT')) {
    console.error('Gemini timeout (504):', error);
    return res.status(504).json({
      error: 'GEMINI_TIMEOUT',
      debugError,
      message: `انتهت مهلة الاتصال بخادم الذكاء الاصطناعي: ${debugError}`,
    });
  }
  if (rawStatus === 503 || code.includes('UNAVAILABLE')) {
    console.error('Gemini temporary overload (503):', error);
    return res.status(503).json({
      error: 'GEMINI_TEMPORARILY_UNAVAILABLE',
      debugError,
      message: `خادم الذكاء الاصطناعي مشغول مؤقتاً (503): ${debugError}`,
    });
  }

  console.error('Server API error:', error);
  const httpStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  return res.status(httpStatus).json({
    error: 'GENERATION_FAILED',
    debugError,
    message: `تعذر توليد المحتوى البيداغوجي (${httpStatus}): ${debugError}`,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    const apiKey = resolveGeminiApiKey();
    res.json({
      ok: true,
      geminiConfigured: Boolean(apiKey),
      model: PRIMARY_GEMINI_MODEL,
      fallbackModels: FALLBACK_GEMINI_MODELS,
    });
  });

  app.get('/api/auth/verify-admin', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ isAdmin: false, error: 'UNAUTHORIZED' });
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      return res.status(401).json({ isAdmin: false, error: 'UNAUTHORIZED' });
    }
    const { isAdmin, user } = await verifyAdminFromIdToken(idToken);
    if (!user) {
      return res.status(401).json({ isAdmin: false, error: 'INVALID_TOKEN' });
    }
    if (!isAdmin) {
      return res.status(403).json({ isAdmin: false, error: 'FORBIDDEN' });
    }
    return res.json({ isAdmin: true, uid: user.uid });
  });

  // Owner Master PIN Endpoints (env var override + atomic first-run claim fallback)
  app.get('/api/owner/pin-status', (_req, res) => {
    const envPinConfigured = Boolean(getEnvMasterPin());
    const claimedPinConfigured = Boolean(readClaimedPinRecord());
    res.json({
      pinConfigured: envPinConfigured || claimedPinConfigured,
      usingEnvPin: envPinConfigured,
    });
  });

  app.post('/api/owner/setup-pin', (req, res) => {
    if (getEnvMasterPin() || readClaimedPinRecord()) {
      return res.status(409).json({
        error: 'PIN_ALREADY_CONFIGURED',
        message: 'تم إعداد رمز المالك السري مسبقاً.',
      });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (rawPin.length < 4 || rawPin.length > 64) {
      return res.status(400).json({
        error: 'INVALID_PIN_LENGTH',
        message: 'يجب أن يتكون رمز المالك السري من 4 إلى 64 حرفاً أو رقماً.',
      });
    }
    try {
      ensureOwnerDataDir();
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(rawPin, salt, 64).toString('hex');
      fs.writeFileSync(
        OWNER_PIN_FILE,
        JSON.stringify({ salt, hash, createdAt: new Date().toISOString() }, null, 2),
        { encoding: 'utf-8', mode: 0o600, flag: 'wx' }
      );
      const ownerToken = createOwnerSessionToken('owner_pin');
      return res.json({ ownerToken, expiresInMs: OWNER_SESSION_TTL_MS });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'EEXIST') {
        return res.status(409).json({
          error: 'PIN_ALREADY_CONFIGURED',
          message: 'تم إعداد رمز المالك السري مسبقاً.',
        });
      }
      console.error('Owner PIN setup failed:', err);
      return res.status(500).json({ error: 'PIN_SETUP_FAILED', message: 'تعذر حفظ الرمز السري.' });
    }
  });

  app.post('/api/owner/verify-pin', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const tracker = pinFailureTracker.get(clientIp);
    if (tracker && now < tracker.resetAt && tracker.count >= 10) {
      return res.status(429).json({
        error: 'TOO_MANY_ATTEMPTS',
        message: 'محاولات كثيرة خاطئة. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (!rawPin) {
      return res.status(400).json({ error: 'PIN_REQUIRED', message: 'يرجى إدخال الرمز السري للمالك.' });
    }
    if (!getEnvMasterPin() && !readClaimedPinRecord()) {
      return res.status(409).json({
        error: 'PIN_NOT_CONFIGURED',
        message: 'لم يتم تعيين رمز المالك السري بعد.',
      });
    }

    if (!verifyOwnerMasterPin(rawPin)) {
      const nextCount = tracker && now < tracker.resetAt ? tracker.count + 1 : 1;
      pinFailureTracker.set(clientIp, { count: nextCount, resetAt: now + 10 * 60 * 1000 });
      return res.status(401).json({
        error: 'INVALID_PIN',
        message: 'الرمز السري غير صحيح.',
      });
    }

    pinFailureTracker.delete(clientIp);
    const ownerToken = createOwnerSessionToken('owner_pin');
    return res.json({ ownerToken, expiresInMs: OWNER_SESSION_TTL_MS });
  });

  // Owner License Code Management Endpoints
  app.get('/api/owner/codes', async (req, res) => {
    const authResult = await verifyOwnerBearerRequest(req);
    if (!authResult.authorized) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'صلاحية المالك مطلوبة.' });
    }
    const localCodes = readLicenseCodes();
    const localByCode = new Map(localCodes.map((c) => [c.code, c]));
    const { rows: sbRows, error: sbError } = await fetchAllSupabaseCodes();
    if (!sbError && sbRows.length > 0) {
      const mergedMap = new Map<string, StoredProLicense>();
      for (const row of sbRows) {
        const mapped = mapSupabaseRowToStoredLicense(row, localByCode.get(normalizeIncomingActivationCode(row.code)));
        mergedMap.set(mapped.code, mapped);
      }
      for (const loc of localCodes) {
        if (!mergedMap.has(loc.code)) {
          mergedMap.set(loc.code, loc);
        }
      }
      const merged = Array.from(mergedMap.values());
      writeLicenseCodes(merged);
      return res.json({ codes: merged, supabaseSynced: true });
    }
    return res.json({ codes: localCodes, supabaseSynced: !sbError, supabaseError: sbError || undefined });
  });

  app.post('/api/owner/codes', async (req, res) => {
    const authResult = await verifyOwnerBearerRequest(req);
    if (!authResult.authorized) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'صلاحية المالك مطلوبة.' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawAccountType = typeof body.accountType === 'string' ? body.accountType : 'teacher';
    const accountType: LicenseAccountType =
      rawAccountType === 'student' || rawAccountType === 'all' ? rawAccountType : 'teacher';
    const prefix: 'PROF' | 'STUD' | 'RAFIQ' =
      accountType === 'student' ? 'STUD' : accountType === 'all' ? 'RAFIQ' : 'PROF';

    const duration = (typeof body.duration === 'string' ? body.duration : '1_year') as LicenseDuration;
    if (!Object.prototype.hasOwnProperty.call(LICENSE_DURATION_META, duration)) {
      return res.status(400).json({ error: 'INVALID_DURATION', message: 'مدة الاشتراك غير صالحة.' });
    }
    const rawAllowedLevelInput =
      typeof body.allowed_level === 'string'
        ? body.allowed_level.trim()
        : typeof body.allowedLevel === 'string'
        ? body.allowedLevel.trim()
        : '';
    const isAllSelected = rawAllowedLevelInput.toUpperCase() === 'ALL';
    const rawAllowedLevel = isAllSelected
      ? 'all'
      : normalizeServerAllowedLevel(rawAllowedLevelInput);
    if (!rawAllowedLevelInput || (!isAllSelected && !VALID_GRADE_IDS.has(rawAllowedLevel))) {
      return res.status(400).json({
        error: 'INVALID_ALLOWED_LEVEL',
        message: 'يرجى اختيار مستوى دراسي واحد صحيح أو خيار جميع المستويات لتخصيص الكود.',
      });
    }
    const allowedLevelLabel =
      rawAllowedLevel === 'all' ? 'جميع المستويات (1AP-5AP / 1AM-4AM)' : GRADE_LABELS[rawAllowedLevel];

    const rawQty = Number(body.quantity ?? 1);
    const quantity = Number.isFinite(rawQty) ? Math.min(50, Math.max(1, Math.floor(rawQty))) : 1;
    const buyerName = typeof body.buyerName === 'string' ? body.buyerName.trim().slice(0, 120) : '';
    const buyerNote = typeof body.buyerNote === 'string' ? body.buyerNote.trim().slice(0, 240) : '';

    const allCodes = readLicenseCodes();
    const { rows: sbRows } = await fetchAllSupabaseCodes();
    const existingSet = new Set([
      ...allCodes.map((c) => c.code),
      ...sbRows.map((r) => normalizeIncomingActivationCode(r.code)),
    ]);
    const nowIso = new Date().toISOString();
    const createdEntries: StoredProLicense[] = [];

    for (let i = 0; i < quantity; i++) {
      const newCode = generatePrefixedLicenseKey(prefix, existingSet);
      existingSet.add(newCode);
      createdEntries.push({
        code: newCode,
        accountType,
        allowed_level: rawAllowedLevel,
        allowedLevelLabel,
        duration,
        durationLabel: LICENSE_DURATION_META[duration].label,
        status: 'unused',
        buyerName,
        buyerNote,
        createdAt: nowIso,
        activatedAt: null,
        expiresAt: null,
        revokedAt: null,
      });
    }

    const updated = [...createdEntries, ...allCodes];
    writeLicenseCodes(updated);
    const skipSupabaseInsert = body.skipSupabaseInsert === true;
    const sbResult = skipSupabaseInsert
      ? { ok: true }
      : await insertSupabaseCodes(createdEntries);

    return res.json({
      code: createdEntries[0],
      codes: createdEntries,
      supabaseSaved: sbResult.ok,
      supabaseError: sbResult.error,
    });
  });

  app.post('/api/owner/codes/:code/revoke', async (req, res) => {
    const authResult = await verifyOwnerBearerRequest(req);
    if (!authResult.authorized) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const targetCode = normalizeIncomingActivationCode(String(req.params.code || ''));
    const allCodes = readLicenseCodes();
    const idx = allCodes.findIndex((c) => c.code === targetCode);
    const sbRow = idx === -1 ? await fetchSupabaseCodeRow(targetCode) : null;
    if (idx === -1 && !sbRow) {
      return res.status(404).json({ error: 'CODE_NOT_FOUND', message: 'الكود غير موجود.' });
    }

    const baseEntry =
      idx !== -1 ? allCodes[idx] : mapSupabaseRowToStoredLicense(sbRow!);
    const updatedEntry: StoredProLicense = {
      ...baseEntry,
      status: 'revoked',
      revokedAt: new Date().toISOString(),
    };
    if (idx !== -1) {
      allCodes[idx] = updatedEntry;
      writeLicenseCodes(allCodes);
    } else {
      writeLicenseCodes([updatedEntry, ...allCodes]);
    }
    await updateSupabaseCodeStatus(targetCode, { status: 'revoked' });
    return res.json({ code: updatedEntry });
  });

  app.post('/api/owner/codes/:code/restore', async (req, res) => {
    const authResult = await verifyOwnerBearerRequest(req);
    if (!authResult.authorized) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const targetCode = normalizeIncomingActivationCode(String(req.params.code || ''));
    const allCodes = readLicenseCodes();
    const idx = allCodes.findIndex((c) => c.code === targetCode);
    const sbRow = idx === -1 ? await fetchSupabaseCodeRow(targetCode) : null;
    if (idx === -1 && !sbRow) {
      return res.status(404).json({ error: 'CODE_NOT_FOUND', message: 'الكود غير موجود.' });
    }
    const current =
      idx !== -1 ? allCodes[idx] : mapSupabaseRowToStoredLicense(sbRow!);
    const nextStatus: ProLicenseStatus = current.boundDeviceId ? 'active' : 'unused';
    const updatedEntry: StoredProLicense = {
      ...current,
      status: nextStatus,
      revokedAt: null,
    };
    if (idx !== -1) {
      allCodes[idx] = updatedEntry;
      writeLicenseCodes(allCodes);
    } else {
      writeLicenseCodes([updatedEntry, ...allCodes]);
    }
    await updateSupabaseCodeStatus(targetCode, { status: nextStatus });
    return res.json({ code: updatedEntry });
  });

  app.delete('/api/owner/codes/:code', async (req, res) => {
    const authResult = await verifyOwnerBearerRequest(req);
    if (!authResult.authorized) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const targetCode = normalizeIncomingActivationCode(String(req.params.code || ''));
    const allCodes = readLicenseCodes();
    const filtered = allCodes.filter((c) => c.code !== targetCode);
    const sbDelete = await deleteSupabaseCodeRow(targetCode);
    if (filtered.length === allCodes.length && !sbDelete.ok) {
      return res.status(404).json({ error: 'CODE_NOT_FOUND' });
    }
    writeLicenseCodes(filtered);
    return res.json({ deleted: true, code: targetCode });
  });

  // Buyer Pro License Activation & Status Verification Endpoints
  app.post('/api/licenses/activate', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCode =
      typeof body.code === 'string' ? normalizeIncomingActivationCode(body.code) : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const buyerEmail =
      typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    const incomingProof = typeof body.proof === 'string' ? body.proof.trim() : '';

    if (rawCode.startsWith('OWNER-')) {
      const clientIp = req.ip || 'unknown';
      const now = Date.now();
      const tracker = pinFailureTracker.get(clientIp);
      if (tracker && now < tracker.resetAt && tracker.count >= 10) {
        return res.status(429).json({
          error: 'TOO_MANY_ATTEMPTS',
          message: 'محاولات كثيرة خاطئة. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
        });
      }
      if (!verifyOwnerMasterUnlockCode(rawCode)) {
        const nextCount = tracker && now < tracker.resetAt ? tracker.count + 1 : 1;
        pinFailureTracker.set(clientIp, { count: nextCount, resetAt: now + 10 * 60 * 1000 });
        return res.status(401).json({
          error: 'CODE_NOT_FOUND',
          message: 'كود الاشتراك غير صحيح، يرجى التأكد من كتابته بدقة.',
        });
      }
      pinFailureTracker.delete(clientIp);
      const ownerToken = createOwnerSessionToken('owner_master_code');
      return res.json({
        ownerUnlock: true,
        ownerToken,
        expiresInMs: OWNER_SESSION_TTL_MS,
      });
    }

    if (!/^[A-Z0-9-]{4,32}$/.test(rawCode) || rawCode.startsWith('DZ-')) {
      return res.status(400).json({
        error: 'INVALID_CODE_FORMAT',
        message: 'صيغة كود الاشتراك غير صحيحة (مثال: PROF-ABCD-1234 أو STUD-ABCD-1234).',
      });
    }
    if (!deviceId || !/^[a-zA-Z0-9_-]{8,128}$/.test(deviceId)) {
      return res.status(400).json({
        error: 'DEVICE_REQUIRED',
        message: 'تعذر التحقق من معرف الجهاز.',
      });
    }

    const allCodes = readLicenseCodes();
    const localIdx = allCodes.findIndex((c) => c.code === rawCode);
    const localRecord = localIdx !== -1 ? allCodes[localIdx] : undefined;
    const sbRow = await fetchSupabaseCodeRow(rawCode);

    if (!sbRow && !localRecord) {
      const verifiedProof = verifyLicenseProof(incomingProof, rawCode, deviceId);
      if (verifiedProof) {
        const restoredLevelLabel =
          verifiedProof.allowedLevelLabel ||
          (verifiedProof.allowed_level !== 'all'
            ? GRADE_LABELS[verifiedProof.allowed_level]
            : 'جميع المستويات');
        const restoredRecord: StoredProLicense = {
          code: verifiedProof.code,
          accountType: verifiedProof.accountType,
          allowed_level: verifiedProof.allowed_level,
          allowedLevelLabel: restoredLevelLabel,
          duration: verifiedProof.duration,
          durationLabel: verifiedProof.durationLabel,
          status: 'active',
          boundDeviceId: deviceId,
          boundEmail: buyerEmail || undefined,
          createdAt: verifiedProof.activatedAt,
          activatedAt: verifiedProof.activatedAt,
          expiresAt: verifiedProof.expiresAt,
          revokedAt: null,
        };
        writeLicenseCodes([restoredRecord, ...allCodes]);
        const freshProof = signLicenseProof({
          code: restoredRecord.code,
          deviceId,
          accountType: verifiedProof.accountType,
          allowed_level: verifiedProof.allowed_level,
          allowedLevelLabel: restoredLevelLabel,
          duration: restoredRecord.duration,
          durationLabel: restoredRecord.durationLabel,
          activatedAt: restoredRecord.activatedAt || new Date().toISOString(),
          expiresAt: restoredRecord.expiresAt ?? null,
        });
        return res.json({
          reauthenticated: true,
          license: {
            code: restoredRecord.code,
            accountType: verifiedProof.accountType,
            allowed_level: verifiedProof.allowed_level,
            allowedLevelLabel: restoredLevelLabel,
            duration: restoredRecord.duration,
            durationLabel: restoredRecord.durationLabel,
            activatedAt: restoredRecord.activatedAt,
            expiresAt: restoredRecord.expiresAt ?? null,
            boundEmail: restoredRecord.boundEmail,
            proof: freshProof,
          },
        });
      }

      return res.status(404).json({
        error: 'CODE_NOT_FOUND',
        message: 'كود الاشتراك غير صحيح، يرجى التأكد من كتابته بدقة.',
      });
    }

    const record = sbRow
      ? mapSupabaseRowToStoredLicense(sbRow, localRecord)
      : localRecord!;
    const accountType = resolveLicenseAccountType(record);
    const resolvedAllowedLevel =
      typeof record.allowed_level === 'string' && VALID_GRADE_IDS.has(record.allowed_level)
        ? record.allowed_level
        : 'all';
    const resolvedAllowedLevelLabel =
      record.allowedLevelLabel ||
      (resolvedAllowedLevel !== 'all' ? GRADE_LABELS[resolvedAllowedLevel] : 'جميع المستويات');

    if (record.status === 'revoked') {
      return res.status(403).json({
        error: 'CODE_REVOKED',
        message: 'تم إيقاف هذا الكود من طرف الإدارة ولا يمكن استخدامه.',
      });
    }

    if (record.status === 'active') {
      if (isLicenseExpired(record)) {
        return res.status(403).json({
          error: 'CODE_EXPIRED',
          message: 'انتهت صلاحية هذا الكود. يرجى التواصل لتجديد الاشتراك.',
        });
      }
      if (record.boundDeviceId && record.boundDeviceId !== deviceId) {
        return res.status(409).json({
          error: 'CODE_ALREADY_BOUND',
          message: 'هذا الكود مفعّل مسبقاً على جهاز آخر ولا يمكن استخدامه على أكثر من جهاز.',
        });
      }
      const activatedAt = record.activatedAt || new Date().toISOString();
      const boundEmail = record.boundEmail || buyerEmail || undefined;
      const updatedRecord: StoredProLicense = {
        ...record,
        accountType,
        allowed_level: resolvedAllowedLevel,
        allowedLevelLabel: resolvedAllowedLevelLabel,
        status: 'active',
        boundDeviceId: deviceId,
        boundEmail,
        activatedAt,
      };
      if (localIdx !== -1) {
        allCodes[localIdx] = updatedRecord;
        writeLicenseCodes(allCodes);
      } else {
        writeLicenseCodes([updatedRecord, ...allCodes]);
      }
      if (sbRow && !sbRow.device_id) {
        await updateSupabaseCodeStatus(record.code, {
          status: 'active',
          device_id: deviceId,
        });
      }
      const proof = signLicenseProof({
        code: record.code,
        deviceId,
        accountType,
        allowed_level: resolvedAllowedLevel,
        allowedLevelLabel: resolvedAllowedLevelLabel,
        duration: record.duration,
        durationLabel: record.durationLabel,
        activatedAt,
        expiresAt: record.expiresAt ?? null,
      });
      return res.json({
        reauthenticated: true,
        license: {
          code: record.code,
          accountType,
          allowed_level: resolvedAllowedLevel,
          allowedLevelLabel: resolvedAllowedLevelLabel,
          duration: record.duration,
          durationLabel: record.durationLabel,
          activatedAt,
          expiresAt: record.expiresAt ?? null,
          boundEmail,
          proof,
        },
      });
    }

    const now = new Date();
    const meta = LICENSE_DURATION_META[record.duration];
    const expiresAt =
      meta && meta.days !== null
        ? new Date(now.getTime() + meta.days * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const activatedAt = now.toISOString();

    const activatedRecord: StoredProLicense = {
      ...record,
      accountType,
      allowed_level: resolvedAllowedLevel,
      allowedLevelLabel: resolvedAllowedLevelLabel,
      status: 'active',
      boundDeviceId: deviceId,
      boundEmail: buyerEmail || undefined,
      activatedAt,
      expiresAt,
    };
    if (localIdx !== -1) {
      allCodes[localIdx] = activatedRecord;
      writeLicenseCodes(allCodes);
    } else {
      writeLicenseCodes([activatedRecord, ...allCodes]);
    }
    if (sbRow) {
      await updateSupabaseCodeStatus(record.code, {
        status: 'active',
        device_id: deviceId,
      });
    }

    const proof = signLicenseProof({
      code: activatedRecord.code,
      deviceId,
      accountType,
      allowed_level: resolvedAllowedLevel,
      allowedLevelLabel: resolvedAllowedLevelLabel,
      duration: activatedRecord.duration,
      durationLabel: activatedRecord.durationLabel,
      activatedAt,
      expiresAt,
    });

    return res.json({
      reauthenticated: false,
      license: {
        code: activatedRecord.code,
        accountType,
        allowed_level: resolvedAllowedLevel,
        allowedLevelLabel: resolvedAllowedLevelLabel,
        duration: activatedRecord.duration,
        durationLabel: activatedRecord.durationLabel,
        activatedAt: activatedRecord.activatedAt,
        expiresAt: activatedRecord.expiresAt ?? null,
        boundEmail: activatedRecord.boundEmail,
        proof,
      },
    });
  });

  app.get('/api/licenses/status', async (req, res) => {
    const code = normalizeIncomingActivationCode(String(req.query.code || ''));
    const deviceId = String(req.query.deviceId || '').trim();
    const gradeId = String(req.query.gradeId || '').trim();
    if (!code || !deviceId) {
      return res.json({ valid: false, status: 'unknown' });
    }
    const localRecord = readLicenseCodes().find((c) => c.code === code);
    const sbRow = await fetchSupabaseCodeRow(code);
    if (!sbRow && !localRecord) {
      return res.json({ valid: false, status: 'not_found' });
    }
    const record = sbRow
      ? mapSupabaseRowToStoredLicense(sbRow, localRecord)
      : localRecord!;
    if (record.status === 'revoked') {
      return res.json({ valid: false, status: 'revoked' });
    }
    if (isLicenseExpired(record)) {
      return res.json({ valid: false, status: 'expired', expiresAt: record.expiresAt });
    }
    if (record.status === 'active' && record.boundDeviceId && record.boundDeviceId !== deviceId) {
      return res.json({ valid: false, status: 'bound_other_device' });
    }
    const allowedLevel =
      typeof record.allowed_level === 'string' && VALID_GRADE_IDS.has(record.allowed_level)
        ? record.allowed_level
        : 'all';
    const levelMismatch = Boolean(gradeId && allowedLevel !== 'all' && allowedLevel !== gradeId);
    return res.json({
      valid: record.status === 'active',
      status: record.status,
      allowed_level: allowedLevel,
      allowedLevelLabel:
        record.allowedLevelLabel ||
        (allowedLevel !== 'all' ? GRADE_LABELS[allowedLevel] : 'جميع المستويات'),
      levelMismatch,
      expiresAt: record.expiresAt ?? null,
    });
  });

  app.post('/api/pedagogy/search-source', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const domain = String(body.domain ?? '').trim();
      const title = String(body.title ?? '').trim();

      if (!title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى كتابة عنوان الدرس أولاً للبحث عنه في المواقع التعليمية الجزائرية.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الابتدائي / المتوسط / الثانوي';
      const activityKind = detectPedagogicalActivityType(subject, domain, title);
      const siteQuery = buildSiteRestrictedSearchQuery({
        searchKind: 'lesson',
        title,
        subject,
        resolvedLevel,
      });
      const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(siteQuery)}`;

      const resolution = await resolveCurriculumSourceAutomatically({
        searchKind: 'lesson',
        title,
        activityKind,
        subject,
        domain,
        resolvedLevel,
      });

      return res.json({
        data: {
          text: resolution.retrievedText.slice(0, 8000),
          sourceUrls: resolution.sourceUrls,
          sourceOrigin: resolution.sourceOrigin,
          found: resolution.hasVerifiedSource && Boolean(resolution.retrievedText.trim()),
          siteQuery,
          googleSearchUrl,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  app.post('/api/pedagogy/memo', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const requestedGradeId = String((req.body as Record<string, unknown>)?.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const {
        subject = '',
        level = '',
        domain = '',
        learningSection = '',
        learningUnit = '',
        sessionNumber = '',
        weekNumber = '',
        title = '',
        sourceText = '',
        imageBase64 = '',
        imageMimeType = '',
        duration = '45 دقيقة',
        country = 'الجزائر',
        teacherName = '',
        schoolName = '',
        notes = '',
      } = req.body as Record<string, string>;

      if (!subject.trim() || !level.trim() || !title.trim()) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى إدخال المادة أو النشاط والمستوى الدراسي وعنوان الدرس.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrep = requestedGradeId === 'prep';
      const prepGuidance = isPrep
        ? `\nتنبيه بيداغوجي خاص بالقسم التحضيري (المنهاج الجزائري للتربية التحضيرية - 5 سنوات):
- النشاط موجه لأطفال القسم التحضيري؛ اجعل الأنشطة حسية حركية وتفاعلية ولعبية (التعلم باللعب، الأناشيد، المحسوسات، القصص المصورة، البطاقات، التلوين/التخطيط).
- راعِ قصر مدة تركيز طفل التحضيري مع تدرج واضح.`
        : '';

      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'memo');

      const cleanedBase64 = String(imageBase64 || '')
        .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        .trim();
      const safeMimeType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(String(imageMimeType || '').trim())
        ? String(imageMimeType).trim().toLowerCase()
        : 'image/jpeg';
      const hasAttachedImage = cleanedBase64.length > 50;
      const pastedSourceText = String(sourceText || '').trim().slice(0, 8000);

      const activityKind = detectPedagogicalActivityType(subject, domain, title);
      const isExactTextActivity =
        activityKind === 'music_anthem' ||
        activityKind === 'oral_comprehension' ||
        activityKind === 'reading_comprehension';

      const sourceResolution: CurriculumSourceResolution =
        hasAttachedImage || pastedSourceText
          ? {
              retrievedText: '',
              sourceUrls: [],
              hasVerifiedSource: true,
              sourceOrigin: 'none',
            }
          : await resolveCurriculumSourceAutomatically({
              searchKind: 'lesson',
              title,
              activityKind,
              subject,
              domain,
              resolvedLevel,
            });
      const retrievedSourceText = sourceResolution.retrievedText;
      const hasVerifiedSource =
        hasAttachedImage || Boolean(pastedSourceText) || sourceResolution.hasVerifiedSource;

      let sourceReferenceGuidance = '';
      if (hasAttachedImage) {
        sourceReferenceGuidance = `
الأولوية المطلقة (مرجع إجباري 100%) — صورة صفحة الكتاب المدرسي / دليل المعلم المرفقة مع هذا الطلب:
- استخرج النص الموجود في الصورة **كلمة بكلمة وحرفياً بالكامل بدقة 100%** (بنفس الكلمات والأرقام وعلامات الترقيم والأسئلة الظاهرة في الصورة، ومضبوطاً بالشكل إذا كان بالعربية) دون تغيير كلمة واحدة أو تلخيص أو تأليف نص بديل من عندك.
- انقل النص الحرفي المستخرج من الصورة كاملاً في خانة literalSourceText، ثم ابنِ كل مراحل المذكرة (${
          activityKind === 'music_anthem'
            ? 'التسميع الأولي، شرح المفردات من كلمات الأنشودة، التحفيظ بالتجزئة بيتاً ببيت، الأداء الجماعي والفردي، واستخلاص القيمة التربوية'
            : 'الشرح، شرح المفردات، أسئلة الفهم والتعمق وإجاباتها النموذجية، أجرأة الأحداث بدقة، استخلاص القيم، الظاهرة اللغوية، ومخطط السبورة'
        }) حول ذلك النص بالضبط بنسبة 100%.${
          pastedSourceText
            ? `\n- نص/ملاحظة إضافية مرفقة من الأستاذ: ${pastedSourceText}`
            : ''
        }`;
      } else if (pastedSourceText) {
        sourceReferenceGuidance = `
مرجع إجباري — النص المُلصق من الأستاذ من الكتاب المدرسي أو دليل المعلم (التزام حرفي 100%):
"""
${pastedSourceText}
"""
التعليمات الصارمة:
- انقل هذا النص الحرفي **كلمة بكلمة** في خانة literalSourceText (مضبوطاً بالشكل إذا كان بالعربية) دون تغيير كلمة واحدة أو تأليف نص بديل.
- ابنِ جميع مراحل المذكرة (${
          activityKind === 'music_anthem'
            ? 'التسميع الأولي، شرح المفردات من كلمات الأنشودة، التحفيظ بالتجزئة، الأداء الجماعي والفردي، واستخلاص القيمة التربوية'
            : 'الشرح المفصل، شرح المفردات الصعبة من النص، أسئلة الفهم والتعمق وإجاباتها، أجرأة الأحداث، استخلاص القيم، الظاهرة اللغوية، ومخطط السبورة'
        }) حول هذا النص بالضبط بنسبة 100%.`;
      } else if (retrievedSourceText) {
        sourceReferenceGuidance = `
النص المعتمد المستخرج تلقائياً من مواقع التعليم الجزائرية (${
          sourceResolution.sourceOrigin === 'google_search'
            ? 'بحث جوجل الرسمي'
            : 'خادم البحث التعليمي'
        }):
"""
${retrievedSourceText}
"""
التعليمات الصارمة:
- استخرج النص الحرفي الكامل للدرس كما ورد أعلاه بالضبط دون تغيير كلمة واحدة، وضعه مباشرة داخل خانة literalSourceText (مضبوطاً بالشكل إذا كان بالعربية).
- ابنِ جميع مراحل المذكرة (${
          activityKind === 'music_anthem'
            ? 'التسميع الأولي، شرح المفردات من كلمات الأنشودة، التحفيظ بالتجزئة، الأداء الجماعي والفردي، واستخلاص القيمة التربوية'
            : 'أسئلة الفهم والتعمق وإجاباتها، شرح المفردات، أجرأة الأحداث، استخلاص القيم، الظاهرة اللغوية، ومخطط السبورة'
        }) بالاعتماد الكامل والدقيق على هذا النص الحرفي بنسبة 100%.`;
      } else if (isExactTextActivity) {
        sourceReferenceGuidance = `
قاعدة الأمانة العلمية (منع التأليف نهائياً لعدم إرفاق النص أو صورته):
- هذا النشاط يعتمد على نص رسمي من الكتاب المدرسي أو دليل المعلم ولم يرفق الأستاذ نصاً أو صورة بعد.
- **يُمنع منعاً باتاً تأليف أي قصة أو حوار أو نص قراءة أو فهم منطوق أو أنشودة من خيالك!**
- ضع في خانة literalSourceText هذا التنبيه بالضبط دون أي تغيير:
"${EXACT_TEXT_GUIDE_NOTICE}"
- في المقابل، ابنِ جميع عناصر المذكرة البيداغوجية كاملة دون توقف: بطاقة الهوية (الكفاءة الختامية، مركبات الكفاءة، القيم، الهدف التعلمي)، وجدول سير الحصة بجميع مراحله والأسئلة المنهجية والتوجيهية وإجاباتها النموذجية، ومخطط السبورة، وملخص الكراس اليومي.`;
      } else {
        sourceReferenceGuidance = `
تعليمة إجبارية للمواد العلمية والاجتماعية واللغات (توليد مباشر كامل مع الرسوم التوضيحية SVG):
- قدّم السند أو الوضعية البيداغوجية المناسبة للدرس مضبوطة بدقة في خانة literalSourceText (من 120 إلى 220 كلمة).
- ولّد المحتوى كاملاً ومباشرةً في جميع مراحل الحصة مع التمارين والحلول النموذجية المفصلة.
- أضف رسماً توضيحياً متجهاً نظيفاً في حقل svgDiagram (مع svgCaption) داخل الصف المناسب في lessonFlow (مثل الأشكال الهندسية بأبعادها في الرياضيات، الدارات/القوى/الأشعة في الفيزياء، المخططات في العلوم، الخط الزمني أو الخرائط المبسطة في التاريخ والجغرافيا) بصيغة <svg viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">...</svg> بخلفية بيضاء وخطوط سوداء واضحة للطباعة A4 (stroke="#111827" stroke-width="2") بدون أي وسوم script أو foreignObject.`;
      }

      const activitySeparationGuidance =
        activityKind === 'music_anthem'
          ? `
خصوصية المادة (التربية الموسيقية / الأناشيد والمحفوظات):
- خصّص مراحل الحصة حصراً لمنهجية تعليم وتحفيظ الأنشودة: (1) التسميع الأولي النموذجي، (2) شرح المفردات، (3) التحفيظ بالتجزئة، (4) الأداء الجماعي والفردي ومراعاة اللحن والإيقاع، (5) استخلاص القيمة التربوية.`
          : activityKind === 'oral_comprehension'
            ? `
فصل بيداغوجي صارم (النشاط: فهم المنطوق — من دليل المعلم الجزائري حصراً):
- هذا الدرس هو حصراً نشاط «فهم المنطوق» المأخوذ من **دليل المعلم الجزائري**؛ إياك أن تخلطه بنص «فهم المكتوب / القراءة» الموجود في كتاب التلميذ لنفس الوحدة!
- ركّز في البناء على التسميع والاستماع النشط، وأسئلة الفهم الشفوي المستمدة من دليل المعلم وإجاباتها، وأجرأة أحداث النص الشفوي، والقيم، وإعادة السرد/التعبير الشفوي.`
            : activityKind === 'reading_comprehension'
              ? `
فصل بيداغوجي صارم (النشاط: فهم المكتوب / القراءة — من كتاب التلميذ الجزائري حصراً):
- هذا الدرس هو حصراً نشاط «فهم المكتوب / القراءة» المأخوذ من **كتاب التلميذ**؛ إياك أن تخلطه بنص «فهم المنطوق» الموجود في دليل المعلم!
- ركّز في البناء على القراءة الصامتة والجهرية، ومعاني المفردات («رصيدي الجديد»)، وأسئلة «أفهم النص» وإجاباتها النموذجية، والبناء الفكري، والقيم، والظاهرة اللغوية/الإملائية المرافقة.`
              : '';

      const literalFieldRule =
        !hasVerifiedSource && isExactTextActivity
          ? `ثانياً — السند أو النص الحرفي المعتمد للدرس (literalSourceText):
- ضع هنا حرفياً هذا التنبيه فقط دون أي تأليف لنص الدرس: "${EXACT_TEXT_GUIDE_NOTICE}"`
          : `ثانياً — السند أو النص الحرفي المعتمد للدرس (literalSourceText):
- ضع هنا **النص الحرفي الكامل للدرس أو الأنشودة أو السند البيداغوجي المعتمد** مضبوطاً بالشكل التام في العربية دون أي اختصار أو تأليف أو ملاحظات إضافية.`;

      const stage2CaseAGuidance = `     - الصف 1 (stepTitle = "${
        activityKind === 'oral_comprehension'
          ? 'تسميع نص فهم المنطوق المعتمد (من دليل المعلم)'
          : 'قراءة النص المعتمد من كتاب التلميذ (مشكولاً بالشكل التام)'
      }"): اعرض خطوات ${
        activityKind === 'oral_comprehension'
          ? 'التسميع الأول والثاني للنص الوارد في literalSourceText بصوت معبر وتمثيل للمعاني ومخارج حروف واضحة'
          : 'القراءة الصامتة ثم القراءة الجهرية النموذجية والمنغّمة للنص الوارد في literalSourceText'
      }.`;

      const prompt = `أنت خبير بيداغوجي ومفتش تربية وطنية مختص في مناهج الجيل الثاني في ${country}.
قم بإعداد **مذكرة بيداغوجية جزائرية مطوّلة وشاملة جداً** تُكتب كسيناريو احترافي جاهز للتنفيذ داخل القسم، لدرس:
- المادة / النشاط: ${subject}
- المستوى الدراسي: ${resolvedLevel}
- الميدان: ${domain || 'يستنتج بدقة حسب المنهاج الجزائري الرسمي'}
- المقطع التعلمي: ${learningSection || 'يستنتج رقم واسم المقطع التعلمي بدقة حسب المنهاج الرسمي'}
- الوحدة التعلمية: ${learningUnit || 'تستنتج بدقة حسب التدرج السنوي الرسمي'}
- الحصة: ${sessionNumber || 'يستنتج رقم الحصة المناسب (مثلاً: الحصة 01)'}
- الأسبوع: ${weekNumber || 'يستنتج رقم الأسبوع المناسب (مثلاً: الأسبوع 01)'}
- الموضوع / المحتوى: ${title}
- المدة الزمنية الكلية: ${duration}
- الأستاذ(ة): ${teacherName || 'الأستاذ(ة)'}
- المؤسسة: ${schoolName || 'المؤسسة التربوية'}
- توجيهات إضافية من الأستاذ: ${notes || 'لا توجد'}${prepGuidance}${activitySeparationGuidance}
${sourceReferenceGuidance}

قاعدة صارمة لا استثناء فيها (إلزام عدم الاختصار في البناء البيداغوجي وعدم دمج الصفوف + منع تأليف النصوص الرسمية):
1. يُمنع منعاً باتاً كتابة عبارات مختصرة أو عامة مثل ("يطرح الأستاذ أسئلة حول النص" أو "يحل التلاميذ التمرين")؛ بل يجب كتابة **كل سؤال حرفياً** وبجانبه **الإجابة النموذجية المتوقعة بين قوسين**.
2. يُمنع منعاً باتاً دمج خطوات مرحلة بناء التعلمات في عنصر واحد! يجب أن تحتوي مصفوفة lessonFlow على **6 إلى 8 عناصر (صفوف) منفصلة** (صف لمرحلة الانطلاق + **4 إلى 6 صفوف منفصلة** لمرحلة بناء التعلمات + صف لمرحلة استثمار المكتسبات).
3. يجب أن يكون المحتوى مطوّلاً وشاملاً (850 إلى 1300 كلمة في بطاقة الهوية وسير الحصة والأسئلة والقواعد والتطبيقات)، دون تأليف أي نص قراءة/منطوق غير موثق.

التزم حرفياً بالهيكل الإجباري التالي:

أولاً — بطاقة الهوية البيداغوجية الكاملة (identityCard):
- learningSection: رقم واسم المقطع التعلمي.
- learningUnit: اسم الوحدة التعلمية.
- domain: اسم الميدان والنشاط الدقيق (فهم المنطوق / فهم المكتوب / رياضيات...).
- sessionNumber: رقم الحصة (مثال: الحصة 01).
- weekNumber: رقم الأسبوع (مثال: الأسبوع 01).
- teachingAids: الوسائل التعليمية والسندات البيداغوجية كاملة.
- targetCompetency: الكفاءة الختامية المصاغة بدقة وفق المنهاج الرسمي.
- competencyComponents: مركبات الكفاءة (3 مركبات دقيقة على الأقل: معرفية، منهجية، قيمية).
- crossCurricular: الكفاءات العرضية (الفكرية، المنهجية، التواصلية، الشخصية/الاجتماعية).
- values: القيم المستهدفة (الوطنية، الأخلاقية، الاجتماعية).
- learningObjective: الهدف التعلمي الدقيق (فعل سلوكي قابل للقياس + المحتوى + المعيار).

${literalFieldRule}

ثالثاً — جدول سير الحصة المفصّل (lessonFlow) من 3 مراحل متتالية بـ 3 أعمدة (المراحل | الوضعيات التعليمية التعلمية ومحتوى الدرس كاملاً | مؤشرات التقويم):

1. مرحلة الانطلاق (stage = "مرحلة الانطلاق"):
   - stepTitle: "الوضعية المشكلة الانطلاقية"
   - teacherActivity: اكتب **نص الوضعية المشكلة الانطلاقية كاملاً** + **السند** + **التعليمات** + **3 إلى 4 أسئلة تمهيدية حرفية مرقمة مع الإجابة النموذجية المتوقعة لكل سؤال بين قوسين**.
   - assessmentIndicator & learnerActivity: مؤشر الكفاءة المقابل (مثل: "يتذكر الوضعية المشكلة الأم، يصغي باهتمام، ويجيب عن الأسئلة التمهيدية").

2. مرحلة بناء التعلمات (stage = "مرحلة بناء التعلمات" — القلب المفصّل للدرس حسب المادة والنشاط):
   • **الحالة أ — في فهم المنطوق / القراءة / اللغات (العربية، الفرنسية، الإنجليزية — لجميع المستويات من التحضيري إلى 3 ثانوي):**
${stage2CaseAGuidance}
       -> assessmentIndicator: "يصغي بانتباه للنص أو يقرأه قراءة سليمة معبرة ومسترسلة".
     - الصف 2 (stepTitle = "${
       activityKind === 'reading_comprehension'
         ? 'معاني المفردات الصعبة (رصيدي الجديد)'
         : 'شرح المفردات الصعبة والرصيد اللغوي'
     }"): اشرح **6 إلى 8 مفردات مرتبطة بموضوع الدرس** بالتفصيل (كل كلمة في سطر مستقل: الكلمة — شرحها ومرادفها أو ضدها — توظيفها في جملة مفيدة تامة).
       -> assessmentIndicator: "يفسر المفردات الجديدة ويوظفها في جمل مفيدة سليمة".
     - الصف 3 (stepTitle = "${
       activityKind === 'reading_comprehension'
         ? 'أسئلة «أفهم النص» وإجاباتها النموذجية (7 إلى 10 أسئلة)'
         : 'أسئلة الفهم والتعمق الشفوية وإجاباتها من دليل المعلم (7 إلى 10 أسئلة)'
     }"): اكتب **8 أسئلة فهم وتعمق حرفية مرقمة** مرتبطة بمحتوى النص المعتمد (أو بمحاور الموضوع الرسمية عند غياب النص المصور) مع **الإجابة النموذجية التامة المتوقعة لكل سؤال بين قوسين**.
       -> assessmentIndicator: "يجيب عن أسئلة الفهم والتعمق إجابات تامة ودقيقة".
     - الصف 4 (stepTitle = "أجرأة أحداث النص والبناء الفكري"): حلّل البناء الفكري وأجرأة الأحداث في نقاط واضحة: (الشخصيات / الزمان / المكان / تسلسل الأحداث / النهاية / الفكرة العامة والأفكار الأساسية) بالالتزام التام بالنص المعتمد إن وجد أو بالهيكل المنهجي للدرس.
       -> assessmentIndicator: "يؤجرئ أحداث النص ويحدد شخصياته وزمانه ومكانه ونهايته".
     - الصف 5 (stepTitle = "استخراج القيم والمواقف"): استخلص 4 قيم أخلاقية ووطنية واجتماعية من الدرس في نقاط مفصلة مع شرح ربط كل قيمة بواقع التلميذ.
       -> assessmentIndicator: "يستخلص القيم السلوكية والأخلاقية ويجسدها في مواقفه".
     - الصف 6 (stepTitle = "الظاهرة اللغوية (قواعد / صرف / إملاء) وتطبيق محلول"): اكتب 3 أمثلة مدروسة، ثم الملاحظة والتحليل التفصيلي بـ 3 أسئلة وإجاباتها، ثم **القاعدة اللغوية/النحوية/الصرفية/الإملائية كاملةً**، ثم **تمرينين تطبيقيين كاملين مع حلهما النموذجي المفصل**. (وفي التحضيري والأولى ابتدائي لدروس الحروف: الوعي الصوتي، مخارج الحرف ومواقعه والمقاطع الصوتية مع تمرينين محلولين).
       -> assessmentIndicator: "يلاحظ ويحلل الظاهرة اللغوية ويستنبط القاعدة ويطبقها بدقة".

   • **الحالة ب — في الرياضيات والعلوم الطبيعية والفيزياء والتكنولوجيا:**
     - الصف 1 (stepTitle = "الوضعية الاستكشافية كاملة"): اكتب **نص الوضعية الاستكشافية كاملاً** مع المعطيات والوثائق والمطلوب والتعليمات الدقيقة.
       -> assessmentIndicator: "يقرأ الوضعية الاستكشافية ويحدد معطياتها والمطلوب منها".
     - الصف 2 (stepTitle = "مراحل البحث والمناقشة (عمل فردي ثم ثنائي/فوجي)"): فصّل خطوات العمل الفردي ثم الثنائي/الفوجي واكتب **4 إلى 5 أسئلة حوارية توجيهية للأستاذ حرفياً مع الإجابات والفرضيات المتوقعة من التلميذ** وخطوات التجربة أو البرهنة كاملةً.
       -> assessmentIndicator: "يبحث فردياً ويناقش ثنائياً ويعرض فرضياته وخطوات حله".
     - الصف 3 (stepTitle = "القاعدة / القانون / الاستنتاج النهائي كاملاً"): اكتب **القاعدة أو القانون أو الاستنتاج النهائي كاملاً ومرتباً تماماً كما يُكتب في كراس التلميذ** مع الرموز والوحدات وشروط التطبيق.
       -> assessmentIndicator: "يصوغ القاعدة أو القانون والاستنتاج النهائي صياغة علمية سليمة".
     - الصف 4 (stepTitle = "تمرينان تطبيقيان (أنجز / أتمرن) مع الحل المفصل"): اكتب نص تمرين "أنجز" ونص تمرين "أتمرن" كاملين مع **الحل النموذجي المفصل خطوة بخطوة** (القوانين، التعويض، الحسابات، الوحدات، والجواب النهائي).
       -> assessmentIndicator: "يوظف القاعدة والقانون في إنجاز التمرينين التطبيقيين خطوة بخطوة".

   • **الحالة ج — في الاجتماعيات (التاريخ والجغرافيا) والتربية الإسلامية والتربية المدنية والفلسفة والاقتصاد:**
     - الصف 1 (stepTitle = "السندات والنصوص الشرعية / التاريخية / الفلسفية المعتمدة"): اعرض السندات أو الآيات/الأحاديث المعتمدة إذا توفرت موثقة، وإلا وجّه لاعتماد سندات الكتاب المدرسي دون اختلاق نصوص.
       -> assessmentIndicator: "يقرأ السندات قراءة سليمة ويستوعب مضمونها العام".
     - الصف 2 (stepTitle = "شرح المفردات والمصطلحات الصعبة"): اشرح 6 مفردات ومصطلحات واردة في الدرس شرحاً وافياً مع أمثلة توضيحية.
       -> assessmentIndicator: "يشرح المصطلحات والمفردات الصعبة بدقة وبأسلوب سليم".
     - الصف 3 (stepTitle = "العناصر الأساسية للدرس (المركبات المعرفية مفصلة)"): اشرح **العناصر الأساسية للدرس مفصّلة في فقرات واضحة ومنظمة**، مع إرفاق 4 أسئلة حوارية للأستاذ وإجاباتها النموذجية لبناء كل عنصر.
       -> assessmentIndicator: "يحلل عناصر الدرس ويربط الأفكار والمعطيات التاريخية/الشرعية/الفكرية".
     - الصف 4 (stepTitle = "الاستنتاج والخلاصة الكاملة للحفظ + تطبيق محلول"): اكتب **الخلاصة الكاملة المعدة للحفظ كما تُدوّن في كراس التلميذ**، مرفقة بتطبيق تقويمي كامل مع حله النموذجي.
       -> assessmentIndicator: "يدون الخلاصة الكاملة ويستوعبها ويجيب عن التطبيق بدقة".

   • **الحالة د — في التربية الموسيقية / الأناشيد والمحفوظات:**
     - الصف 1 (stepTitle = "التسميع الأولي النموذجي للأنشودة"): تهيئة التلاميذ للاستماع، وتسميع الأستاذ (أو التسجيل الصوتي) للأنشودة كاملة بإيقاع لحني منضبط ونطق سليم، مع طرح 3 أسئلة تذوق وفهم عام وإجاباتها.
       -> assessmentIndicator: "يصغي بانتباه إلى اللحن والكلمات ويميز موضوع الأنشودة وإحساسها العام".
     - الصف 2 (stepTitle = "شرح المفردات والمعاني اللغوية"): شرح 5 إلى 6 مفردات من الأنشودة أو موضوعها بأسلوب مبسط يناسب سن التلميذ مع أمثلة واضحة.
       -> assessmentIndicator: "يفهم معاني الكلمات الجديدة ويربطها بمضمون الأنشودة".
     - الصف 3 (stepTitle = "التحفيظ بالتجزئة والترديد الإيقاعي"): تقسيم الأنشودة إلى أبيات ومقاطع متدرجة (المقطع الأول ثم الثاني ثم الربط بينهما) عبر المحو التدريجي والترديد الصوتي المنتظم مع التصفيق/الإيقاع.
       -> assessmentIndicator: "يردد المقاطع المجزأة ترديداً صحيحاً وفق اللحن والإيقاع".
     - الصف 4 (stepTitle = "الأداء الجماعي والفردي والتقويم اللحني"): توزيع الأداء بين المجموعات والأفراد مع ضبط مخارج الحروف وتصحيح الأخطاء اللغوية واللحنية فورياً.
       -> assessmentIndicator: "يؤدي الأنشودة جماعياً وفردياً بصوت منسجم وإيقاع سليم".
     - الصف 5 (stepTitle = "استخلاص القيمة التربوية والأخلاقية"): حوار تربوي مع التلاميذ بـ 3 أسئلة وإجاباتها لاستنباط القيمة الوطنية أو الأخلاقية من الأنشودة وتطبيقها في الحياة اليومية.
       -> assessmentIndicator: "يستخلص القيمة التربوية من الأنشودة ويعبر عن التزامه بها".

3. مرحلة استثمار المكتسبات (stage = "مرحلة استثمار المكتسبات (التقويم الختامي)"):
   - stepTitle: "التقويم الختامي والتمرين الإدماجي المحلول"
   - teacherActivity: اكتب **تمريناً إدماجياً متكاملاً أو 4 إلى 5 أسئلة تقويم ختامية حرفية مع التصحيح النموذجي الكامل** (مع توجيهات إعادة السرد أو المسرحة للغات أو الأداء الختامي للأنشودة).
   - assessmentIndicator & learnerActivity: "ينجز التمرين الإدماجي / يجيب عن أسئلة التقويم الختامي / يؤدي الأنشودة أو يعيد سرد النص بدقة".

تأكد أن مجموع المدد الزمنية لصفوف lessonFlow يطابق (${duration}).

رابعاً — مخطط السبورة (blackboardPlan — مربع مستقل يوضح للأستاذ ما يكتبه أثناء الحصة):
- rightSide: ما يُكتب على الجانب الأيمن من السبورة (التاريخ، المادة، المقطع والوحدة، عنوان الدرس، الأسئلة/الأمثلة أو السندات المنطلقة).
- centerSide: ما يُكتب في وسط السبورة (القاعدة / القانون / عناصر الدرس الأساسية / مقاطع الأنشودة عند توفرها أو خطوات التحفيظ / ملخص الكراس).
- leftSide: ما يُكتب على الجانب الأيسر من السبورة (شرح المفردات الصعبة، التمرين التطبيقي/التصحيح، والواجب المنزلي).

خامساً — ملخص الكراس اليومي (dailyLogSummary): ملخص موجز ودقيق جاهز للنقل في الكراس اليومي (4-5 أسطر).${langGuidance.promptRule}`;

      const memoSystemInstruction = `${langGuidance.systemInstruction}
${
  hasVerifiedSource
    ? `تنبيه تنفيذي حاسم: التزم حرفياً 100% (كلمة بكلمة) بالنص المستخرج من الصورة المرفقة أو النص المُلصق أو نتائج البحث في literalSourceText، وابنِ سيناريو الدرس كاملاً (900 إلى 1300 كلمة) في lessonFlow ومربع blackboardPlan حول ذلك النص بالضبط.`
    : isExactTextActivity
      ? `تنبيه تنفيذي حاسم (الأمانة العلمية ومنع التأليف): يُمنع منعاً باتاً تأليف أي نص قراءة أو فهم منطوق أو أنشودة من خيالك! ضع التنبيه الرسمي المحدد في literalSourceText، وابنِ كل عناصر المذكرة البيداغوجية (الكفاءة الختامية، مركبات الكفاءة، القيم، وجدول سير الحصة بالمراحل والأسئلة المنهجية وإجاباتها النموذجية، ومخطط السبورة) كاملةً دون اختلاق نص.`
      : `تنبيه تنفيذي حاسم: ولّد المحتوى كاملاً ومباشرةً مع الرسوم التوضيحية الهندسية والعلمية (SVG) في lessonFlow ومربع blackboardPlan (900 إلى 1300 كلمة) دون أي توقف.`
}`;

      const memoContents: GeminiContentInput = hasAttachedImage
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: safeMimeType,
                  data: cleanedBase64,
                },
              },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await generateStructuredContent({
        contents: memoContents,
        systemInstruction: memoSystemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            identityCard: {
              type: Type.OBJECT,
              properties: {
                domain: { type: Type.STRING },
                learningSection: { type: Type.STRING },
                learningUnit: { type: Type.STRING },
                sessionNumber: { type: Type.STRING },
                weekNumber: { type: Type.STRING },
                learningObjective: { type: Type.STRING },
                targetCompetency: { type: Type.STRING },
                competencyComponents: { type: Type.STRING },
                crossCurricular: { type: Type.STRING },
                values: { type: Type.STRING },
                teachingAids: { type: Type.STRING },
              },
              required: [
                'domain',
                'learningSection',
                'learningUnit',
                'sessionNumber',
                'weekNumber',
                'learningObjective',
                'targetCompetency',
                'competencyComponents',
                'crossCurricular',
                'values',
                'teachingAids',
              ],
            },
            literalSourceText: { type: Type.STRING },
            lessonFlow: {
              type: Type.ARRAY,
              minItems: 6,
              items: {
                type: Type.OBJECT,
                properties: {
                  stage: { type: Type.STRING },
                  stepTitle: { type: Type.STRING },
                  phase: { type: Type.STRING },
                  teacherActivity: { type: Type.STRING },
                  learnerActivity: { type: Type.STRING },
                  assessmentIndicator: { type: Type.STRING },
                  svgDiagram: { type: Type.STRING },
                  svgCaption: { type: Type.STRING },
                  duration: { type: Type.STRING },
                },
                required: [
                  'stage',
                  'stepTitle',
                  'phase',
                  'teacherActivity',
                  'learnerActivity',
                  'assessmentIndicator',
                  'duration',
                ],
              },
            },
            blackboardPlan: {
              type: Type.OBJECT,
              properties: {
                rightSide: { type: Type.STRING },
                centerSide: { type: Type.STRING },
                leftSide: { type: Type.STRING },
              },
              required: ['rightSide', 'centerSide', 'leftSide'],
            },
            dailyLogSummary: { type: Type.STRING },
          },
          required: [
            'identityCard',
            'literalSourceText',
            'lessonFlow',
            'blackboardPlan',
            'dailyLogSummary',
          ],
        },
      });

      const parsed = parseGeminiJson<{
        identityCard?: Record<string, unknown>;
        literalSourceText?: string;
        isSuggestedText?: boolean;
        isExactTextMissing?: boolean;
        sourceUrls?: GroundingSourceLink[];
        lessonFlow?: unknown[];
        blackboardPlan?: Record<string, unknown>;
        dailyLogSummary?: string;
      }>(response.text);

      const trimmedLiteral = (parsed.literalSourceText || '').trim();
      if (!hasVerifiedSource && isExactTextActivity) {
        parsed.literalSourceText = EXACT_TEXT_GUIDE_NOTICE;
        parsed.isExactTextMissing = true;
        parsed.isSuggestedText = false;
        parsed.sourceUrls = [];
      } else {
        parsed.isExactTextMissing = false;
        parsed.isSuggestedText = !hasVerifiedSource;
        if (!trimmedLiteral) {
          if (pastedSourceText && !hasAttachedImage) {
            parsed.literalSourceText = pastedSourceText;
          } else if (retrievedSourceText) {
            parsed.literalSourceText = retrievedSourceText.slice(0, 6000);
          } else {
            parsed.literalSourceText = `درس: ${title.trim()} (${resolvedLevel} — ${subject.trim()})`;
          }
        }
        parsed.sourceUrls = sourceResolution.sourceUrls;
      }

      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  app.post('/api/pedagogy/daily-log', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const requestedGradeId = String((req.body as Record<string, unknown>)?.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const {
        subject = '',
        level = '',
        title = '',
        date = '',
        timeSlot = '08:00 - 09:00',
        completedNotes = '',
      } = req.body as Record<string, string>;

      if (!subject.trim() || !level.trim() || !title.trim()) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة أو النشاط والمستوى وعنوان الدرس لتوليد الكراس اليومي.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrep = requestedGradeId === 'prep';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'daily_log');

      const prompt = `أنت أستاذ خبير ومكون بيداغوجي. صغ تدوينة احترافية موجزة ومنظمة للكتابة مباشرة في "الكراس اليومي" وفق النظام التربوي الجزائري والعربي${
        isPrep ? ' (الخاص بالقسم التحضيري وأنشطته التربوية)' : ''
      }:
- التاريخ: ${date || 'تاريخ اليوم'}
- التوقيت: ${timeSlot}
- المادة / النشاط: ${subject}
- المستوى: ${resolvedLevel}
- الموضوع: ${title}
- ملاحظات الأستاذ الميدانية: ${completedNotes || 'سير الحصة بشكل عادي وتفاعل إيجابي'}

رتّب الملخص في نقاط واضحة: (الميدان والموضوع، مؤشر الكفاءة المستهدف، سيرورة الإنجاز باختصار، التقويم والمعالجة / الملاحظات البيداغوجية).${langGuidance.promptRule}`;

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction: langGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            domain: { type: Type.STRING },
            learningUnit: { type: Type.STRING },
            targetCompetency: { type: Type.STRING },
            dailyLogSummary: { type: Type.STRING },
            pedagogicalNotes: { type: Type.STRING },
          },
          required: ['domain', 'learningUnit', 'targetCompetency', 'dailyLogSummary', 'pedagogicalNotes'],
        },
      });

      const parsed = parseGeminiJson(response.text);
      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  app.post('/api/pedagogy/inspector-emergency', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const requestedGradeId = String((req.body as Record<string, unknown>)?.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const {
        subject = '',
        level = '',
        title = '',
        currentStage = 'بناء التعلمات',
      } = req.body as Record<string, string>;

      if (!subject.trim() || !level.trim() || !title.trim()) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة أو النشاط والمستوى وعنوان الدرس لتفعيل وضع طوارئ المفتش.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrep = requestedGradeId === 'prep';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'inspector');

      const prompt = `وضع طوارئ المفتش (Inspector Emergency Mode):
دخل المفتش البيداغوجي فجأة إلى القسم أثناء حصة${isPrep ? ' في القسم التحضيري' : ''}:
- المادة / النشاط: ${subject}
- المستوى: ${resolvedLevel}
- عنوان الدرس: ${title}
- المرحلة الحالية من الحصة: ${currentStage}

زود الأستاذ فوراً ببطاقة إنقاذ سريعة ومقروءة على شاشة الهاتف خلال 10 ثوانٍ:
1. quickObjectives: 3 أهداف إجرائية دقيقة وكفاءة مستهدفة يصرح بها الأستاذ بثقة إذا سأله المفتش.
2. boardSummary: تنظيم سبورة${isPrep ? ' / فضاء القسم التحضيري' : ''} مثالي ومختصر (الجانب الأيمن للعنوان والمفاهيم، الوسط للأنشطة والأمثلة، الأيسر للاستنتاج أو التثبيت).
3. predictedQuestions: 4 أسئلة بيداغوجية يطرحها المفتش عادة أثناء الزيارة التفتيشية${
        isPrep ? ' لأقسام التربية التحضيرية (مثل التعلم باللعب، مراعاة الفروق النمائية، التواصل الشفوي، التهيئة النفسية)' : ' (مثل البيداغوجيا الفارقية، المقاربة بالكفاءات، التقويم التكويني، استثمار الأخطاء)'
      } مع إجابة نموذجية مركزة لكل سؤال.
4. differentiationTips: 3 إجراءات عملية فورية لإشراك المتعثرين والمتفوقين أمام المفتش الآن.${langGuidance.promptRule}`;

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction: langGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            quickObjectives: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            boardSummary: { type: Type.STRING },
            predictedQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  modelAnswer: { type: Type.STRING },
                },
                required: ['question', 'modelAnswer'],
              },
            },
            differentiationTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['quickObjectives', 'boardSummary', 'predictedQuestions', 'differentiationTips'],
        },
      });

      const parsed = parseGeminiJson(response.text);
      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  app.post('/api/pedagogy/exam', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const assessmentType = String(body.assessmentType ?? '').trim();
      const lessonsCovered = String(body.lessonsCovered ?? '').trim();
      const duration = String(body.duration ?? 'ساعة واحدة').trim();
      const academicYear = String(body.academicYear ?? '2026 / 2027').trim();
      const term = String(body.term ?? '').trim().slice(0, 80);
      const officialLessonsContext = String(body.officialLessonsContext ?? '').trim().slice(0, 5000);

      if (!subject || !level || !lessonsCovered) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة والدروس أو الوحدات المقررة في الاختبار.',
        });
      }

      if (!VALID_ASSESSMENT_TYPES.has(assessmentType)) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى اختيار نوع تقييم صالح من القائمة الرسمية.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrimaryOrPrep = requestedGradeId === 'prep' || requestedGradeId.startsWith('p');
      const totalPoints = isPrimaryOrPrep ? 10 : 20;
      const isPrep = requestedGradeId === 'prep';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'exam');
      const subjectKind = classifyExamSubjectKind(subject);
      const isMathSubject = /رياضيات|منطق|math/i.test(subject);
      const isArabicSubject = /عربية|قراءة|قواعد/i.test(subject);
      const requiresReadingPassage = !isPrep && (subjectKind === 'language' || subjectKind === 'humanities');

      const examSourceResolution = await resolveCurriculumSourceAutomatically({
        searchKind: 'exam',
        title: lessonsCovered,
        activityKind: 'general',
        subject,
        domain: assessmentType,
        resolvedLevel,
      });
      const retrievedExamSource = examSourceResolution.retrievedText;
      const officialContextBlock = officialLessonsContext
        ? `
نصوص ودروس رسمية مختارة مباشرة من قاعدة بيانات المنهاج الجزائري (official_texts):
"""
${officialLessonsContext}
"""
التوجيه: ابنِ أسئلة الموضوع والسند بالاستناد المباشر إلى الدروس والنصوص المرفقة أعلاه وبما يناسب (${term || assessmentType}).`
        : '';

      const examSourceBlock = retrievedExamSource
        ? `
مرجع اختبار حقيقي مستخرج من مواقع التعليم الجزائرية (${
            examSourceResolution.sourceOrigin === 'google_search'
              ? 'Google Search: dzexams / ency-education / eddirasa'
              : 'خادم البحث التعليمي'
          }):
"""
${retrievedExamSource}
"""
التعليمات الصارمة:
- اعتمد هذا المرجع مع الالتزام الصارم بالهيكلة الرسمية وسلّم التنقيط (${totalPoints} نقطة).`
        : '';

      const subjectStructureGuidance =
        isArabicSubject && !isPrep
          ? `
0. الهيكلة الرسمية الإجبارية لاختبار/فرض اللغة العربية (نص + فهم + لغة + وضعية إدماجية = ${totalPoints}/${totalPoints}):
   - **السند / النص الكامل (readingText و readingPassage — إجباري 100%)**:
     - readingText و readingPassage.body: نص أدبي أو تواصلي متكامل **مضبوط بالشكل التام (الحركات)** من 8 إلى 14 سطراً مناسباً لمستوى (${resolvedLevel}) ومرتبطاً بالدروس (${lessonsCovered})، مع وضع الكلمات المراد إعرابها بين قوسين دون كتابة أي إجابة.
     - readingPassage.title: عنوان ملائم للنص.
     - readingPassage.attribution: مصدر النص (مثل: "نص تربوي بتصرف").
   - **مصفوفة exercises (تمرينان بالضبط في اللغة العربية)**:
     - العنصر الأول (title: "أولاً: البناء الفكري (فهم النص)", points: ${totalPoints === 10 ? 3 : 6}): أسئلة فهم النص (هات عنواناً مناسباً، استخرج من النص، اشرح الكلمة ووظفها في جملة، أسئلة الفهم المباشر).
     - العنصر الثاني (title: "ثانياً: البناء اللغوي (القواعد والإملاء)", points: ${totalPoints === 10 ? 3 : 6}): أسئلة الإعراب للكلمات الموضوعة بين قوسين في النص، الاستخراج النحوي/الصرفي/الإملائي، التحويل أو التعليل الإملائي.
   - **الوضعية الإدماجية (situationIntegration)** (points: ${totalPoints === 10 ? 4 : 8}): سياق + سند + تعليمة تحرير فقرة مترابطة موظفاً القواعد المدروسة.`
          : subjectKind === 'language' && !isPrep
          ? `
0. السند / النص الكامل في بداية ورقة الاختبار (readingText و readingPassage — إجباري 100% للغات الأجنبية):
   - املأ readingText و readingPassage بنص قراءة متكامل بلغة المادة الأصيلة ومناسب لمستوى (${resolvedLevel}) والدروس (${lessonsCovered}).
   - صمّم **3 تمارين متدرجة (exercises.length === 3)** (فهم النص، قواعد اللغة، وتطبيق) + **وضعية إدماجية (situationIntegration)** بمجموع ${totalPoints}/${totalPoints}.`
          : isMathSubject && !isPrep
          ? `
0. الهيكلة الرسمية الإجبارية لاختبار/فرض الرياضيات (4 تمارين + وضعية إدماجية = ${totalPoints}/${totalPoints}):
   - اترك readingText و readingPassage فارغين ("").
   - **إجباري 100%**: يجب أن تحتوي مصفوفة exercises على **4 تمارين متدرجة بالضبط (exercises.length === 4)**:
     - التمرين الأول (${totalPoints === 10 ? 1.5 : 3} ن): الحساب والعمليات / الأعداد.
     - التمرين الثاني (${totalPoints === 10 ? 1.5 : 3} ن): الكسور / المقادير / التحويلات أو المعادلات حسب المستوى.
     - التمرين الثالث (${totalPoints === 10 ? 1.5 : 3} ن): تمرين هندسة مع **رسم هندسي توضيحي ملون بـ svgDiagram** (مثلث، زاوية، مستطيل، مستقيمات متعامدة/متوازية...).
     - التمرين الرابع (${totalPoints === 10 ? 1.5 : 3} ن): تطبيق أو تنظيم معطيات / مسألة قصيرة.
   - **الوضعية الإدماجية (situationIntegration)** (${totalPoints === 10 ? 4 : 8} ن): مشكلة واقعية من محيط التلميذ الجزائري مع رسم توضيحي SVG عند الحاجة.`
          : subjectKind === 'humanities' && !isPrep
          ? `
0. الهيكلة الرسمية لمواد التربية الإسلامية والاجتماعيات والمدنية (3 تمارين + وضعية إدماجية = ${totalPoints}/${totalPoints}):
   - املأ readingText و readingPassage بسند شرعي (آية/حديث) أو وثيقة تاريخية/جغرافية/مدنية مناسبة للدروس.
   - صمّم **3 تمارين متدرجة بالضبط (exercises.length === 3)** + **وضعية إدماجية (situationIntegration)** بمجموع ${totalPoints}/${totalPoints}.`
          : `
0. الهيكلة الرسمية للمواد العلمية والتكنولوجية (${subject}) (3 تمارين + وضعية إدماجية = ${totalPoints}/${totalPoints}):
   - اترك readingText و readingPassage فارغين ("").
   - صمّم **3 تمارين متدرجة بالضبط (exercises.length === 3)** تغطي المعارف والظواهر العلمية والتطبيق مع **رسوم توضيحية ملونة بـ svgDiagram** + **وضعية إدماجية (situationIntegration)** بمجموع ${totalPoints}/${totalPoints}.`;

      const prompt = `أنت أستاذ تعليم جزائري خبير ومفتش تربية وطنية تعدّ موضوع (${assessmentType}) رسمياً أصيلاً بصياغة أستاذ محترف داخل القسم، بعيداً تماماً عن أي عبارات آلية أو مقدمات مصطنعة.
صمّم موضوع (${assessmentType}) مكتملاً وجاهزاً للطباعة على ورقة A4 وفق معايير وزارة التربية الوطنية الجزائرية (مناهج الجيل الثاني) مع التصحيح النموذجي وسلّم التنقيط المفصل على ${totalPoints}:
- المستوى الدراسي: ${resolvedLevel}
- المادة / النشاط: ${subject}
- الفصل / المحور: ${term || 'حسب التدرج السنوي'}
- نوع التقييم: ${assessmentType}
- الدروس / الوحدات المقررة: ${lessonsCovered}
- المدة الزمنية: ${duration}
- السنة الدراسية: ${academicYear}
- سلم التنقيط الإجمالي الإجباري: على ${totalPoints} نقاط (${totalPoints} نقطة بالضبط).
${officialContextBlock}
${examSourceBlock}
${subjectStructureGuidance}

القواعد البيداغوجية الصارمة لإعداد الموضوع بصياغة أستاذ أصيل:
1. لغة تربوية جزائرية أصيلة ومنع أي صياغة آلية:
   - يُمنع منعاً باتاً كتابة أي مقدمات أو عبارات روبوتية مثل ("بصفتي ذكاءً اصطناعياً"، "إليك الاختبار"، "يسعدني مساعدتك"). ادخل مباشرة في صلب الأسئلة بأسلوب الأستاذ الرسمي السلس.
2. التدرج البيداغوجي الأصيل وورقة التلميذ الصافية 100%:
   - **الوضعية الإدماجية**: مشكلة واقعية من محيط التلميذ الجزائري تتكون من:
     1) **context (السياق)** 2) **support (السند)** 3) **task (التعليمة المرقمة)**.
   - **منع صارم ومطلق**: يُمنع كتابة أي إجابة أو تلميح للحل داخل السند أو الأسئلة أو الوضعية الإدماجية! توضع الإجابات حصراً داخل قسم correction.
3. فراغات وجداول الإجابة على الورقة المطبوعة (answerSpaces و answerLines):
   - حدّد لكل سؤال في exercises مصفوفة answerSpaces (kind: "lines" | "box" | "table") وحدّد في الوضعية الإدماجية answerLines (6 إلى 10 أسطر).
4. دقة توزيع النقاط (المجموع يساوي ${totalPoints}/${totalPoints} بالضبط):
   - يجب أن يساوي مجموع نقاط exercises + situationIntegration.points تماماً ${totalPoints}.
   - تأكد أن مجموع نقاط steps في correction لكل تمرين يطابق بالضبط ex.points، وأن مجموع gradingGrid للوضعية الإدماجية يطابق بالضبط situationIntegration.points.
5. التصحيح النموذجي وسلّم التنقيط (correction):
   - قدم الإجابة النموذجية الكاملة لكل سؤال مع pointsBreakdown واضح وشبكة تقييم معيارية للوضعية الإدماجية.
6. الرسوم الهندسية والتوضيحية الملونة المدمجة بصيغة SVG (svgDiagram و svgCaption):
   - **مطلوب في الرياضيات والعلوم والسنوات الأولى (1AP–3AP)**: أدرج داخل التمارين المناسبة رسوماً هندسية أو توضيحية واضحة ومرتبة بصيغة SVG:
     - في الرياضيات: أشكال هندسية (مثلثات، مربعات، زوايا قائمة، كسور مقسّمة ملونة، ساعات، مستقيمات) بألوان تربوية واضحة (#2563EB, #16A34A, #EA580C, #FEF3C7) وحدود داكنة واضحة (#1E293B) وتسميات الأحرف والأبعاد.
     - في العلوم والابتدائي: مخطط نباتي/دارات/أعضاء أو رسومات توضيحية بسيطة ملونة وواضحة للأطفال.
   - أنشئ كود SVG نظيفاً ومستقلاً بصيغة <svg viewBox="0 0 420 210" xmlns="http://www.w3.org/2000/svg">...</svg> بخلفية فاتحة أو بيضاء عالية التباين ووضوح طباعي تام دون وسوم script أو foreignObject.${langGuidance.promptRule}`;

      const examSystemInstruction = `${langGuidance.systemInstruction}
تنبيه صارم:
1. لا تكتب أي عبارات روبوتية أو مقدمات ذكاء اصطناعي؛ اكتب بصياغة أستاذ جزائري محترف مباشرة.
2. يُمنع منعاً باتاً ظهور أي إجابة أو تلميح للحل داخل السند أو التمارين أو الوضعية الإدماجية؛ توضع الإجابات حصراً في قسم correction.
3. تأكد حسابياً أن مجموع نقاط جميع التمارين + نقطة الوضعية الإدماجية يساوي تماماً ${totalPoints}.`;

      const requiredTopFields = requiresReadingPassage
        ? ['readingText', 'readingPassage', 'exercises', 'situationIntegration', 'correction']
        : ['exercises', 'situationIntegration', 'correction'];

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction: examSystemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            readingText: { type: Type.STRING },
            readingPassage: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                attribution: { type: Type.STRING },
              },
              required: ['title', 'body'],
            },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  points: { type: Type.NUMBER },
                  instructions: { type: Type.STRING },
                  questions: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  answerSpaces: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        questionIndex: { type: Type.INTEGER },
                        kind: { type: Type.STRING },
                        lineCount: { type: Type.INTEGER },
                        boxHeight: { type: Type.STRING },
                        tableHeaders: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        tableRows: { type: Type.INTEGER },
                      },
                      required: ['questionIndex', 'kind'],
                    },
                  },
                  svgDiagram: { type: Type.STRING },
                  svgCaption: { type: Type.STRING },
                },
                required: ['title', 'points', 'instructions', 'questions'],
              },
            },
            situationIntegration: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                points: { type: Type.NUMBER },
                context: { type: Type.STRING },
                support: { type: Type.STRING },
                task: { type: Type.STRING },
                criteria: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                answerLines: { type: Type.INTEGER },
                svgDiagram: { type: Type.STRING },
                svgCaption: { type: Type.STRING },
              },
              required: ['title', 'points', 'context', 'support', 'task'],
            },
            correction: {
              type: Type.OBJECT,
              properties: {
                exercises: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      exerciseTitle: { type: Type.STRING },
                      totalPoints: { type: Type.NUMBER },
                      steps: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            answer: { type: Type.STRING },
                            pointsBreakdown: { type: Type.STRING },
                          },
                          required: ['answer', 'pointsBreakdown'],
                        },
                      },
                    },
                    required: ['exerciseTitle', 'totalPoints', 'steps'],
                  },
                },
                situationCorrection: {
                  type: Type.OBJECT,
                  properties: {
                    modelAnswer: { type: Type.STRING },
                    gradingGrid: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          criterion: { type: Type.STRING },
                          points: { type: Type.STRING },
                        },
                        required: ['criterion', 'points'],
                      },
                    },
                  },
                  required: ['modelAnswer', 'gradingGrid'],
                },
              },
              required: ['exercises', 'situationCorrection'],
            },
          },
          required: requiredTopFields,
        },
      });

      const parsed = parseGeminiJson<{
        readingText?: unknown;
        readingPassage?: { title?: unknown; body?: unknown; attribution?: unknown };
        exercises?: Array<{ questions?: unknown[]; [key: string]: unknown }>;
        situationIntegration?: {
          context?: unknown;
          support?: unknown;
          task?: unknown;
          [key: string]: unknown;
        };
        [key: string]: unknown;
      }>(response.text);

      const cleanTopReadingText = sanitizeStudentPassageText(parsed.readingText);
      const cleanPassageBody = sanitizeStudentPassageText(parsed.readingPassage?.body);
      const finalReadingBody = cleanTopReadingText || cleanPassageBody;

      if (finalReadingBody) {
        const cleanTitle = sanitizeStudentQuestionText(parsed.readingPassage?.title);
        const cleanAttr = sanitizeStudentQuestionText(parsed.readingPassage?.attribution);
        parsed.readingText = finalReadingBody;
        parsed.readingPassage = {
          title: cleanTitle || 'السند (النص)',
          body: finalReadingBody,
          attribution: cleanAttr,
        };
      } else {
        delete parsed.readingText;
        delete parsed.readingPassage;
      }

      if (parsed.situationIntegration && typeof parsed.situationIntegration === 'object') {
        parsed.situationIntegration = {
          ...parsed.situationIntegration,
          context: sanitizeStudentQuestionText(parsed.situationIntegration.context),
          support: sanitizeStudentQuestionText(parsed.situationIntegration.support),
          task: sanitizeStudentQuestionText(parsed.situationIntegration.task),
        };
      }

      if (Array.isArray(parsed.exercises)) {
        parsed.exercises = parsed.exercises.map((ex) => ({
          ...ex,
          title: sanitizeStudentQuestionText(ex.title) || String(ex.title || ''),
          instructions: sanitizeStudentQuestionText(ex.instructions),
          questions: Array.isArray(ex.questions)
            ? ex.questions.map((q) => sanitizeStudentQuestionText(q)).filter(Boolean)
            : [],
        }));
      }

      normalizeExamPointsAndCorrection(parsed, totalPoints);

      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({
        data: {
          ...parsed,
          totalPoints,
          sourceUrls: examSourceResolution.sourceUrls,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  app.post('/api/pedagogy/lesson-guide', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const title = String(body.title ?? '').trim();
      const mode = String(body.mode ?? '').trim();
      const notes = String(body.notes ?? '').trim();

      if (!subject || !level || !title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة أو النشاط وعنوان الدرس أولاً.',
        });
      }

      if (mode !== 'detailed_explain' && mode !== 'board_summary') {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى اختيار نمط التوليد: شرح الدرس بالتفصيل أو تلخيص السبورة والكراس.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrep = requestedGradeId === 'prep';
      const foreignLang = detectForeignSubjectLanguage(subject);

      if (mode === 'detailed_explain') {
        const langGuidance = buildLanguageGuidance(foreignLang, 'detailed_explain');
        const prompt = `أنت أستاذ مكون وموجه تربوي خبير في المناهج الجزائرية والعربية${
          isPrep ? ' (التربية التحضيرية)' : ' (مناهج الجيل الثاني)'
        }.
ساعد أستاذاً جديداً على فهم وإتقان تقديم هذا الدرس بكل ثقة ووضوح داخل القسم:
- المستوى الدراسي: ${resolvedLevel}
- المادة / النشاط: ${subject}
- عنوان الدرس: ${title}
- توجيهات أو ملاحظات إضافية: ${notes || 'لا توجد'}

المطلوب توليد دليل شرح عملي متكامل للأستاذ الجديد يتضمن:
1. overview: تمهيد مبسط وواضح يشرح جوهر الدرس والهدف الأساسي الذي يجب أن يصل إليه التلميذ.
2. concepts: من 3 إلى 5 مفاهيم أو عناصر أساسية في الدرس، لكل مفهوم:
   - title: اسم المفهوم أو القاعدة
   - explanation: شرح مبسط وواضح جداً بلغة سهلة تساعد الأستاذ على استيعاب الفكرة بعمق
   - example: مثال تطبيقي محلول أو نشاط عملي واضح يناسب مستوى (${resolvedLevel})
3. teachingSteps: خطوات تقديم الدرس للتلاميذ خطوة بخطوة داخل الحصة (4 إلى 6 خطوات مرتبة من التمهيد إلى التقويم)، لكل خطوة:
   - stepTitle: عنوان المرحلة أو الخطوة
   - howToPresent: كيف يشرح الأستاذ الفكرة للتلاميذ عملياً وماذا يقول أو يطلب منهم
4. studentQuestions: من 3 إلى 4 أسئلة ذكية أو متوقعة قد يطرحها التلاميذ في هذا الدرس (أو أخطاء شائعة يقعون فيها) مع الإجابة البيداغوجية الواضحة والمقنعة لكل سؤال.${langGuidance.promptRule}`;

        const response = await generateStructuredContent({
          contents: prompt,
          systemInstruction: langGuidance.systemInstruction,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: { type: Type.STRING },
              concepts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    example: { type: Type.STRING },
                  },
                  required: ['title', 'explanation', 'example'],
                },
              },
              teachingSteps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stepTitle: { type: Type.STRING },
                    howToPresent: { type: Type.STRING },
                  },
                  required: ['stepTitle', 'howToPresent'],
                },
              },
              studentQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
            required: ['overview', 'concepts', 'teachingSteps', 'studentQuestions'],
          },
        });

        const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
        if (lockedTrialDevice) {
          usedTeacherTrialDevices.add(lockedTrialDevice);
          teacherTrialLocks.delete(lockedTrialDevice);
        }
        return res.json({ data: parsed });
      }

      // mode === 'board_summary'
      const boardLangGuidance = buildLanguageGuidance(foreignLang, 'board_summary');
      const prompt = `أنت أستاذ خبير في تنظيم السبورة وكراس الدروس وفق المناهج الجزائرية والعربية${
        isPrep ? ' (التربية التحضيرية)' : ''
      }.
قم بإعداد "خلاصة السبورة والكراس" للدرس التالي بحيث تكون مركزة ومنظمة وجاهزة ليكتبها الأستاذ مباشرة على السبورة وينقلها التلاميذ في كراريسهم:
- المستوى الدراسي: ${resolvedLevel}
- المادة / النشاط: ${subject}
- عنوان الدرس: ${title}
- ملاحظات إضافية: ${notes || 'لا توجد'}

المطلوب:
1. titleHeader: عنوان الدرس المنسق كما يُكتب في أعلى السبورة (مع المقطع أو المحور إن أمكن).
2. keyPoints: من 4 إلى 7 نقاط قصيرة ومركزة جداً وواضحة (تعريفات، قواعد، أو أفكار أساسية) تناسب النقل في الكراس بدون حشو.
3. summaryTables: جدول مبسط واحد أو جدولان (حسب طبيعة الدرس) لتلخيص المقارنات أو الحالات أو الأمثلة أو الإعراب/القوانين بأسلوب منظم وسهل النقل في الكراس. لكل جدول:
   - tableTitle: عنوان الجدول
   - headers: أسماء الأعمدة (2 إلى 4 أعمدة)
   - rows: صفوف الجدول (2 إلى 5 صفوف) بحيث يطابق عدد خلايا كل صف عدد الأعمدة.
4. conclusionRule: خلاصة ذهبية أو قاعدة ختامية قصيرة أو تذكير للحفظ يوضع في إطار بارز أسفل السبورة.${boardLangGuidance.promptRule}`;

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction: boardLangGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titleHeader: { type: Type.STRING },
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            summaryTables: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  tableTitle: { type: Type.STRING },
                  headers: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  rows: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                },
                required: ['tableTitle', 'headers', 'rows'],
              },
            },
            conclusionRule: { type: Type.STRING },
          },
          required: ['titleHeader', 'keyPoints', 'summaryTables', 'conclusionRule'],
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // ============================================================================
  // STUDENT SPACE ENDPOINTS (Independent Trial + Student Activation Codes)
  // ============================================================================

  // 1. Student Lesson Summary for Revision & Memorization (Curriculum Knowledge + Paste + Image)
  app.post('/api/student/summary', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'student');
      if (isFreeTrial) {
        studentTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const title = String(body.title ?? '').trim();
      const sourceText = String(body.sourceText ?? '').trim().slice(0, 8000);
      const imageBase64 = String(body.imageBase64 ?? '')
        .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        .trim();
      const rawMime = String(body.imageMimeType ?? '').trim();
      const safeMimeType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(rawMime)
        ? rawMime.toLowerCase()
        : 'image/jpeg';
      const hasAttachedImage = imageBase64.length > 50;

      if (!subject || !level || !title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى اختيار المادة الدراسية وكتابة عنوان الدرس المطلوب تلخيصه.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'student_summary');
      const activityKind = detectPedagogicalActivityType(subject, '', title);
      const isExactTextActivity =
        activityKind === 'music_anthem' ||
        activityKind === 'oral_comprehension' ||
        activityKind === 'reading_comprehension';

      const sourceResolution: CurriculumSourceResolution =
        hasAttachedImage || sourceText
          ? {
              retrievedText: '',
              sourceUrls: [],
              hasVerifiedSource: true,
              sourceOrigin: 'none',
            }
          : await resolveCurriculumSourceAutomatically({
              searchKind: 'lesson',
              title,
              activityKind,
              subject,
              domain: '',
              resolvedLevel,
            });
      const retrievedSourceText = sourceResolution.retrievedText;
      const hasVerifiedSource =
        hasAttachedImage || Boolean(sourceText) || sourceResolution.hasVerifiedSource;
      let sourceBlock = '';

      if (hasAttachedImage) {
        sourceBlock = `
الأولوية المطلقة (صورة صفحة الدرس / الكتاب المدرسي المرفقة):
- اقرأ محتوى الصورة المرفقة بدقة 100%، واستخرج النص الحرفي كلمة بكلمة في خانة verbatimSourceText، وابنِ ملخص المراجعة والحفظ بالكامل انطلاقاً منها.${
          sourceText ? `\n- نص إضافي مرفق من المستخدم: ${sourceText}` : ''
        }`;
      } else if (sourceText) {
        sourceBlock = `
مرجع النص المُلصق (التزام حرفي تام 100%):
"""
${sourceText}
"""
انقل هذا النص الحرفي كلمة بكلمة في verbatimSourceText، وابنِ جميع البطاقات والملخص والقواعد والأسئلة حوله بالضبط.`;
      } else if (retrievedSourceText) {
        sourceBlock = `
مرجع معتمد مستخرج تلقائياً من مواقع التعليم الجزائرية (${
          sourceResolution.sourceOrigin === 'google_search'
            ? 'بحث جوجل الرسمي'
            : 'خادم البحث التعليمي'
        }):
"""
${retrievedSourceText}
"""
التعليمات الصارمة:
- استخرج النص الحرفي الكامل للدرس (فهم المنطوق أو القراءة أو الأنشودة/المحفوظة أو نص القاعدة) **كما ورد أعلاه بالضبط** وضعه في verbatimSourceText.
- ابنِ جميع مراحل لعبة التلميذ التفاعلية (البطاقات، الملخص، جدول المقارنة، القواعد للحفظ، الرسم التوضيحي، لغز التطبيق العملي وحله النموذجي، والكويز التفاعلي) استناداً إلى هذا المحتوى الحرفي بدقة 100%.`;
      } else if (isExactTextActivity) {
        sourceBlock = `
قاعدة الأمانة العلمية (منع التأليف في نصوص القراءة وفهم المنطوق والمحفوظات):
- يُمنع منعاً باتاً تأليف قصة أو نص قراءة أو فهم منطوق أو أنشودة من خيالك!
- ضع في خانة verbatimSourceText هذا التنبيه بالضبط: "${EXACT_TEXT_GUIDE_NOTICE}"
- ابنِ باقي عناصر الملخص (أهداف التعلم، المفاهيم المنهجية، قواعد الفهم والتحليل، والكويز) بدقة متوافقة مع المنهاج دون اختلاق نص.`;
      } else {
        sourceBlock = `
تعليمة مهمة:
- استند بدقة إلى المنهج الجزائري الرسمي (الجيل الثاني) لدرس "${title}" في مستوى "${resolvedLevel}"، واكتب في verbatimSourceText النص الرسمي أو الخلاصة التمهيدية المعتمدة للدرس مضبوطة بالشكل عند الحاجة مع رسم توضيحي SVG نظيف ومفصل.`;
      }

      const prompt = `أنت أستاذ مكون خبير في المنهاج الجزائري وتعدّ رحلة تعلم تفاعلية من 4 مراحل متدرجة وبطاقة مراجعة شاملة لتلميذ يدرس في:
- المستوى الدراسي: ${resolvedLevel}
- المادة: ${subject}
- عنوان الدرس: ${title}
${sourceBlock}

المطلوب توليد محتوى كامل وممتع للرحلة التعليمية (وللطباعة على ورقة A4) يتضمن:
1. learningGoals: 3 أهداف يجب أن يتقنها التلميذ بعد إتمام هذه الرحلة.
2. verbatimSourceText: النص المعتمد أو السند التمهيدي / القاعدة المركزية للدرس مضبوطة بوضوح.
3. keyConcepts: من 3 إلى 5 مفاهيم أو مصطلحات مفتاحية في الدرس (بطاقات ملونة للمرحلة 1)، لكل مفهوم: term (المصطلح)، explanation (شرح مبسط جداً)، example (مثال واضح ومحلول).
4. structuredSummary: تقسيم الدرس إلى 3 إلى 4 محاور مرتبة، لكل محور: sectionTitle و bullets (نقاط مختصرة وواضحة للحفظ).
5. comparisonTable: جدول ملخص منظم (tableTitle, headers من 2 إلى 3 أعمدة, rows من 2 إلى 4 صفوف) يقارن بين الحالات أو يلخص القوانين/الإعراب/التواريخ.
6. rulesToMemorize: من 3 إلى 5 قواعد ذهبية أو قوانين أو تواريخ أو أفكار أساسية للحفظ عن ظهر قلب.
7. quickSelfCheck: 3 أسئلة سريعة لاختبار الحفظ والفهم مع إجابتها النموذجية القصيرة.
8. svgDiagram: رسم توضيحي أو مخطط بصري نظيف جداً بصيغة SVG مدمجة يشرح قاعدة الدرس أو المفهوم أو الشكل الهندسي أو الظاهرة بصرياً لتسهيل الفهم الذاتي للتلميذ والاستغناء عن دروس الدعم:
   - كود SVG صالح فقط يبدأ بـ <svg viewBox="0 0 500 240" xmlns="http://www.w3.org/2000/svg"> وينتهي بـ </svg>
   - يحتوي خلفية فاتحة أو بيضاء، أشكال واضحة، نصوص عربية واضحة ومقروءة تشرح أركان المفهوم (مثل: شجرة إعراب، جدول تصنيف، مثلث، دورة مياه، دارة كهربائية...).
9. svgCaption: عنوان أو تعليق توضيحي قصير للرسم المتجه.
10. practiceExercises: تمرينان تطبيقيان عمليان (للمرحلة 3: لغز التطبيق العملي + المراجعة الشاملة) لتثبيت معلومات الدرس:
   - title: عنوان اللغز / التمرين (مثال: "لغز التطبيق العملي: طبّق القاعدة بنفسك")
   - instructions: تعليمة واضحة ومشجعة للتلميذ
   - questions: قائمة بالأسئلة والبنود المطلوبة
   - modelSolution: مصفوفة خطوات الحل النموذجي المبسط:
     - step: نص خطوة الحل والنتيجة
     - explanationWhy: تبرير مفصل يجيب بوضوح عن "لماذا وكيف تم الحل بهذا الشكل؟"
11. interactiveQuiz: تحدي الأسئلة السريعة للمرحلة 2 — **3 أسئلة اختيار من متعدد (MCQ) تفاعلية بالضبط** حول الدرس مع تصحيح فوري (+10 نقاط لكل إجابة صحيحة):
   - id: "q_1", "q_2", "q_3"
   - type: "mcq"
   - question: نص السؤال المصاغ بلغة مشجعة وواضحة
   - options: مصفوفة من 4 خيارات واضحة ومختلفة (أحدها الإجابة الصحيحة بالضبط)
   - correctAnswer: الإجابة الصحيحة بالضبط كما وردت في options
   - explanation: تفسير تعليمي فوري مشجع يوضح سبب صحة الحل
   - hint: تلميح لطيف يساعد التلميذ عند التعثر.${langGuidance.promptRule}`;

      const contents: GeminiContentInput = hasAttachedImage
        ? {
            parts: [
              { inlineData: { mimeType: safeMimeType, data: imageBase64 } },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await generateStructuredContent({
        contents,
        systemInstruction: langGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            learningGoals: { type: Type.ARRAY, items: { type: Type.STRING } },
            verbatimSourceText: { type: Type.STRING },
            keyConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  example: { type: Type.STRING },
                },
                required: ['term', 'explanation'],
              },
            },
            structuredSummary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sectionTitle: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['sectionTitle', 'bullets'],
              },
            },
            comparisonTable: {
              type: Type.OBJECT,
              properties: {
                tableTitle: { type: Type.STRING },
                headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                rows: {
                  type: Type.ARRAY,
                  items: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
              required: ['tableTitle', 'headers', 'rows'],
            },
            rulesToMemorize: { type: Type.ARRAY, items: { type: Type.STRING } },
            quickSelfCheck: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
            svgDiagram: { type: Type.STRING },
            svgCaption: { type: Type.STRING },
            practiceExercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  instructions: { type: Type.STRING },
                  questions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  modelSolution: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        step: { type: Type.STRING },
                        explanationWhy: { type: Type.STRING },
                      },
                      required: ['step', 'explanationWhy'],
                    },
                  },
                },
                required: ['title', 'instructions', 'questions', 'modelSolution'],
              },
            },
            interactiveQuiz: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  type: { type: Type.STRING },
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctAnswer: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  hint: { type: Type.STRING },
                },
                required: ['id', 'type', 'question', 'correctAnswer', 'explanation'],
              },
            },
          },
          required: [
            'learningGoals',
            'verbatimSourceText',
            'keyConcepts',
            'structuredSummary',
            'comparisonTable',
            'rulesToMemorize',
            'quickSelfCheck',
            'svgDiagram',
            'svgCaption',
            'practiceExercises',
            'interactiveQuiz',
          ],
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      const rawVerbatim = String(parsed.verbatimSourceText || '').trim();
      if (!hasVerifiedSource && isExactTextActivity) {
        parsed.verbatimSourceText = EXACT_TEXT_GUIDE_NOTICE;
        parsed.isSuggestedText = false;
        parsed.sourceUrls = [];
      } else {
        parsed.isSuggestedText = !hasVerifiedSource;
        if (!rawVerbatim) {
          if (sourceText) {
            parsed.verbatimSourceText = sourceText;
          } else if (retrievedSourceText) {
            parsed.verbatimSourceText = retrievedSourceText.slice(0, 6000);
          }
        }
        parsed.sourceUrls = sourceResolution.sourceUrls;
      }

      if (lockedTrialDevice) {
        usedStudentTrialDevices.add(lockedTrialDevice);
        studentTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: { ...parsed, workerFetchFailed: false } });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        studentTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 2. Student Home Practice Exercises & Assessments with Solutions + Printable SVG Diagrams
  app.post('/api/student/practice', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'student');
      if (isFreeTrial) {
        studentTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const title = String(body.title ?? '').trim();
      const practiceType = String(body.practiceType ?? 'سلسلة تمارين للمراجعة المنزلية').trim();

      if (!subject || !level || !title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة وعنوان الدرس أو المحور لتوليد التمارين.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const isPrimaryOrPrep = requestedGradeId === 'prep' || requestedGradeId.startsWith('p');
      const totalPoints = isPrimaryOrPrep ? 10 : 20;
      const isPrep = requestedGradeId === 'prep';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'student_practice');
      const subjectKind = classifyExamSubjectKind(subject);
      const requiresReadingPassage = !isPrep && (subjectKind === 'language' || subjectKind === 'humanities');

      const practiceSourceResolution = await resolveCurriculumSourceAutomatically({
        searchKind: 'exam',
        title,
        activityKind: 'general',
        subject,
        domain: practiceType,
        resolvedLevel,
      });
      const retrievedPracticeSource = practiceSourceResolution.retrievedText;
      const practiceSourceBlock = retrievedPracticeSource
        ? `
مرجع اختبار وتمارين حقيقي مستخرج من مواقع التعليم الجزائرية (${
            practiceSourceResolution.sourceOrigin === 'google_search'
              ? 'Google Search: dzexams / ency-education / eddirasa'
              : 'خادم البحث التعليمي'
          }):
"""
${retrievedPracticeSource}
"""
التعليمات الصارمة:
- انسخ واعتمد محتوى النص (السند) والتمارين والوضعية الإدماجية والتصحيح النموذجي كما ورد في هذا المرجع الحقيقي بالضبط دون تحريف أو تأليف.`
        : '';

      const practiceReadingRule = requiresReadingPassage
        ? `0. readingText و readingPassage (إجباري لهذه المادة): ابدأ بوضع السند/النص الكامل (من 10 إلى 15 سطراً مشكولاً بالشكل التام في العربية أو بلغة المادة + title + attribution) المناسب للدرس (${title})؛ واجعل التمرين الأول (أسئلة الفهم / البناء الفكري) يطرح أسئلة مباشرة حول هذا النص (عنوان مناسب، استخراج من النص، شرح مفردات من النص).`
        : `0. اترك readingText و readingPassage فارغين ("") للمواد العلمية.`;

      const prompt = `أنت أستاذ خبير في المنهاج الجزائري (الجيل الثاني). صمّم سلسلة (${practiceType}) للمراجعة المنزلية للتلميذ مع الحل النموذجي المفصل خطوة بخطوة:
- المستوى الدراسي: ${resolvedLevel}
- المادة: ${subject}
- الدرس / المحاور: ${title}
- العلامة الإجمالية: على ${totalPoints} نقاط (${totalPoints} نقطة بالضبط).
${practiceSourceBlock}

المطلوب:
${practiceReadingRule}
1. exercises: 3 تمارين متدرجة من السهل إلى التطبيقي المتقدم تغطي الدرس بدقة، بحيث يكون مجموع نقاطها + نقطة الوضعية الإدماجية يساوي (${totalPoints}). يُمنع منعاً باتاً كتابة أي إجابة أو تلميح داخل نصوص الأسئلة (questions) أو التعليمات؛ ضع الحلول حصراً في solutions.
2. situationIntegration: وضعية إدماجية شيقة من الحياة اليومية في الجزائر للتدرب في المنزل تتكون من: context (السياق) + support (السند) + task (التعليمة) + answerLines (6 إلى 8 أسطر للتحرير).
3. answerSpaces: لكل تمرين، حدد نوع فراغ الإجابة لكل سؤال (kind: "lines" مع lineCount، أو "box"، أو "table" مع tableHeaders و tableRows).
4. الرسوم والأشكال التوضيحية القابلة للطباعة (svgDiagram و svgCaption):
   - في التمارين والوضعيات التي يناسبها رسم توضيحي (رياضيات: أشكال هندسية بأطوال وزوايا وأحرف واضحة، منحنيات؛ فيزياء: دارات، قوى، أشعة؛ علوم طبيعية: رسومات ومخططات؛ اجتماعيات: خط زمني/أعمدة؛ ابتدائي/تحضيري: أشكال للعد والربط)، أنشئ كود <svg viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">...</svg> عالي التباين بالأبيض والأسود صالح للطباعة A4 (stroke="#000000" stroke-width="2" fill="#FFFFFF") بدون script أو foreignObject.
   - إذا كان التمرين أدبياً/لغوياً لا يحتاج رسماً، اترك svgDiagram و svgCaption فارغين "".
5. solutions: الحل المفصل خطوة بخطوة لكل تمرين (stepByStep واضحة ومشروحة بأسلوب يفهمه التلميذ وحده في المنزل).
6. situationSolution: الحل النموذجي الكامل للوضعية الإدماجية مع نصائح عملية للتلميذ (tips).${langGuidance.promptRule}`;

      const requiredPracticeFields = requiresReadingPassage
        ? ['readingText', 'readingPassage', 'exercises', 'situationIntegration', 'solutions', 'situationSolution']
        : ['exercises', 'situationIntegration', 'solutions', 'situationSolution'];

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction: langGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            readingText: { type: Type.STRING },
            readingPassage: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                attribution: { type: Type.STRING },
              },
              required: ['title', 'body'],
            },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  points: { type: Type.NUMBER },
                  instructions: { type: Type.STRING },
                  questions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  answerSpaces: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        questionIndex: { type: Type.INTEGER },
                        kind: { type: Type.STRING },
                        lineCount: { type: Type.INTEGER },
                        boxHeight: { type: Type.STRING },
                        tableHeaders: { type: Type.ARRAY, items: { type: Type.STRING } },
                        tableRows: { type: Type.INTEGER },
                      },
                      required: ['questionIndex', 'kind'],
                    },
                  },
                  svgDiagram: { type: Type.STRING },
                  svgCaption: { type: Type.STRING },
                },
                required: ['title', 'points', 'instructions', 'questions'],
              },
            },
            situationIntegration: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                points: { type: Type.NUMBER },
                context: { type: Type.STRING },
                support: { type: Type.STRING },
                task: { type: Type.STRING },
                answerLines: { type: Type.INTEGER },
                svgDiagram: { type: Type.STRING },
                svgCaption: { type: Type.STRING },
              },
              required: ['title', 'points', 'context', 'support', 'task'],
            },
            solutions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  exerciseTitle: { type: Type.STRING },
                  pointsLabel: { type: Type.STRING },
                  stepByStep: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['exerciseTitle', 'stepByStep'],
              },
            },
            situationSolution: {
              type: Type.OBJECT,
              properties: {
                modelAnswer: { type: Type.STRING },
                tips: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['modelAnswer', 'tips'],
            },
          },
          required: requiredPracticeFields,
        },
      });

      const parsed = parseGeminiJson<{
        readingText?: unknown;
        readingPassage?: { title?: unknown; body?: unknown; attribution?: unknown };
        exercises?: Array<{ questions?: unknown[]; [key: string]: unknown }>;
        situationIntegration?: {
          context?: unknown;
          support?: unknown;
          task?: unknown;
          [key: string]: unknown;
        };
        [key: string]: unknown;
      }>(response.text);
      const cleanTopPracticeText = sanitizeStudentPassageText(parsed.readingText);
      const cleanPracticeBody = sanitizeStudentPassageText(parsed.readingPassage?.body);
      const finalPracticeBody = cleanTopPracticeText || cleanPracticeBody;
      if (finalPracticeBody) {
        const cleanTitle = sanitizeStudentQuestionText(parsed.readingPassage?.title);
        const cleanAttr = sanitizeStudentQuestionText(parsed.readingPassage?.attribution);
        parsed.readingText = finalPracticeBody;
        parsed.readingPassage = {
          title: cleanTitle || 'السند (النص)',
          body: finalPracticeBody,
          attribution: cleanAttr,
        };
      } else {
        delete parsed.readingText;
        delete parsed.readingPassage;
      }
      if (parsed.situationIntegration && typeof parsed.situationIntegration === 'object') {
        parsed.situationIntegration = {
          ...parsed.situationIntegration,
          context: sanitizeStudentQuestionText(parsed.situationIntegration.context),
          support: sanitizeStudentQuestionText(parsed.situationIntegration.support),
          task: sanitizeStudentQuestionText(parsed.situationIntegration.task),
        };
      }
      if (Array.isArray(parsed.exercises)) {
        parsed.exercises = parsed.exercises.map((ex) => ({
          ...ex,
          questions: Array.isArray(ex.questions)
            ? ex.questions.map((q) => sanitizeStudentQuestionText(q)).filter(Boolean)
            : [],
        }));
      }

      if (lockedTrialDevice) {
        usedStudentTrialDevices.add(lockedTrialDevice);
        studentTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({
        data: {
          ...parsed,
          totalPoints,
          sourceUrls: practiceSourceResolution.sourceUrls,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        studentTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 3. Student Tutor: "Explain My Lesson or Exercise" (Supports Image Attachment!)
  app.post('/api/student/tutor', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'student');
      if (isFreeTrial) {
        studentTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim();
      const level = String(body.level ?? '').trim();
      const title = String(body.title ?? '').trim();
      const questionText = String(body.questionText ?? '').trim().slice(0, 6000);
      const imageBase64 = String(body.imageBase64 ?? '')
        .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        .trim();
      const rawMime = String(body.imageMimeType ?? '').trim();
      const safeMimeType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(rawMime)
        ? rawMime.toLowerCase()
        : 'image/jpeg';
      const hasAttachedImage = imageBase64.length > 50;

      if (!subject || !level || (!title && !questionText && !hasAttachedImage)) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى كتابة عنوان الدرس أو نص التمرين، أو إرفاق صورة التمرين.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langGuidance = buildLanguageGuidance(foreignLang, 'student_tutor');

      const prompt = `أنت معلم خاص صبور ومشجع في المنهاج الجزائري (الجيل الثاني).
طلب منك تلميذ (أو ولي أمره) شرح درس أو حل وشرح تمرين بصورة مبسطة خطوة بخطوة:
- المستوى الدراسي: ${resolvedLevel}
- المادة: ${subject}
- عنوان الدرس / الموضوع: ${title || 'مستنتج من الصورة أو النص'}
- سؤال أو نص التمرين من التلميذ: ${questionText || (hasAttachedImage ? 'موضح في الصورة المرفقة' : 'شرح شامل للدرس بأمثلة سهلة')}
${
  hasAttachedImage
    ? '\nتنبيه مهم: التلميذ أرفق صورة للتمرين أو صفحة الدرس! اقرأ نص التمرين/الصفحة من الصورة بدقة 100% واكتبه في extractedProblemText، ثم اشرح الحل خطوة بخطوة بوضوح تام ومطابقة تامة لمعطيات الصورة!'
    : ''
}

المطلوب:
1. extractedProblemText: نص التمرين المستخرج من الصورة (أو ملخص السؤال/فكرة الدرس المطلوب شرحه).
2. simpleIntro: تمهيد لطيف ومبسط يشرح الفكرة الأساسية قبل البدء في الحل أو الشرح.
3. stepByStepExplanation: 3 إلى 6 خطوات متسلسلة واضحة، لكل خطوة: stepTitle (عنوان الخطوة)، detail (الشرح التفصيلي بلغة سهلة جداً)، keyFormulaOrRule (القاعدة أو القانون المستعمل في هذه الخطوة).
4. finalAnswerSummary: الخلاصة النهائية أو النتيجة المكتوبة بشكل منظم كما يكتبها التلميذ في كراسه أو ورقة الإجابة.
5. commonMistakesToAvoid: 2 إلى 3 أخطاء شائعة يقع فيها التلاميذ في هذا الدرس/التمرين وكيفية تجنبها.
6. svgDiagram و svgCaption: إذا كان التمرين أو الشرح يتضمن شكلاً هندسياً أو دارة أو رسماً توضيحياً يساعد التلميذ على الفهم، أضف كود <svg viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">...</svg> نظيفاً عالي التباين بدون script/foreignObject؛ وإلا اتركهما فارغين "".
7. miniPractice: تمرين تطبيقي قصير واحد مشابه ليتدرب عليه التلميذ بنفسه مع تلميح (hint) والحل السريع (answer).${langGuidance.promptRule}`;

      const contents: GeminiContentInput = hasAttachedImage
        ? {
            parts: [
              { inlineData: { mimeType: safeMimeType, data: imageBase64 } },
              { text: prompt },
            ],
          }
        : prompt;

      const response = await generateStructuredContent({
        contents,
        systemInstruction: langGuidance.systemInstruction,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            extractedProblemText: { type: Type.STRING },
            simpleIntro: { type: Type.STRING },
            stepByStepExplanation: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepTitle: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  keyFormulaOrRule: { type: Type.STRING },
                },
                required: ['stepTitle', 'detail'],
              },
            },
            finalAnswerSummary: { type: Type.STRING },
            commonMistakesToAvoid: { type: Type.ARRAY, items: { type: Type.STRING } },
            svgDiagram: { type: Type.STRING },
            svgCaption: { type: Type.STRING },
            miniPractice: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                hint: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['question', 'hint', 'answer'],
            },
          },
          required: [
            'extractedProblemText',
            'simpleIntro',
            'stepByStepExplanation',
            'finalAnswerSummary',
            'commonMistakesToAvoid',
            'miniPractice',
          ],
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      if (lockedTrialDevice) {
        usedStudentTrialDevices.add(lockedTrialDevice);
        studentTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        studentTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 4. Student Smart Study Plan & Daily Motivation (Weekly, Monthly, or Term)
  app.post('/api/student/study-plan', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '');
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'student');
      if (isFreeTrial) {
        studentTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const period = String(body.period ?? 'weekly').trim();
      const level = String(body.level ?? '').trim();
      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level;
      const periodLabel =
        period === 'monthly'
          ? 'خطة مراجعة شهرية'
          : period === 'term'
          ? 'خطة استعداد لاختبارات الفصل'
          : 'جدول مراجعة أسبوعي';

      const prompt = `أنت موجه تربوي وخبير في تنظيم الوقت والمذاكرة الذكية لتلاميذ المدارس الجزائرية (مناهج الجيل الثاني).
صمّم خطة دراسة وجدول مراجعة ذكياً (${periodLabel}) لتلميذ يدرس في:
- المستوى الدراسي: ${resolvedLevel}
- نمط الخطة: ${periodLabel}

المطلوب إعداد جدول مذاكرة عملي ومريح لا يرهق التلميذ ويراعي خصوصية المنهاج الجزائري:
1. weeklyGoal: الهدف التعليمي والشخصي المحفز لهذه الفترة بأسلوب مشجع.
2. dailyMotivationQuote: عبارة أو حكمة تحفيزية راقية ترفع همة التلميذ وتشعره بالفخر والقدرة على التفوق.
3. focusHabitAdvice: من 3 إلى 4 عادات دراسية ذكية مثبتة علمياً (مثل: تقنية بومودورو، المذاكرة بالورقة والقلم، الاسترجاع النشط، أخذ قسط من الراحة).
4. schedule: جدول متوازن يوزع المواد الأساسية والثانوية على أيام الأسبوع (السبت، الأحد، الإثنين، الثلاثاء، الأربعاء، الخميس، الجمعة) في الفترات المسائية بعد الدوام وعطلة نهاية الأسبوع (6 إلى 7 جلسات). لكل جلسة:
   - dayName: اسم اليوم
   - timeSlot: التوقيت المقترح (مثال: 17:30 - 18:30)
   - subject: المادة المقررة
   - topicGoal: الهدف المحدد بدقة لتلك الجلسة
   - taskType: نوع النشاط ('مراجعة قاعدة' أو 'حل تمارين' أو 'حفظ واسترجاع' أو 'تلخيص')
   - durationMinutes: المدة المقترحة بالدقائق (30 إلى 60 دقيقة)
   - tip: نصيحة ذكية خاصة بهذه الحصة
5. examPrepTips: 3 إلى 4 نصائح ذهبية للاستعداد النفسي والمنهجي للاختبارات والفروض.

اكتب المحتوى بلغة عربية تربوية راقية ومشجعة جداً وواضحة تناسب سن التلميذ في (${resolvedLevel}).`;

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction:
          'أنت مستشار توجيه وتخطيط دراسي للتلاميذ في المنهاج الجزائري. صغ خطة مراجعة ذكية وعملية مشجعة وأخرج النتيجة بصيغة JSON وفق المخطط المطلوب فقط.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            weeklyGoal: { type: Type.STRING },
            dailyMotivationQuote: { type: Type.STRING },
            focusHabitAdvice: { type: Type.ARRAY, items: { type: Type.STRING } },
            schedule: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayName: { type: Type.STRING },
                  timeSlot: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  topicGoal: { type: Type.STRING },
                  taskType: { type: Type.STRING },
                  durationMinutes: { type: Type.NUMBER },
                  tip: { type: Type.STRING },
                },
                required: [
                  'dayName',
                  'timeSlot',
                  'subject',
                  'topicGoal',
                  'taskType',
                  'durationMinutes',
                  'tip',
                ],
              },
            },
            examPrepTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'weeklyGoal',
            'dailyMotivationQuote',
            'focusHabitAdvice',
            'schedule',
            'examPrepTips',
          ],
        },
      });

      const parsed = parseGeminiJson<Record<string, unknown>>(response.text);
      if (lockedTrialDevice) {
        usedStudentTrialDevices.add(lockedTrialDevice);
        studentTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: { ...parsed, periodLabel } });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        studentTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 5. Student Educational Quest Challenge (5 MCQ + True/False questions from official_texts)
  app.post('/api/student/quest-challenge', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 20);
      const subject = String(body.subject ?? '').trim().slice(0, 100);
      const title = String(body.title ?? '').trim().slice(0, 200);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!title || !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي';
      const prompt = `أنت مصمم ألعاب تعليمية تربوية ممتعة لتلاميذ المرحلة الابتدائية في الجزائر (${resolvedLevel}).
بناءً على نص الدرس الرسمي التالي:
- المادة: ${subject}
- عنوان الدرس: ${title}
- محتوى الدرس:
"""
${content}
"""

صمّم بالضبط 5 أسئلة تحدي ممتعة ومشوّقة ومناسبة لسن التلميذ باللغة العربية السهلة (أو لغة المادة عند اللزوم مثل الفرنسية/الإنجليزية مع تعليمة عربية مبسطة)، موزعة كالتالي:
- 3 أسئلة اختيار من متعدد (type: "mcq") لكل سؤال 4 خيارات واضحة ومختلفة (واحد فقط صحيح).
- سؤالان صح أم خطأ (type: "true_false") خياراتهما حصراً: ["صحيح", "خطأ"] و correctAnswer يكون "صحيح" أو "خطأ".

قواعد مهمة:
1. يجب أن تكون جميع الأسئلة مرتبطة بمحتوى الدرس المعطى أعلاه بدقة تامة.
2. اجعل الأسلوب محفزاً وواضحاً للتلميذ.
3. أرفق شرحاً تربوياً مختصراً (explanation) في سطر واحد لكل سؤال يفسّر الإجابة الصحيحة.
4. تأكد أن correctAnswer يطابق حرفياً أحد عناصر options.`;

      const response = await generateStructuredContent({
        contents: prompt,
        systemInstruction:
          'أنت صانع ألعاب تعليمية ممتعة للتلاميذ في الجزائر. أنشئ 5 أسئلة تفاعلية دقيقة ومشوقة وأخرجها بصيغة JSON وفق المخطط المطلوب فقط.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  type: { type: Type.STRING },
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctAnswer: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['id', 'type', 'question', 'options', 'correctAnswer', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      });

      const parsed = parseGeminiJson<{
        questions?: Array<{
          id?: string;
          type?: string;
          question?: string;
          options?: string[];
          correctAnswer?: string;
          explanation?: string;
        }>;
      }>(response.text);

      const rawList = Array.isArray(parsed?.questions) ? parsed.questions.slice(0, 5) : [];
      const normalized = rawList
        .map((q, idx) => {
          const isTrueFalse =
            q.type === 'true_false' ||
            (Array.isArray(q.options) &&
              q.options.length === 2 &&
              q.options.includes('صحيح') &&
              q.options.includes('خطأ'));
          const options = isTrueFalse
            ? ['صحيح', 'خطأ']
            : Array.isArray(q.options)
              ? q.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
              : [];
          let correct = String(q.correctAnswer ?? '').trim();
          if (isTrueFalse) {
            correct = /خطأ|false|no/i.test(correct) ? 'خطأ' : 'صحيح';
          } else if (options.length > 0 && !options.includes(correct)) {
            options[0] = correct || options[0];
            correct = options[0];
          }
          return {
            id: String(q.id || `quest_q_${idx + 1}`).trim(),
            type: (isTrueFalse ? 'true_false' : 'mcq') as 'mcq' | 'true_false',
            question: String(q.question || '').trim(),
            options,
            correctAnswer: correct,
            explanation: String(q.explanation || `الإجابة الصحيحة هي: ${correct}`).trim(),
          };
        })
        .filter((q) => q.question && q.options.length >= 2 && q.correctAnswer);

      return res.json({ data: { questions: normalized } });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  async function generateStructuredInteraction<T>(params: {
    input: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
  }): Promise<T> {
    const ai = getGeminiClient();
    const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
    let lastErr: unknown;

    for (const model of modelsToTry) {
      try {
        const interaction = await withTimeout(
          ai.interactions.create({
            model,
            input: params.input,
            system_instruction: params.systemInstruction,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema,
            },
          }),
          28000,
          `GEMINI_TIMEOUT (${model})`
        );
        const text = interaction.output_text?.trim();
        if (!text) {
          throw new Error(`EMPTY_GEMINI_RESPONSE (${model})`);
        }
        return parseGeminiJson<T>(text);
      } catch (err) {
        lastErr = err;
        if (isAuthOrKeyError(err)) throw err;
        console.warn(
          `Interactions API failed for model=${model}:`,
          extractCleanErrorMessage(err)
        );
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('GEMINI_GENERATION_FAILED');
  }

  // 6. Student Quick-Review Flashcards from official_texts
  app.post('/api/student/flashcards', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 30);
      const subject = String(body.subject ?? '').trim().slice(0, 100);
      const title = String(body.title ?? '').trim().slice(0, 200);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!title || !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langNote =
        foreignLang === 'fr'
          ? 'صغ وجه البطاقة الأمامي بسؤال بسيط بالفرنسية (أو مع توضيح عربي مختصر) والخلفي بالإجابة الصحيحة الواضحة.'
          : foreignLang === 'en'
          ? 'صغ وجه البطاقة الأمامي بسؤال بسيط بالإنجليزية (أو مع توضيح عربي مختصر) والخلفي بالإجابة الصحيحة الواضحة.'
          : 'اكتب البطاقات بلغة عربية فصيحة واضحة ومناسبة لمستوى التلميذ.';

      const prompt = `أنت أستاذ مبدع في تحويل الدروس إلى بطاقات مراجعة سريعة (Flashcards) تساعد تلاميذ (${resolvedLevel}) على الحفظ والاستيعاب قبل الامتحان.
معلومات الدرس:
- المادة: ${subject}
- العنوان: ${title}
- المحتوى:
"""
${content}
"""

أنشئ 6 بطاقات مراجعة سريعة مركزة (front: سؤال قصير ومباشر أو مصطلح على الوجه الأمامي، back: إجابة دقيقة ومختصرة وسهلة الحفظ على الوجه الخلفي، tip: تلميح ذكي قصير للحفظ).
${langNote}`;

      const parsed = await generateStructuredInteraction<{
        cards?: Array<{ id?: string; front?: string; back?: string; tip?: string }>;
      }>({
        input: prompt,
        systemInstruction:
          'أنت خبير تعليمي تصمم بطاقات مراجعة سريعة للتلاميذ في الجزائر. أرجع JSON فقط مطابقاً للمخطط.',
        schema: {
          type: 'object',
          properties: {
            cards: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  front: { type: 'string' },
                  back: { type: 'string' },
                  tip: { type: 'string' },
                },
                required: ['id', 'front', 'back'],
              },
            },
          },
          required: ['cards'],
        },
      });

      const cards = (Array.isArray(parsed?.cards) ? parsed.cards : [])
        .slice(0, 8)
        .map((c, idx) => ({
          id: String(c.id || `fc_${idx + 1}`).trim(),
          front: sanitizeStudentQuestionText(c.front || ''),
          back: sanitizeStudentQuestionText(c.back || ''),
          tip: c.tip ? sanitizeStudentQuestionText(c.tip) : undefined,
        }))
        .filter((c) => c.front && c.back);

      return res.json({ data: { cards } });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  // 7. Teacher Official Remedial Pedagogy Plan (خطة المعالجة البيداغوجية)
  app.post('/api/pedagogy/remedial-plan', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const level = String(body.level ?? '').trim().slice(0, 80);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!subject || !title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة وعنوان الدرس لإعداد خطة المعالجة البيداغوجية.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي';
      const prompt = `أنت مفتش ومكوّن بيداغوجي جزائري متخصص في إعداد بطاقات المعالجة البيداغوجية للتلاميذ المتعثرين (مناهج الجيل الثاني).
صمّم بطاقة معالجة بيداغوجية رسمية وعملية جاهزة للتطبيق والطباعة حول الدرس التالي:
- المستوى: ${resolvedLevel}
- المادة: ${subject}
- عنوان الدرس: ${title}
${content ? `- محتوى الدرس المرجعي:\n"""\n${content}\n"""` : ''}

المطلوب وفق المخطط الرسمي:
1. targetCompetency: الكفاءة المستهدفة من حصة المعالجة.
2. difficultyDiagnosis: مصفوفة من 3 إلى 4 أسباب دقيقة للتعثر (cause) مع مؤشر الملاحظة في القسم (indicator).
3. studentGroups: تقسيم المتعثرين إلى 2 إلى 3 أفواج (groupName، profile: وصف الفوج، focusGoal: الهدف العلاجي المباشر).
4. remedialActivities: من 3 إلى 4 أنشطة علاجية مبسطة ومتدرجة (من السهل إلى المتوسط)، لكل نشاط: stepNumber، activityTitle، simplifiedExplanation (شرح مبسط جداً بالأمثلة)، gradedExercise (تمرين تطبيقي علاجي متدرج)، teacherSupport (دور الأستاذ ومرافقته)، successIndicator (مؤشر تملك المعالجة).
5. homeAdvice: توجيه عملي مختصر لولي الأمر لمرافقة التلميذ في المنزل.`;

      const parsed = await generateStructuredInteraction<Record<string, unknown>>({
        input: prompt,
        systemInstruction:
          'أنت مفتش بيداغوجي جزائري تصيغ بطاقة معالجة بيداغوجية رسمية دقيقة للتلاميذ المتعثرين. التزم بلغة تربوية جزائرية أصيلة وأخرج JSON فقط.',
        schema: {
          type: 'object',
          properties: {
            targetCompetency: { type: 'string' },
            difficultyDiagnosis: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  cause: { type: 'string' },
                  indicator: { type: 'string' },
                },
                required: ['cause', 'indicator'],
              },
            },
            studentGroups: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  groupName: { type: 'string' },
                  profile: { type: 'string' },
                  focusGoal: { type: 'string' },
                },
                required: ['groupName', 'profile', 'focusGoal'],
              },
            },
            remedialActivities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stepNumber: { type: 'integer' },
                  activityTitle: { type: 'string' },
                  simplifiedExplanation: { type: 'string' },
                  gradedExercise: { type: 'string' },
                  teacherSupport: { type: 'string' },
                  successIndicator: { type: 'string' },
                },
                required: [
                  'stepNumber',
                  'activityTitle',
                  'simplifiedExplanation',
                  'gradedExercise',
                  'teacherSupport',
                  'successIndicator',
                ],
              },
            },
            homeAdvice: { type: 'string' },
          },
          required: [
            'targetCompetency',
            'difficultyDiagnosis',
            'studentGroups',
            'remedialActivities',
            'homeAdvice',
          ],
        },
      });

      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 8. Teacher Classroom A4 Wall Poster Generator (تصميم معلقة جدارية A4)
  app.post('/api/pedagogy/wall-poster', async (req, res) => {
    let lockedTrialDevice: string | null = null;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      const { actorId, isFreeTrial } = await assertUserEntitlement(req, requestedGradeId, 'teacher');
      if (isFreeTrial) {
        teacherTrialLocks.add(actorId);
        lockedTrialDevice = actorId;
      }

      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const level = String(body.level ?? '').trim().slice(0, 80);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!subject || !title) {
        return res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'يرجى تحديد المادة وعنوان الدرس لتصميم المعلقة الجدارية.',
        });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي';
      const prompt = `أنت مصمم تربوي تصمم معلقة جدارية تعليمية بصيغة A4 لتُعلق على جدار القسم المدرسي الجزائري بحيث يقرأها التلاميذ بوضوح من بعيد.
بيانات الدرس:
- المستوى: ${resolvedLevel}
- المادة: ${subject}
- عنوان الدرس: ${title}
${content ? `- المحتوى المرجعي:\n"""\n${content}\n"""` : ''}

صمّم معلقة جدارية بصرية قوية ومختصرة جداً:
1. posterTitle: عنوان كبير جذاب وواضح جداً للمعلقة.
2. subtitle: عبارة تعريفية قصيرة جداً في سطر واحد.
3. visualBlocks: 3 إلى 4 بطاقات بصرية مركزة (تجنب الفقرات الطويلة!):
   - icon: إيموجي معبر (مثل: ✏️، 💡، 📐، ⭐، 📖)
   - heading: عنوان البطاقة القصير (كلمتان إلى 4 كلمات)
   - largeText: القاعدة أو الفكرة الأساسية بصياغة موجزة جداً ومباشرة لتُطبع بخط عريض كبير
   - example: مثال تطبيقي واحد واضح جداً ومشكول إن أمكن
4. goldenRule: القاعدة الذهبية للدرس في جملة واحدة يحفظها جميع التلاميذ.
5. svgDiagram: ارسم رمزاً أو مخططاً تعليمياً ملوّناً بسيطاً وجميلاً داخل <svg viewBox="0 0 420 200" xmlns="http://www.w3.org/2000/svg">...</svg> يساعد على الفهم البصري للدرس بألوان تعليمية زاهية (#2563EB, #16A34A, #EA580C, #FEF3C7) بدون أي script أو foreignObject.
6. svgCaption: عنوان قصير أسفل الرسم التوضيحي.`;

      const parsed = await generateStructuredInteraction<Record<string, unknown>>({
        input: prompt,
        systemInstruction:
          'أنت مصمم معلقات جدارية تربوية للطباعة A4 في الأقسام الجزائرية. اكتب جملاً قصيرة جداً مركزة ومناسبة للخط العريض، وأخرج JSON فقط.',
        schema: {
          type: 'object',
          properties: {
            posterTitle: { type: 'string' },
            subtitle: { type: 'string' },
            visualBlocks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  icon: { type: 'string' },
                  heading: { type: 'string' },
                  largeText: { type: 'string' },
                  example: { type: 'string' },
                },
                required: ['icon', 'heading', 'largeText', 'example'],
              },
            },
            goldenRule: { type: 'string' },
            svgDiagram: { type: 'string' },
            svgCaption: { type: 'string' },
          },
          required: ['posterTitle', 'subtitle', 'visualBlocks', 'goldenRule'],
        },
      });

      if (lockedTrialDevice) {
        usedTeacherTrialDevices.add(lockedTrialDevice);
        teacherTrialLocks.delete(lockedTrialDevice);
      }
      return res.json({ data: parsed });
    } catch (error) {
      return handleApiError(res, error);
    } finally {
      if (lockedTrialDevice) {
        teacherTrialLocks.delete(lockedTrialDevice);
      }
    }
  });

  // 9. Interactive SVG Diagram + Clickable Hotspots for Opened Lesson (official_texts)
  app.post('/api/student/lesson-interactive', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 30);
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!title || !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي والمتوسط';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const langRule =
        foreignLang === 'fr'
          ? 'اكتب التسميات والنصوص داخل الرسم والمناطق التفاعلية بالفرنسية المبسطة مع شرح عربي موجز للتلميذ، واجعل teacherVoiceScript بالفرنسية الواضحة مع فواصل ونقاط منظمة وبدون إيموجي أو رموز.'
          : foreignLang === 'en'
          ? 'اكتب التسميات والنصوص داخل الرسم والمناطق التفاعلية بالإنجليزية المبسطة مع شرح عربي موجز للتلميذ، واجعل teacherVoiceScript بالإنجليزية الواضحة مع فواصل ونقاط منظمة وبدون إيموجي أو رموز.'
          : 'اكتب جميع التسميات والنصوص والمناطق التفاعلية بلغة عربية فصيحة سلسة، واكتب teacherVoiceScript بلغة عربية سليمة ومبسطة مع التشكيل الكامل (الحركات الإعرابية) والفواصل والنقاط بكثرة لتنظيم وقفات الصوت، وبدون أي إيموجي أو رموز (* أو #).';

      const prompt = `أنت معلم خبير ومصمم رسوم توضيحية فنية تفاعلية (Real Interactive SVG Illustrations) لمناهج الجيل الثاني الجزائرية (${resolvedLevel}).
معلومات الدرس من جدول official_texts:
- المستوى: ${level || resolvedLevel}
- المادة: ${subject}
- عنوان الدرس: ${title}
- محتوى الدرس:
"""
${content}
"""

المطلوب تصميم لوحة توضيحية تفاعلية حقيقية وملوّنة لهذا الدرس:
1. interactionMode: اختر الأنسب بدقة:
   - "electric_circuit" إذا كان الدرس في الفيزياء/العلوم يدور حول دارة كهربائية أو مصباح أو قاطعة أو تيار.
   - "anatomy_hotspots" إذا كان الدرس في العلوم الطبيعية (نبات بجذور وساق وأوراق وزهرة، جهاز تنفسي/هضمي/قلبي، كائنات حية).
   - "math_fraction_geometry" إذا كان الدرس رياضيات (ساعة بعقارب، بيتزا كسور دائرية، مثلثات وأشكال هندسية ثلاثية الأبعاد، مسطرة).
   - "geography_map" إذا كان جغرافيا أو تاريخ (خريطة طبيعية، جبال، بحر، صحراء وواحة، بوصلة، معلم تاريخي).
   - "grammar_structure" إذا كان لغة عربية/فرنسية/إنجليزية (مشهد قصصي: كتاب مفتوح، قلم حبر، مصباح معرفة، شخصية كرتونية لطيفة).
   - "general_hotspots" لأي درس آخر بمشهد توضيحي حقيقي معبّر.
2. caption: عنوان توضيحي جذاب في سطر واحد.
3. svgDiagram: ارسم مشهداً فنياً حقيقياً ومبهجاً بالأشكال الهندسية والمنحنيات داخل <svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">...</svg> بألوان زاهية متناسقة.
   - قاعدة صارمة جداً: يُمنع منعاً باتاً رسم مخططات انسيابية (Flowcharts) أو مربعات مرقمة موصولة بأسهم! ارسم أشياءً حقيقية (نبتة، ساعة، بيتزا كسور، بطارية ومصباح، جبال وبوصلة، كتاب وقلم...).
   - قسّم العناصر الأربعة الرئيسية المرسومة داخل مجموعات: <g data-hotspot="h1">...</g> و <g data-hotspot="h2">...</g> و <g data-hotspot="h3">...</g> و <g data-hotspot="h4">...</g> لكي تضيء عند لمسها.
   - تجنّب وضع جمل طويلة أو بطاقات نصية متزاحمة داخل الـ SVG (لأن الشرح سيظهر في أزرار وبطاقة أسفل الرسم لمنع تداخل النصوص على الهاتف).
   - يُمنع تماماً أي <script> أو on* attributes أو foreignObject أو style attributes.
4. hotspots: مصفوفة من 4 عناصر تفاعلية تطابق المجموعات data-hotspot داخل الرسم:
   - id: "h1", "h2", "h3", "h4"
   - label: اسم العنصر القصير (كلمتان إلى 4 كلمات)
   - xPercent: نسبة الموقع الأفقي من 12 إلى 88
   - yPercent: نسبة الموقع العمودي من 14 إلى 86
   - summary: شرح علمي مبسط ومرح ومشوق (جملة إلى جملتين).
   - exampleOrTip: مثال لطيف أو نصيحة سريعة للحفظ.
5. teacherVoiceScript: شرح صوتي تفاعلي مبسط وودود يلخص الدرس وكيفية استكشاف الرسم التفاعلي (4 إلى 6 جمل قصيرة منسجمة)، مضبوط بالشكل الكامل (التشكيل الكامل بالحركات الإعرابية)، مع استخدام الفواصل (،) والنقاط (.) بكثرة لوقفات تنفس طبيعية، وخالياً تماماً من الإيموجي والرموز.
${langRule}`;

      const parsed = await generateStructuredInteraction<{
        interactionMode?: string;
        caption?: string;
        svgDiagram?: string;
        hotspots?: Array<{
          id?: string;
          label?: string;
          xPercent?: number;
          yPercent?: number;
          summary?: string;
          exampleOrTip?: string;
        }>;
        teacherVoiceScript?: string;
      }>({
        input: prompt,
        systemInstruction:
          'أنت مصمم تعليمي تصنع رسوم SVG تعليمية دقيقة وتفاعلية للتلاميذ في الجزائر. أرجع JSON فقط مطابقاً للمخطط وبدون أي وسوم script.',
        schema: {
          type: 'object',
          properties: {
            interactionMode: { type: 'string' },
            caption: { type: 'string' },
            svgDiagram: { type: 'string' },
            hotspots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  xPercent: { type: 'number' },
                  yPercent: { type: 'number' },
                  summary: { type: 'string' },
                  exampleOrTip: { type: 'string' },
                },
                required: ['id', 'label', 'xPercent', 'yPercent', 'summary'],
              },
            },
            teacherVoiceScript: { type: 'string' },
          },
          required: ['interactionMode', 'caption', 'svgDiagram', 'hotspots', 'teacherVoiceScript'],
        },
      });

      const validModes = new Set([
        'anatomy_hotspots',
        'electric_circuit',
        'math_fraction_geometry',
        'geography_map',
        'grammar_structure',
        'general_hotspots',
      ]);
      const mode = validModes.has(String(parsed?.interactionMode || ''))
        ? String(parsed.interactionMode)
        : 'general_hotspots';

      const hotspots = (Array.isArray(parsed?.hotspots) ? parsed.hotspots : [])
        .slice(0, 6)
        .map((h, idx) => ({
          id: String(h.id || `h${idx + 1}`).trim(),
          label: String(idx + 1),
          shortTitle: sanitizeStudentQuestionText(h.label || `نقطة ${idx + 1}`),
          xPercent: Math.min(90, Math.max(10, Number(h.xPercent) || 20 + idx * 18)),
          yPercent: Math.min(88, Math.max(12, Number(h.yPercent) || (idx % 2 === 0 ? 35 : 65))),
          explanation: sanitizeStudentQuestionText(h.summary || ''),
          example: h.exampleOrTip ? sanitizeStudentQuestionText(h.exampleOrTip) : undefined,
        }))
        .filter((h) => h.shortTitle && h.explanation);

      return res.json({
        data: {
          lessonId: String(body.lessonId || title),
          title,
          interactionMode: mode,
          caption: sanitizeStudentQuestionText(parsed?.caption || `رسم تفاعلي لدرس: ${title}`),
          svgDiagram: String(parsed?.svgDiagram || ''),
          hotspots,
          teacherVoiceScript: sanitizeVoiceScriptForSpeech(parsed?.teacherVoiceScript || ''),
          circuitInfo:
            mode === 'electric_circuit'
              ? {
                  switchLabel: 'القاطعة',
                  closedStateText: 'الدارة مغلقة — التيار الكهربائي يمر والمصباح متوهج!',
                  openStateText: 'الدارة مفتوحة — اضغط على القاطعة لغلق الدارة وإشعال المصباح.',
                  bulbXPercent: 82,
                  bulbYPercent: 52,
                  switchXPercent: 50,
                  switchYPercent: 22,
                }
              : undefined,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  // 10. Smart Voice Teacher Explanation Script (Web Speech API Reader)
  app.post('/api/student/voice-explain', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 30);
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);

      if (!title || !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي والمتوسط';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const speechLanguage = foreignLang === 'fr' ? 'fr-FR' : foreignLang === 'en' ? 'en-US' : 'ar-SA';
      const languageGuidanceText =
        foreignLang === 'fr'
          ? 'اكتب voiceScript بالفرنسية المبسطة المناسبة للنطق الصوتي الواضح، مع استخدام الفواصل والنقاط بكثرة لتنظيم وقفات الصوت، وتجنب أي إيموجي أو رموز (* أو #) داخل النص.'
          : foreignLang === 'en'
          ? 'اكتب voiceScript بالإنجليزية المبسطة المناسبة للنطق الصوتي الواضح، مع استخدام الفواصل والنقاط بكثرة لتنظيم وقفات الصوت، وتجنب أي إيموجي أو رموز (* أو #) داخل النص.'
          : 'اكتب voiceScript باللغة العربية السليمة والمبسطة مع التشكيل الكامل (وضع الحركات الإعرابية الصحيحة: الفتحة والضمة والكسرة والسكون والشدة والتنوين على جميع الكلمات)، واستخدم الفواصل (،) والنقاط (.) بكثرة لتنظيم وقفات الصوت الطبيعية، وتجنب تماماً الإيموجي أو الرموز مثل (* أو # أو الأقواس) داخل فقرة الشرح لأنها تُربك محرك النطق.';

      const prompt = `أنت المعلم الصوتي الذكي في منصة "رفيق الأستاذ الذكي". اشرح هذا الدرس للتلميذ (${resolvedLevel}) بأسلوب صوتي دافئ ومبسط وفصيح وغير آلي:
- المادة: ${subject}
- عنوان الدرس: ${title}
- المحتوى:
"""
${content}
"""

المطلوب:
1. voiceScript: نص الشرح الصوتي الكامل من 5 إلى 7 جمل قصيرة واضحة، يبدأ بترحيب لطيف بالتلميذ، ثم يشرح الفكرة الأساسية بمثال بسيط قريب من واقع التلميذ، وينتهي بخلاصة سريعة تشجعه على التحدي. التزم بالتشكيل الكامل (الحركات الإعرابية) إذا كان النص بالعربية، وأكثر من الفواصل (،) والنقاط (.) لتنظيم وقفات القراءة الصوتية، وامنع تماماً استخدام أي إيموجي أو رموز Markdown (* أو # أو _).
2. keyTakeaway: خلاصة ذهبية قصيرة في جملة واحدة واضحة ومشكّلة.
${languageGuidanceText}`;

      const parsed = await generateStructuredInteraction<{
        voiceScript?: string;
        keyTakeaway?: string;
      }>({
        input: prompt,
        systemInstruction:
          'أنت معلم جزائري خبير تقدم شرحاً صوتياً فصيحاً ومبسطاً ومشكّلاً بالكامل بالحركات الإعرابية لتلاميذ الابتدائي والمتوسط، مع فواصل ونقاط منظمة لوقفات الصوت، وبدون أي رموز أو إيموجي. أرجع JSON فقط مطابقاً للمخطط.',
        schema: {
          type: 'object',
          properties: {
            voiceScript: { type: 'string' },
            keyTakeaway: { type: 'string' },
          },
          required: ['voiceScript', 'keyTakeaway'],
        },
      });

      return res.json({
        data: {
          lessonId: String(body.lessonId || title),
          title,
          language: speechLanguage,
          voiceScript: sanitizeVoiceScriptForSpeech(parsed?.voiceScript || content),
          keyTakeaway: sanitizeVoiceScriptForSpeech(parsed?.keyTakeaway || title),
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  // 11. Student Step-by-Step Worked Example Generator ("مثال إضافي للتدريب 🔄")
  app.post('/api/student/worked-example', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 30);
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);
      const count = Number(body.exampleIndex) || 1;
      const previousQuestions = Array.isArray(body.previousQuestions)
        ? body.previousQuestions
            .map((q) => String(q || '').trim())
            .filter(Boolean)
            .slice(-6)
        : [];

      if (!title && !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي والمتوسط';
      const foreignLang = detectForeignSubjectLanguage(subject);
      const isSci =
        subject.includes('رياضيات') ||
        subject.includes('علوم') ||
        subject.includes('فيزياء') ||
        subject.includes('طبيعة') ||
        subject.includes('علمي') ||
        subject.includes('تكنولوج');

      const langDirective =
        foreignLang === 'fr'
          ? 'صُغ نص المثال التطبيقي (question والخطوات والحل النهائي) باللغة الفرنسية المبسطة المناسبة لمستوى التلميذ مع شرح مختصر جداً بالعربية عند الحاجة لتوضيح طريقة التفكير.'
          : foreignLang === 'en'
            ? 'صُغ نص المثال التطبيقي (question والخطوات والحل النهائي) باللغة الإنجليزية المبسطة المناسبة لمستوى التلميذ مع شرح مختصر جداً بالعربية عند الحاجة لتوضيح طريقة التفكير.'
            : 'التزم باللغة العربية السليمة والواضحة والمشكولة تشكيلاً مفهوماً على الكلمات المفتاحية داخل السؤال وطريقة التفكير والحل النهائي.';

      const avoidBlock =
        previousQuestions.length > 0
          ? `\n- أمثلة تم عرضها مسبقاً (ممنوع تكرارها أو إعادة صياغة نفس الفكرة، ابتكر مثالاً جديداً ومختلفاً من صميم الدرس):\n${previousQuestions.map((q, idx) => `  ${idx + 1}. ${q}`).join('\n')}`
          : '';

      const prompt = `أنت معلم جزائري متميز لمناهج الجيل الثاني (${resolvedLevel}).
المطلوب تصميم مثال تطبيقي حقيقي ومحلول خطوة بخطوة نابع 100% من صميم هذا الدرس الرسمي (من جدول official_texts):
- المادة: ${subject}
- عنوان الدرس (title): ${title}
- محتوى الدرس الرسمي (content):
"""
${content || title}
"""${avoidBlock}

شروط إلزامية صارمة:
1. ممنوع منعاً باتاً كتابة نصوص عامة أو مكررة أو قوالب جاهزة مثل: "ضبط الكلمة بالشكل التام"، أو "حسب المعطيات المقدمة"، أو "نطبق القاعدة خطوة بخطوة"، أو "النتيجة صحيحة ومحققة" دون ذكر القيم أو الكلمات الفعلية!
2. يجب أن يحتوي (question) على وضعية أو جملة أو مسألة أو سؤال محدد جداً مأخوذ من صلب موضوع «${title}» والمفاهيم/الأرقام/الوقائع المذكورة في (content) أعلاه.
3. يجب أن تشرح (thoughtProcess) خطوات التفكير والبرهان باستخدام المعطيات والكلمات أو الأعداد الحقيقية الموجودة في السؤال خطوة بخطوة.
4. يجب أن يعطي (finalAnswer) الإجابة النهائية المحددة والدقيقة والمباشرة للسؤال المطروح بعبارات واضحة ومقنعة.
5. title: عنوان معبر ومحدد للمثال (مثال تطبيقي رقم ${count + 1}: ... يعكس موضوع الدرس).
6. badge: شارة قصيرة مناسبة لنوع المثال (مثل: "تطبيق من صميم الدرس ⭐").
${
  isSci
    ? '7. svgIllustration: كود SVG نظيف وبسيط يوضح معطيات هذا المثال بالذات بأرقام أو أشكال واضحة داخل <svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">...</svg> بألوان متناسقة، وبدون أي script.'
    : ''
}

${langDirective}`;

      const parsed = await generateStructuredInteraction<{
        title?: string;
        badge?: string;
        question?: string;
        thoughtProcess?: string;
        finalAnswer?: string;
        svgIllustration?: string;
      }>({
        input: prompt,
        systemInstruction:
          'أنت معلم خبير تصيغ أمثلة تطبيقية حقيقية ومحددة 100% من موضوع الدرس ومحتواه، ومحلولة بدقة خطوة بخطوة. تمنع القوالب العامة والمكررة منعاً باتاً. أرجع JSON فقط مطابقاً للمخطط.',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            badge: { type: 'string' },
            question: { type: 'string' },
            thoughtProcess: { type: 'string' },
            finalAnswer: { type: 'string' },
            svgIllustration: { type: 'string' },
          },
          required: ['title', 'question', 'thoughtProcess', 'finalAnswer'],
        },
      });

      const cleanQuestion = sanitizeStudentQuestionText(parsed?.question || '');
      const cleanThought = sanitizeStudentQuestionText(parsed?.thoughtProcess || '');
      const cleanFinal = sanitizeStudentQuestionText(parsed?.finalAnswer || '');

      if (!cleanQuestion || !cleanThought || !cleanFinal) {
        return res.status(500).json({
          error: 'GENERATION_FAILED',
          message: 'تعذر توليد مثال تطبيقي مرتبط بالدرس، يرجى المحاولة مرة أخرى.',
        });
      }

      return res.json({
        data: {
          id: `${body.lessonId || title}_ai_${Date.now()}`,
          title: sanitizeStudentQuestionText(parsed?.title || `مثال تطبيقي (${count + 1}): ${title}`),
          badge: sanitizeStudentQuestionText(parsed?.badge || 'من صميم الدرس ⭐'),
          question: cleanQuestion,
          thoughtProcess: cleanThought,
          finalAnswer: cleanFinal,
          svgIllustration: parsed?.svgIllustration ? String(parsed.svgIllustration).trim() : undefined,
          isAiGenerated: true,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  // 11b. Student Expanded Deep & Ultra-Simple Lesson Explanation Generator
  app.post('/api/student/simple-explanation', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      await assertUserEntitlement(req, requestedGradeId, 'student');

      const level = String(body.level ?? '').trim().slice(0, 30);
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const title = String(body.title ?? '').trim().slice(0, 220);
      const content = String(body.content ?? '').trim().slice(0, 4500);
      const variationSeed = Number(body.variationSeed) || 0;

      if (!title && !content) {
        return res.status(400).json({ error: 'MISSING_FIELDS', message: 'بيانات الدرس غير مكتملة.' });
      }

      const resolvedLevel = GRADE_LABELS[requestedGradeId] || level || 'الطور الابتدائي والمتوسط';
      const foreignLang = detectForeignSubjectLanguage(subject);

      const languageGuidance =
        foreignLang === 'fr'
          ? 'اشرح المفهوم والتمهيد والقاعدة باللغة العربية المبسطة والمشكولة، وأدرج الكلمات أو الجمل الفرنسية الأساسية من الدرس مع ترجمتها ونطقها المبسط، وفي الأمثلة الثلاثة والتمرين اعرض الأسئلة بالفرنسية المبسطة مع خطوات الشرح بالعربية السهلة بالتفصيل الممل حتى يفهم التلميذ الضعيف من أول قراءة.'
          : foreignLang === 'en'
            ? 'اشرح المفهوم والتمهيد والقاعدة باللغة العربية المبسطة والمشكولة، وأدرج الكلمات أو الجمل الإنجليزية الأساسية من الدرس مع معناها المبسط، وفي الأمثلة الثلاثة والتمرين اعرض الأسئلة بالإنجليزية المبسطة مع خطوات الشرح بالعربية السهلة بالتفصيل الممل حتى يفهم التلميذ الضعيف من أول قراءة.'
            : 'التزم باللغة العربية الهادئة والبسيطة جداً مع التشكيل الواضح (الحركات) على الكلمات المهمة لتسهيل القراءة والفهم على التلميذ الضعيف بالتفصيل الممل من أول مرة.';

      const variationInstruction =
        variationSeed > 0
          ? `\n- ملاحظة توسع وتنويع (${variationSeed}): قدّم تمهيداً مختلفاً من الحياة اليومية، وشرحاً أعمق وأوضح، و3 أمثلة جديدة كلياً ومختلفة عن أي شرح سابق، وتمريناً تطبيقياً جديداً من صميم الدرس.`
          : '';

      const prompt = `أنت معلم حنون وصبور ومتميز في تبسيط المناهج الجزائرية (${resolvedLevel}).
تلميذ يواجه صعوبة في فهم هذا الدرس ويحتاج شرحاً موسّعاً ومفصلاً بالتفصيل الممل ليفهم من أول قراءة بدون أي غموض:
- المادة: ${subject}
- عنوان الدرس: ${title}
- النص الرسمي للدرس (من قاعدة البيانات official_texts):
"""
${content || title}
"""
${variationInstruction}

شروط إلزامية صارمة:
- ممنوع تماماً الجمل العامة أو القوالب المكررة أو المختصرة المخلة؛ يجب أن يكون كل مثال وكل خطوة نابعاً 100% من محتوى الدرس «${title}».

المطلوب إرجاع شرح موسّع ومنظم بدقة وفق الأقسام التالية:
1. everydayIntro ("تمهيد من الحياة اليومية 🏡"): قصة قصيرة أو موقف مألوف من حياة التلميذ اليومية (في البيت، السوق، المدرسة، أو اللعب) في 2 إلى 3 جمل مشكولة تمهّد لفكرة درس «${title}» بهدوء قبل الدخول في القواعد.
2. simpleIdea ("الفكرة ببساطة 💡"): جملتان أو ثلاث جمل قصيرة وواضحة جداً بلغة سهلة وبعيدة عن المصطلحات المعقدة تلخص جوهر الدرس.
3. howToUnderstandAndApply ("شرح القاعدة خطوة بخطوة 🪜"):
   - analogy: تشبيه حسي لطيف يقرب الفكرة لذهن التلميذ الضعيف.
   - steps: مصفوفة من 4 إلى 5 خطوات مفصلة وواضحة تشرح القاعدة بالتفصيل الممل خطوة بخطوة وكيف يطبقها التلميذ دون أخطاء.
4. detailedExamples ("3 أمثلة متنوعة محلولة بالتفصيل ✍️"): مصفوفة من 3 أمثلة حقيقية ومتنوعة (من السهل جداً إلى التطبيقي) من صميم هذا الدرس، لكل مثال:
   - title: عنوان المثال (مثال 1: ...، مثال 2: ...، مثال 3: ...).
   - question: السؤال أو الوضعية أو الجملة المحددة من موضوع الدرس.
   - detailedSolutionSteps: مصفوفة من 3 إلى 4 خطوات حل تفصيلية تشرح "ماذا نفعل ولماذا؟" بأهدأ أسلوب ممكن للتلميذ الضعيف.
   - finalAnswer: الحل النهائي الواضح والمباشر.
5. practiceExercise ("تمرين تطبيقي لك 📝"): تمرين بسيط وممتع يحله التلميذ بنفسه لتثبيت الفهم:
   - question: نص التمرين التطبيقي الواضح من صميم الدرس.
   - hint: تلميح لطيف يساعد التلميذ على الحل.
   - modelAnswer: الحل النموذجي المختصر والواضح للتمرين.

${languageGuidance}`;

      const parsed = await generateStructuredInteraction<{
        everydayIntro?: string;
        simpleIdea?: string;
        howToUnderstandAndApply?: {
          analogy?: string;
          steps?: string[];
        };
        detailedExamples?: Array<{
          title?: string;
          question?: string;
          detailedSolutionSteps?: string[];
          finalAnswer?: string;
        }>;
        practiceExercise?: {
          question?: string;
          hint?: string;
          modelAnswer?: string;
        };
      }>({
        input: prompt,
        systemInstruction:
          'أنت معلم صبور ومبدع في التبسيط، تقدم شرحاً موسّعاً بالتفصيل الممل لتلميذ ضعيف بلغة عربية هادئة ومشكولة مع تمهيد حياتي، وشرح القاعدة خطوة بخطوة، و3 أمثلة متنوعة محلولة بالتفصيل، وتمرين تطبيقي من صميم محتوى الدرس نفسه. أرجع JSON فقط مطابقاً للمخطط.',
        schema: {
          type: 'object',
          properties: {
            everydayIntro: { type: 'string' },
            simpleIdea: { type: 'string' },
            howToUnderstandAndApply: {
              type: 'object',
              properties: {
                analogy: { type: 'string' },
                steps: { type: 'array', items: { type: 'string' } },
              },
              required: ['analogy', 'steps'],
            },
            detailedExamples: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  question: { type: 'string' },
                  detailedSolutionSteps: { type: 'array', items: { type: 'string' } },
                  finalAnswer: { type: 'string' },
                },
                required: ['title', 'question', 'detailedSolutionSteps', 'finalAnswer'],
              },
            },
            practiceExercise: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                hint: { type: 'string' },
                modelAnswer: { type: 'string' },
              },
              required: ['question', 'hint', 'modelAnswer'],
            },
          },
          required: [
            'everydayIntro',
            'simpleIdea',
            'howToUnderstandAndApply',
            'detailedExamples',
            'practiceExercise',
          ],
        },
      });

      const everydayIntro = sanitizeStudentQuestionText(parsed?.everydayIntro || '');
      const simpleIdea = sanitizeStudentQuestionText(parsed?.simpleIdea || '');
      const analogy = sanitizeStudentQuestionText(parsed?.howToUnderstandAndApply?.analogy || '');
      const applySteps = Array.isArray(parsed?.howToUnderstandAndApply?.steps)
        ? parsed!.howToUnderstandAndApply!.steps
            .map((s) => sanitizeStudentQuestionText(String(s || '')))
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const rawExamples = Array.isArray(parsed?.detailedExamples) ? parsed!.detailedExamples! : [];
      const detailedExamples = rawExamples
        .map((ex, idx) => {
          const exTitle = sanitizeStudentQuestionText(ex?.title || `المثال ${idx + 1}`);
          const exQuestion = sanitizeStudentQuestionText(ex?.question || '');
          const exSteps = Array.isArray(ex?.detailedSolutionSteps)
            ? ex.detailedSolutionSteps
                .map((st) => sanitizeStudentQuestionText(String(st || '')))
                .filter(Boolean)
                .slice(0, 5)
            : [];
          const exAnswer = sanitizeStudentQuestionText(ex?.finalAnswer || '');
          if (!exQuestion || !exAnswer) return null;
          return {
            title: exTitle,
            question: exQuestion,
            detailedSolutionSteps: exSteps.length > 0 ? exSteps : [exAnswer],
            finalAnswer: exAnswer,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 4);

      const practiceQuestion = sanitizeStudentQuestionText(parsed?.practiceExercise?.question || '');
      const practiceHint = sanitizeStudentQuestionText(parsed?.practiceExercise?.hint || '');
      const practiceAnswer = sanitizeStudentQuestionText(parsed?.practiceExercise?.modelAnswer || '');

      if (!simpleIdea || applySteps.length === 0 || detailedExamples.length === 0) {
        return res.status(500).json({
          error: 'GENERATION_FAILED',
          message: 'تعذر توليد الشرح الموسّع حالياً، يرجى المحاولة مجدداً.',
        });
      }

      const firstEx = detailedExamples[0];

      return res.json({
        data: {
          lessonId: String(body.lessonId || title),
          everydayIntro,
          simpleIdea,
          howToUnderstandAndApply: {
            analogy,
            steps: applySteps,
          },
          solvedExample: {
            question: firstEx.question,
            steps: firstEx.detailedSolutionSteps,
            finalAnswer: firstEx.finalAnswer,
          },
          detailedExamples,
          practiceExercise:
            practiceQuestion && practiceAnswer
              ? {
                  question: practiceQuestion,
                  hint: practiceHint,
                  modelAnswer: practiceAnswer,
                }
              : undefined,
          isAiGenerated: true,
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  // 12. Student Reading & Culture Infinite Content Generator ("ركن المطالعة والثقافة العامة 📚🌟")
  app.post('/api/student/reading-story', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const requestedGradeId = String(body.gradeId ?? '').trim();
      if (requestedGradeId && VALID_GRADE_IDS.has(requestedGradeId)) {
        try {
          await assertUserEntitlement(req, requestedGradeId, 'student');
        } catch {
          // Allow open reading exploration if entitlement check is strict
        }
      }

      const category = (String(body.category || 'heritage').trim() as
        | 'heritage'
        | 'science'
        | 'nature'
        | 'wisdom');
      const level = String(body.level || '4AP').trim().slice(0, 30);
      const seed = String(body.seed || Date.now());

      const categoryLabels: Record<string, string> = {
        heritage: 'قصص تراثية وحكايات هادفة 🏰',
        science: 'المجلة العلمية والاختراعات 🔬',
        nature: 'عالم الحيوانات والطبيعة 🦁',
        wisdom: 'كنز المفردات والحِكم العربية ✍️',
      };

      const categoryPrompts: Record<string, string> = {
        heritage:
          'اكتب قصة تراثية أو حكاية شعبية شيقة وممتعة مستوحاة من التاريخ أو التراث الجزائري والعربي، تبرز قيماً أصيلة مثل (الكرم، الشجاعة، الأمانة، الوفاء، المروءة، التعاون، حُسن التدبير).',
        science:
          'اكتب مقالاً علمياً مشوّقاً ومبسّطاً للأطفال والناشئة يشرح اختراعاً مدهشاً (كالطائرة، الروبوت، الأقمار الصناعية، التلسكوب) أو ظاهرة كونية مذهلة (كالنيازك، الجاذبية، أسرار البحار) بأسلوب استكشافي مشوق.',
        nature:
          'اكتب مقالاً شيقاً عن كائن حي ساحر أو بيئة طبيعية متميزة (مثل الفنك، طائر الحسون، غابات الأوراس، الشعاب المرجانية، الدببة، النمل العجيب) مع بيان طرق تكيفه وسلوكياته المدهشة.',
        wisdom:
          'اكتب حكاية ممتعة تشرح أصل مثلٍ عربي قديم شهير، مع بيان معناه، وموقفه في حياتنا اليومية، ومجموعة من التراكيب الفصيحة البليغة.',
      };

      const targetPrompt = categoryPrompts[category] || categoryPrompts.heritage;
      const isMiddle = level.endsWith('AM');

      const prompt = `أنت أديب ومعلم لغة عربية خبير ومحبوب للأطفال والناشئة في الجزائر (${level}).
المطلوب إبداع عمل أدبي ومعرفي في قسم: «${categoryLabels[category]}» (${seed}):
${targetPrompt}

المعايير الصارمة:
1. title: عنوان مشوّق وجذاب مشكول تشكيلاً كاملاً بالحركات الإعرابية.
2. content: نص ثري وممتع مقسم إلى 3 إلى 5 فقرات واضحة، مشكول بالكامل بالحركات الإعرابية (التشكيل الكامل لجميع الكلمات بدون استثناء) وبلُغة فصيحة عذبة تناسب مستوى (${level} - ${isMiddle ? 'الطور المتوسط' : 'الطور الابتدائي'}).
3. moralLesson: سطر واحد مشكول يلخص العبرة أو الفائدة المعرفية من القراءة.
4. readingTimeMinutes: عدد دقائق القراءة التقريبية (بين 2 و 4).
5. heroDictionary: مصفوفة تحتوي بدقة على 3 مفردات لغوية فصيحة ومميزة وردت في النص، لكل منها:
   - word: الكلمة مشكولة بالحركات.
   - meaning: معناها المبسط في سياق النص.
   - synonyms: مصفوفة من مرادفين أو 3 مرادفات دقيقة.
   - exampleSentence: جملة نموذجية توظف الكلمة.
6. challenge: سؤال تحدٍّ ذكي وسريع يستند مباشرة للقصة لتقييم استيعاب التلميذ:
   - question: نص السؤال مشكولاً.
   - options: مصفوفة من 4 خيارات أحدها صحيح.
   - correctAnswer: الإجابة الصحيحة تماماً والمطابقة لأحد الخيارات.
   - explanation: تعليل لطيف ومشجع يشرح لماذا الإجابة صحيحة.
   - xpReward: 15
7. svgIllustration: كود رسم توضيحي SVG ملون وأنيق ومبهج يناسب موضوع القصة تماماً، داخل <svg viewBox="0 0 400 240" xmlns="http://www.w3.org/2000/svg">...</svg> بألوان متناسقة وخلفية ملونة وعناصر واضحة بدون نصوص متزاحمة.

أرجع النتيجة بصيغة JSON مطابقة تماماً للمخطط.`;

      const parsed = await generateStructuredInteraction<{
        title?: string;
        content?: string;
        moralLesson?: string;
        readingTimeMinutes?: number;
        svgIllustration?: string;
        heroDictionary?: Array<{
          word: string;
          meaning: string;
          synonyms: string[];
          exampleSentence?: string;
        }>;
        challenge?: {
          question: string;
          options: string[];
          correctAnswer: string;
          explanation: string;
          xpReward?: number;
        };
      }>({
        input: prompt,
        systemInstruction:
          'أنت كاتب ومربي أطفال خبير باللغة العربية. تكتب نصوصاً مشكولة بالحركات الإعرابية الكاملة وتستخرج مفردات بلاغية وأسئلة ذكاء. أرجع JSON فقط.',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            content: { type: 'string' },
            moralLesson: { type: 'string' },
            readingTimeMinutes: { type: 'number' },
            svgIllustration: { type: 'string' },
            heroDictionary: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  word: { type: 'string' },
                  meaning: { type: 'string' },
                  synonyms: { type: 'array', items: { type: 'string' } },
                  exampleSentence: { type: 'string' },
                },
                required: ['word', 'meaning', 'synonyms'],
              },
            },
            challenge: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                correctAnswer: { type: 'string' },
                explanation: { type: 'string' },
                xpReward: { type: 'number' },
              },
              required: ['question', 'options', 'correctAnswer', 'explanation'],
            },
          },
          required: ['title', 'content', 'heroDictionary', 'challenge'],
        },
      });

      if (!parsed?.title || !parsed?.content) {
        return res.status(500).json({ error: 'GENERATION_FAILED', message: 'تعذر توليد القصة.' });
      }

      const dict = Array.isArray(parsed.heroDictionary) && parsed.heroDictionary.length > 0
        ? parsed.heroDictionary.slice(0, 3)
        : [
            {
              word: 'شَاهِقٌ',
              meaning: 'عَالٍ جِدّاً ومُرْتَفِعٌ فِي السَّمَاءِ.',
              synonyms: ['مُرْتَفِعٌ', 'عَالٍ', 'مَنِيعٌ'],
              exampleSentence: 'يَعِيشُ النَّسْرُ فِي قِمَمِ الْجِبَالِ الشَّاهِقَةِ.',
            },
          ];

      const challenge = parsed.challenge && parsed.challenge.options?.length >= 2
        ? {
            question: sanitizeStudentQuestionText(parsed.challenge.question),
            options: parsed.challenge.options.map((o) => sanitizeStudentQuestionText(o)),
            correctAnswer: sanitizeStudentQuestionText(parsed.challenge.correctAnswer),
            explanation: sanitizeStudentQuestionText(parsed.challenge.explanation),
            xpReward: 15,
          }
        : {
            question: 'مَا الْعِبْرَةُ الْأَسَاسِيَّةُ مِنْ هَذَا النَّصِّ الشَّيِّقِ؟',
            options: ['الِاسْتِفَادَةُ وَتَوْظِيفُ الْعِلْمِ فِي الْحَيَاةِ', 'تَجَاهُلُ النَّصَائِحِ', 'الْكَسَلُ وَالتَّوَاكُلُ', 'تَرْكُ الْقِرَاءَةِ'],
            correctAnswer: 'الِاسْتِفَادَةُ وَتَوْظِيفُ الْعِلْمِ فِي الْحَيَاةِ',
            explanation: 'أَحْسَنْتَ! الْقِرَاءَةُ تُثْرِي الْعَقْلَ وَتَبْنِي الشَّخْصِيَّةَ.',
            xpReward: 15,
          };

      return res.json({
        data: {
          id: `${category}_${level}_${Date.now()}`,
          category,
          categoryLabel: categoryLabels[category] || categoryLabels.heritage,
          level,
          title: sanitizeStudentQuestionText(parsed.title),
          content: sanitizeStudentQuestionText(parsed.content),
          moralLesson: parsed.moralLesson ? sanitizeStudentQuestionText(parsed.moralLesson) : undefined,
          readingTimeMinutes: Number(parsed.readingTimeMinutes) || 3,
          svgIllustration: parsed.svgIllustration ? String(parsed.svgIllustration).trim() : undefined,
          heroDictionary: dict,
          challenge,
          isAiGenerated: true,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      return handleApiError(res, error);
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
