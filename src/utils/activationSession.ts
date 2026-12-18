import {
  OFFICIAL_LEVEL_CODES,
  SCHOOL_GRADES,
  gradeIdToLevelCode,
  type GradeId,
} from '../constants/grades';
import type {
  ActivatedSessionRecord,
  ActiveProLicense,
  LicenseAccountType,
  LocalTeacherState,
} from '../types';

export const TEACHER_STATE_STORAGE_KEY = 'rafiq_teacher_state_v1';
export const ACTIVATED_SESSION_STORAGE_KEY = 'rafiq_activated_session';
export const UNLOCKED_LEVELS_STORAGE_KEY = 'unlockedLevels';
export const DEVICE_ID_STORAGE_KEY = 'rafiq_device_id';

export function readUnlockedLevelsFromStorage(): string[] {
  try {
    const raw = window.localStorage.getItem(UNLOCKED_LEVELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const normalized = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const up = item.trim().toUpperCase();
      if (up === 'ALL') {
        OFFICIAL_LEVEL_CODES.forEach((c) => normalized.add(c));
      } else {
        const mapped = SCHOOL_GRADES.find(
          (g) => g.codePrefix === up || g.id.toUpperCase() === up
        );
        if (mapped) normalized.add(mapped.codePrefix);
      }
    }
    return Array.from(normalized);
  } catch {
    return [];
  }
}

export function writeUnlockedLevelsToStorage(levels: string[]): void {
  try {
    const normalized = new Set<string>();
    for (const lvl of levels) {
      const up = String(lvl || '').trim().toUpperCase();
      if (!up) continue;
      if (up === 'ALL') {
        OFFICIAL_LEVEL_CODES.forEach((c) => normalized.add(c));
      } else {
        const mapped = SCHOOL_GRADES.find(
          (g) => g.codePrefix === up || g.id.toUpperCase() === up
        );
        if (mapped) normalized.add(mapped.codePrefix);
      }
    }
    window.localStorage.setItem(
      UNLOCKED_LEVELS_STORAGE_KEY,
      JSON.stringify(Array.from(normalized))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isValidDeviceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(value.trim());
}

export function generatePersistentDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dev_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreatePersistentDeviceId(): string {
  try {
    const direct = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (isValidDeviceId(direct)) {
      return direct.trim();
    }

    const legacyDeviceId = window.localStorage.getItem('device_id');
    if (isValidDeviceId(legacyDeviceId)) {
      const clean = legacyDeviceId.trim();
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, clean);
      return clean;
    }

    const sessionRaw = window.localStorage.getItem(ACTIVATED_SESSION_STORAGE_KEY);
    if (sessionRaw) {
      const parsedSession = JSON.parse(sessionRaw) as Partial<ActivatedSessionRecord>;
      if (isValidDeviceId(parsedSession.device_id)) {
        const clean = parsedSession.device_id.trim();
        window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, clean);
        return clean;
      }
    }

    const stateRaw = window.localStorage.getItem(TEACHER_STATE_STORAGE_KEY);
    if (stateRaw) {
      const parsedState = JSON.parse(stateRaw) as Partial<LocalTeacherState>;
      if (isValidDeviceId(parsedState.deviceId)) {
        const clean = parsedState.deviceId.trim();
        window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, clean);
        return clean;
      }
    }

    const generated = generatePersistentDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return generatePersistentDeviceId();
  }
}

export function isProLicenseExpired(lic?: ActiveProLicense | null): boolean {
  if (!lic || !lic.expiresAt) return false;
  const ts = Date.parse(lic.expiresAt);
  return Number.isFinite(ts) && Date.now() > ts;
}

function sanitizeLicenseMap(
  raw: unknown
): Partial<Record<GradeId, ActiveProLicense>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<GradeId, ActiveProLicense>> = {};
  for (const [gid, lic] of Object.entries(raw as Record<string, unknown>)) {
    if (
      lic &&
      typeof lic === 'object' &&
      typeof (lic as ActiveProLicense).code === 'string' &&
      !isProLicenseExpired(lic as ActiveProLicense)
    ) {
      result[gid as GradeId] = lic as ActiveProLicense;
    }
  }
  return result;
}

function sanitizeCodeMap(raw: unknown): Partial<Record<GradeId, string>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<GradeId, string>> = {};
  for (const [gid, code] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof code === 'string' && code.trim().length > 0) {
      result[gid as GradeId] = code.trim().toUpperCase();
    }
  }
  return result;
}

export function readActivatedSession(): ActivatedSessionRecord | null {
  try {
    const raw = window.localStorage.getItem(ACTIVATED_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActivatedSessionRecord>;
    if (!parsed || typeof parsed !== 'object' || !parsed.activated) {
      return null;
    }

    const unlockedTeacherLicenses = sanitizeLicenseMap(parsed.unlockedTeacherLicenses);
    const unlockedStudentLicenses = sanitizeLicenseMap(parsed.unlockedStudentLicenses);
    const unlockedCodes = sanitizeCodeMap(parsed.unlockedCodes);
    const studentUnlockedCodes = sanitizeCodeMap(parsed.studentUnlockedCodes);
    const proLicense =
      parsed.proLicense &&
      typeof parsed.proLicense === 'object' &&
      typeof parsed.proLicense.code === 'string' &&
      !isProLicenseExpired(parsed.proLicense)
        ? parsed.proLicense
        : null;
    const studentProLicense =
      parsed.studentProLicense &&
      typeof parsed.studentProLicense === 'object' &&
      typeof parsed.studentProLicense.code === 'string' &&
      !isProLicenseExpired(parsed.studentProLicense)
        ? parsed.studentProLicense
        : null;

    const hasAnyUnlocked =
      Object.keys(unlockedTeacherLicenses).length > 0 ||
      Object.keys(unlockedStudentLicenses).length > 0 ||
      Object.keys(unlockedCodes).length > 0 ||
      Object.keys(studentUnlockedCodes).length > 0 ||
      Boolean(proLicense) ||
      Boolean(studentProLicense);

    if (!hasAnyUnlocked) {
      return null;
    }

    const device_id = isValidDeviceId(parsed.device_id)
      ? parsed.device_id.trim()
      : getOrCreatePersistentDeviceId();

    return {
      activated: true,
      device_id,
      code: typeof parsed.code === 'string' ? parsed.code : '',
      account_type:
        parsed.account_type === 'teacher' ||
        parsed.account_type === 'student' ||
        parsed.account_type === 'all'
          ? parsed.account_type
          : 'teacher',
      unlocked_level:
        typeof parsed.unlocked_level === 'string' ? parsed.unlocked_level : 'all',
      unlocked_level_label:
        typeof parsed.unlocked_level_label === 'string'
          ? parsed.unlocked_level_label
          : undefined,
      activated_at:
        typeof parsed.activated_at === 'string'
          ? parsed.activated_at
          : new Date().toISOString(),
      expires_at: typeof parsed.expires_at === 'string' ? parsed.expires_at : null,
      updated_at:
        typeof parsed.updated_at === 'string'
          ? parsed.updated_at
          : new Date().toISOString(),
      unlockedCodes,
      studentUnlockedCodes,
      unlockedTeacherLicenses,
      unlockedStudentLicenses,
      proLicense,
      studentProLicense,
    };
  } catch {
    return null;
  }
}

export function syncActivatedSessionFromState(
  state: LocalTeacherState,
  overrideMeta?: {
    code?: string;
    accountType?: LicenseAccountType;
    unlockedLevel?: GradeId | 'all';
    unlockedLevelLabel?: string;
    activatedAt?: string;
    expiresAt?: string | null;
  }
) {
  try {
    const unlockedTeacherLicenses = sanitizeLicenseMap(state.unlockedTeacherLicenses);
    const unlockedStudentLicenses = sanitizeLicenseMap(state.unlockedStudentLicenses);
    const unlockedCodes = sanitizeCodeMap(state.unlockedCodes);
    const studentUnlockedCodes = sanitizeCodeMap(state.studentUnlockedCodes);
    const proLicense =
      state.proLicense && !isProLicenseExpired(state.proLicense)
        ? state.proLicense
        : null;
    const studentProLicense =
      state.studentProLicense && !isProLicenseExpired(state.studentProLicense)
        ? state.studentProLicense
        : null;

    const teacherLicenseEntries = Object.entries(unlockedTeacherLicenses) as Array<
      [GradeId, ActiveProLicense]
    >;
    const studentLicenseEntries = Object.entries(unlockedStudentLicenses) as Array<
      [GradeId, ActiveProLicense]
    >;
    const teacherCodeEntries = Object.entries(unlockedCodes) as Array<[GradeId, string]>;
    const studentCodeEntries = Object.entries(studentUnlockedCodes) as Array<
      [GradeId, string]
    >;

    const hasAnyUnlocked =
      teacherLicenseEntries.length > 0 ||
      studentLicenseEntries.length > 0 ||
      teacherCodeEntries.length > 0 ||
      studentCodeEntries.length > 0 ||
      Boolean(proLicense) ||
      Boolean(studentProLicense);

    if (!hasAnyUnlocked) {
      window.localStorage.removeItem(ACTIVATED_SESSION_STORAGE_KEY);
      window.localStorage.removeItem(UNLOCKED_LEVELS_STORAGE_KEY);
      return;
    }

    // Collect unlocked official level codes (1AP..5AP, 1AM..4AM)
    const collectedLevelCodes = new Set<string>();
    const addGradeOrAll = (lvl: GradeId | 'all' | undefined | null) => {
      if (!lvl) return;
      if (lvl === 'all') {
        OFFICIAL_LEVEL_CODES.forEach((c) => collectedLevelCodes.add(c));
      } else {
        const codePrefix = gradeIdToLevelCode(lvl);
        if (codePrefix) collectedLevelCodes.add(codePrefix);
      }
    };

    Object.keys(unlockedTeacherLicenses).forEach((gid) => addGradeOrAll(gid as GradeId));
    Object.keys(unlockedStudentLicenses).forEach((gid) => addGradeOrAll(gid as GradeId));
    Object.keys(unlockedCodes).forEach((gid) => addGradeOrAll(gid as GradeId));
    Object.keys(studentUnlockedCodes).forEach((gid) => addGradeOrAll(gid as GradeId));
    if (proLicense) addGradeOrAll(proLicense.allowed_level || 'all');
    if (studentProLicense) addGradeOrAll(studentProLicense.allowed_level || 'all');

    const existing = readActivatedSession();
    const firstTeacherLic = teacherLicenseEntries[0];
    const firstStudentLic = studentLicenseEntries[0];
    const firstTeacherCode = teacherCodeEntries[0];
    const firstStudentCode = studentCodeEntries[0];

    const fallbackCode =
      overrideMeta?.code ||
      existing?.code ||
      firstTeacherLic?.[1]?.code ||
      firstStudentLic?.[1]?.code ||
      proLicense?.code ||
      studentProLicense?.code ||
      firstTeacherCode?.[1] ||
      firstStudentCode?.[1] ||
      '';

    const fallbackAccountType: LicenseAccountType =
      overrideMeta?.accountType ||
      existing?.account_type ||
      (firstTeacherLic?.[1]?.accountType ||
        firstStudentLic?.[1]?.accountType ||
        proLicense?.accountType ||
        studentProLicense?.accountType ||
        (firstStudentCode && !firstTeacherCode ? 'student' : 'all'));

    const fallbackLevel: GradeId | 'all' =
      overrideMeta?.unlockedLevel ||
      existing?.unlocked_level ||
      firstTeacherLic?.[0] ||
      firstStudentLic?.[0] ||
      firstTeacherCode?.[0] ||
      firstStudentCode?.[0] ||
      proLicense?.allowed_level ||
      studentProLicense?.allowed_level ||
      'all';

    const fallbackLevelLabel =
      overrideMeta?.unlockedLevelLabel ||
      existing?.unlocked_level_label ||
      firstTeacherLic?.[1]?.allowedLevelLabel ||
      firstStudentLic?.[1]?.allowedLevelLabel ||
      proLicense?.allowedLevelLabel ||
      studentProLicense?.allowedLevelLabel;

    const record: ActivatedSessionRecord = {
      activated: true,
      device_id: isValidDeviceId(state.deviceId)
        ? state.deviceId
        : getOrCreatePersistentDeviceId(),
      code: fallbackCode,
      account_type: fallbackAccountType,
      unlocked_level: fallbackLevel,
      unlocked_level_label: fallbackLevelLabel,
      activated_at:
        overrideMeta?.activatedAt ||
        existing?.activated_at ||
        firstTeacherLic?.[1]?.activatedAt ||
        firstStudentLic?.[1]?.activatedAt ||
        proLicense?.activatedAt ||
        studentProLicense?.activatedAt ||
        new Date().toISOString(),
      expires_at:
        overrideMeta?.expiresAt !== undefined
          ? overrideMeta.expiresAt
          : existing?.expires_at ??
            firstTeacherLic?.[1]?.expiresAt ??
            firstStudentLic?.[1]?.expiresAt ??
            proLicense?.expiresAt ??
            studentProLicense?.expiresAt ??
            null,
      updated_at: new Date().toISOString(),
      unlockedCodes,
      studentUnlockedCodes,
      unlockedTeacherLicenses,
      unlockedStudentLicenses,
      proLicense,
      studentProLicense,
    };

    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, record.device_id);
    window.localStorage.setItem(ACTIVATED_SESSION_STORAGE_KEY, JSON.stringify(record));
    writeUnlockedLevelsToStorage(Array.from(collectedLevelCodes));
  } catch {
    // Ignore storage quota errors
  }
}

export function findCachedLicenseByCode(
  code: string
): ActiveProLicense | null {
  const cleanCode = code.trim().toUpperCase();
  const session = readActivatedSession();
  if (!session) return null;

  const candidates: Array<ActiveProLicense | null | undefined> = [
    ...Object.values(session.unlockedTeacherLicenses),
    ...Object.values(session.unlockedStudentLicenses),
    session.proLicense,
    session.studentProLicense,
  ];
  for (const cand of candidates) {
    if (cand && cand.code.trim().toUpperCase() === cleanCode && !isProLicenseExpired(cand)) {
      return cand;
    }
  }
  return null;
}

export function normalizeActivationCodeInput(raw: string): string {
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
