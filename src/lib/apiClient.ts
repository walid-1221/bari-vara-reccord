import type {
  AccessCodeDoc,
  AuthUser,
  CurrencyCode,
  MaintenanceCategory,
  MaintenanceCostDoc,
  MemberRole,
  MembershipDoc,
  PaymentMethod,
  PaymentRequestDoc,
  PropertyDoc,
  UnitDoc,
  WorkspaceMode,
} from '../types/ledger';

// Hold the active Bearer session token strictly in memory (never localStorage/sessionStorage).
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchApiHealth(): Promise<{
  ok: boolean;
  app: string;
  database: string;
  dbConfigured: boolean;
}> {
  return apiRequest('/api/health');
}

export async function registerAccount(payload: {
  displayName: string;
  email: string;
  password: string;
  preferredMode: WorkspaceMode;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function loginAccount(payload: {
  email: string;
  password: string;
  preferredMode?: WorkspaceMode;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setAuthToken(res.token);
  return res;
}

export async function updatePreferredModeApi(preferredMode: WorkspaceMode): Promise<void> {
  await apiRequest('/api/auth/mode', {
    method: 'PATCH',
    body: JSON.stringify({ preferredMode }),
  });
}

export interface OwnerWorkspacePayload {
  properties: PropertyDoc[];
  units: UnitDoc[];
  memberships: MembershipDoc[];
  paymentRequests: PaymentRequestDoc[];
  maintenanceCosts: MaintenanceCostDoc[];
}

export interface TenantWorkspacePayload {
  memberships: MembershipDoc[];
  paymentRequests: PaymentRequestDoc[];
  maintenanceCosts: MaintenanceCostDoc[];
}

export async function fetchOwnerWorkspace(): Promise<OwnerWorkspacePayload> {
  return apiRequest<OwnerWorkspacePayload>('/api/owner/workspace');
}

export async function fetchTenantWorkspace(): Promise<TenantWorkspacePayload> {
  return apiRequest<TenantWorkspacePayload>('/api/tenant/workspace');
}

export async function createPropertyWithUnitsApi(input: {
  name: string;
  address: string;
  currency: CurrencyCode;
  unitCount: number;
  defaultRent: number;
  defaultGas: number;
  defaultWasa: number;
  defaultServiceCharge: number;
  unitNamingStyle: 'flat' | 'unit';
}): Promise<PropertyDoc> {
  const res = await apiRequest<{ property: PropertyDoc }>('/api/properties', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.property;
}

export async function regeneratePropertyAccessCodeApi(propertyId: string): Promise<string> {
  const res = await apiRequest<{ accessCode: string }>(
    `/api/properties/${encodeURIComponent(propertyId)}/regenerate-code`,
    { method: 'POST' },
  );
  return res.accessCode;
}

export async function addPropertyUnitApi(
  propertyId: string,
  input: {
    unitNumber: string;
    familyName: string;
    expectedRent: number;
    expectedGas: number;
    expectedWasa: number;
    expectedServiceCharge: number;
  },
): Promise<UnitDoc> {
  const res = await apiRequest<{ unit: UnitDoc }>(
    `/api/properties/${encodeURIComponent(propertyId)}/units`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
  return res.unit;
}

export async function updateUnitDetailsApi(
  unitId: string,
  updates: {
    unitNumber: string;
    familyName: string;
    expectedRent: number;
    expectedGas: number;
    expectedWasa: number;
    expectedServiceCharge: number;
  },
): Promise<UnitDoc> {
  const res = await apiRequest<{ unit: UnitDoc }>(
    `/api/units/${encodeURIComponent(unitId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
  );
  return res.unit;
}

export async function deletePropertyUnitApi(unitId: string): Promise<void> {
  await apiRequest(`/api/units/${encodeURIComponent(unitId)}`, {
    method: 'DELETE',
  });
}

export async function lookupAccessCodeApi(code: string): Promise<AccessCodeDoc | null> {
  const normalized = code.trim().toUpperCase();
  try {
    const res = await apiRequest<{ accessCode: AccessCodeDoc }>(
      `/api/access-codes/${encodeURIComponent(normalized)}`,
    );
    return res.accessCode;
  } catch (err) {
    if (err instanceof Error && err.message.includes('No active property found')) {
      return null;
    }
    throw err;
  }
}

export async function joinPropertyWithCodeApi(payload: {
  code: string;
  unitNumber: string;
  familyName: string;
  tenantName: string;
}): Promise<MembershipDoc> {
  const res = await apiRequest<{ membership: MembershipDoc }>('/api/memberships/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.membership;
}

export async function updateMembershipApi(
  membershipId: string,
  updates: {
    unitNumber?: string;
    familyName?: string;
    role?: MemberRole;
    status?: 'active' | 'removed';
  },
): Promise<MembershipDoc> {
  const res = await apiRequest<{ membership: MembershipDoc }>(
    `/api/memberships/${encodeURIComponent(membershipId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
  );
  return res.membership;
}

export async function submitTenantPaymentRequestApi(payload: {
  propertyId: string;
  billingMonth: string;
  rentAmount: number;
  gasAmount: number;
  wasaAmount: number;
  serviceChargeAmount: number;
  paymentMethod: PaymentMethod;
  note: string;
}): Promise<PaymentRequestDoc> {
  const res = await apiRequest<{ paymentRequest: PaymentRequestDoc }>('/api/payment-requests', {
    method: 'POST',
    body: JSON.stringify({ ...payload, isDirect: false }),
  });
  return res.paymentRequest;
}

export async function recordDirectOwnerPaymentApi(payload: {
  propertyId: string;
  unitNumber: string;
  familyName: string;
  billingMonth: string;
  recordedDate: string;
  rentAmount: number;
  gasAmount: number;
  wasaAmount: number;
  serviceChargeAmount: number;
  paymentMethod: PaymentMethod;
  note: string;
}): Promise<PaymentRequestDoc> {
  const res = await apiRequest<{ paymentRequest: PaymentRequestDoc }>('/api/payment-requests', {
    method: 'POST',
    body: JSON.stringify({ ...payload, isDirect: true }),
  });
  return res.paymentRequest;
}

export async function reviewPaymentRequestApi(
  requestId: string,
  decision: 'accepted' | 'rejected',
  ownerNote: string,
): Promise<PaymentRequestDoc> {
  const res = await apiRequest<{ paymentRequest: PaymentRequestDoc }>(
    `/api/payment-requests/${encodeURIComponent(requestId)}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ decision, ownerNote }),
    },
  );
  return res.paymentRequest;
}

export async function cancelPendingPaymentRequestApi(requestId: string): Promise<void> {
  await apiRequest(`/api/payment-requests/${encodeURIComponent(requestId)}`, {
    method: 'DELETE',
  });
}

export async function submitMaintenanceCostApi(payload: {
  propertyId: string;
  category: MaintenanceCategory;
  title: string;
  amount: number;
  expenseDate: string;
  note: string;
  receiptDataUrl: string;
  receiptName: string;
}): Promise<MaintenanceCostDoc> {
  const res = await apiRequest<{ maintenanceCost: MaintenanceCostDoc }>('/api/maintenance-costs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.maintenanceCost;
}

export async function reviewMaintenanceCostApi(
  costId: string,
  decision: 'approved' | 'rejected',
  ownerNote: string,
): Promise<MaintenanceCostDoc> {
  const res = await apiRequest<{ maintenanceCost: MaintenanceCostDoc }>(
    `/api/maintenance-costs/${encodeURIComponent(costId)}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ decision, ownerNote }),
    },
  );
  return res.maintenanceCost;
}

export async function deleteMaintenanceCostApi(costId: string): Promise<void> {
  await apiRequest(`/api/maintenance-costs/${encodeURIComponent(costId)}`, {
    method: 'DELETE',
  });
}
