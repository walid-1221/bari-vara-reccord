import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from './auth.ts';
import {
  type AccessCodeRecord,
  classifyMongoError,
  DatabaseNotConfiguredError,
  getCollections,
  isMongoConfigured,
  type MaintenanceCostRecord,
  type MembershipRecord,
  type PaymentRequestRecord,
  type PropertyRecord,
  type UnitRecord,
} from './db.ts';

const LIMITS = {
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
} as const;

const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  CODE: /^[A-Z0-9]+$/,
  MONTH: /^[0-9]{4}-[0-9]{2}$/,
  DATE: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
} as const;

const CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'INR'] as const;
const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'bKash', 'Nagad', 'Check', 'Other'] as const;
const MEMBER_ROLES = ['tenant', 'moderator', 'admin'] as const;
const MAINT_CATEGORIES = [
  'Electric Meter Recharge',
  'WASA Bill',
  'Gas Bill',
  'Lift & Generator',
  'Cleaning & Security',
  'Repair & Maintenance',
  'Other',
] as const;

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function asString(value: unknown, maxLen: number, fieldName: string, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, `${fieldName} is required.`);
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, `${fieldName} must be text.`);
  }
  const trimmed = value.trim().slice(0, maxLen);
  if (required && trimmed.length === 0) {
    throw new HttpError(400, `${fieldName} is required.`);
  }
  return trimmed;
}

function asValidId(value: unknown, fieldName: string): string {
  const str = asString(value, LIMITS.ID_MAX, fieldName, true);
  if (!PATTERNS.ID.test(str)) {
    throw new HttpError(400, `Invalid ${fieldName} format.`);
  }
  return str;
}

function asPatternString(value: unknown, regex: RegExp, fieldName: string): string {
  const str = asString(value, 64, fieldName, true);
  if (!regex.test(str)) {
    throw new HttpError(400, `Invalid ${fieldName} format.`);
  }
  return str;
}

function asMoney(value: unknown, maxVal: number, fieldName: string): number {
  const num = typeof value === 'number' ? value : Number(value ?? 0);
  if (!Number.isFinite(num) || num < 0 || num > maxVal) {
    throw new HttpError(400, `${fieldName} must be between 0 and ${maxVal.toLocaleString()}.`);
  }
  return Math.round(num * 100) / 100;
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fieldName: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new HttpError(400, `Invalid ${fieldName}.`);
  }
  return value as T;
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function generateAccessCode(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildDefaultUnitNames(count: number, style: 'flat' | 'unit'): string[] {
  const names: string[] = [];
  if (style === 'flat') {
    const letters = ['A', 'B', 'C', 'D'];
    for (let i = 0; i < count; i++) {
      const floor = Math.floor(i / 2) + 1;
      const letter = letters[i % 2];
      names.push(`Flat ${floor}${letter}`);
    }
  } else {
    for (let i = 0; i < count; i++) {
      names.push(`Unit ${String(i + 1).padStart(2, '0')}`);
    }
  }
  return names;
}

function stripMongoId<T extends Record<string, unknown>>(doc: T): Omit<T, '_id'> {
  const copy = { ...doc };
  delete copy._id;
  return copy;
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Support both direct /api/* and Netlify /.netlify/functions/api/* paths
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const netlifyPrefix = '/.netlify/functions/api';
    if (req.url.startsWith(netlifyPrefix)) {
      const suffix = req.url.slice(netlifyPrefix.length);
      req.url = `/api${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
    }
    next();
  });

  app.get(
    '/api/health',
    asyncHandler(async (_req: Request, res: Response) => {
      const dbConfigured = isMongoConfigured();
      if (!dbConfigured) {
        res.json({
          ok: true,
          app: 'RentLedger',
          database: 'mongodb',
          dbConfigured: false,
          dbConnected: false,
        });
        return;
      }

      try {
        await getCollections();
        res.json({
          ok: true,
          app: 'RentLedger',
          database: 'mongodb',
          dbConfigured: true,
          dbConnected: true,
        });
      } catch (err) {
        const classified = classifyMongoError(err);
        res.status(503).json({
          ok: false,
          app: 'RentLedger',
          database: 'mongodb',
          dbConfigured: true,
          dbConnected: false,
          code: classified?.code || 'db_error',
          error:
            classified?.message ||
            (err instanceof Error ? err.name : 'MongoDB connection failed.'),
        });
      }
    }),
  );

  // --- Authentication Routes ---

  app.post(
    '/api/auth/register',
    asyncHandler(async (req, res) => {
      const displayName = asString(req.body?.displayName, LIMITS.PERSON_NAME_MAX, 'Full name', true);
      const rawEmail = asString(req.body?.email, LIMITS.EMAIL_MAX, 'Email', true).toLowerCase();
      if (!PATTERNS.EMAIL.test(rawEmail)) {
        throw new HttpError(400, 'Please enter a valid email address.');
      }
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 6 || password.length > 128) {
        throw new HttpError(400, 'Password must be between 6 and 128 characters.');
      }
      const preferredMode =
        req.body?.preferredMode === 'tenant' ? 'tenant' : 'owner';

      const { users } = await getCollections();
      const existing = await users.findOne({ email: rawEmail });
      if (existing) {
        throw new HttpError(409, 'An account with this email already exists. Please sign in.');
      }

      const now = new Date().toISOString();
      const uid = generateId('usr');
      const passwordHash = hashPassword(password);

      await users.insertOne({
        uid,
        displayName,
        email: rawEmail,
        passwordHash,
        preferredMode,
        createdAt: now,
        updatedAt: now,
      });

      const token = signSessionToken({ uid, email: rawEmail, displayName });
      res.status(201).json({
        token,
        user: {
          uid,
          displayName,
          email: rawEmail,
          preferredMode,
        },
      });
    }),
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const rawEmail = asString(req.body?.email, LIMITS.EMAIL_MAX, 'Email', true).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        throw new HttpError(400, 'Password is required.');
      }

      const { users } = await getCollections();
      const found = await users.findOne({ email: rawEmail });
      if (!found || !verifyPassword(password, found.passwordHash)) {
        throw new HttpError(401, 'Invalid email or password.');
      }

      const nextMode =
        req.body?.preferredMode === 'owner' || req.body?.preferredMode === 'tenant'
          ? req.body.preferredMode
          : found.preferredMode;

      if (nextMode !== found.preferredMode) {
        await users.updateOne(
          { uid: found.uid },
          { $set: { preferredMode: nextMode, updatedAt: new Date().toISOString() } },
        );
      }

      const token = signSessionToken({
        uid: found.uid,
        email: found.email,
        displayName: found.displayName,
      });

      res.json({
        token,
        user: {
          uid: found.uid,
          displayName: found.displayName,
          email: found.email,
          preferredMode: nextMode,
        },
      });
    }),
  );

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const { users } = await getCollections();
      const found = await users.findOne({ uid: authUser.uid });
      if (!found) {
        throw new HttpError(401, 'Account not found.');
      }
      res.json({
        user: {
          uid: found.uid,
          displayName: found.displayName,
          email: found.email,
          preferredMode: found.preferredMode,
        },
      });
    }),
  );

  app.patch(
    '/api/auth/mode',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const preferredMode = asEnum(req.body?.preferredMode, ['owner', 'tenant'] as const, 'Portal mode');
      const { users } = await getCollections();
      await users.updateOne(
        { uid: authUser.uid },
        { $set: { preferredMode, updatedAt: new Date().toISOString() } },
      );
      res.json({ ok: true, preferredMode });
    }),
  );

  // --- Workspace Fetch Routes ---

  app.get(
    '/api/owner/workspace',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const { properties, units, memberships, paymentRequests, maintenanceCosts } =
        await getCollections();

      const [propsList, unitsList, memList, reqList, maintList] = await Promise.all([
        properties.find({ ownerId: uid }).toArray(),
        units.find({ ownerId: uid }).toArray(),
        memberships.find({ ownerId: uid }).toArray(),
        paymentRequests.find({ ownerId: uid }).toArray(),
        maintenanceCosts.find({ ownerId: uid }).toArray(),
      ]);

      res.json({
        properties: propsList.map(stripMongoId),
        units: unitsList.map(stripMongoId),
        memberships: memList.map(stripMongoId),
        paymentRequests: reqList.map(stripMongoId),
        maintenanceCosts: maintList.map(stripMongoId),
      });
    }),
  );

  app.get(
    '/api/tenant/workspace',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const { memberships, paymentRequests, maintenanceCosts } = await getCollections();

      const [memList, reqList, maintList] = await Promise.all([
        memberships.find({ tenantUid: uid }).toArray(),
        paymentRequests.find({ tenantUid: uid }).toArray(),
        maintenanceCosts.find({ submittedByUid: uid }).toArray(),
      ]);

      res.json({
        memberships: memList.map(stripMongoId),
        paymentRequests: reqList.map(stripMongoId),
        maintenanceCosts: maintList.map(stripMongoId),
      });
    }),
  );

  // --- Properties & Units ---

  app.post(
    '/api/properties',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const name = asString(req.body?.name, LIMITS.PROPERTY_NAME_MAX, 'Property name', true);
      const address = asString(req.body?.address, LIMITS.ADDRESS_MAX, 'Address', false);
      const currency = asEnum(req.body?.currency, CURRENCIES, 'Currency');
      const unitCountRaw = Number(req.body?.unitCount ?? 11);
      if (!Number.isInteger(unitCountRaw) || unitCountRaw < 1 || unitCountRaw > LIMITS.UNIT_COUNT_MAX) {
        throw new HttpError(400, `Number of units must be between 1 and ${LIMITS.UNIT_COUNT_MAX}.`);
      }
      const unitNamingStyle =
        req.body?.unitNamingStyle === 'unit' ? 'unit' : 'flat';
      const defaultRent = asMoney(req.body?.defaultRent, LIMITS.RENT_MAX, 'Default rent');
      const defaultGas = asMoney(req.body?.defaultGas, LIMITS.BILL_MAX, 'Default gas bill');
      const defaultWasa = asMoney(req.body?.defaultWasa, LIMITS.BILL_MAX, 'Default WASA bill');
      const defaultServiceCharge = asMoney(
        req.body?.defaultServiceCharge,
        LIMITS.BILL_MAX,
        'Default service charge',
      );

      const { properties, accessCodes, units } = await getCollections();
      const now = new Date().toISOString();
      const propertyId = generateId('prop');

      // Generate unique access code
      let accessCode = generateAccessCode(8);
      for (let attempt = 0; attempt < 5; attempt++) {
        const collision = await accessCodes.findOne({ code: accessCode });
        if (!collision) break;
        accessCode = generateAccessCode(8);
      }

      const unitNames = buildDefaultUnitNames(unitCountRaw, unitNamingStyle);
      const propertyDoc: PropertyRecord = {
        id: propertyId,
        name,
        address,
        ownerId: authUser.uid,
        ownerName: authUser.displayName,
        accessCode,
        currency,
        unitCount: unitCountRaw,
        defaultRent,
        defaultGas,
        defaultWasa,
        defaultServiceCharge,
        createdAt: now,
        updatedAt: now,
      };

      const accessCodeDoc: AccessCodeRecord = {
        code: accessCode,
        propertyId,
        propertyName: name,
        ownerId: authUser.uid,
        ownerName: authUser.displayName,
        currency,
        unitNames,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      const unitDocs: UnitRecord[] = unitNames.map((unitNumber, index) => ({
        id: generateId('unit'),
        propertyId,
        ownerId: authUser.uid,
        unitNumber,
        familyName: `Family ${index + 1}`,
        expectedRent: defaultRent,
        expectedGas: defaultGas,
        expectedWasa: defaultWasa,
        expectedServiceCharge: defaultServiceCharge,
        sortOrder: index + 1,
        createdAt: now,
        updatedAt: now,
      }));

      await properties.insertOne(propertyDoc);
      await accessCodes.insertOne(accessCodeDoc);
      if (unitDocs.length > 0) {
        await units.insertMany(unitDocs);
      }

      res.status(201).json({ property: stripMongoId(propertyDoc) });
    }),
  );

  app.post(
    '/api/properties/:id/regenerate-code',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const propertyId = asValidId(req.params.id, 'propertyId');
      const { properties, accessCodes, units } = await getCollections();

      const property = await properties.findOne({ id: propertyId, ownerId: uid });
      if (!property) {
        throw new HttpError(404, 'Property not found.');
      }

      let nextCode = generateAccessCode(8);
      for (let attempt = 0; attempt < 5; attempt++) {
        const collision = await accessCodes.findOne({ code: nextCode });
        if (!collision) break;
        nextCode = generateAccessCode(8);
      }

      const propUnits = await units
        .find({ propertyId, ownerId: uid })
        .sort({ sortOrder: 1 })
        .toArray();
      const unitNames = propUnits.map((u) => u.unitNumber);
      const now = new Date().toISOString();

      await accessCodes.updateMany(
        { propertyId, ownerId: uid, isActive: true },
        { $set: { isActive: false, updatedAt: now } },
      );

      await accessCodes.insertOne({
        code: nextCode,
        propertyId: property.id,
        propertyName: property.name,
        ownerId: uid,
        ownerName: property.ownerName,
        currency: property.currency,
        unitNames,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      await properties.updateOne(
        { id: propertyId, ownerId: uid },
        { $set: { accessCode: nextCode, updatedAt: now } },
      );

      res.json({ accessCode: nextCode });
    }),
  );

  app.post(
    '/api/properties/:id/units',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const propertyId = asValidId(req.params.id, 'propertyId');
      const unitNumber = asString(req.body?.unitNumber, LIMITS.UNIT_NAME_MAX, 'Unit number', true);
      const familyName = asString(req.body?.familyName, LIMITS.PERSON_NAME_MAX, 'Family name', false);
      const expectedRent = asMoney(req.body?.expectedRent, LIMITS.RENT_MAX, 'Expected rent');
      const expectedGas = asMoney(req.body?.expectedGas, LIMITS.BILL_MAX, 'Expected gas');
      const expectedWasa = asMoney(req.body?.expectedWasa, LIMITS.BILL_MAX, 'Expected WASA');
      const expectedServiceCharge = asMoney(
        req.body?.expectedServiceCharge,
        LIMITS.BILL_MAX,
        'Expected service charge',
      );

      const { properties, units, accessCodes } = await getCollections();
      const property = await properties.findOne({ id: propertyId, ownerId: uid });
      if (!property) {
        throw new HttpError(404, 'Property not found.');
      }

      const existingUnits = await units.find({ propertyId, ownerId: uid }).toArray();
      if (existingUnits.length >= LIMITS.UNIT_COUNT_MAX) {
        throw new HttpError(400, `Maximum of ${LIMITS.UNIT_COUNT_MAX} units allowed per property.`);
      }

      const now = new Date().toISOString();
      const maxSort = existingUnits.reduce((m, u) => Math.max(m, u.sortOrder), 0);
      const unitDoc: UnitRecord = {
        id: generateId('unit'),
        propertyId,
        ownerId: uid,
        unitNumber,
        familyName,
        expectedRent,
        expectedGas,
        expectedWasa,
        expectedServiceCharge,
        sortOrder: maxSort + 1,
        createdAt: now,
        updatedAt: now,
      };

      await units.insertOne(unitDoc);

      const updatedNames = [...existingUnits.sort((a, b) => a.sortOrder - b.sortOrder).map((u) => u.unitNumber), unitNumber];
      await Promise.all([
        properties.updateOne(
          { id: propertyId, ownerId: uid },
          { $set: { unitCount: updatedNames.length, updatedAt: now } },
        ),
        accessCodes.updateMany(
          { propertyId, ownerId: uid, isActive: true },
          { $set: { unitNames: updatedNames, updatedAt: now } },
        ),
      ]);

      res.status(201).json({ unit: stripMongoId(unitDoc) });
    }),
  );

  app.patch(
    '/api/units/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const unitId = asValidId(req.params.id, 'unitId');
      const unitNumber = asString(req.body?.unitNumber, LIMITS.UNIT_NAME_MAX, 'Unit number', true);
      const familyName = asString(req.body?.familyName, LIMITS.PERSON_NAME_MAX, 'Family name', false);
      const expectedRent = asMoney(req.body?.expectedRent, LIMITS.RENT_MAX, 'Expected rent');
      const expectedGas = asMoney(req.body?.expectedGas, LIMITS.BILL_MAX, 'Expected gas');
      const expectedWasa = asMoney(req.body?.expectedWasa, LIMITS.BILL_MAX, 'Expected WASA');
      const expectedServiceCharge = asMoney(
        req.body?.expectedServiceCharge,
        LIMITS.BILL_MAX,
        'Expected service charge',
      );

      const { units, accessCodes } = await getCollections();
      const existing = await units.findOne({ id: unitId, ownerId: uid });
      if (!existing) {
        throw new HttpError(404, 'Unit not found.');
      }

      const now = new Date().toISOString();
      await units.updateOne(
        { id: unitId, ownerId: uid },
        {
          $set: {
            unitNumber,
            familyName,
            expectedRent,
            expectedGas,
            expectedWasa,
            expectedServiceCharge,
            updatedAt: now,
          },
        },
      );

      const allUnits = await units
        .find({ propertyId: existing.propertyId, ownerId: uid })
        .sort({ sortOrder: 1 })
        .toArray();
      await accessCodes.updateMany(
        { propertyId: existing.propertyId, ownerId: uid, isActive: true },
        { $set: { unitNames: allUnits.map((u) => u.unitNumber), updatedAt: now } },
      );

      const updated = await units.findOne({ id: unitId });
      res.json({ unit: updated ? stripMongoId(updated) : null });
    }),
  );

  app.delete(
    '/api/units/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const unitId = asValidId(req.params.id, 'unitId');
      const { units, properties, accessCodes } = await getCollections();

      const existing = await units.findOne({ id: unitId, ownerId: uid });
      if (!existing) {
        throw new HttpError(404, 'Unit not found.');
      }

      const siblingCount = await units.countDocuments({
        propertyId: existing.propertyId,
        ownerId: uid,
      });
      if (siblingCount <= 1) {
        throw new HttpError(400, 'A property must retain at least one unit.');
      }

      await units.deleteOne({ id: unitId, ownerId: uid });
      const remaining = await units
        .find({ propertyId: existing.propertyId, ownerId: uid })
        .sort({ sortOrder: 1 })
        .toArray();

      const now = new Date().toISOString();
      await Promise.all([
        properties.updateOne(
          { id: existing.propertyId, ownerId: uid },
          { $set: { unitCount: remaining.length, updatedAt: now } },
        ),
        accessCodes.updateMany(
          { propertyId: existing.propertyId, ownerId: uid, isActive: true },
          { $set: { unitNames: remaining.map((u) => u.unitNumber), updatedAt: now } },
        ),
      ]);

      res.json({ ok: true });
    }),
  );

  // --- Access Codes & Tenant Memberships ---

  app.get(
    '/api/access-codes/:code',
    requireAuth,
    asyncHandler(async (req, res) => {
      const normalized = asString(req.params.code, LIMITS.CODE_MAX, 'Access code', true).toUpperCase();
      if (
        normalized.length < LIMITS.CODE_MIN ||
        normalized.length > LIMITS.CODE_MAX ||
        !PATTERNS.CODE.test(normalized)
      ) {
        throw new HttpError(400, 'Invalid access code format.');
      }

      const { accessCodes } = await getCollections();
      const found = await accessCodes.findOne({ code: normalized, isActive: true });
      if (!found) {
        throw new HttpError(404, 'No active property found for that access code.');
      }

      res.json({ accessCode: stripMongoId(found) });
    }),
  );

  app.post(
    '/api/memberships/join',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const normalizedCode = asString(req.body?.code, LIMITS.CODE_MAX, 'Access code', true).toUpperCase();
      if (
        normalizedCode.length < LIMITS.CODE_MIN ||
        normalizedCode.length > LIMITS.CODE_MAX ||
        !PATTERNS.CODE.test(normalizedCode)
      ) {
        throw new HttpError(400, 'Invalid access code.');
      }

      const unitNumber = asString(req.body?.unitNumber, LIMITS.UNIT_NAME_MAX, 'Unit number', true);
      const familyName = asString(req.body?.familyName, LIMITS.PERSON_NAME_MAX, 'Family name', true);
      const tenantName = asString(req.body?.tenantName, LIMITS.PERSON_NAME_MAX, 'Your name', true);

      const { accessCodes, memberships } = await getCollections();
      const codeDoc = await accessCodes.findOne({ code: normalizedCode, isActive: true });
      if (!codeDoc) {
        throw new HttpError(404, 'Access code is invalid or no longer active.');
      }

      const now = new Date().toISOString();
      const existing = await memberships.findOne({
        propertyId: codeDoc.propertyId,
        tenantUid: authUser.uid,
      });

      if (existing) {
        const preservedRole = existing.status === 'active' ? existing.role : 'tenant';
        await memberships.updateOne(
          { id: existing.id },
          {
            $set: {
              tenantName,
              unitNumber,
              familyName,
              accessCode: codeDoc.code,
              propertyName: codeDoc.propertyName,
              ownerName: codeDoc.ownerName,
              currency: codeDoc.currency,
              role: preservedRole,
              status: 'active',
              updatedAt: now,
            },
          },
        );
        const updated = await memberships.findOne({ id: existing.id });
        res.status(200).json({ membership: updated ? stripMongoId(updated) : null });
        return;
      }

      const membershipDoc: MembershipRecord = {
        id: generateId('mem'),
        propertyId: codeDoc.propertyId,
        propertyName: codeDoc.propertyName,
        ownerId: codeDoc.ownerId,
        ownerName: codeDoc.ownerName,
        tenantUid: authUser.uid,
        tenantName,
        unitNumber,
        familyName,
        currency: codeDoc.currency,
        accessCode: codeDoc.code,
        role: 'tenant',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };

      await memberships.insertOne(membershipDoc);
      res.status(201).json({ membership: stripMongoId(membershipDoc) });
    }),
  );

  app.patch(
    '/api/memberships/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const membershipId = asValidId(req.params.id, 'membershipId');
      const { memberships } = await getCollections();

      const existing = await memberships.findOne({ id: membershipId });
      if (!existing) {
        throw new HttpError(404, 'Membership not found.');
      }

      const now = new Date().toISOString();
      const isOwner = existing.ownerId === uid;
      const isSelfActiveTenant = existing.tenantUid === uid && existing.status === 'active';

      if (!isOwner && !isSelfActiveTenant) {
        throw new HttpError(403, 'You do not have permission to update this membership.');
      }

      const updates: Record<string, unknown> = { updatedAt: now };

      if (req.body?.unitNumber !== undefined) {
        updates.unitNumber = asString(req.body.unitNumber, LIMITS.UNIT_NAME_MAX, 'Unit number', true);
      }
      if (req.body?.familyName !== undefined) {
        updates.familyName = asString(req.body.familyName, LIMITS.PERSON_NAME_MAX, 'Family name', true);
      }

      if (isOwner) {
        if (req.body?.role !== undefined) {
          updates.role = asEnum(req.body.role, MEMBER_ROLES, 'Role');
        }
        if (req.body?.status !== undefined) {
          updates.status = asEnum(req.body.status, ['active', 'removed'] as const, 'Status');
        }
      }

      await memberships.updateOne({ id: membershipId }, { $set: updates });
      const updated = await memberships.findOne({ id: membershipId });
      res.json({ membership: updated ? stripMongoId(updated) : null });
    }),
  );

  // --- Payment Requests & Ledger ---

  app.post(
    '/api/payment-requests',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const propertyId = asValidId(req.body?.propertyId, 'propertyId');
      const billingMonth = asPatternString(req.body?.billingMonth, PATTERNS.MONTH, 'Billing month');
      const rentAmount = asMoney(req.body?.rentAmount, LIMITS.RENT_MAX, 'Rent amount');
      const gasAmount = asMoney(req.body?.gasAmount, LIMITS.BILL_MAX, 'Gas amount');
      const wasaAmount = asMoney(req.body?.wasaAmount, LIMITS.BILL_MAX, 'WASA amount');
      const serviceChargeAmount = asMoney(
        req.body?.serviceChargeAmount,
        LIMITS.BILL_MAX,
        'Service charge amount',
      );
      const totalAmount =
        Math.round((rentAmount + gasAmount + wasaAmount + serviceChargeAmount) * 100) / 100;

      if (totalAmount <= 0) {
        throw new HttpError(400, 'Total payment amount must be greater than zero.');
      }

      const paymentMethod = asEnum(req.body?.paymentMethod, PAYMENT_METHODS, 'Payment method');
      const note = asString(req.body?.note, LIMITS.NOTE_MAX, 'Note', false);
      const isDirect = req.body?.isDirect === true;

      const { properties, memberships, paymentRequests } = await getCollections();
      const now = new Date().toISOString();

      if (isDirect) {
        const property = await properties.findOne({ id: propertyId, ownerId: authUser.uid });
        if (!property) {
          throw new HttpError(403, 'Only the property owner can record direct payments.');
        }

        const unitNumber = asString(req.body?.unitNumber, LIMITS.UNIT_NAME_MAX, 'Unit number', true);
        const familyName = asString(req.body?.familyName, LIMITS.PERSON_NAME_MAX, 'Family name', false);
        const recordedDate = req.body?.recordedDate
          ? asPatternString(req.body.recordedDate, PATTERNS.DATE, 'Recorded date')
          : todayDateKey();

        const doc: PaymentRequestRecord = {
          id: generateId('pay'),
          propertyId: property.id,
          propertyName: property.name,
          ownerId: authUser.uid,
          tenantUid: authUser.uid,
          tenantName: 'Owner Recorded',
          unitNumber,
          familyName: familyName || unitNumber,
          billingMonth,
          rentAmount,
          gasAmount,
          wasaAmount,
          serviceChargeAmount,
          totalAmount,
          currency: property.currency,
          paymentMethod,
          note,
          ownerNote: 'Recorded directly by owner',
          status: 'accepted',
          recordedDate,
          requestedAt: now,
          reviewedAt: now,
        };

        await paymentRequests.insertOne(doc);
        res.status(201).json({ paymentRequest: stripMongoId(doc) });
        return;
      }

      const membership = await memberships.findOne({
        propertyId,
        tenantUid: authUser.uid,
        status: 'active',
      });
      if (!membership) {
        throw new HttpError(403, 'You must be an active member of this property to submit payments.');
      }

      const doc: PaymentRequestRecord = {
        id: generateId('pay'),
        propertyId: membership.propertyId,
        propertyName: membership.propertyName,
        ownerId: membership.ownerId,
        tenantUid: authUser.uid,
        tenantName: membership.tenantName,
        unitNumber: membership.unitNumber,
        familyName: membership.familyName,
        billingMonth,
        rentAmount,
        gasAmount,
        wasaAmount,
        serviceChargeAmount,
        totalAmount,
        currency: membership.currency,
        paymentMethod,
        note,
        ownerNote: '',
        status: 'pending',
        recordedDate: '',
        requestedAt: now,
        reviewedAt: null,
      };

      await paymentRequests.insertOne(doc);
      res.status(201).json({ paymentRequest: stripMongoId(doc) });
    }),
  );

  app.patch(
    '/api/payment-requests/:id/review',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const requestId = asValidId(req.params.id, 'requestId');
      const decision = asEnum(req.body?.decision, ['accepted', 'rejected'] as const, 'Decision');
      const ownerNote = asString(req.body?.ownerNote, LIMITS.NOTE_MAX, 'Owner note', false);

      const { paymentRequests } = await getCollections();
      const existing = await paymentRequests.findOne({ id: requestId });
      if (!existing) {
        throw new HttpError(404, 'Payment request not found.');
      }
      if (existing.ownerId !== uid) {
        throw new HttpError(403, 'Only the property owner can review payment requests.');
      }
      if (existing.status !== 'pending') {
        throw new HttpError(409, 'This payment request has already been reviewed.');
      }

      const now = new Date().toISOString();
      const recordedDate = decision === 'accepted' ? todayDateKey() : '';

      await paymentRequests.updateOne(
        { id: requestId, ownerId: uid, status: 'pending' },
        {
          $set: {
            status: decision,
            recordedDate,
            ownerNote,
            reviewedAt: now,
          },
        },
      );

      const updated = await paymentRequests.findOne({ id: requestId });
      res.json({ paymentRequest: updated ? stripMongoId(updated) : null });
    }),
  );

  app.delete(
    '/api/payment-requests/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const requestId = asValidId(req.params.id, 'requestId');
      const { paymentRequests } = await getCollections();

      const existing = await paymentRequests.findOne({ id: requestId });
      if (!existing) {
        throw new HttpError(404, 'Payment request not found.');
      }
      if (existing.tenantUid !== uid || existing.status !== 'pending') {
        throw new HttpError(403, 'Only your own pending payment requests can be cancelled.');
      }

      await paymentRequests.deleteOne({ id: requestId, tenantUid: uid, status: 'pending' });
      res.json({ ok: true });
    }),
  );

  // --- Maintenance Costs ---

  app.post(
    '/api/maintenance-costs',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = req.authUser!;
      const propertyId = asValidId(req.body?.propertyId, 'propertyId');
      const category = asEnum(req.body?.category, MAINT_CATEGORIES, 'Category');
      const title = asString(req.body?.title, LIMITS.TITLE_MAX, 'Description', true);
      const amount = asMoney(req.body?.amount, LIMITS.RENT_MAX, 'Amount');
      if (amount <= 0) {
        throw new HttpError(400, 'Maintenance cost amount must be greater than zero.');
      }
      const expenseDate = asPatternString(req.body?.expenseDate, PATTERNS.DATE, 'Expense date');
      const billingMonth = expenseDate.slice(0, 7);
      const note = asString(req.body?.note, LIMITS.MAINT_NOTE_MAX, 'Note', false);
      const receiptDataUrl = asString(
        req.body?.receiptDataUrl,
        LIMITS.RECEIPT_URL_MAX,
        'Receipt image',
        false,
      );
      if (receiptDataUrl && !receiptDataUrl.startsWith('data:image/')) {
        throw new HttpError(400, 'Receipt must be an image file.');
      }
      const receiptName = asString(
        req.body?.receiptName,
        LIMITS.RECEIPT_NAME_MAX,
        'Receipt filename',
        false,
      );

      const { properties, memberships, maintenanceCosts } = await getCollections();
      const property = await properties.findOne({ id: propertyId });
      if (!property) {
        throw new HttpError(404, 'Property not found.');
      }

      const now = new Date().toISOString();
      const isOwner = property.ownerId === authUser.uid;

      if (isOwner) {
        const doc: MaintenanceCostRecord = {
          id: generateId('maint'),
          propertyId: property.id,
          propertyName: property.name,
          ownerId: property.ownerId,
          submittedByUid: authUser.uid,
          submittedByName: authUser.displayName || property.ownerName,
          submittedByRole: 'owner',
          unitNumber: 'Owner',
          category,
          title,
          amount,
          currency: property.currency,
          expenseDate,
          billingMonth,
          note,
          ownerNote: '',
          receiptDataUrl,
          receiptName,
          status: 'approved',
          createdAt: now,
          updatedAt: now,
        };
        await maintenanceCosts.insertOne(doc);
        res.status(201).json({ maintenanceCost: stripMongoId(doc) });
        return;
      }

      const membership = await memberships.findOne({
        propertyId,
        tenantUid: authUser.uid,
        status: 'active',
      });
      if (!membership || (membership.role !== 'moderator' && membership.role !== 'admin')) {
        throw new HttpError(
          403,
          'Only the property owner or an assigned Moderator / Admin can submit maintenance costs.',
        );
      }

      const doc: MaintenanceCostRecord = {
        id: generateId('maint'),
        propertyId: membership.propertyId,
        propertyName: membership.propertyName,
        ownerId: membership.ownerId,
        submittedByUid: authUser.uid,
        submittedByName: membership.tenantName || authUser.displayName,
        submittedByRole: membership.role,
        unitNumber: membership.unitNumber,
        category,
        title,
        amount,
        currency: membership.currency,
        expenseDate,
        billingMonth,
        note,
        ownerNote: '',
        receiptDataUrl,
        receiptName,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      await maintenanceCosts.insertOne(doc);
      res.status(201).json({ maintenanceCost: stripMongoId(doc) });
    }),
  );

  app.patch(
    '/api/maintenance-costs/:id/review',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const costId = asValidId(req.params.id, 'costId');
      const decision = asEnum(req.body?.decision, ['approved', 'rejected'] as const, 'Decision');
      const ownerNote = asString(req.body?.ownerNote, LIMITS.NOTE_MAX, 'Owner note', false);

      const { maintenanceCosts } = await getCollections();
      const existing = await maintenanceCosts.findOne({ id: costId });
      if (!existing) {
        throw new HttpError(404, 'Maintenance cost entry not found.');
      }
      if (existing.ownerId !== uid) {
        throw new HttpError(403, 'Only the property owner can review maintenance costs.');
      }
      if (existing.status !== 'pending') {
        throw new HttpError(409, 'This maintenance cost entry has already been reviewed.');
      }

      const now = new Date().toISOString();
      await maintenanceCosts.updateOne(
        { id: costId, ownerId: uid, status: 'pending' },
        { $set: { status: decision, ownerNote, updatedAt: now } },
      );

      const updated = await maintenanceCosts.findOne({ id: costId });
      res.json({ maintenanceCost: updated ? stripMongoId(updated) : null });
    }),
  );

  app.delete(
    '/api/maintenance-costs/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const uid = req.authUser!.uid;
      const costId = asValidId(req.params.id, 'costId');
      const { maintenanceCosts } = await getCollections();

      const existing = await maintenanceCosts.findOne({ id: costId });
      if (!existing) {
        throw new HttpError(404, 'Maintenance cost entry not found.');
      }

      const canDelete =
        existing.ownerId === uid ||
        (existing.submittedByUid === uid && existing.status === 'pending');

      if (!canDelete) {
        throw new HttpError(403, 'You do not have permission to delete this maintenance cost.');
      }

      await maintenanceCosts.deleteOne({ id: costId });
      res.json({ ok: true });
    }),
  );

  // Error handler for all API routes
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DatabaseNotConfiguredError) {
      res.status(503).json({ error: err.message });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const mongoErr = classifyMongoError(err);
    if (mongoErr) {
      res.status(mongoErr.statusCode).json({ error: mongoErr.message });
      return;
    }
    console.error('Unhandled API error:', err instanceof Error ? err.name : err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
