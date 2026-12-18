export type GradeId =
  | 'prep'
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4'
  | 'p5'
  | 'm1'
  | 'm2'
  | 'm3'
  | 'm4'
  | 's1'
  | 's2'
  | 's3';

export type GradeCycle =
  | 'التعليم التحضيري'
  | 'الطور الابتدائي'
  | 'الطور المتوسط'
  | 'الطور الثانوي';

export interface GradeDefinition {
  id: GradeId;
  label: string;
  shortLabel: string;
  codePrefix: string;
  cycle: GradeCycle;
}

export const PRIMARY_MIDDLE_GRADES: GradeDefinition[] = [
  { id: 'p1', label: 'السنة الأولى ابتدائي', shortLabel: '1 ابتدائي', codePrefix: '1AP', cycle: 'الطور الابتدائي' },
  { id: 'p2', label: 'السنة الثانية ابتدائي', shortLabel: '2 ابتدائي', codePrefix: '2AP', cycle: 'الطور الابتدائي' },
  { id: 'p3', label: 'السنة الثالثة ابتدائي', shortLabel: '3 ابتدائي', codePrefix: '3AP', cycle: 'الطور الابتدائي' },
  { id: 'p4', label: 'السنة الرابعة ابتدائي', shortLabel: '4 ابتدائي', codePrefix: '4AP', cycle: 'الطور الابتدائي' },
  { id: 'p5', label: 'السنة الخامسة ابتدائي', shortLabel: '5 ابتدائي', codePrefix: '5AP', cycle: 'الطور الابتدائي' },
  { id: 'm1', label: 'السنة الأولى متوسط', shortLabel: '1 متوسط', codePrefix: '1AM', cycle: 'الطور المتوسط' },
  { id: 'm2', label: 'السنة الثانية متوسط', shortLabel: '2 متوسط', codePrefix: '2AM', cycle: 'الطور المتوسط' },
  { id: 'm3', label: 'السنة الثالثة متوسط', shortLabel: '3 متوسط', codePrefix: '3AM', cycle: 'الطور المتوسط' },
  { id: 'm4', label: 'السنة الرابعة متوسط', shortLabel: '4 متوسط', codePrefix: '4AM', cycle: 'الطور المتوسط' },
];

export const LEGACY_GRADES: GradeDefinition[] = [
  {
    id: 'prep',
    label: 'القسم التحضيري',
    shortLabel: 'تحضيري',
    codePrefix: 'PREP',
    cycle: 'التعليم التحضيري',
  },
  { id: 's1', label: 'السنة الأولى ثانوي', shortLabel: '1 ثانوي', codePrefix: '1AS', cycle: 'الطور الثانوي' },
  { id: 's2', label: 'السنة الثانية ثانوي', shortLabel: '2 ثانوي', codePrefix: '2AS', cycle: 'الطور الثانوي' },
  { id: 's3', label: 'السنة الثالثة ثانوي', shortLabel: '3 ثانوي', codePrefix: '3AS', cycle: 'الطور الثانوي' },
];

export const SCHOOL_GRADES: GradeDefinition[] = PRIMARY_MIDDLE_GRADES;

export const OFFICIAL_LEVEL_CODES = [
  '1AP',
  '2AP',
  '3AP',
  '4AP',
  '5AP',
  '1AM',
  '2AM',
  '3AM',
  '4AM',
] as const;

export type OfficialLevelCode = (typeof OFFICIAL_LEVEL_CODES)[number];

export const ALL_GRADE_IDS: GradeId[] = SCHOOL_GRADES.map((g) => g.id);

export function levelCodeToGradeId(rawCode: string | undefined): GradeId | undefined {
  const clean = (rawCode || '').trim().toUpperCase();
  if (!clean) return undefined;
  const found = SCHOOL_GRADES.find((g) => g.codePrefix === clean || g.id.toUpperCase() === clean);
  if (found) return found.id;
  const legacy = LEGACY_GRADES.find((g) => g.codePrefix === clean || g.id.toUpperCase() === clean);
  return legacy?.id;
}

export function gradeIdToLevelCode(gradeId: GradeId | string | undefined): OfficialLevelCode | string {
  const found = SCHOOL_GRADES.find((g) => g.id === gradeId);
  if (found) return found.codePrefix as OfficialLevelCode;
  const legacy = LEGACY_GRADES.find((g) => g.id === gradeId);
  return legacy?.codePrefix || String(gradeId || '');
}

export const PREPARATORY_ACTIVITIES: string[] = [
  'التعبير الشفوي والتواصل',
  'القراءة والكتابة/التخطيط',
  'الرياضيات والمنطق',
  'التربية الإسلامية',
  'التربية المدنية',
  'الأنشطة العلمية والتكنولوجية',
  'الأنشطة الفنية والمسرحية',
];

export const PRIMARY_EARLY_SUBJECTS: string[] = [
  'اللغة العربية',
  'الرياضيات',
  'التربية الإسلامية',
  'التربية المدنية',
  'التربية العلمية والتكنولوجية',
  'التربية التشكيلية',
  'التربية الموسيقية',
  'التربية البدنية والرياضية',
];

export const PRIMARY_UPPER_SUBJECTS: string[] = [
  'اللغة العربية',
  'الرياضيات',
  'اللغة الفرنسية',
  'اللغة الإنجليزية',
  'التربية الإسلامية',
  'التربية المدنية',
  'التاريخ والجغرافيا',
  'التربية العلمية والتكنولوجية',
  'التربية التشكيلية',
  'التربية الموسيقية',
  'التربية البدنية والرياضية',
];

export const MIDDLE_SCHOOL_SUBJECTS: string[] = [
  'اللغة العربية',
  'الرياضيات',
  'العلوم الطبيعية',
  'العلوم الفيزيائية',
  'التاريخ والجغرافيا',
  'التربية الإسلامية',
  'التربية المدنية',
  'اللغة الفرنسية',
  'اللغة الإنجليزية',
  'الإعلام الآلي',
  'اللغة الأمازيغية',
  'التربية التشكيلية',
  'التربية البدنية والرياضية',
];

export const HIGH_SCHOOL_SUBJECTS: string[] = [
  'اللغة العربية وآدابها',
  'الرياضيات',
  'العلوم الطبيعية والحياة',
  'العلوم الفيزيائية',
  'التاريخ والجغرافيا',
  'العلوم الإسلامية',
  'اللغة الفرنسية',
  'اللغة الإنجليزية',
  'اللغة الإسبانية',
  'اللغة الألمانية',
  'اللغة الإيطالية',
  'الإعلام الآلي',
  'الفلسفة',
  'التسيير المحاسبي والمالي',
  'الاقتصاد والمناجمنت',
  'الهندسة الميكانيكية',
  'الهندسة الكهربائية',
  'الهندسة المدنية',
];

export const ALGERIAN_SUBJECTS: string[] = MIDDLE_SCHOOL_SUBJECTS;

export function getSubjectsForGrade(gradeId: GradeId): string[] {
  if (gradeId === 'prep') return PREPARATORY_ACTIVITIES;
  if (gradeId === 'p1' || gradeId === 'p2') return PRIMARY_EARLY_SUBJECTS;
  if (gradeId === 'p3' || gradeId === 'p4' || gradeId === 'p5') return PRIMARY_UPPER_SUBJECTS;
  if (gradeId.startsWith('m')) return MIDDLE_SCHOOL_SUBJECTS;
  if (gradeId.startsWith('s')) return HIGH_SCHOOL_SUBJECTS;
  return MIDDLE_SCHOOL_SUBJECTS;
}

export type ForeignLanguageCode = 'fr' | 'en' | 'es' | 'de' | 'it';

export function detectForeignLanguage(subject: string): ForeignLanguageCode | null {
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

export function getGradeById(id: string | undefined): GradeDefinition | undefined {
  return (
    SCHOOL_GRADES.find((g) => g.id === id) ||
    LEGACY_GRADES.find((g) => g.id === id)
  );
}
