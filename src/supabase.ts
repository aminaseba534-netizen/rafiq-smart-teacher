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
  role: string;
  level: string;
  status: string;
  device_id?: string | null;
  created_at?: string | null;
}

const VALID_GRADE_SET = new Set<string>(SCHOOL_GRADES.map((g) => g.id));

const GRADE_ALIASES: Record<string, GradeId> = {
  prep: 'prep',
  p1: 'p1',
  p2: 'p2',
  p3: 'p3',
  p4: 'p4',
  p5: 'p5',
  m1: 'm1',
  m2: 'm2',
  m3: 'm3',
  m4: 'm4',
  s1: 's1',
  s2: 's2',
  s3: 's3',
  '1ap': 'p1',
  '2ap': 'p2',
  '3ap': 'p3',
  '4ap': 'p4',
  '5ap': 'p5',
  '1am': 'm1',
  '2am': 'm2',
  '3am': 'm3',
  '4am': 'm4',
  '1as': 's1',
  '2as': 's2',
  '3as': 's3',
};

export function normalizeSupabaseRole(
  rawRole: unknown,
  code?: string
): LicenseAccountType {
  const val = typeof rawRole === 'string' ? rawRole.trim().toLowerCase() : '';
  if (val === 'student' || val === 'تلميذ' || val === 'تلميذ(ة)') return 'student';
  if (val === 'teacher' || val === 'أستاذ' || val === 'أستاذ(ة)') return 'teacher';
  if (val === 'all' || val === 'الجميع') return 'all';
  if (code?.toUpperCase().startsWith('STUD-')) return 'student';
  if (code?.toUpperCase().startsWith('PROF-')) return 'teacher';
  return 'teacher';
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

export function normalizeSupabaseStatus(rawStatus: unknown): ProLicenseStatus {
  const val = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (val === 'revoked' || val === 'blocked' || val === 'موقوف') return 'revoked';
  if (val === 'active' || val === 'used' || val === 'مفعل' || val === 'مفعّل') return 'active';
  return 'unused';
}
