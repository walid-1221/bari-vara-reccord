import { MongoClient, type Collection, type Db, type Document } from 'mongodb';

export class DatabaseNotConfiguredError extends Error {
  statusCode: number;

  constructor(
    message = 'MongoDB is not configured. Set MONGODB_URI in your .env file or Netlify environment variables.',
  ) {
    super(message);
    this.name = 'DatabaseNotConfiguredError';
    this.statusCode = 503;
  }
}

export interface UserRecord extends Document {
  uid: string;
  displayName: string;
  email: string;
  passwordHash: string;
  preferredMode: 'owner' | 'tenant';
  createdAt: string;
  updatedAt: string;
}

export interface PropertyRecord extends Document {
  id: string;
  name: string;
  address: string;
  ownerId: string;
  ownerName: string;
  accessCode: string;
  currency: 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
  unitCount: number;
  defaultRent: number;
  defaultGas: number;
  defaultWasa: number;
  defaultServiceCharge: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccessCodeRecord extends Document {
  code: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  ownerName: string;
  currency: 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
  unitNames: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UnitRecord extends Document {
  id: string;
  propertyId: string;
  ownerId: string;
  unitNumber: string;
  familyName: string;
  expectedRent: number;
  expectedGas: number;
  expectedWasa: number;
  expectedServiceCharge: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipRecord extends Document {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  ownerName: string;
  tenantUid: string;
  tenantName: string;
  unitNumber: string;
  familyName: string;
  currency: 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
  accessCode: string;
  role: 'tenant' | 'moderator' | 'admin';
  status: 'active' | 'removed';
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRequestRecord extends Document {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  tenantUid: string;
  tenantName: string;
  unitNumber: string;
  familyName: string;
  billingMonth: string;
  rentAmount: number;
  gasAmount: number;
  wasaAmount: number;
  serviceChargeAmount: number;
  totalAmount: number;
  currency: 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
  paymentMethod: 'Cash' | 'Bank Transfer' | 'bKash' | 'Nagad' | 'Check' | 'Other';
  note: string;
  ownerNote: string;
  status: 'pending' | 'accepted' | 'rejected';
  recordedDate: string;
  requestedAt: string;
  reviewedAt: string | null;
}

export interface MaintenanceCostRecord extends Document {
  id: string;
  propertyId: string;
  propertyName: string;
  ownerId: string;
  submittedByUid: string;
  submittedByName: string;
  submittedByRole: 'owner' | 'admin' | 'moderator';
  unitNumber: string;
  category:
    | 'Electric Meter Recharge'
    | 'WASA Bill'
    | 'Gas Bill'
    | 'Lift & Generator'
    | 'Cleaning & Security'
    | 'Repair & Maintenance'
    | 'Other';
  title: string;
  amount: number;
  currency: 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';
  expenseDate: string;
  billingMonth: string;
  note: string;
  ownerNote: string;
  receiptDataUrl: string;
  receiptName: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

interface CachedMongoState {
  clientPromise?: Promise<MongoClient>;
  indexesReady?: Promise<void>;
  uri?: string;
}

const globalForMongo = globalThis as typeof globalThis & {
  __rentledgerMongo?: CachedMongoState;
};

function readMongoUri(): string {
  let uri = process.env.MONGODB_URI?.trim() || '';
  if (
    (uri.startsWith('"') && uri.endsWith('"')) ||
    (uri.startsWith("'") && uri.endsWith("'"))
  ) {
    uri = uri.slice(1, -1).trim();
  }
  return uri;
}

export function isMongoConfigured(): boolean {
  return readMongoUri().length > 0;
}

async function getDb(): Promise<Db> {
  const uri = readMongoUri();
  if (!uri) {
    throw new DatabaseNotConfiguredError();
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'rentledger';

  if (!globalForMongo.__rentledgerMongo) {
    globalForMongo.__rentledgerMongo = {};
  }

  const cache = globalForMongo.__rentledgerMongo;

  if (!cache.clientPromise || cache.uri !== uri) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 6000,
    });
    cache.uri = uri;
    cache.clientPromise = client.connect().catch((err) => {
      cache.clientPromise = undefined;
      cache.indexesReady = undefined;
      throw err;
    });
    cache.indexesReady = undefined;
  }

  const client = await cache.clientPromise;
  const db = client.db(dbName);

  if (!cache.indexesReady) {
    cache.indexesReady = ensureIndexes(db).catch((err) => {
      cache.indexesReady = undefined;
      throw err;
    });
  }
  await cache.indexesReady;

  return db;
}

export function classifyMongoError(err: unknown): { statusCode: number; message: string; code: string } | null {
  if (!(err instanceof Error)) return null;
  const name = err.name || '';
  const msg = err.message || '';

  if (name === 'MongoParseError' || msg.includes('Invalid scheme')) {
    return {
      statusCode: 503,
      code: 'invalid_uri',
      message:
        'Invalid MONGODB_URI format. Ensure it starts with mongodb:// or mongodb+srv://.',
    };
  }
  if (
    msg.includes('bad auth') ||
    msg.includes('Authentication failed') ||
    name === 'MongoAPIError'
  ) {
    return {
      statusCode: 503,
      code: 'auth_failed',
      message:
        'MongoDB authentication failed. Check your database username and password in MONGODB_URI.',
    };
  }
  if (
    name === 'MongoServerSelectionError' ||
    name === 'MongoNetworkError' ||
    name === 'MongoNetworkTimeoutError' ||
    msg.includes('querySrv') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNREFUSED')
  ) {
    return {
      statusCode: 503,
      code: 'network_unreachable',
      message:
        'Unable to reach MongoDB server. Verify your cluster host and ensure Network Access allows connections (e.g. 0.0.0.0/0 in Atlas).',
    };
  }
  return null;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('users').createIndex({ uid: 1 }, { unique: true }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('properties').createIndex({ id: 1 }, { unique: true }),
    db.collection('properties').createIndex({ ownerId: 1 }),
    db.collection('accessCodes').createIndex({ code: 1 }, { unique: true }),
    db.collection('accessCodes').createIndex({ propertyId: 1 }),
    db.collection('units').createIndex({ id: 1 }, { unique: true }),
    db.collection('units').createIndex({ propertyId: 1 }),
    db.collection('units').createIndex({ ownerId: 1 }),
    db.collection('memberships').createIndex({ id: 1 }, { unique: true }),
    db.collection('memberships').createIndex({ propertyId: 1, tenantUid: 1 }, { unique: true }),
    db.collection('memberships').createIndex({ ownerId: 1 }),
    db.collection('memberships').createIndex({ tenantUid: 1 }),
    db.collection('paymentRequests').createIndex({ id: 1 }, { unique: true }),
    db.collection('paymentRequests').createIndex({ propertyId: 1 }),
    db.collection('paymentRequests').createIndex({ ownerId: 1 }),
    db.collection('paymentRequests').createIndex({ tenantUid: 1 }),
    db.collection('maintenanceCosts').createIndex({ id: 1 }, { unique: true }),
    db.collection('maintenanceCosts').createIndex({ propertyId: 1 }),
    db.collection('maintenanceCosts').createIndex({ ownerId: 1 }),
    db.collection('maintenanceCosts').createIndex({ submittedByUid: 1 }),
  ]);
}

export interface LedgerCollections {
  users: Collection<UserRecord>;
  properties: Collection<PropertyRecord>;
  accessCodes: Collection<AccessCodeRecord>;
  units: Collection<UnitRecord>;
  memberships: Collection<MembershipRecord>;
  paymentRequests: Collection<PaymentRequestRecord>;
  maintenanceCosts: Collection<MaintenanceCostRecord>;
}

export async function getCollections(): Promise<LedgerCollections> {
  const db = await getDb();
  return {
    users: db.collection<UserRecord>('users'),
    properties: db.collection<PropertyRecord>('properties'),
    accessCodes: db.collection<AccessCodeRecord>('accessCodes'),
    units: db.collection<UnitRecord>('units'),
    memberships: db.collection<MembershipRecord>('memberships'),
    paymentRequests: db.collection<PaymentRequestRecord>('paymentRequests'),
    maintenanceCosts: db.collection<MaintenanceCostRecord>('maintenanceCosts'),
  };
}
