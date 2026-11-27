import type { Timestamp } from 'firebase/firestore';

export type WorkspaceMode = 'owner' | 'tenant';
export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'bKash' | 'Nagad' | 'Check' | 'Other';
export type PaymentStatus = 'pending' | 'accepted' | 'rejected';

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: 'BDT', symbol: '৳', label: 'BDT (৳)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Bank Transfer',
  'Check',
  'Other',
];

export const LIMITS = {
  ID_MAX: 128,
  PROPERTY_NAME_MAX: 100,
  ADDRESS_MAX: 200,
  PERSON_NAME_MAX: 80,
  EMAIL_MAX: 160,
  UNIT_NAME_MAX: 50,
  NOTE_MAX: 300,
  CODE_MIN: 6,
  CODE_MAX: 12,
  UNIT_COUNT_MAX: 50,
  RENT_MAX: 10000000,
  BILL_MAX: 1000000,
  TOTAL_MAX: 12000000,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  CODE: /^[A-Z0-9]+$/,
  MONTH: /^[0-9]{4}-[0-9]{2}$/,
  DATE: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  preferredMode: WorkspaceMode;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PropertyDoc {
  id: string;
  name: string;
  address: string;
  ownerId: string;
  ownerName: string;
  accessCode: string;
  currency: CurrencyCode;
  unitCount: number;
  defaultRent: number;
  defaultGas: number;
  defaultWasa: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AccessCodeDoc {
  code: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  ownerName: string;
  currency: CurrencyCode;
  unitNames: string[];
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UnitDoc {
  id: string;
  propertyId: string;
  ownerId: string;
  unitNumber: string;
  familyName: string;
  expectedRent: number;
  expectedGas: number;
  expectedWasa: number;
  sortOrder: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MembershipDoc {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  ownerName: string;
  tenantUid: string;
  tenantName: string;
  unitNumber: string;
  familyName: string;
  currency: CurrencyCode;
  accessCode: string;
  status: 'active' | 'removed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentRequestDoc {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  tenantUid: string;
  tenantName: string;
  unitNumber: string;
  familyName: string;
  billingMonth: string; // YYYY-MM
  rentAmount: number;
  gasAmount: number;
  wasaAmount: number;
  totalAmount: number;
  currency: CurrencyCode;
  paymentMethod: PaymentMethod;
  note: string;
  ownerNote: string;
  status: PaymentStatus;
  recordedDate: string; // YYYY-MM-DD or ''
  requestedAt: Timestamp;
  reviewedAt: Timestamp | null;
}

export function getCurrencySymbol(code: CurrencyCode | string): string {
  const found = CURRENCIES.find((c) => c.code === code);
  return found ? found.symbol : '৳';
}

export function formatMoney(amount: number, currency: CurrencyCode | string = 'BDT'): string {
  const symbol = getCurrencySymbol(currency);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!PATTERNS.MONTH.test(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function formatDateLabel(dateKey: string): string {
  if (!PATTERNS.DATE.test(dateKey)) return '—';
  const [yStr, mStr, dStr] = dateKey.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1, Number(dStr));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export function generateAccessCode(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

export function generateDocId(prefix = 'doc'): string {
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${random}`;
}
