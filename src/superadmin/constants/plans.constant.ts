export interface PlanFeatures {
  dashboard: boolean;
  employees: boolean;
  attendance: boolean;
  leave: boolean;
  payroll: 'basic' | 'full';
  performance: boolean;
  documents: boolean;
  announcements: boolean;
  notifications: boolean;
  form_builder: boolean;
  engagement: boolean;
  chat_whatsapp: 'none' | 'limited' | 'full';
  recruitment_ats: boolean;
  expense_claims: boolean;
  asset_control: boolean;
  lms_academy: boolean;
  workflow_engine: boolean;
  reports: 'basic' | 'advanced' | 'custom';
  statutory_compliance: boolean;
  ai_copilot: 'none' | 'limited' | 'full';
  mobile_app: boolean;
  custom_branding: boolean;
  api_access: boolean;
  [key: string]: boolean | string;
}

export interface PlanDefinition {
  id: string;
  key: 'silver' | 'gold' | 'platinum';
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  employeeLimit: number;
  adminSeatLimit: number;
  storageGB: number;
  supportLevel: string;
  trialDays: number;
  isActive: boolean;
  sortOrder: number;
  features: PlanFeatures;
}

export const DEFAULT_PLANS: PlanDefinition[] = [
  {
    id: 'plan-silver',
    key: 'silver',
    name: 'Silver',
    monthlyPrice: 4999,
    yearlyPrice: 49990,
    employeeLimit: 25,
    adminSeatLimit: 2,
    storageGB: 5,
    supportLevel: 'Email 48h',
    trialDays: 14,
    isActive: true,
    sortOrder: 1,
    features: {
      dashboard: true,
      employees: true,
      attendance: true,
      leave: true,
      payroll: 'basic',
      performance: false,
      documents: true,
      announcements: true,
      notifications: true,
      form_builder: false,
      engagement: false,
      chat_whatsapp: 'none',
      recruitment_ats: false,
      expense_claims: false,
      asset_control: false,
      lms_academy: false,
      workflow_engine: false,
      reports: 'basic',
      statutory_compliance: false,
      ai_copilot: 'none',
      mobile_app: true,
      custom_branding: false,
      api_access: false,
    },
  },
  {
    id: 'plan-gold',
    key: 'gold',
    name: 'Gold',
    monthlyPrice: 12999,
    yearlyPrice: 129990,
    employeeLimit: 100,
    adminSeatLimit: 5,
    storageGB: 25,
    supportLevel: 'Email + chat 24h',
    trialDays: 14,
    isActive: true,
    sortOrder: 2,
    features: {
      dashboard: true,
      employees: true,
      attendance: true,
      leave: true,
      payroll: 'full',
      performance: true,
      documents: true,
      announcements: true,
      notifications: true,
      form_builder: true,
      engagement: true,
      chat_whatsapp: 'limited',
      recruitment_ats: true,
      expense_claims: true,
      asset_control: true,
      lms_academy: false,
      workflow_engine: false,
      reports: 'advanced',
      statutory_compliance: true,
      ai_copilot: 'limited',
      mobile_app: true,
      custom_branding: false,
      api_access: false,
    },
  },
  {
    id: 'plan-platinum',
    key: 'platinum',
    name: 'Platinum',
    monthlyPrice: 29999,
    yearlyPrice: 299990,
    employeeLimit: 500,
    adminSeatLimit: -1, // Unlimited
    storageGB: 100,
    supportLevel: 'Priority 4h + dedicated manager',
    trialDays: 14,
    isActive: true,
    sortOrder: 3,
    features: {
      dashboard: true,
      employees: true,
      attendance: true,
      leave: true,
      payroll: 'full',
      performance: true,
      documents: true,
      announcements: true,
      notifications: true,
      form_builder: true,
      engagement: true,
      chat_whatsapp: 'full',
      recruitment_ats: true,
      expense_claims: true,
      asset_control: true,
      lms_academy: true,
      workflow_engine: true,
      reports: 'custom',
      statutory_compliance: true,
      ai_copilot: 'full',
      mobile_app: true,
      custom_branding: true,
      api_access: true,
    },
  },
];
