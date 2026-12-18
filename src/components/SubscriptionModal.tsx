import React, { useEffect, useState } from 'react';
import {
  MessageCircle,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  KeyRound,
  ExternalLink,
  Unlock,
  Sparkles,
} from 'lucide-react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import {
  supabase,
  normalizeSupabaseRole,
  normalizeSupabaseStatus,
  resolveSupabaseRowLevel,
  type SupabaseActivationCodeRow,
} from '../supabase';
import { SCHOOL_GRADES, type GradeId } from '../constants/grades';
import type { ActiveProLicense, PaymentSettings, SpaceScope } from '../types';
import {
  findCachedLicenseByCode,
  getOrCreatePersistentDeviceId,
  normalizeActivationCodeInput,
} from '../utils/activationSession';

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceId: string;
  codeScope?: SpaceScope;
  teacherName: string;
  schoolName: string;
  unlockedGrades: GradeId[];
  proLicense?: ActiveProLicense | null;
  studentProLicense?: ActiveProLicense | null;
  unlockedTeacherLicenses?: Partial<Record<GradeId, ActiveProLicense>>;
  unlockedStudentLicenses?: Partial<Record<GradeId, ActiveProLicense>>;
  paymentSettings: PaymentSettings;
  initialGradeId?: GradeId;
  justConsumedTrial?: boolean;
  onCodeActivated: (gradeId: GradeId, code: string, scope: SpaceScope) => void;
  onProLicenseActivated: (license: ActiveProLicense) => void;
  onOwnerUnlocked?: (ownerToken: string) => void;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  isOpen,
  onClose,
  deviceId,
  codeScope = 'teacher',
  teacherName,
  schoolName,
  unlockedGrades,
  proLicense,
  studentProLicense,
  unlockedTeacherLicenses,
  unlockedStudentLicenses,
  paymentSettings,
  initialGradeId,
  justConsumedTrial = false,
  onCodeActivated,
  onProLicenseActivated,
  onOwnerUnlocked,
}) => {
  const [selectedGradeId, setSelectedGradeId] = useState<GradeId>(
    initialGradeId || 'p1'
  );
  const [activationCodeInput, setActivationCodeInput] = useState('');
  const [buyerEmailInput, setBuyerEmailInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (initialGradeId) {
      setSelectedGradeId(initialGradeId);
    }
    setErrorMsg('');
    setSuccessMsg('');
    setActivationCodeInput('');
  }, [initialGradeId, isOpen, codeScope]);

  if (!isOpen) return null;

  const isStudentSpace = codeScope === 'student';
  const spaceTitle = isStudentSpace ? 'فضاء التلميذ' : 'فضاء الأستاذ';

  const selectedGrade =
    SCHOOL_GRADES.find((g) => g.id === selectedGradeId) || SCHOOL_GRADES[0];

  const isLicActive = (lic?: ActiveProLicense | null): lic is ActiveProLicense =>
    Boolean(lic && (!lic.expiresAt || Date.now() <= Date.parse(lic.expiresAt)));

  const perGradeLicense = isStudentSpace
    ? unlockedStudentLicenses?.[selectedGrade.id]
    : unlockedTeacherLicenses?.[selectedGrade.id];
  const fallbackSpaceLicense = isStudentSpace ? studentProLicense : proLicense;
  const activeSpaceLicense = isLicActive(perGradeLicense)
    ? perGradeLicense
    : isLicActive(fallbackSpaceLicense) &&
      (!fallbackSpaceLicense.allowed_level ||
        fallbackSpaceLicense.allowed_level === 'all' ||
        fallbackSpaceLicense.allowed_level === selectedGrade.id)
    ? fallbackSpaceLicense
    : null;
  const isProActive = Boolean(activeSpaceLicense);
  const isGradeAlreadyUnlocked = isProActive || unlockedGrades.includes(selectedGrade.id);

  const handleActivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const normalizedCode = normalizeActivationCodeInput(activationCodeInput);
    if (!/^[A-Z0-9-]{4,32}$/.test(normalizedCode)) {
      setErrorMsg(
        'صيغة كود التفعيل غير صحيحة. أدخل كود الأستاذ (PROF-XXXX-XXXX) أو كود التلميذ (STUD-XXXX-XXXX).'
      );
      return;
    }

    const activeDeviceId =
      deviceId && /^[a-zA-Z0-9_-]{8,128}$/.test(deviceId)
        ? deviceId
        : getOrCreatePersistentDeviceId();

    setActivating(true);
    try {
      // Path A: Pro License Key (Supabase activation_codes + PROF/STUD/RAFIQ) or Owner Unlock (OWNER-...)
      if (!normalizedCode.startsWith('DZ-')) {
        let verifiedSbRow: SupabaseActivationCodeRow | null = null;
        let sbReauthenticated = false;

        if (!normalizedCode.startsWith('OWNER-')) {
          const { data: sbData, error: sbFetchErr } = await supabase
            .from('activation_codes')
            .select('*')
            .eq('code', normalizedCode)
            .maybeSingle();

          if (!sbFetchErr && sbData) {
            verifiedSbRow = sbData as SupabaseActivationCodeRow;
            const sbStatus = normalizeSupabaseStatus(verifiedSbRow.status);
            if (sbStatus === 'revoked') {
              setErrorMsg('تم إيقاف هذا الكود من طرف الإدارة ولا يمكن استخدامه.');
              return;
            }
            if (
              sbStatus === 'active' &&
              verifiedSbRow.device_id &&
              verifiedSbRow.device_id !== activeDeviceId
            ) {
              setErrorMsg(
                'هذا الكود مفعّل مسبقاً على جهاز آخر ولا يمكن استخدامه على أكثر من جهاز.'
              );
              return;
            }
            sbReauthenticated = sbStatus === 'active';
          }
        }

        const cachedProof = findCachedLicenseByCode(normalizedCode)?.proof;
        interface ServerActivateResponse {
          ownerUnlock?: boolean;
          ownerToken?: string;
          reauthenticated?: boolean;
          license?: ActiveProLicense;
          message?: string;
        }
        let serverData: ServerActivateResponse | null = null;
        let serverOk = false;

        try {
          const res = await fetch('/api/licenses/activate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: normalizedCode,
              deviceId: activeDeviceId,
              email: buyerEmailInput.trim().toLowerCase(),
              proof: cachedProof || undefined,
            }),
          });
          serverOk = res.ok;
          serverData = (await res.json().catch(() => null)) as ServerActivateResponse | null;
        } catch {
          serverOk = false;
        }

        if (serverOk && serverData?.ownerUnlock && serverData?.ownerToken) {
          setActivationCodeInput('');
          onOwnerUnlocked?.(serverData.ownerToken);
          onClose();
          return;
        }

        let finalLicense: ActiveProLicense | null =
          serverOk && serverData?.license ? serverData.license : null;
        const isReauthenticated = Boolean(serverData?.reauthenticated || sbReauthenticated);

        if (
          verifiedSbRow &&
          (normalizeSupabaseStatus(verifiedSbRow.status) === 'unused' ||
            !verifiedSbRow.device_id)
        ) {
          await supabase
            .from('activation_codes')
            .update({ status: 'active', device_id: activeDeviceId })
            .eq('code', normalizedCode);
        }

        if (!finalLicense && verifiedSbRow) {
          const acctType = normalizeSupabaseRole(verifiedSbRow.role, normalizedCode);
          const allowedLevel = resolveSupabaseRowLevel(verifiedSbRow);
          const allowedLevelLabel =
            allowedLevel === 'all'
              ? 'جميع المستويات (9 مستويات)'
              : SCHOOL_GRADES.find((g) => g.id === allowedLevel)?.label || allowedLevel;
          finalLicense = {
            code: normalizedCode,
            accountType: acctType,
            allowed_level: allowedLevel,
            allowedLevelLabel,
            duration: '1_year',
            durationLabel: 'اشتراك مفعّل',
            activatedAt: new Date().toISOString(),
            expiresAt: null,
            boundEmail: buyerEmailInput.trim().toLowerCase() || undefined,
          };
        }

        if (!finalLicense) {
          setErrorMsg(
            serverData?.message || 'كود الاشتراك غير صحيح أو غير مفعّل، يرجى التحقق منه.'
          );
          return;
        }

        onProLicenseActivated(finalLicense);
        const acctType =
          finalLicense.accountType ||
          (finalLicense.code.startsWith('STUD-')
            ? 'student'
            : finalLicense.code.startsWith('PROF-')
            ? 'teacher'
            : 'all');
        const unlockedScopeLabel =
          acctType === 'student'
            ? 'فضاء التلميذ'
            : acctType === 'teacher'
            ? 'فضاء الأستاذ'
            : 'فضاء الأستاذ والتلميذ';
        const allowedLevelId = finalLicense.allowed_level;
        const resolvedLevelName =
          finalLicense.allowedLevelLabel ||
          (allowedLevelId && allowedLevelId !== 'all'
            ? SCHOOL_GRADES.find((g) => g.id === allowedLevelId)?.label || allowedLevelId
            : 'جميع المستويات');
        if (allowedLevelId && allowedLevelId !== 'all') {
          setSelectedGradeId(allowedLevelId);
        }
        setSuccessMsg(
          isReauthenticated
            ? `تم تسجيل دخولك واستعادة اشتراكك المفعّل بنجاح (${finalLicense.durationLabel})! تم فتح ${unlockedScopeLabel} لمستوى (${resolvedLevelName}) على هذا الجهاز.`
            : `تم تفعيل الاشتراك بنجاح (${finalLicense.durationLabel})! تم فتح ${unlockedScopeLabel} لمستوى (${resolvedLevelName}) على جهازك.`
        );
        setActivationCodeInput('');
        return;
      }

      // Path B: Legacy Per-Grade Firestore Code (DZ-...)
      const codeRef = doc(db, 'activation_codes', normalizedCode);
      const result = await runTransaction(db, async (tx) => {
        const snap = await tx.get(codeRef);
        if (!snap.exists()) {
          throw new Error('CODE_NOT_FOUND');
        }
        const data = snap.data() as {
          code: string;
          gradeId: GradeId;
          gradeLabel: string;
          codeScope?: SpaceScope;
          status: 'available' | 'used';
          usedByDeviceId?: string;
        };

        const docScope: SpaceScope = data.codeScope || 'teacher';
        if (docScope !== codeScope) {
          throw new Error(`CODE_WRONG_SCOPE:${docScope}`);
        }

        if (data.status === 'used') {
          if (data.usedByDeviceId && data.usedByDeviceId === activeDeviceId) {
            return { ...data, resolvedScope: docScope, reauthenticated: true };
          }
          throw new Error('CODE_ALREADY_USED');
        }

        if (data.status !== 'available') {
          throw new Error('CODE_ALREADY_USED');
        }

        if (data.gradeId !== selectedGrade.id) {
          throw new Error(`CODE_WRONG_GRADE:${data.gradeLabel}`);
        }

        tx.update(codeRef, {
          status: 'used',
          usedAt: serverTimestamp(),
          usedByName:
            teacherName.trim().slice(0, 120) ||
            (isStudentSpace ? 'تلميذ(ة)' : 'أستاذ(ة)'),
          usedBySchool: schoolName.trim().slice(0, 160) || '',
          usedByDeviceId: activeDeviceId,
        });

        return { ...data, resolvedScope: docScope, reauthenticated: false };
      });

      onCodeActivated(result.gradeId, normalizedCode, result.resolvedScope);
      setSelectedGradeId(result.gradeId);
      setSuccessMsg(
        result.reauthenticated
          ? `تم تسجيل دخولك واستعادة تفعيل (${result.gradeLabel || selectedGrade.label} — ${spaceTitle}) بنجاح على هذا الجهاز!`
          : `تم تفعيل (${result.gradeLabel || selectedGrade.label} — ${spaceTitle}) بنجاح على جهازك!`
      );
      setActivationCodeInput('');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'CODE_NOT_FOUND') {
        setErrorMsg('كود التفعيل غير صحيح، يرجى التأكد من كتابته بدقة كما وصلك.');
      } else if (code === 'CODE_ALREADY_USED') {
        setErrorMsg('هذا الكود تم استخدامه مسبقاً على جهاز آخر ولا يمكن تفعيله على أكثر من جهاز.');
      } else if (code.startsWith('CODE_WRONG_SCOPE:')) {
        const actualScope = code.slice('CODE_WRONG_SCOPE:'.length);
        setErrorMsg(
          actualScope === 'teacher'
            ? 'هذا الكود مخصص لفضاء الأستاذ ولا يفتح فضاء التلميذ.'
            : 'هذا الكود مخصص لفضاء التلميذ ولا يفتح فضاء الأستاذ.'
        );
      } else if (code.startsWith('CODE_WRONG_GRADE:')) {
        const targetLabel = code.slice('CODE_WRONG_GRADE:'.length);
        setErrorMsg(
          `هذا الكود مخصص لمستوى (${targetLabel}) وليس لـ (${selectedGrade.label}).`
        );
      } else {
        console.error('Activation code error:', err);
        setErrorMsg('تعذر التحقق من الكود حالياً، يرجى التأكد من الاتصال بالإنترنت والمحاولة مجدداً.');
      }
    } finally {
      setActivating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        dir="rtl"
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5DFD3] max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5DFD3]">
          <div>
            <h2
              className={`font-serif text-xl font-bold flex items-center gap-2 ${
                isStudentSpace ? 'text-[#1D4ED8]' : 'text-[#065F46]'
              }`}
            >
              {isProActive ? <Sparkles className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              <span>
                {isProActive
                  ? `حالة اشتراك ${selectedGrade.shortLabel}`
                  : `تفعيل الاشتراك — ${spaceTitle}`}
              </span>
            </h2>
            <p className="text-xs text-[#52605B] mt-0.5">
              أدخل كود الأستاذ (<span dir="ltr" className="font-mono">PROF-XXXX-XXXX</span>) أو كود التلميذ (
              <span dir="ltr" className="font-mono">STUD-XXXX-XXXX</span>) لفتح المستوى الدراسي المخصص للكود فوراً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#FAF8F5] flex items-center justify-center text-[#52605B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {justConsumedTrial && !isGradeAlreadyUnlocked && (
          <div className="p-3.5 rounded-xl bg-[#FEF3C7]/70 border border-[#F59E0B]/40 text-xs text-[#78350F] space-y-2">
            <p className="font-bold">
              تم استهلاك التجربة المجانية الواحدة في ({spaceTitle}) بنجاح.
            </p>
            <p>
              يمكنك إغلاق هذه النافذة لمعاينة وتحميل وثيقتك المجانية PDF، أو إدخال كود تفعيل خاص بهذا المستوى.
            </p>
          </div>
        )}

        {isProActive && activeSpaceLicense && (
          <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#065F46]/30 space-y-2">
            <div className="flex items-center gap-2 text-[#065F46] font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                اشتراك {spaceTitle} ({selectedGrade.label}) مفعّل على هذا الجهاز 🔓
              </span>
            </div>
            <div className="text-xs text-[#1A2421] space-y-1">
              <div>
                <span className="text-[#52605B]">كود التفعيل: </span>
                <span dir="ltr" className="font-mono font-bold">{activeSpaceLicense.code}</span>
              </div>
              {activeSpaceLicense.allowedLevelLabel && (
                <div>
                  <span className="text-[#52605B]">المستوى المخصص: </span>
                  <span className="font-semibold">{activeSpaceLicense.allowedLevelLabel}</span>
                </div>
              )}
              <div>
                <span className="text-[#52605B]">المدة: </span>
                <span className="font-semibold">{activeSpaceLicense.durationLabel}</span>
                {activeSpaceLicense.expiresAt ? (
                  <span className="text-[#52605B] font-mono">
                    {' '}· ينتهي في {new Date(activeSpaceLicense.expiresAt).toLocaleDateString('en-GB')}
                  </span>
                ) : (
                  <span className="text-[#065F46] font-semibold"> · غير محدود</span>
                )}
              </div>
              {activeSpaceLicense.boundEmail && (
                <div>
                  <span className="text-[#52605B]">البريد المرتبط: </span>
                  <span dir="ltr" className="font-mono">{activeSpaceLicense.boundEmail}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {unlockedGrades.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#065F46]/25 space-y-2 text-xs">
            <div className="font-bold text-[#065F46] flex items-center justify-between gap-2">
              <span>المستويات المفتوحة حالياً على جهازك 🔓</span>
              <span className="font-mono tabular-nums">{unlockedGrades.length} / 9</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {unlockedGrades.map((gid) => {
                const g = SCHOOL_GRADES.find((item) => item.id === gid);
                return (
                  <span
                    key={gid}
                    className="px-2 py-0.5 rounded-md bg-white border border-[#065F46]/30 text-[#065F46] font-bold text-[11px]"
                  >
                    {g ? `${g.codePrefix} · ${g.shortLabel}` : gid}
                  </span>
                );
              })}
            </div>
            <p className="text-[11px] text-[#52605B]">
              إدخال كود سنة جديدة يضيفها إلى جهازك مباشرةً دون فقدان المستويات المفعلة سابقاً.
            </p>
          </div>
        )}

        {/* Activation Code Entry Form */}
        <form onSubmit={handleActivateCode} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#065F46] mb-1.5 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4" />
              <span>
                {unlockedGrades.length > 0
                  ? 'إضافة كود تفعيل لسنة أخرى (+ تفعيل سنة أخرى)'
                  : 'أدخل كود تفعيل الاشتراك (لفتح المستوى المخصص أو ALL للجميع)'}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                required
                dir="ltr"
                value={activationCodeInput}
                onChange={(e) => setActivationCodeInput(e.target.value.toUpperCase())}
                placeholder={isStudentSpace ? 'STUD-XXXX-XXXX' : 'PROF-XXXX-XXXX'}
                maxLength={32}
                className="flex-1 min-h-[48px] px-3.5 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-base font-mono font-bold tracking-wider text-center uppercase focus:outline-none focus:border-[#065F46]"
              />
              <button
                type="submit"
                disabled={activating || !activationCodeInput.trim()}
                className={`min-h-[48px] px-5 py-2.5 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 ${
                  isStudentSpace
                    ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                    : 'bg-[#065F46] hover:bg-[#047857]'
                }`}
              >
                {activating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
                <span>{activating ? 'جاري التفعيل...' : 'تفعيل'}</span>
              </button>
            </div>
          </div>

          {!isProActive && (
            <div>
              <label className="block text-xs font-medium text-[#52605B] mb-1">
                البريد الإلكتروني لربط الاشتراك (اختياري)
              </label>
              <input
                type="email"
                dir="ltr"
                value={buyerEmailInput}
                onChange={(e) => setBuyerEmailInput(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[42px] px-3 py-1.5 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-mono focus:outline-none focus:border-[#065F46]"
              />
            </div>
          )}

          {activationCodeInput.trim().toUpperCase().startsWith('DZ-') && (
            <div>
              <label className="block text-xs font-semibold text-[#1A2421] mb-1.5">
                السنة المخصصة لكود المستوى الفردي
              </label>
              <select
                value={selectedGradeId}
                onChange={(e) => setSelectedGradeId(e.target.value as GradeId)}
                className="w-full min-h-[42px] px-3 py-2 bg-[#FAF8F5] border border-[#D6CFC0] rounded-xl text-xs font-semibold"
              >
                {SCHOOL_GRADES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#DC2626]/30 rounded-xl p-3 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#065F46]/30 rounded-xl p-3 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}
        </form>

        {/* Purchase & Contact Box */}
        <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#D6CFC0] space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E5DFD3]">
            <span className="text-xs font-bold text-[#065F46] flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4" />
              <span>كيف تحصل على كود التفعيل؟</span>
            </span>
            <span className="font-mono tabular-nums text-sm font-bold text-[#065F46]">
              {paymentSettings.priceDzd || 2000} دج
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#1A2421] leading-relaxed font-medium">
            {paymentSettings.instructions ||
              'للحصول على كود التفعيل الفوري، تواصل معنا عبر مسنجر الصفحة.'}
          </p>

          <div className="pt-1">
            <a
              href="https://m.me"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-2.5 bg-[#0084FF] hover:bg-[#0073E6] text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>اطلب كود التفعيل عبر مسنجر الصفحة</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {justConsumedTrial && !isGradeAlreadyUnlocked && (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] px-4 py-2 bg-white hover:bg-[#FAF8F5] border border-[#D6CFC0] text-[#1A2421] text-xs font-semibold rounded-xl"
          >
            معاينة وتحميل الوثيقة المجانية أولاً
          </button>
        )}
      </div>
    </div>
  );
};
