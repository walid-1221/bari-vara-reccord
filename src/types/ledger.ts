import type { Timestamp } from 'firebase/firestore';

export type WorkspaceMode = 'owner' | 'tenant';
export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'bKash' | 'Nagad' | 'Check' | 'Other';
export type PaymentStatus = 'pending' | 'accepted' | 'rejected';
export type MemberRole = 'tenant' | 'moderator' | 'admin';
export type MaintenanceStatus = 'pending' | 'approved' | 'rejected';

export type MaintenanceCategory =
  | 'Electric Meter Recharge'
  | 'WASA Bill'
  | 'Gas Bill'
  | 'Lift & Generator'
  | 'Cleaning & Security'
  | 'Repair & Maintenance'
  | 'Other';

export const MAINTENANCE_CATEGORIES: MaintenanceCategory[] = [
  'Electric Meter Recharge',
  'WASA Bill',
  'Gas Bill',
  'Lift & Generator',
  'Cleaning & Security',
  'Repair & Maintenance',
  'Other',
];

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
  TITLE_MAX: 120,
  MAINT_NOTE_MAX: 500,
  RECEIPT_URL_MAX: 280000,
  RECEIPT_NAME_MAX: 120,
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
  defaultServiceCharge?: number;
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
  expectedServiceCharge?: number;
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
  role?: MemberRole;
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
  serviceChargeAmount?: number;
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

export interface MaintenanceCostDoc {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  submittedByUid: string;
  submittedByName: string;
  submittedByRole: 'owner' | 'admin' | 'moderator';
  unitNumber: string;
  category: MaintenanceCategory;
  title: string;
  amount: number;
  currency: CurrencyCode;
  expenseDate: string; // YYYY-MM-DD
  billingMonth: string; // YYYY-MM
  note: string;
  ownerNote: string;
  receiptDataUrl: string;
  receiptName: string;
  status: MaintenanceStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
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

export async function compressReceiptImage(
  file: File,
): Promise<{ dataUrl: string; fileName: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image receipt (JPG, PNG, or WebP).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Image file is too large (max 12 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to decode image file.'));
    image.src = rawDataUrl;
  });

  const maxDim = 960;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processing unavailable in this browser.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.72;
  let compressed = canvas.toDataURL('image/jpeg', quality);
  while (compressed.length > LIMITS.RECEIPT_URL_MAX && quality > 0.3) {
    quality -= 0.12;
    compressed = canvas.toDataURL('image/jpeg', quality);
  }

  if (compressed.length > LIMITS.RECEIPT_URL_MAX) {
    // Shrink dimensions further if still over budget
    canvas.width = Math.round(width * 0.65);
    canvas.height = Math.round(height * 0.65);
    const ctx2 = canvas.getContext('2d');
    if (ctx2) {
      ctx2.fillStyle = '#ffffff';
      ctx2.fillRect(0, 0, canvas.width, canvas.height);
      ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
      compressed = canvas.toDataURL('image/jpeg', 0.6);
    }
  }

  if (compressed.length > LIMITS.RECEIPT_URL_MAX) {
    throw new Error('Receipt image could not be compressed below size limit. Please use a smaller photo.');
  }

  return {
    dataUrl: compressed,
    fileName: file.name.slice(0, LIMITS.RECEIPT_NAME_MAX),
  };
}
