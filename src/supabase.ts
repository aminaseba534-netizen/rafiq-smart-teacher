import { createClient } from '@supabase/supabase-js';
import { SCHOOL_GRADES, type GradeId } from './constants/grades';
import type { LicenseAccountType, ProLicenseStatus } from './types';

const FALLBACK_SUPABASE_URL = 'https://agybiwypdejnmwdhpiqr.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY = 'sb_publishable_lhdFY816Ccai858-mgXS9A_wWMPasac';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL || '').trim() || FALLBACK_SUPABASE_URL;
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim() || FALLBACK_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface SupabaseActivationCodeRow {
  id?: string | number;
  code: string;
  role?: string | null;
  level?: string | null;
  allowed_level?: string | null;
  status: string;
  device_id?: string | null;
  created_at?: string | null;
}

export interface OfficialTextRow {
  id: string;
  level: string;
  subject: string;
  term: string;
  lesson_order: number;
  title: string;
  content: string;
  created_at?: string | null;
}

const VALID_GRADE_SET = new Set<string>(SCHOOL_GRADES.map((g) => g.id));

const GRADE_ALIASES: Record<string, GradeId> = {
  p1: 'p1',
  p2: 'p2',
  p3: 'p3',
  p4: 'p4',
  p5: 'p5',
  m1: 'm1',
  m2: 'm2',
  m3: 'm3',
  m4: 'm4',
  '1ap': 'p1',
  '2ap': 'p2',
  '3ap': 'p3',
  '4ap': 'p4',
  '5ap': 'p5',
  '1am': 'm1',
  '2am': 'm2',
  '3am': 'm3',
  '4am': 'm4',
};

export function normalizeSupabaseRole(
  rawRole: unknown,
  code?: string
): LicenseAccountType {
  const val = typeof rawRole === 'string' ? rawRole.trim().toLowerCase() : '';
  if (val === 'student' || val === 'تلميذ' || val === 'تلميذ(ة)') return 'student';
  if (val === 'teacher' || val === 'أستاذ' || val === 'أستاذ(ة)') return 'teacher';
  if (val === 'all' || val === 'الجميع' || val === 'شامل') return 'all';
  if (code?.toUpperCase().startsWith('STUD-')) return 'student';
  if (code?.toUpperCase().startsWith('PROF-')) return 'teacher';
  return 'all';
}

export function normalizeSupabaseLevel(rawLevel: unknown): GradeId | 'all' {
  const raw = typeof rawLevel === 'string' ? rawLevel.trim() : '';
  if (!raw) return 'all';
  const lower = raw.toLowerCase();
  if (lower === 'all' || raw === 'جميع المستويات') return 'all';
  if (VALID_GRADE_SET.has(raw)) return raw as GradeId;
  if (GRADE_ALIASES[lower]) return GRADE_ALIASES[lower];
  const matchedByLabel = SCHOOL_GRADES.find(
    (g) =>
      g.label === raw ||
      g.shortLabel === raw ||
      g.codePrefix.toLowerCase() === lower
  );
  return matchedByLabel ? matchedByLabel.id : 'all';
}

export function resolveSupabaseRowLevel(
  row: Pick<SupabaseActivationCodeRow, 'allowed_level' | 'level'>
): GradeId | 'all' {
  const candidate =
    typeof row.allowed_level === 'string' && row.allowed_level.trim()
      ? row.allowed_level
      : row.level;
  return normalizeSupabaseLevel(candidate);
}

export function normalizeSupabaseStatus(rawStatus: unknown): ProLicenseStatus {
  const val = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (val === 'revoked' || val === 'blocked' || val === 'موقوف') return 'revoked';
  if (val === 'active' || val === 'used' || val === 'مفعل' || val === 'مفعّل') return 'active';
  return 'unused';
}

export async function insertActivationCodesSafe(
  entries: Array<{
    code: string;
    role: string;
    levelValue: string;
    status?: string;
  }>
) {
  const fullPayload = entries.map((item) => ({
    code: item.code,
    role: item.role,
    level: item.levelValue,
    allowed_level: item.levelValue,
    status: item.status || 'unused',
  }));

  const firstAttempt = await supabase.from('activation_codes').insert(fullPayload);
  if (!firstAttempt.error) {
    return firstAttempt;
  }

  const errMsg = (firstAttempt.error.message || '').toLowerCase();
  const isColumnError =
    firstAttempt.error.code === '42703' ||
    firstAttempt.error.code === 'PGRST204' ||
    errMsg.includes('column') ||
    errMsg.includes('schema cache');

  if (!isColumnError) {
    return firstAttempt;
  }

  // Fallback 1: table has `allowed_level` without `level`
  if (errMsg.includes("'level'") || errMsg.includes('column "level"') || errMsg.includes('level')) {
    if (!errMsg.includes('allowed_level')) {
      const onlyAllowed = entries.map((item) => ({
        code: item.code,
        role: item.role,
        allowed_level: item.levelValue,
        status: item.status || 'unused',
      }));
      const res = await supabase.from('activation_codes').insert(onlyAllowed);
      if (!res.error) return res;
    }
  }

  // Fallback 2: table has `level` without `allowed_level`
  const onlyLevel = entries.map((item) => ({
    code: item.code,
    role: item.role,
    level: item.levelValue,
    status: item.status || 'unused',
  }));
  return supabase.from('activation_codes').insert(onlyLevel);
}
