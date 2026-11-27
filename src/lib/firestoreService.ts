import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  type AccessCodeDoc,
  type CurrencyCode,
  type MaintenanceCategory,
  type MemberRole,
  type MembershipDoc,
  type PaymentMethod,
  type PropertyDoc,
  type UnitDoc,
  type UserProfile,
  type WorkspaceMode,
  generateAccessCode,
  generateDocId,
  getTodayDateKey,
  LIMITS,
  PATTERNS,
} from '../types/ledger';

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function sanitizeNumber(val: number, max: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.min(Math.round(val * 100) / 100, max);
}

const inFlightProfiles = new Map<string, Promise<UserProfile>>();

export async function ensureUserProfile(
  user: User,
  preferredMode: WorkspaceMode,
): Promise<UserProfile> {
  const existingPromise = inFlightProfiles.get(user.uid);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const path = `users/${user.uid}`;
    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      const displayName = clampString(
        user.displayName || user.email?.split('@')[0] || 'User',
        LIMITS.PERSON_NAME_MAX,
      );
      const email = clampString(user.email || 'user@example.com', LIMITS.EMAIL_MAX);

      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          displayName,
          email,
          preferredMode,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const created = await getDoc(userRef);
        return created.data() as UserProfile;
      }

      return snap.data() as UserProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightProfiles.delete(user.uid);
    }
  })();

  inFlightProfiles.set(user.uid, task);
  return task;
}

export async function updatePreferredMode(uid: string, preferredMode: WorkspaceMode): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    await updateDoc(userRef, {
      preferredMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreatePropertyInput {
  name: string;
  address: string;
  currency: CurrencyCode;
  unitCount: number;
  defaultRent: number;
  defaultGas: number;
  defaultWasa: number;
  defaultServiceCharge: number;
  unitNamingStyle: 'flat' | 'unit';
}

export async function createPropertyWithUnits(
  user: User,
  input: CreatePropertyInput,
): Promise<PropertyDoc> {
  const propertyId = generateDocId('prop');
  const accessCode = generateAccessCode(8);
  const name = clampString(input.name, LIMITS.PROPERTY_NAME_MAX);
  const address = clampString(input.address, LIMITS.ADDRESS_MAX);
  const ownerName = clampString(user.displayName || user.email?.split('@')[0] || 'Owner', LIMITS.PERSON_NAME_MAX);
  const unitCount = Math.max(1, Math.min(Math.floor(input.unitCount), LIMITS.UNIT_COUNT_MAX));
  const defaultRent = sanitizeNumber(input.defaultRent, LIMITS.RENT_MAX);
  const defaultGas = sanitizeNumber(input.defaultGas, LIMITS.BILL_MAX);
  const defaultWasa = sanitizeNumber(input.defaultWasa, LIMITS.BILL_MAX);
  const defaultServiceCharge = sanitizeNumber(input.defaultServiceCharge, LIMITS.BILL_MAX);

  if (!name) {
    throw new Error('Property name is required.');
  }

  const unitLabels: string[] = [];
  for (let i = 0; i < unitCount; i++) {
    if (input.unitNamingStyle === 'flat') {
      const floor = Math.floor(i / 2) + 1;
      const side = i % 2 === 0 ? 'A' : 'B';
      unitLabels.push(`Flat ${floor}${side}`);
    } else {
      unitLabels.push(`Unit ${String(i + 1).padStart(2, '0')}`);
    }
  }

  const batch = writeBatch(db);

  const propRef = doc(db, 'properties', propertyId);
  const propData = {
    id: propertyId,
    name,
    address,
    ownerId: user.uid,
    ownerName,
    accessCode,
    currency: input.currency,
    unitCount,
    defaultRent,
    defaultGas,
    defaultWasa,
    defaultServiceCharge,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(propRef, propData);

  const codeRef = doc(db, 'accessCodes', accessCode);
  batch.set(codeRef, {
    code: accessCode,
    propertyId,
    propertyName: name,
    ownerId: user.uid,
    ownerName,
    currency: input.currency,
    unitNames: unitLabels,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (let i = 0; i < unitLabels.length; i++) {
    const unitId = generateDocId('unit');
    const unitRef = doc(db, 'units', unitId);
    batch.set(unitRef, {
      id: unitId,
      propertyId,
      ownerId: user.uid,
      unitNumber: unitLabels[i],
      familyName: `Family ${i + 1}`,
      expectedRent: defaultRent,
      expectedGas: defaultGas,
      expectedWasa: defaultWasa,
      expectedServiceCharge: defaultServiceCharge,
      sortOrder: i + 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    const snap = await getDoc(propRef);
    return snap.data() as PropertyDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `properties/${propertyId}`);
  }
}

export async function regeneratePropertyAccessCode(
  property: PropertyDoc,
  unitNames: string[],
): Promise<string> {
  const newCode = generateAccessCode(8);
  const batch = writeBatch(db);

  const oldCodeRef = doc(db, 'accessCodes', property.accessCode);
  batch.update(oldCodeRef, {
    isActive: false,
    updatedAt: serverTimestamp(),
  });

  const cleanUnits = unitNames
    .map((u) => clampString(u, LIMITS.UNIT_NAME_MAX))
    .filter(Boolean)
    .slice(0, LIMITS.UNIT_COUNT_MAX);

  const newCodeRef = doc(db, 'accessCodes', newCode);
  batch.set(newCodeRef, {
    code: newCode,
    propertyId: property.id,
    propertyName: property.name,
    ownerId: property.ownerId,
    ownerName: property.ownerName,
    currency: property.currency,
    unitNames: cleanUnits,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const propRef = doc(db, 'properties', property.id);
  batch.update(propRef, {
    accessCode: newCode,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return newCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `properties/${property.id}`);
  }
}

export async function syncAccessCodeUnitNames(
  property: PropertyDoc,
  units: UnitDoc[],
): Promise<void> {
  const path = `accessCodes/${property.accessCode}`;
  const unitNames = units
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((u) => clampString(u.unitNumber, LIMITS.UNIT_NAME_MAX))
    .filter(Boolean)
    .slice(0, LIMITS.UNIT_COUNT_MAX);

  try {
    await updateDoc(doc(db, 'accessCodes', property.accessCode), {
      unitNames,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUnitDetails(
  unit: UnitDoc,
  updates: {
    unitNumber: string;
    familyName: string;
    expectedRent: number;
    expectedGas: number;
    expectedWasa: number;
    expectedServiceCharge: number;
  },
): Promise<void> {
  const path = `units/${unit.id}`;
  const unitNumber = clampString(updates.unitNumber, LIMITS.UNIT_NAME_MAX);
  if (!unitNumber) throw new Error('Unit label is required.');

  try {
    await updateDoc(doc(db, 'units', unit.id), {
      unitNumber,
      familyName: clampString(updates.familyName, LIMITS.PERSON_NAME_MAX),
      expectedRent: sanitizeNumber(updates.expectedRent, LIMITS.RENT_MAX),
      expectedGas: sanitizeNumber(updates.expectedGas, LIMITS.BILL_MAX),
      expectedWasa: sanitizeNumber(updates.expectedWasa, LIMITS.BILL_MAX),
      expectedServiceCharge: sanitizeNumber(updates.expectedServiceCharge, LIMITS.BILL_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addPropertyUnit(
  property: PropertyDoc,
  unitNumber: string,
  familyName: string,
  expectedRent: number,
  expectedGas: number,
  expectedWasa: number,
  expectedServiceCharge: number,
  nextSortOrder: number,
  currentUnitNames: string[],
): Promise<void> {
  const unitId = generateDocId('unit');
  const cleanUnitNumber = clampString(unitNumber, LIMITS.UNIT_NAME_MAX);
  if (!cleanUnitNumber) throw new Error('Unit label is required.');

  const batch = writeBatch(db);
  batch.set(doc(db, 'units', unitId), {
    id: unitId,
    propertyId: property.id,
    ownerId: property.ownerId,
    unitNumber: cleanUnitNumber,
    familyName: clampString(familyName, LIMITS.PERSON_NAME_MAX),
    expectedRent: sanitizeNumber(expectedRent, LIMITS.RENT_MAX),
    expectedGas: sanitizeNumber(expectedGas, LIMITS.BILL_MAX),
    expectedWasa: sanitizeNumber(expectedWasa, LIMITS.BILL_MAX),
    expectedServiceCharge: sanitizeNumber(expectedServiceCharge, LIMITS.BILL_MAX),
    sortOrder: Math.min(nextSortOrder, 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'properties', property.id), {
    unitCount: Math.min(currentUnitNames.length + 1, LIMITS.UNIT_COUNT_MAX),
    updatedAt: serverTimestamp(),
  });

  const updatedUnitNames = [...currentUnitNames, cleanUnitNumber].slice(0, LIMITS.UNIT_COUNT_MAX);
  batch.update(doc(db, 'accessCodes', property.accessCode), {
    unitNames: updatedUnitNames,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `units/${unitId}`);
  }
}

export async function deletePropertyUnit(
  property: PropertyDoc,
  unitId: string,
  remainingUnitNames: string[],
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'units', unitId));
  batch.update(doc(db, 'properties', property.id), {
    unitCount: Math.max(1, remainingUnitNames.length),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'accessCodes', property.accessCode), {
    unitNames: remainingUnitNames.slice(0, LIMITS.UNIT_COUNT_MAX),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `units/${unitId}`);
  }
}

export async function lookupAccessCode(rawCode: string): Promise<AccessCodeDoc | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < LIMITS.CODE_MIN || code.length > LIMITS.CODE_MAX || !PATTERNS.CODE.test(code)) {
    return null;
  }
  const path = `accessCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'accessCodes', code));
    if (!snap.exists()) return null;
    const data = snap.data() as AccessCodeDoc;
    if (!data.isActive) return null;
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinPropertyWithCode(
  user: User,
  accessCodeDoc: AccessCodeDoc,
  unitNumber: string,
  familyName: string,
  tenantName: string,
): Promise<MembershipDoc> {
  const membershipId = `${accessCodeDoc.propertyId}_${user.uid}`;
  const path = `memberships/${membershipId}`;

  const cleanUnit = clampString(unitNumber, LIMITS.UNIT_NAME_MAX);
  const cleanFamily = clampString(familyName, LIMITS.PERSON_NAME_MAX);
  const cleanTenant = clampString(
    tenantName || user.displayName || user.email?.split('@')[0] || 'Tenant',
    LIMITS.PERSON_NAME_MAX,
  );

  if (!cleanUnit) throw new Error('Please enter or select your unit / flat number.');
  if (!cleanFamily) throw new Error('Please enter your family or resident name.');

  try {
    const existing = await getDoc(doc(db, 'memberships', membershipId));
    if (existing.exists()) {
      const existingData = existing.data() as MembershipDoc;
      if (existingData.status === 'active') {
        await updateDoc(doc(db, 'memberships', membershipId), {
          tenantName: cleanTenant,
          unitNumber: cleanUnit,
          familyName: cleanFamily,
          updatedAt: serverTimestamp(),
        });
        const refreshed = await getDoc(doc(db, 'memberships', membershipId));
        return refreshed.data() as MembershipDoc;
      }
    }

    await setDoc(doc(db, 'memberships', membershipId), {
      id: membershipId,
      propertyId: accessCodeDoc.propertyId,
      propertyName: accessCodeDoc.propertyName,
      ownerId: accessCodeDoc.ownerId,
      ownerName: accessCodeDoc.ownerName,
      tenantUid: user.uid,
      tenantName: cleanTenant,
      unitNumber: cleanUnit,
      familyName: cleanFamily,
      currency: accessCodeDoc.currency,
      accessCode: accessCodeDoc.code,
      role: 'tenant',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await getDoc(doc(db, 'memberships', membershipId));
    return created.data() as MembershipDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMembershipUnit(
  membershipId: string,
  unitNumber: string,
  familyName: string,
  status?: 'active' | 'removed',
): Promise<void> {
  const path = `memberships/${membershipId}`;
  const payload: Record<string, unknown> = {
    unitNumber: clampString(unitNumber, LIMITS.UNIT_NAME_MAX),
    familyName: clampString(familyName, LIMITS.PERSON_NAME_MAX),
    updatedAt: serverTimestamp(),
  };
  if (status) {
    payload.status = status;
  }
  try {
    await updateDoc(doc(db, 'memberships', membershipId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMembershipRole(
  membershipId: string,
  role: MemberRole,
): Promise<void> {
  const path = `memberships/${membershipId}`;
  try {
    await updateDoc(doc(db, 'memberships', membershipId), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface SubmitPaymentInput {
  billingMonth: string;
  rentAmount: number;
  gasAmount: number;
  wasaAmount: number;
  serviceChargeAmount: number;
  paymentMethod: PaymentMethod;
  note: string;
}

export async function submitTenantPaymentRequest(
  user: User,
  membership: MembershipDoc,
  input: SubmitPaymentInput,
): Promise<string> {
  const requestId = generateDocId('pay');
  const path = `paymentRequests/${requestId}`;

  if (!PATTERNS.MONTH.test(input.billingMonth)) {
    throw new Error('Please choose a valid billing month (YYYY-MM).');
  }

  const rentAmount = sanitizeNumber(input.rentAmount, LIMITS.RENT_MAX);
  const gasAmount = sanitizeNumber(input.gasAmount, LIMITS.BILL_MAX);
  const wasaAmount = sanitizeNumber(input.wasaAmount, LIMITS.BILL_MAX);
  const serviceChargeAmount = sanitizeNumber(input.serviceChargeAmount, LIMITS.BILL_MAX);
  const totalAmount =
    Math.round((rentAmount + gasAmount + wasaAmount + serviceChargeAmount) * 100) / 100;

  if (totalAmount <= 0 || totalAmount > LIMITS.TOTAL_MAX) {
    throw new Error('Total payment amount must be greater than zero.');
  }

  try {
    await setDoc(doc(collection(db, 'paymentRequests'), requestId), {
      id: requestId,
      propertyId: membership.propertyId,
      propertyName: membership.propertyName,
      ownerId: membership.ownerId,
      tenantUid: user.uid,
      tenantName: membership.tenantName,
      unitNumber: membership.unitNumber,
      familyName: membership.familyName,
      billingMonth: input.billingMonth,
      rentAmount,
      gasAmount,
      wasaAmount,
      serviceChargeAmount,
      totalAmount,
      currency: membership.currency,
      paymentMethod: input.paymentMethod,
      note: clampString(input.note, LIMITS.NOTE_MAX),
      ownerNote: '',
      status: 'pending',
      recordedDate: '',
      requestedAt: serverTimestamp(),
      reviewedAt: null,
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface DirectOwnerPaymentInput {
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
}

export async function recordDirectOwnerPayment(
  user: User,
  property: PropertyDoc,
  input: DirectOwnerPaymentInput,
): Promise<string> {
  const requestId = generateDocId('pay');
  const path = `paymentRequests/${requestId}`;

  if (!PATTERNS.MONTH.test(input.billingMonth)) {
    throw new Error('Please choose a valid billing month.');
  }
  const recordedDate = PATTERNS.DATE.test(input.recordedDate)
    ? input.recordedDate
    : getTodayDateKey();

  const rentAmount = sanitizeNumber(input.rentAmount, LIMITS.RENT_MAX);
  const gasAmount = sanitizeNumber(input.gasAmount, LIMITS.BILL_MAX);
  const wasaAmount = sanitizeNumber(input.wasaAmount, LIMITS.BILL_MAX);
  const serviceChargeAmount = sanitizeNumber(input.serviceChargeAmount, LIMITS.BILL_MAX);
  const totalAmount =
    Math.round((rentAmount + gasAmount + wasaAmount + serviceChargeAmount) * 100) / 100;

  if (totalAmount <= 0 || totalAmount > LIMITS.TOTAL_MAX) {
    throw new Error('Total amount must be greater than zero.');
  }

  const unitNumber = clampString(input.unitNumber, LIMITS.UNIT_NAME_MAX);
  const familyName = clampString(input.familyName || unitNumber, LIMITS.PERSON_NAME_MAX);

  try {
    await setDoc(doc(collection(db, 'paymentRequests'), requestId), {
      id: requestId,
      propertyId: property.id,
      propertyName: property.name,
      ownerId: user.uid,
      tenantUid: user.uid,
      tenantName: property.ownerName,
      unitNumber,
      familyName,
      billingMonth: input.billingMonth,
      rentAmount,
      gasAmount,
      wasaAmount,
      serviceChargeAmount,
      totalAmount,
      currency: property.currency,
      paymentMethod: input.paymentMethod,
      note: clampString(input.note || 'Recorded directly by owner', LIMITS.NOTE_MAX),
      ownerNote: 'Recorded directly by owner',
      status: 'accepted',
      recordedDate,
      requestedAt: serverTimestamp(),
      reviewedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewPaymentRequest(
  requestId: string,
  decision: 'accepted' | 'rejected',
  ownerNote: string,
): Promise<void> {
  const path = `paymentRequests/${requestId}`;
  const recordedDate = decision === 'accepted' ? getTodayDateKey() : '';

  try {
    await updateDoc(doc(db, 'paymentRequests', requestId), {
      status: decision,
      reviewedAt: serverTimestamp(),
      recordedDate,
      ownerNote: clampString(ownerNote, LIMITS.NOTE_MAX),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelPendingPaymentRequest(requestId: string): Promise<void> {
  const path = `paymentRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'paymentRequests', requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Maintenance Cost Operations
// ---------------------------------------------------------------------------

export interface SubmitMaintenanceCostInput {
  category: MaintenanceCategory;
  title: string;
  amount: number;
  expenseDate: string;
  note: string;
  receiptDataUrl: string;
  receiptName: string;
}

export async function submitModeratorMaintenanceCost(
  user: User,
  membership: MembershipDoc,
  input: SubmitMaintenanceCostInput,
): Promise<string> {
  const costId = generateDocId('maint');
  const path = `maintenanceCosts/${costId}`;

  const role = membership.role;
  if (role !== 'moderator' && role !== 'admin') {
    throw new Error('Only an assigned Moderator or Admin can submit maintenance costs.');
  }

  const title = clampString(input.title, LIMITS.TITLE_MAX);
  if (!title) {
    throw new Error('Please enter a short description of the cost.');
  }

  const amount = sanitizeNumber(input.amount, LIMITS.RENT_MAX);
  if (amount <= 0) {
    throw new Error('Maintenance cost amount must be greater than zero.');
  }

  const expenseDate = PATTERNS.DATE.test(input.expenseDate)
    ? input.expenseDate
    : getTodayDateKey();
  const billingMonth = expenseDate.slice(0, 7);

  if (input.receiptDataUrl.length > LIMITS.RECEIPT_URL_MAX) {
    throw new Error('Receipt image exceeds maximum allowed size.');
  }

  try {
    await setDoc(doc(collection(db, 'maintenanceCosts'), costId), {
      id: costId,
      propertyId: membership.propertyId,
      propertyName: membership.propertyName,
      ownerId: membership.ownerId,
      submittedByUid: user.uid,
      submittedByName: membership.tenantName,
      submittedByRole: role,
      unitNumber: membership.unitNumber,
      category: input.category,
      title,
      amount,
      currency: membership.currency,
      expenseDate,
      billingMonth,
      note: clampString(input.note, LIMITS.MAINT_NOTE_MAX),
      ownerNote: '',
      receiptDataUrl: input.receiptDataUrl,
      receiptName: clampString(input.receiptName, LIMITS.RECEIPT_NAME_MAX),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return costId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordOwnerMaintenanceCost(
  user: User,
  property: PropertyDoc,
  input: SubmitMaintenanceCostInput,
): Promise<string> {
  const costId = generateDocId('maint');
  const path = `maintenanceCosts/${costId}`;

  const title = clampString(input.title, LIMITS.TITLE_MAX);
  if (!title) {
    throw new Error('Please enter a short description of the cost.');
  }

  const amount = sanitizeNumber(input.amount, LIMITS.RENT_MAX);
  if (amount <= 0) {
    throw new Error('Maintenance cost amount must be greater than zero.');
  }

  const expenseDate = PATTERNS.DATE.test(input.expenseDate)
    ? input.expenseDate
    : getTodayDateKey();
  const billingMonth = expenseDate.slice(0, 7);

  if (input.receiptDataUrl.length > LIMITS.RECEIPT_URL_MAX) {
    throw new Error('Receipt image exceeds maximum allowed size.');
  }

  try {
    await setDoc(doc(collection(db, 'maintenanceCosts'), costId), {
      id: costId,
      propertyId: property.id,
      propertyName: property.name,
      ownerId: user.uid,
      submittedByUid: user.uid,
      submittedByName: property.ownerName,
      submittedByRole: 'owner',
      unitNumber: 'Owner',
      category: input.category,
      title,
      amount,
      currency: property.currency,
      expenseDate,
      billingMonth,
      note: clampString(input.note, LIMITS.MAINT_NOTE_MAX),
      ownerNote: 'Recorded directly by owner',
      receiptDataUrl: input.receiptDataUrl,
      receiptName: clampString(input.receiptName, LIMITS.RECEIPT_NAME_MAX),
      status: 'approved',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return costId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewMaintenanceCost(
  costId: string,
  decision: 'approved' | 'rejected',
  ownerNote: string,
): Promise<void> {
  const path = `maintenanceCosts/${costId}`;
  try {
    await updateDoc(doc(db, 'maintenanceCosts', costId), {
      status: decision,
      ownerNote: clampString(ownerNote, LIMITS.NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMaintenanceCost(costId: string): Promise<void> {
  const path = `maintenanceCosts/${costId}`;
  try {
    await deleteDoc(doc(db, 'maintenanceCosts', costId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
