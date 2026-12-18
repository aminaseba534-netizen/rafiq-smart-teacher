import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Settings,
  KeyRound,
  Copy,
  Check,
  Trash2,
  Plus,
  Loader2,
  Search,
  Users,
  Ban,
  RotateCcw,
  MessageCircle,
  ShieldCheck,
  Crown,
  GraduationCap,
  UserCheck,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  supabase,
  insertActivationCodesSafe,
  normalizeSupabaseRole,
  normalizeSupabaseStatus,
  resolveSupabaseRowLevel,
  type SupabaseActivationCodeRow,
} from '../supabase';
import { SCHOOL_GRADES, gradeIdToLevelCode, type GradeId } from '../constants/grades';
import type {
  ActivationCode,
  LicenseAccountType,
  LicenseDuration,
  PaymentSettings,
  ProLicenseCode,
  ProLicenseStatus,
  SpaceScope,
  UserProfile,
} from '../types';

const STALE_OWNER_PRO_CODES_CACHE_KEY = 'rafiq_owner_pro_codes_v1';

const DURATION_OPTIONS: Array<{
  id: LicenseDuration;
  label: string;
  enLabel: string;
}> = [
  { id: '1_month', label: 'شهر واحد', enLabel: '1 Month' },
  { id: '3_months', label: 'فصل دراسي', enLabel: '3 Months' },
  { id: '1_year', label: 'سنة دراسية كاملة', enLabel: '1 Year' },
  { id: 'lifetime', label: 'مدى الحياة', enLabel: 'Lifetime' },
];

const resolveAccountType = (item: Pick<ProLicenseCode, 'code' | 'accountType'>): LicenseAccountType => {
  if (item.accountType === 'teacher' || item.accountType === 'student' || item.accountType === 'all') {
    return item.accountType;
  }
  if (item.code.startsWith('PROF-')) return 'teacher';
  if (item.code.startsWith('STUD-')) return 'student';
  return 'all';
};

const generateCryptoCodeSuffix = (length = 4): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * alphabet.length);
    }
  }
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
};

const mapSupabaseActivationRow = (
  row: SupabaseActivationCodeRow,
  metadataMatch?: ProLicenseCode
): ProLicenseCode => {
  const code = String(row.code || '').trim().toUpperCase();
  const accountType = normalizeSupabaseRole(row.role, code);
  const allowedLevel = resolveSupabaseRowLevel(row);
  const allowedLevelLabel =
    metadataMatch?.allowedLevelLabel ||
    (allowedLevel === 'all'
      ? 'جميع المستويات (9 مستويات)'
      : SCHOOL_GRADES.find((g) => g.id === allowedLevel)?.label || allowedLevel);
  const status = normalizeSupabaseStatus(row.status);
  return {
    code,
    accountType,
    allowed_level: allowedLevel,
    allowedLevelLabel,
    duration: metadataMatch?.duration || '1_year',
    durationLabel: metadataMatch?.durationLabel || 'سنة دراسية كاملة',
    status,
    buyerName: metadataMatch?.buyerName || '',
    buyerNote: metadataMatch?.buyerNote || '',
    boundDeviceId: row.device_id || metadataMatch?.boundDeviceId || undefined,
    boundEmail: metadataMatch?.boundEmail,
    createdAt: row.created_at || metadataMatch?.createdAt || new Date().toISOString(),
    activatedAt: metadataMatch?.activatedAt ?? null,
    expiresAt: metadataMatch?.expiresAt ?? null,
    revokedAt: status === 'revoked' ? metadataMatch?.revokedAt || new Date().toISOString() : null,
  };
};

interface AdminDashboardProps {
  adminUid: string;
  ownerAuthToken?: string | null;
  firebaseAdminUser?: User | null;
  hasAdminFirestoreDoc?: boolean;
  initialSupabaseRows?: SupabaseActivationCodeRow[];
  ownerRefreshKey?: number;
  onSupabaseCodesSynced?: (rows: SupabaseActivationCodeRow[]) => void;
  users: UserProfile[];
  paymentSettings: PaymentSettings;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminUid,
  ownerAuthToken,
  firebaseAdminUser,
  hasAdminFirestoreDoc = false,
  initialSupabaseRows = [],
  ownerRefreshKey = 0,
  onSupabaseCodesSynced,
  users,
  paymentSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'pro' | 'codes' | 'settings' | 'legacy_users'>('pro');

  // Pro License Codes State — populated strictly from Supabase activation_codes
  const [proCodes, setProCodes] = useState<ProLicenseCode[]>(() =>
    initialSupabaseRows
      .filter((row) => Boolean(row?.code))
      .map((row) => mapSupabaseActivationRow(row))
  );
  const [proLoading, setProLoading] = useState(false);
  const [proError, setProError] = useState('');
  const [supabaseRlsWarning, setSupabaseRlsWarning] = useState('');
  const [selectedAccountType, setSelectedAccountType] = useState<'teacher' | 'student' | 'all'>('teacher');
  const [selectedAllowedLevel, setSelectedAllowedLevel] = useState<GradeId | 'all'>('m1');
  const [selectedDuration, setSelectedDuration] = useState<LicenseDuration>('1_year');
  const [quantityInput, setQuantityInput] = useState<number>(1);
  const [buyerNameInput, setBuyerNameInput] = useState('');
  const [buyerNoteInput, setBuyerNoteInput] = useState('');
  const [generatingPro, setGeneratingPro] = useState(false);
  const [lastProBatch, setLastProBatch] = useState<ProLicenseCode[]>([]);
  const [proStatusFilter, setProStatusFilter] = useState<'all' | ProLicenseStatus>('all');
  const [proTypeFilter, setProTypeFilter] = useState<'all' | 'teacher' | 'student'>('all');
  const [proLevelFilter, setProLevelFilter] = useState<'all' | GradeId>('all');
  const [proSearch, setProSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedWhatsAppKey, setCopiedWhatsAppKey] = useState<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [proBusyCode, setProBusyCode] = useState<string | null>(null);

  // Per-Grade Firestore Activation Codes State (legacy DZ-*)
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [codeStatusFilter, setCodeStatusFilter] = useState<'all' | 'available' | 'used'>('all');
  const [codeScopeFilter, setCodeScopeFilter] = useState<'all' | SpaceScope>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [targetScope, setTargetScope] = useState<SpaceScope>('teacher');
  const [targetGradeId, setTargetGradeId] = useState<GradeId>('p1');
  const [generatingCode, setGeneratingCode] = useState(false);
  const [lastGeneratedCode, setLastGeneratedCode] = useState<ActivationCode | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [codesLoadError, setCodesLoadError] = useState('');

  // Contact & Pricing settings form state
  const [priceDzd, setPriceDzd] = useState(paymentSettings.priceDzd || 2000);
  const [instructions, setInstructions] = useState(
    paymentSettings.instructions ||
      'للحصول على كود تفعيل الاشتراك، تواصل معنا في الخاص بعد إتمام الدفع'
  );
  const [facebookUrl, setFacebookUrl] = useState(paymentSettings.facebookUrl || '');
  const [whatsappUrl, setWhatsappUrl] = useState(paymentSettings.whatsappUrl || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const getOwnerBearerHeader = useCallback(async (): Promise<string | null> => {
    if (ownerAuthToken) {
      return `Bearer ${ownerAuthToken}`;
    }
    if (firebaseAdminUser) {
      try {
        const idToken = await firebaseAdminUser.getIdToken();
        return `Bearer ${idToken}`;
      } catch {
        return null;
      }
    }
    return null;
  }, [ownerAuthToken, firebaseAdminUser]);

  const fetchProCodes = useCallback(async () => {
    setProLoading(true);
    setProError('');
    try {
      try {
        window.localStorage.removeItem(STALE_OWNER_PRO_CODES_CACHE_KEY);
      } catch {
        // Ignore storage errors
      }

      const [sbRes, serverRes] = await Promise.all([
        supabase
          .from('activation_codes')
          .select('*')
          .order('created_at', { ascending: false }),
        (async () => {
          const authHeader = await getOwnerBearerHeader();
          if (!authHeader) return null;
          return fetch('/api/owner/codes', {
            headers: { Authorization: authHeader },
          }).catch(() => null);
        })(),
      ]);

      if (sbRes.error) {
        setProCodes([]);
        setProError(
          `تعذر جلب الأكواد من قاعدة بيانات Supabase: ${sbRes.error.message}`
        );
        return;
      }

      const metadataMap = new Map<string, ProLicenseCode>();
      if (serverRes && serverRes.ok) {
        const data = (await serverRes.json()) as { codes?: ProLicenseCode[] };
        if (Array.isArray(data.codes)) {
          for (const item of data.codes) {
            if (item?.code) metadataMap.set(item.code.toUpperCase(), item);
          }
        }
      }

      const rows = Array.isArray(sbRes.data)
        ? (sbRes.data as SupabaseActivationCodeRow[])
        : [];
      onSupabaseCodesSynced?.(rows);

      const mappedFromSupabase = rows
        .filter((row) => Boolean(row?.code))
        .map((row) => {
          const upper = String(row.code || '').trim().toUpperCase();
          return mapSupabaseActivationRow(row, metadataMap.get(upper));
        });

      setProCodes(mappedFromSupabase);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ غير متوقع في الاتصال بـ Supabase';
      setProCodes([]);
      setProError(`تعذر جلب الأكواد من قاعدة بيانات Supabase: ${msg}`);
    } finally {
      setProLoading(false);
    }
  }, [getOwnerBearerHeader, onSupabaseCodesSynced]);

  useEffect(() => {
    fetchProCodes();
  }, [fetchProCodes, ownerRefreshKey]);

  // Listen to legacy Firestore activation_codes only when Firestore Admin doc is present
  useEffect(() => {
    if (!hasAdminFirestoreDoc) return;
    const codesQuery = query(
      collection(db, 'activation_codes'),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      codesQuery,
      (snap) => {
        setCodesLoadError('');
        setCodes(snap.docs.map((d) => d.data() as ActivationCode));
      },
      (err) => {
        console.warn('Activation codes listener permission issue:', err);
        setCodesLoadError(
          'تعذر تحميل سجل الأكواد من قاعدة البيانات. يرجى التأكد من إضافة معرف المدير إلى مجموعة admins في Firestore.'
        );
      }
    );
    return () => unsub();
  }, [hasAdminFirestoreDoc]);

  const handleGenerateProCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generatingPro) return;
    const safeQuantity = Math.max(1, Math.min(50, Math.floor(Number(quantityInput) || 1)));
    setQuantityInput(safeQuantity);
    setGeneratingPro(true);
    setProError('');
    setSupabaseRlsWarning('');

    const authHeader = await getOwnerBearerHeader();
    let createdOnServer = false;
    let candidateBatch: ProLicenseCode[] = [];

    try {
      if (authHeader) {
        try {
          const res = await fetch('/api/owner/codes', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
            },
            body: JSON.stringify({
              accountType: selectedAccountType,
              allowed_level: selectedAllowedLevel,
              duration: selectedDuration,
              quantity: safeQuantity,
              buyerName: buyerNameInput.trim(),
              buyerNote: buyerNoteInput.trim(),
              skipSupabaseInsert: true,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              code?: ProLicenseCode;
              codes?: ProLicenseCode[];
            };
            const list =
              Array.isArray(data.codes) && data.codes.length > 0
                ? data.codes
                : data.code
                ? [data.code]
                : [];
            if (list.length > 0) {
              candidateBatch = list;
              createdOnServer = true;
            }
          }
        } catch {
          // Fall through to client-side candidate generation, still inserting directly to Supabase
        }
      }

      if (candidateBatch.length === 0) {
        const durationLabel =
          DURATION_OPTIONS.find((d) => d.id === selectedDuration)?.label || 'سنة دراسية كاملة';
        const levelObj =
          selectedAllowedLevel === 'all'
            ? null
            : SCHOOL_GRADES.find((g) => g.id === selectedAllowedLevel);
        const prefix =
          selectedAccountType === 'student'
            ? 'STUD'
            : selectedAccountType === 'all'
            ? 'RAFIQ'
            : 'PROF';
        const existingSet = new Set(proCodes.map((c) => c.code.toUpperCase()));
        const nowIso = new Date().toISOString();

        for (let i = 0; i < safeQuantity; i++) {
          let code = '';
          for (let attempt = 0; attempt < 25; attempt++) {
            const candidate = `${prefix}-${generateCryptoCodeSuffix(4)}-${generateCryptoCodeSuffix(4)}`;
            if (!existingSet.has(candidate)) {
              code = candidate;
              existingSet.add(candidate);
              break;
            }
          }
          if (!code) {
            code = `${prefix}-${generateCryptoCodeSuffix(4)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
          }
          candidateBatch.push({
            code,
            accountType: selectedAccountType,
            allowed_level: selectedAllowedLevel,
            allowedLevelLabel:
              selectedAllowedLevel === 'all'
                ? 'جميع المستويات (9 مستويات)'
                : levelObj?.label || selectedAllowedLevel,
            duration: selectedDuration,
            durationLabel,
            status: 'unused',
            buyerName: buyerNameInput.trim(),
            buyerNote: buyerNoteInput.trim(),
            createdAt: nowIso,
            activatedAt: null,
            expiresAt: null,
            revokedAt: null,
          });
        }
      }

      // Immediately insert into Supabase activation_codes using allowed_level/level (1AP..5AP, 1AM..4AM, ALL)
      const supabaseRows = candidateBatch.map((item) => {
        const rawLvl = item.allowed_level || selectedAllowedLevel;
        const levelValue =
          rawLvl === 'all' ? 'ALL' : gradeIdToLevelCode(rawLvl) || String(rawLvl).toUpperCase();
        const acct = resolveAccountType(item);
        return {
          code: item.code,
          role: acct === 'student' ? 'student' : acct === 'all' ? 'all' : 'teacher',
          levelValue,
          status: 'unused',
        };
      });

      const { error: sbInsertErr } = await insertActivationCodesSafe(supabaseRows);

      if (sbInsertErr) {
        // Roll back temporary server metadata records so nothing stays half-saved
        if (createdOnServer && authHeader) {
          await Promise.allSettled(
            candidateBatch.map((item) =>
              fetch(`/api/owner/codes/${encodeURIComponent(item.code)}`, {
                method: 'DELETE',
                headers: { Authorization: authHeader },
              })
            )
          );
        }

        const msg = sbInsertErr.message || 'Supabase insert error';
        setLastProBatch([]);
        setProError(
          `فشل حفظ الكود في قاعدة بيانات Supabase (${msg}). لم يتم حفظ الكود محلياً ولن يعمل عند المستخدمين حتى ينجح الحفظ في Supabase.`
        );
        if (msg.toLowerCase().includes('row-level security') || sbInsertErr.code === '42501') {
          setSupabaseRlsWarning(
            'قاعدة Supabase ترفض الإدراج بسبب سياسة الأمان (RLS Policy) على جدول activation_codes. نفّذ الأمر التالي في SQL Editor داخل لوحة Supabase لتفعيل الإدراج:'
          );
        }
        return;
      }

      setLastProBatch(candidateBatch);
      setBuyerNameInput('');
      setBuyerNoteInput('');
      await fetchProCodes();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ غير متوقع أثناء الاتصال بـ Supabase';
      setLastProBatch([]);
      setProError(
        `فشل توليد وحفظ الكود في قاعدة بيانات Supabase: ${msg}`
      );
    } finally {
      setGeneratingPro(false);
    }
  };

  const resolveLevelLabel = (item: Pick<ProLicenseCode, 'allowed_level' | 'allowedLevelLabel'>): string => {
    if (item.allowedLevelLabel) return item.allowedLevelLabel;
    if (!item.allowed_level || item.allowed_level === 'all') return 'جميع المستويات (قديم)';
    return SCHOOL_GRADES.find((g) => g.id === item.allowed_level)?.label || item.allowed_level;
  };

  const buildWhatsAppMessage = (item: ProLicenseCode): string => {
    const acctType = resolveAccountType(item);
    const isStudent = acctType === 'student';
    const levelLabel = resolveLevelLabel(item);
    const greeting = item.buyerName
      ? isStudent
        ? `مرحباً ${item.buyerName} 👋`
        : `مرحباً أستاذ(ة) ${item.buyerName} 👋`
      : isStudent
      ? 'مرحباً تلميذنا النجيب 👋'
      : 'مرحباً أستاذنا الفاضل 👋';
    const spaceDesc = isStudent
      ? 'فضاء التلميذ (ملخصات الحفظ + التمارين بالحل + اشرح لي بالصور)'
      : acctType === 'teacher'
      ? 'فضاء الأستاذ (المذكرات + الاختبارات + الكراس اليومي)'
      : 'فضاء الأستاذ والتلميذ';
    const appLink = typeof window !== 'undefined' ? window.location.origin : '';
    return [
      greeting,
      `تم إصدار كود تفعيل اشتراكك في منصة «رفيق الأستاذ الذكي» — ${spaceDesc}!`,
      `🎓 المستوى المخصص: ${levelLabel}`,
      `🔑 كود التفعيل الخاص بك: ${item.code}`,
      `⏳ مدة الاشتراك: ${item.durationLabel}`,
      appLink ? `🌐 رابط التطبيق: ${appLink}` : '',
      `📌 طريقة التفعيل: افتح الرابط واضغط على زر «تفعيل الاشتراك» في الأعلى ثم ألصق الكود لفتح مستوى (${levelLabel}) فوراً.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyProCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedKey(code);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyWhatsAppMessage = async (item: ProLicenseCode) => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppMessage(item));
      setCopiedWhatsAppKey(item.code);
      setTimeout(() => setCopiedWhatsAppKey(null), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyBatchCodes = async (items: ProLicenseCode[]) => {
    try {
      const text = items.map((i) => i.code).join('\n');
      await navigator.clipboard.writeText(text);
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleToggleRevokeProCode = async (item: ProLicenseCode) => {
    if (proBusyCode) return;
    setProBusyCode(item.code);
    setProError('');
    try {
      const authHeader = await getOwnerBearerHeader();
      const action = item.status === 'revoked' ? 'restore' : 'revoke';
      const targetNextStatus: ProLicenseStatus =
        action === 'revoke' ? 'revoked' : item.boundDeviceId ? 'active' : 'unused';

      const { error: sbErr } = await supabase
        .from('activation_codes')
        .update({ status: targetNextStatus })
        .eq('code', item.code);

      if (sbErr) {
        setProError(`تعذر تحديث حالة الكود في Supabase: ${sbErr.message}`);
        return;
      }

      if (authHeader) {
        await fetch(`/api/owner/codes/${encodeURIComponent(item.code)}/${action}`, {
          method: 'POST',
          headers: { Authorization: authHeader },
        }).catch(() => null);
      }

      setLastProBatch((prev) =>
        prev.map((c) => (c.code === item.code ? { ...c, status: targetNextStatus } : c))
      );
      await fetchProCodes();
    } catch {
      setProError('تعذر تحديث حالة الكود في قاعدة بيانات Supabase.');
    } finally {
      setProBusyCode(null);
    }
  };

  const handleDeleteProCode = async (code: string) => {
    if (proBusyCode) return;
    setProBusyCode(code);
    setProError('');
    try {
      const { error: sbErr } = await supabase
        .from('activation_codes')
        .delete()
        .eq('code', code);

      if (sbErr) {
        setProError(`تعذر حذف الكود من Supabase: ${sbErr.message}`);
        return;
      }

      const authHeader = await getOwnerBearerHeader();
      if (authHeader) {
        await fetch(`/api/owner/codes/${encodeURIComponent(code)}`, {
          method: 'DELETE',
          headers: { Authorization: authHeader },
        }).catch(() => null);
      }

      setLastProBatch((prev) => prev.filter((c) => c.code !== code));
      await fetchProCodes();
    } catch {
      setProError('تعذر حذف الكود من قاعدة بيانات Supabase.');
    } finally {
      setProBusyCode(null);
    }
  };

  // Legacy per-grade Firestore code helpers
  const availableCodesCount = codes.filter((c) => c.status === 'available').length;
  const usedCodesCount = codes.filter((c) => c.status === 'used').length;

  const filteredCodes = codes.filter((c) => {
    const resolvedScope: SpaceScope = c.codeScope || 'teacher';
    if (codeStatusFilter !== 'all' && c.status !== codeStatusFilter) return false;
    if (codeScopeFilter !== 'all' && resolvedScope !== codeScopeFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        c.code.toLowerCase().includes(q) ||
        c.gradeLabel.toLowerCase().includes(q) ||
        (c.usedByName || '').toLowerCase().includes(q) ||
        (c.usedBySchool || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleGenerateCode = async () => {
    if (generatingCode || !hasAdminFirestoreDoc) return;
    const grade = SCHOOL_GRADES.find((g) => g.id === targetGradeId) || SCHOOL_GRADES[0];
    setGeneratingCode(true);
    const codePrefix = targetScope === 'student' ? `DZ-STU-${grade.codePrefix}` : `DZ-${grade.codePrefix}`;

    try {
      let uniqueCode = '';
      for (let attempt = 0; attempt < 5; attempt++) {
        const randNum = Math.floor(1000 + Math.random() * 9000);
        const candidate = `${codePrefix}-${randNum}`;
        const existingSnap = await getDoc(doc(db, 'activation_codes', candidate));
        if (!existingSnap.exists()) {
          uniqueCode = candidate;
          break;
        }
      }
      if (!uniqueCode) {
        const suffix = Date.now().toString().slice(-5);
        uniqueCode = `${codePrefix}-${suffix}`;
      }

      const payload: ActivationCode = {
        code: uniqueCode,
        gradeId: grade.id,
        gradeLabel: grade.label,
        codeScope: targetScope,
        status: 'available',
        createdBy: adminUid,
      };

      await setDoc(doc(db, 'activation_codes', uniqueCode), {
        ...payload,
        createdAt: serverTimestamp(),
      });

      setLastGeneratedCode(payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'activation_codes');
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDeleteCode = async (code: string) => {
    if (busyId || !hasAdminFirestoreDoc) return;
    setBusyId(code);
    try {
      await deleteDoc(doc(db, 'activation_codes', code));
      if (lastGeneratedCode?.code === code) {
        setLastGeneratedCode(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `activation_codes/${code}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTeacherGrade = async (teacher: UserProfile, gradeId: GradeId) => {
    if (busyId || !hasAdminFirestoreDoc) return;
    setBusyId(`${teacher.uid}_${gradeId}`);
    try {
      const current = teacher.unlockedGrades ?? [];
      const exists = current.includes(gradeId);
      const nextGrades = exists
        ? current.filter((g) => g !== gradeId)
        : [...current, gradeId];

      await updateDoc(doc(db, 'users', teacher.uid), {
        unlockedGrades: nextGrades,
        subscriptionStatus: nextGrades.length > 0 ? 'active' : 'free',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${teacher.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAdminFirestoreDoc) {
      setSettingsSavedMsg('حفظ إعدادات Firestore يتطلب تسجيل الدخول بحساب Google المصرّح.');
      return;
    }
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      await setDoc(doc(db, 'app_settings', 'payment_config'), {
        priceDzd: Number(priceDzd) || 2000,
        instructions: instructions.trim(),
        facebookUrl: facebookUrl.trim(),
        whatsappUrl: whatsappUrl.trim(),
        updatedAt: serverTimestamp(),
      });
      setSettingsSavedMsg('تم حفظ إعدادات التواصل والروابط بنجاح.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_settings/payment_config');
    } finally {
      setSavingSettings(false);
    }
  };

  const unusedProCount = proCodes.filter((c) => c.status === 'unused').length;
  const activeProCount = proCodes.filter((c) => c.status === 'active').length;
  const revokedProCount = proCodes.filter((c) => c.status === 'revoked').length;
  const teacherProCount = proCodes.filter((c) => resolveAccountType(c) === 'teacher').length;
  const studentProCount = proCodes.filter((c) => resolveAccountType(c) === 'student').length;

  const filteredProCodes = proCodes.filter((c) => {
    if (proStatusFilter !== 'all' && c.status !== proStatusFilter) return false;
    if (proTypeFilter !== 'all') {
      const acct = resolveAccountType(c);
      if (acct !== proTypeFilter && acct !== 'all') return false;
    }
    if (proLevelFilter !== 'all' && c.allowed_level !== proLevelFilter) return false;
    if (proSearch.trim()) {
      const q = proSearch.toLowerCase();
      return (
        c.code.toLowerCase().includes(q) ||
        (c.allowedLevelLabel || '').toLowerCase().includes(q) ||
        (c.buyerName || '').toLowerCase().includes(q) ||
        (c.buyerNote || '').toLowerCase().includes(q) ||
        (c.boundEmail || '').toLowerCase().includes(q) ||
        (c.boundDeviceId || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#065F46] flex items-center gap-2">
            <Crown className="w-6 h-6 text-[#D97706]" />
            <span>لوحة تحكم المالك ومولّد أكواد التفعيل</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#52605B]">
            توليد أكواد الأساتذة (PROF-XXXX-XXXX) وأكواد التلاميذ (STUD-XXXX-XXXX) ومتابعة التفعيل أو الإيقاف في أي وقت.
          </p>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3EFE6] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setActiveTab('pro')}
            className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'pro'
                ? 'bg-white text-[#065F46] shadow-sm'
                : 'text-[#52605B] hover:text-[#1A2421]'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>مولّد الأكواد ({proCodes.length})</span>
          </button>

          {hasAdminFirestoreDoc && (
            <button
              type="button"
              onClick={() => setActiveTab('codes')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'codes'
                  ? 'bg-white text-[#065F46] shadow-sm'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              <span>أكواد المستوى ({codes.length})</span>
            </button>
          )}

          {hasAdminFirestoreDoc && (
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'bg-white text-[#065F46] shadow-sm'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>إعدادات التواصل</span>
            </button>
          )}

          {users.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('legacy_users')}
              className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'legacy_users'
                  ? 'bg-white text-[#065F46] shadow-sm'
                  : 'text-[#52605B] hover:text-[#1A2421]'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>حسابات سابقة ({users.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 0: Pro License Key Generator (RAFIQ-XXXX-XXXX) */}
      {activeTab === 'pro' && (
        <div className="space-y-5">
          {proError && (
            <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#DC2626]/30 text-xs sm:text-sm text-[#991B1B]">
              {proError}
            </div>
          )}

          {supabaseRlsWarning && (
            <div className="p-3.5 rounded-2xl bg-[#FEF3C7]/80 border border-[#D97706]/40 text-xs text-[#78350F] space-y-1.5">
              <div className="font-bold">{supabaseRlsWarning}</div>
              <pre
                dir="ltr"
                className="p-2 rounded-lg bg-white/80 border border-[#D97706]/30 font-mono text-[11px] overflow-x-auto text-left select-all"
              >
                {`CREATE POLICY "Allow insert activation_codes" ON public.activation_codes FOR INSERT TO anon, authenticated WITH CHECK (true);`}
              </pre>
            </div>
          )}

          {/* Pro KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">إجمالي المفاتيح</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1A2421] mt-1">
                {proCodes.length}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">جاهزة للتسليم (unused)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#065F46] mt-1">
                {unusedProCount}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">مفعّلة (active)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1D4ED8] mt-1">
                {activeProCount}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">موقوفة (revoked)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#DC2626] mt-1">
                {revokedProCount}
              </div>
            </div>
          </div>

          {/* Dual-Role Pro License Key Generator Card */}
          <form
            onSubmit={handleGenerateProCode}
            className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="space-y-1">
              <h3 className="font-serif text-lg font-bold text-[#065F46] flex items-center gap-2">
                <Plus className="w-5 h-5" />
                <span>مولّد أكواد الأساتذة والتلاميذ (PROF / STUD)</span>
              </h3>
              <p className="text-xs text-[#52605B]">
                اختر نوع الحساب والمدة والعدد لتوليد كود واحد أو عدة أكواد دفعة واحدة. يرتبط كل كود بجهاز المستخدم تلقائياً عند أول تفعيل.
              </p>
            </div>

            {/* 1. Account Type (نوع الحساب) */}
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-2">
                نوع الحساب (Account Type)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedAccountType('teacher')}
                  className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                    selectedAccountType === 'teacher'
                      ? 'bg-[#065F46] text-white border-[#065F46] shadow-sm'
                      : 'bg-[#FAF8F5] text-[#1A2421] border-[#D6CFC0] hover:border-[#065F46]'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <div className="text-right">
                    <div>أستاذ (Teacher)</div>
                    <div className="text-[10px] font-mono opacity-80" dir="ltr">PROF-XXXX-XXXX</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedAccountType('student')}
                  className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                    selectedAccountType === 'student'
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm'
                      : 'bg-[#FAF8F5] text-[#1A2421] border-[#D6CFC0] hover:border-[#1D4ED8]'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <div className="text-right">
                    <div>تلميذ (Student)</div>
                    <div className="text-[10px] font-mono opacity-80" dir="ltr">STUD-XXXX-XXXX</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedAccountType('all')}
                  className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                    selectedAccountType === 'all'
                      ? 'bg-[#B45309] text-white border-[#B45309] shadow-sm'
                      : 'bg-[#FAF8F5] text-[#1A2421] border-[#D6CFC0] hover:border-[#B45309]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <div className="text-right">
                    <div>شامل (أستاذ + تلميذ)</div>
                    <div className="text-[10px] font-mono opacity-80" dir="ltr">RAFIQ-XXXX-XXXX</div>
                  </div>
                </button>
              </div>
            </div>

            {/* 2. Educational Level (المستوى الدراسي المخصص: مستوى واحد أو ALL) */}
            <div>
              <label
                htmlFor="owner-allowed-level-select"
                className="block text-xs font-semibold text-[#1A2421] mb-1.5"
              >
                المستوى الدراسي المخصص (allowed_level — مستوى واحد أو ALL لجميع المستويات الـ 9)
              </label>
              <select
                id="owner-allowed-level-select"
                required
                value={selectedAllowedLevel}
                onChange={(e) =>
                  setSelectedAllowedLevel(
                    e.target.value === 'all' ? 'all' : (e.target.value as GradeId)
                  )
                }
                className="w-full min-h-[46px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs sm:text-sm font-semibold text-[#1A2421] focus:outline-none focus:border-[#065F46]"
              >
                <option value="all">ALL — فتح جميع المستويات الـ 9 (الابتدائي + المتوسط)</option>
                {SCHOOL_GRADES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.codePrefix} — {g.label} ({g.cycle})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#52605B] mt-1">
                إذا اخترت مستوى واحداً (مثل 1AM أو 4AP) يفتح هذا المستوى فقط، وإذا اخترت ALL تُفتح جميع المستويات التسعة.
              </p>
            </div>

            {/* 3. Duration (المدة) */}
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-2">
                المدة (Duration)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedDuration(opt.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors flex flex-col items-center justify-center ${
                      selectedDuration === opt.id
                        ? selectedAccountType === 'student'
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-[#065F46] text-white border-[#065F46]'
                        : 'bg-[#FAF8F5] text-[#1A2421] border-[#D6CFC0] hover:border-[#065F46]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-80 font-mono">{opt.enLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Quantity (العدد) + Optional Buyer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  العدد (Quantity: 1 – 50)
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 3, 5, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuantityInput(preset)}
                      className={`min-h-[44px] min-w-[38px] px-2.5 rounded-xl border text-xs font-mono font-bold transition-colors ${
                        quantityInput === preset
                          ? 'bg-[#D97706] text-white border-[#D97706]'
                          : 'bg-[#FAF8F5] text-[#1A2421] border-[#D6CFC0] hover:border-[#D97706]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quantityInput}
                    onChange={(e) =>
                      setQuantityInput(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                    }
                    aria-label="عدد الأكواد"
                    className="w-20 min-h-[44px] px-2.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono font-bold text-center focus:outline-none focus:border-[#065F46]"
                  />
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  اسم المشتري / المؤسسة (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={buyerNameInput}
                  onChange={(e) => setBuyerNameInput(e.target.value)}
                  placeholder="مثال: الأستاذ أحمد بن علي"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  ملاحظة / هاتف / طريقة الدفع (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={buyerNoteInput}
                  onChange={(e) => setBuyerNoteInput(e.target.value)}
                  placeholder="مثال: بريدي موب - واتساب 055..."
                  className="w-full min-h-[44px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={generatingPro}
              className={`w-full sm:w-auto min-h-[48px] px-6 py-2.5 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-2 ${
                selectedAccountType === 'student'
                  ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                  : 'bg-[#065F46] hover:bg-[#047857]'
              }`}
            >
              {generatingPro ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>
                {generatingPro
                  ? 'جاري التوليد...'
                  : quantityInput > 1
                  ? `توليد ${quantityInput} أكواد (${selectedAccountType === 'student' ? 'تلميذ' : 'أستاذ'})`
                  : `توليد كود ${selectedAccountType === 'student' ? 'تلميذ (STUD)' : 'أستاذ (PROF)'}`}
              </span>
            </button>

            {lastProBatch.length > 0 && (
              <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#065F46]/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#065F46] font-bold">
                    تم توليد {lastProBatch.length === 1 ? 'كود واحد' : `${lastProBatch.length} أكواد`} (
                    {resolveAccountType(lastProBatch[0]) === 'student' ? 'تلميذ' : 'أستاذ'} —{' '}
                    {resolveLevelLabel(lastProBatch[0])} — {lastProBatch[0].durationLabel})
                    {lastProBatch[0].buyerName ? ` — لـ: ${lastProBatch[0].buyerName}` : ''}:
                  </span>

                  {lastProBatch.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleCopyBatchCodes(lastProBatch)}
                      className="min-h-[36px] px-3 py-1 bg-white hover:bg-[#FAF8F5] border border-[#065F46]/40 text-[#065F46] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                    >
                      {copiedBatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedBatch ? 'تم نسخ جميع الأكواد' : `نسخ كل الأكواد (${lastProBatch.length})`}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {lastProBatch.map((created) => (
                    <div
                      key={created.code}
                      className="p-3 rounded-xl bg-white border border-[#065F46]/20 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                    >
                      <span
                        dir="ltr"
                        className="inline-block font-mono text-lg sm:text-xl font-bold tracking-wider text-[#1A2421]"
                      >
                        {created.code}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyProCode(created.code)}
                          className="min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#065F46]/30 text-[#065F46] text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                        >
                          {copiedKey === created.code ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>نسخ الكود</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyWhatsAppMessage(created)}
                          className="min-h-[38px] px-3.5 py-1.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                        >
                          {copiedWhatsAppKey === created.code ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>تم نسخ الكود والرسالة ✓</span>
                            </>
                          ) : (
                            <>
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>نسخ الكود والرسالة</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>

          {/* Pro License Codes Management Table */}
          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl">
                  {(['all', 'unused', 'active', 'revoked'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setProStatusFilter(st)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                        proStatusFilter === st
                          ? 'bg-[#065F46] text-white'
                          : 'text-[#52605B] hover:text-[#1A2421]'
                      }`}
                    >
                      {st === 'all' && `الكل (${proCodes.length})`}
                      {st === 'unused' && `غير مستخدم (${unusedProCount})`}
                      {st === 'active' && `مفعّل (${activeProCount})`}
                      {st === 'revoked' && `موقوف (${revokedProCount})`}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setProTypeFilter('all')}
                    className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      proTypeFilter === 'all'
                        ? 'bg-[#D97706] text-white'
                        : 'text-[#52605B] hover:text-[#1A2421]'
                    }`}
                  >
                    كل الأنواع
                  </button>
                  <button
                    type="button"
                    onClick={() => setProTypeFilter('teacher')}
                    className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      proTypeFilter === 'teacher'
                        ? 'bg-[#065F46] text-white'
                        : 'text-[#52605B] hover:text-[#1A2421]'
                    }`}
                  >
                    أستاذ ({teacherProCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProTypeFilter('student')}
                    className={`min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      proTypeFilter === 'student'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#52605B] hover:text-[#1A2421]'
                    }`}
                  >
                    تلميذ ({studentProCount})
                  </button>
                </div>
                <select
                  aria-label="تصفية حسب المستوى"
                  value={proLevelFilter}
                  onChange={(e) => setProLevelFilter(e.target.value as 'all' | GradeId)}
                  className="min-h-[40px] px-2.5 py-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl text-xs font-medium text-[#1A2421] focus:outline-none focus:border-[#065F46]"
                >
                  <option value="all">كل المستويات</option>
                  {SCHOOL_GRADES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.shortLabel} ({g.codePrefix})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 w-full xl:w-auto">
                <div className="relative flex-1 xl:w-72">
                  <Search className="w-4 h-4 text-[#52605B] absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={proSearch}
                    onChange={(e) => setProSearch(e.target.value)}
                    placeholder="بحث بالكود أو المستوى أو المشتري..."
                    className="w-full min-h-[40px] pr-9 pl-3 py-1.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs focus:outline-none focus:border-[#065F46]"
                  />
                </div>
                <button
                  type="button"
                  disabled={proLoading}
                  onClick={() => fetchProCodes()}
                  className="min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${proLoading ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>
            </div>

            {proLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-[#52605B]">
                <Loader2 className="w-4 h-4 animate-spin text-[#065F46]" />
                <span>جاري تحميل سجل الأكواد...</span>
              </div>
            ) : filteredProCodes.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#52605B]">
                لا توجد أكواد مطابقة حالياً. اختر نوع الحساب والمستوى والمدة والعدد ثم اضغط «توليد كود».
              </div>
            ) : (
              <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto">
                <table className="w-full min-w-[860px] text-right text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E5DFD3] text-[#52605B] text-[11px] sm:text-xs">
                      <th className="p-2.5 sm:p-3 font-semibold">الكود</th>
                      <th className="p-2.5 sm:p-3 font-semibold">نوع الحساب</th>
                      <th className="p-2.5 sm:p-3 font-semibold">المستوى المخصص</th>
                      <th className="p-2.5 sm:p-3 font-semibold">المدة</th>
                      <th className="p-2.5 sm:p-3 font-semibold">الحالة</th>
                      <th className="p-2.5 sm:p-3 font-semibold">المشتري / الارتباط</th>
                      <th className="p-2.5 sm:p-3 font-semibold text-left">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD3]">
                    {filteredProCodes.map((item) => {
                      const isRevoked = item.status === 'revoked';
                      const isActive = item.status === 'active';
                      const acctType = resolveAccountType(item);
                      const levelLabel = resolveLevelLabel(item);
                      return (
                        <tr key={item.code} className="hover:bg-[#FAF8F5]/60">
                          <td className="p-2.5 sm:p-3 font-mono font-bold text-[#1A2421] text-xs" dir="ltr">
                            <span className="inline-block text-left">{item.code}</span>
                          </td>
                          <td className="p-2.5 sm:p-3 text-xs">
                            {acctType === 'student' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded-md">
                                <GraduationCap className="w-3.5 h-3.5" />
                                <span>تلميذ</span>
                              </span>
                            ) : acctType === 'teacher' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#065F46] bg-[#ECFDF5] px-2 py-0.5 rounded-md">
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>أستاذ</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#B45309] bg-[#FEF3C7] px-2 py-0.5 rounded-md">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>شامل</span>
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 sm:p-3 text-xs">
                            <span className="inline-flex items-center font-semibold text-[#1A2421] bg-[#FAF8F5] border border-[#E5DFD3] px-2 py-0.5 rounded-md whitespace-nowrap">
                              {levelLabel}
                            </span>
                          </td>
                          <td className="p-2.5 sm:p-3 text-xs font-semibold text-[#1A2421]">
                            <div>{item.durationLabel}</div>
                            {item.expiresAt && (
                              <div className="text-[10px] text-[#52605B] font-mono">
                                ينتهي: {new Date(item.expiresAt).toLocaleDateString('en-GB')}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 sm:p-3 text-xs">
                            {isRevoked ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#DC2626] bg-[#FEF2F2] px-2 py-0.5 rounded-md">
                                <Ban className="w-3 h-3" />
                                <span>موقوف</span>
                              </span>
                            ) : isActive ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded-md">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>مفعّل</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#065F46] bg-[#ECFDF5] px-2 py-0.5 rounded-md">
                                <KeyRound className="w-3 h-3" />
                                <span>غير مستخدم</span>
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 sm:p-3 text-xs text-[#52605B] space-y-0.5">
                            {item.buyerName && (
                              <div className="font-semibold text-[#1A2421]">{item.buyerName}</div>
                            )}
                            {item.buyerNote && <div className="text-[11px]">{item.buyerNote}</div>}
                            {item.boundEmail && (
                              <div className="text-[11px] font-mono text-[#1D4ED8]">{item.boundEmail}</div>
                            )}
                            {item.boundDeviceId && (
                              <div className="text-[10px] font-mono text-[#52605B]/80">
                                جهاز: {item.boundDeviceId.slice(0, 14)}…
                              </div>
                            )}
                            {!item.buyerName && !item.buyerNote && !item.boundEmail && !item.boundDeviceId && '—'}
                          </td>
                          <td className="p-2.5 sm:p-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyWhatsAppMessage(item)}
                                title="نسخ الكود والرسالة"
                                className="min-h-[32px] px-2.5 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                {copiedWhatsAppKey === item.code ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>تم النسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>نسخ الكود والرسالة</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={proBusyCode === item.code}
                                onClick={() => handleToggleRevokeProCode(item)}
                                title={isRevoked ? 'إعادة تفعيل الكود' : 'إيقاف الكود'}
                                className={`min-h-[32px] px-2.5 py-1 border text-[11px] font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap ${
                                  isRevoked
                                    ? 'bg-[#ECFDF5] border-[#065F46]/30 text-[#065F46] hover:bg-[#D1FAE5]'
                                    : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#DC2626] hover:bg-[#FEE2E2]'
                                }`}
                              >
                                {isRevoked ? (
                                  <>
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>تفعيل الكود</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>إيقاف الكود</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={proBusyCode === item.code}
                                onClick={() => handleDeleteProCode(item.code)}
                                aria-label="حذف الكود"
                                className="min-h-[32px] min-w-[32px] p-1 text-[#52605B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Legacy Per-Grade Firestore Codes */}
      {activeTab === 'codes' && hasAdminFirestoreDoc && (
        <div className="space-y-5">
          {codesLoadError && (
            <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#DC2626]/30 text-xs sm:text-sm text-[#991B1B]">
              {codesLoadError}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">إجمالي الأكواد المولّدة</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1A2421] mt-1">
                {codes.length}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">أكواد متاحة للبيع</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#065F46] mt-1">
                {availableCodesCount}
              </div>
            </div>
            <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
              <div className="text-xs text-[#52605B]">أكواد تم استخدامها</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#52605B] mt-1">
                {usedCodesCount}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-serif text-lg font-bold text-[#065F46] flex items-center gap-2">
                <Plus className="w-5 h-5" />
                <span>توليد كود لمستوى دراسي محدد</span>
              </h3>
              <p className="text-xs text-[#52605B]">
                اختر الفضاء (أستاذ أو تلميذ) ثم المستوى الدراسي واضغط «توليد كود» لإنشاء كود عشوائي فريد.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTargetScope('teacher')}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                  targetScope === 'teacher'
                    ? 'bg-[#065F46] text-white border-[#065F46]'
                    : 'bg-[#FAF8F5] text-[#52605B] border-[#D6CFC0] hover:text-[#1A2421]'
                }`}
              >
                <span>👨‍🏫 كود فضاء الأستاذ</span>
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('student')}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                  targetScope === 'student'
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-[#FAF8F5] text-[#52605B] border-[#D6CFC0] hover:text-[#1A2421]'
                }`}
              >
                <span>🎓 كود فضاء التلميذ</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-8">
                <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                  المستوى / السنة الدراسية المخصصة للكود
                </label>
                <select
                  value={targetGradeId}
                  onChange={(e) => setTargetGradeId(e.target.value as GradeId)}
                  className="w-full min-h-[46px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-semibold focus:outline-none focus:border-[#065F46]"
                >
                  {SCHOOL_GRADES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label} — ({g.cycle})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <button
                  type="button"
                  disabled={generatingCode}
                  onClick={handleGenerateCode}
                  className={`w-full min-h-[46px] px-5 py-2.5 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 ${
                    targetScope === 'student'
                      ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                      : 'bg-[#065F46] hover:bg-[#047857]'
                  }`}
                >
                  {generatingCode ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>
                    {generatingCode
                      ? 'جاري التوليد...'
                      : targetScope === 'student'
                      ? 'توليد كود تلميذ'
                      : 'توليد كود أستاذ'}
                  </span>
                </button>
              </div>
            </div>

            {lastGeneratedCode && (
              <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#065F46]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-xs text-[#065F46] font-semibold block">
                    تم توليد كود {lastGeneratedCode.codeScope === 'student' ? 'فضاء التلميذ' : 'فضاء الأستاذ'} لـ ({lastGeneratedCode.gradeLabel}):
                  </span>
                  <span
                    dir="ltr"
                    className="inline-block font-mono text-xl font-bold tracking-wider text-[#1A2421]"
                  >
                    {lastGeneratedCode.code}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCode(lastGeneratedCode.code)}
                  className="min-h-[42px] px-4 py-2 bg-[#065F46] hover:bg-[#047857] text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  {copiedCode === lastGeneratedCode.code ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>تم نسخ الكود</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>نسخ الكود</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl">
                  {(['all', 'available', 'used'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCodeStatusFilter(tab)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                        codeStatusFilter === tab
                          ? 'bg-[#065F46] text-white'
                          : 'text-[#52605B] hover:text-[#1A2421]'
                      }`}
                    >
                      {tab === 'all' && `الكل (${codes.length})`}
                      {tab === 'available' && `متاح (${availableCodesCount})`}
                      {tab === 'used' && `تم استخدامه (${usedCodesCount})`}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E5DFD3] rounded-xl">
                  {(['all', 'teacher', 'student'] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setCodeScopeFilter(sc)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                        codeScopeFilter === sc
                          ? 'bg-[#1E293B] text-white'
                          : 'text-[#52605B] hover:text-[#1A2421]'
                      }`}
                    >
                      {sc === 'all' && 'كل الفضاءات'}
                      {sc === 'teacher' && '👨‍🏫 الأساتذة'}
                      {sc === 'student' && '🎓 التلاميذ'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="w-4 h-4 text-[#52605B] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="بحث بالكود أو السنة أو اسم المستخدم..."
                  className="w-full min-h-[40px] pr-9 pl-3 py-1.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs focus:outline-none focus:border-[#065F46]"
                />
              </div>
            </div>

            {filteredCodes.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#52605B]">
                لا توجد أكواد مطابقة حالياً. اختر الفضاء والمستوى واضغط «توليد كود» للبدء.
              </div>
            ) : (
              <div className="border border-[#E5DFD3] rounded-xl overflow-hidden">
                <table className="w-full table-fixed break-words [overflow-wrap:anywhere] text-right text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8F5] border-b border-[#E5DFD3] text-[#52605B] text-[11px] sm:text-xs">
                      <th className="p-2.5 sm:p-3 w-[26%] font-semibold">كود التفعيل</th>
                      <th className="p-2.5 sm:p-3 w-[14%] font-semibold">الفضاء</th>
                      <th className="p-2.5 sm:p-3 w-[20%] font-semibold">المستوى</th>
                      <th className="p-2.5 sm:p-3 w-[12%] font-semibold">الحالة</th>
                      <th className="p-2.5 sm:p-3 w-[14%] font-semibold hidden sm:table-cell">المستخدم</th>
                      <th className="p-2.5 sm:p-3 w-[14%] font-semibold text-left">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD3]">
                    {filteredCodes.map((c) => {
                      const isAvailable = c.status === 'available';
                      const scope: SpaceScope = c.codeScope || 'teacher';
                      return (
                        <tr key={c.code} className="hover:bg-[#FAF8F5]/60">
                          <td className="p-2 sm:p-3 font-mono font-bold text-[#1A2421] text-[11px] sm:text-xs" dir="ltr">
                            <span className="inline-block text-left break-all">{c.code}</span>
                          </td>
                          <td className="p-2 sm:p-3 text-[11px] sm:text-xs font-bold">
                            <span className={scope === 'student' ? 'text-[#1D4ED8]' : 'text-[#065F46]'}>
                              {scope === 'student' ? '🎓 تلميذ' : '👨‍🏫 أستاذ'}
                            </span>
                          </td>
                          <td className="p-2 sm:p-3 font-semibold text-[#1A2421] text-[11px] sm:text-xs">
                            {c.gradeLabel}
                          </td>
                          <td className="p-2 sm:p-3 text-[11px] sm:text-xs">
                            {isAvailable ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#065F46]">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>متاح</span>
                              </span>
                            ) : (
                              <span className="font-medium text-[#52605B]">مستخدم</span>
                            )}
                          </td>
                          <td className="p-2 sm:p-3 text-xs text-[#52605B] hidden sm:table-cell">
                            {c.usedByName
                              ? `${c.usedByName}${c.usedBySchool ? ` (${c.usedBySchool})` : ''}`
                              : '—'}
                          </td>
                          <td className="p-2 sm:p-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleCopyCode(c.code)}
                                className="min-h-[32px] px-2 py-1 bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#D6CFC0] text-[#065F46] text-[11px] font-semibold rounded-lg inline-flex items-center gap-1"
                              >
                                {copiedCode === c.code ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">نُسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">نسخ</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={busyId === c.code}
                                onClick={() => handleDeleteCode(c.code)}
                                aria-label="حذف الكود"
                                className="min-h-[32px] min-w-[32px] p-1 text-[#52605B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Contact Links & Pricing Settings */}
      {activeTab === 'settings' && hasAdminFirestoreDoc && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-[#E5DFD3] rounded-2xl p-5 sm:p-6 max-w-xl space-y-4"
        >
          <h3 className="font-serif text-lg font-bold text-[#065F46]">
            إعدادات العرض والتواصل الخاص
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              سعر السنة الدراسية الواحدة (دج)
            </label>
            <input
              type="number"
              required
              value={priceDzd}
              onChange={(e) => setPriceDzd(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
              الرسالة الظاهرة في نافذة التفعيل
            </label>
            <textarea
              rows={3}
              required
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                رابط صفحة فيسبوك (اختياري)
              </label>
              <input
                type="url"
                dir="ltr"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                placeholder="https://facebook.com/..."
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-mono text-left"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                رابط واتساب (اختياري)
              </label>
              <input
                type="url"
                dir="ltr"
                value={whatsappUrl}
                onChange={(e) => setWhatsappUrl(e.target.value)}
                placeholder="https://wa.me/..."
                className="w-full min-h-[44px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-mono text-left"
              />
            </div>
          </div>

          {settingsSavedMsg && (
            <p className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#065F46]/30 rounded-xl p-3">
              {settingsSavedMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] px-5 py-2.5 bg-[#065F46] hover:bg-[#047857] text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2"
          >
            {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>حفظ الإعدادات</span>
          </button>
        </form>
      )}

      {/* Tab 3: Legacy Users */}
      {activeTab === 'legacy_users' && (
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4 sm:p-6 space-y-4">
          {users.map((teacher) => {
            const unlocked = teacher.unlockedGrades ?? [];
            return (
              <div
                key={teacher.uid}
                className="border border-[#E5DFD3] rounded-2xl p-4 bg-[#FAF8F5]/60 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5DFD3]">
                  <div>
                    <span className="font-bold text-sm text-[#1A2421]">
                      {teacher.displayName}
                    </span>{' '}
                    <span className="text-xs text-[#52605B] font-mono">{teacher.email}</span>
                  </div>
                  <span className="text-xs font-semibold text-[#065F46]">
                    {unlocked.length} / 9
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
                  {SCHOOL_GRADES.map((grade) => {
                    const checked = unlocked.includes(grade.id);
                    const isBusy = busyId === `${teacher.uid}_${grade.id}`;
                    return (
                      <label
                        key={grade.id}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                          checked
                            ? 'bg-[#ECFDF5] border-[#065F46] text-[#065F46]'
                            : 'bg-white border-[#D6CFC0] text-[#52605B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isBusy}
                          onChange={() => handleToggleTeacherGrade(teacher, grade.id)}
                          className="w-4 h-4 accent-[#065F46]"
                        />
                        <span className="truncate">{grade.shortLabel}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
