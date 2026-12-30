import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const customReq = createRequire(import.meta.url);
import {
  isSupabaseConfigured,
  testSupabaseConnection,
  supabaseGetUserById,
  supabaseGetUserByUsername,
  supabaseGetAllUsers,
  supabaseUpsertUser,
  supabaseGetChannels,
  supabaseGetChannelById,
  supabaseUpsertChannel,
  supabaseGetChannelMessages,
  supabaseInsertChannelMessage,
  supabaseGetPrivateMessages,
  supabaseInsertPrivateMessage,
  supabaseGetUserChallenge,
  supabaseUpsertUserChallenge,
  supabaseGetUserTrades,
  supabaseInsertTrade,
  supabaseGetLatestAppUpdate,
  supabaseUpsertAppUpdate,
  syncAllToSupabase,
  reconcileSupabaseData,
} from './supabase.ts';

import { createWebSdkFirestoreClient } from './firestoreAdapter.ts';

/**
 * Google Cloud Firestore Persistence Layer for Salim Full-Stack Application
 */

const SHARED_FIREBASE_PROJECT_ID = 'gen-lang-client-0204359963';
const SHARED_FIRESTORE_DB_ID = 'ai-studio-salimtradingchal-bcaa5f8f-e98b-4bbc-970c-93cebfd67fe2';

function loadAppletConfig(): Record<string, string> {
  try {
    const configPath = path.resolve('firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch {}
  return {};
}

const appletConfig = loadAppletConfig();

function resolveProjectId(): string {
  const envProj = (process.env.GOOGLE_CLOUD_PROJECT || process.env.GCP_PROJECT_ID || appletConfig.projectId || '').trim();
  if (!envProj || envProj.startsWith('ai-studio-') || envProj.endsWith('-media')) {
    return appletConfig.projectId || SHARED_FIREBASE_PROJECT_ID;
  }
  return envProj;
}

function resolveDatabaseId(): string {
  const envDb = (process.env.FIRESTORE_DATABASE_ID || appletConfig.firestoreDatabaseId || '').trim();
  if (
    !envDb ||
    envDb.endsWith('-media') ||
    envDb.includes('.firebasestorage.') ||
    envDb.includes('.appspot.')
  ) {
    return appletConfig.firestoreDatabaseId || SHARED_FIRESTORE_DB_ID;
  }
  return envDb;
}

export const projectId = resolveProjectId();
export const databaseId = resolveDatabaseId();

// 1. Initialize Firestore Server Client (prefer Web SDK adapter obeying firestore.rules; fallback to @google-cloud/firestore if configured)
let firestoreClient: any = null;
let firestoreInitError: string | null = null;

try {
  firestoreClient = createWebSdkFirestoreClient();
  if (!firestoreClient) {
    let FirestoreClass: any = null;
    try {
      const gcf = customReq('@google-cloud/firestore');
      FirestoreClass = gcf?.Firestore || null;
    } catch {}

    if (FirestoreClass) {
      const options: Record<string, unknown> = {
        projectId,
        databaseId: databaseId === '(default)' ? undefined : databaseId,
      };
      firestoreClient = new FirestoreClass(options);
      console.log(`[Salim DB] Google Cloud Firestore client initialized for project: ${projectId}, database: ${databaseId}`);
    } else {
      console.log('[Salim DB] Running with local persistent disk store (persistent_store.json)');
    }
  }
} catch (err: any) {
  firestoreInitError = err?.message || String(err);
  console.warn('[Salim DB] Firestore client notice:', firestoreInitError);
}

import { firestoreMetrics } from './metrics.ts';

export { firestoreClient };

// Circuit Breaker and Rate-Limiting Backoff
let firestoreRestBackoffUntil = 0;
export const FIRESTORE_QUOTA_COOLDOWN_MS = 60 * 60 * 1000; // 60 minutes cooldown on quota exhaustion (RESOURCE_EXHAUSTED)
export const FIRESTORE_BACKOFF_DURATION_MS = FIRESTORE_QUOTA_COOLDOWN_MS;

export function setFirestoreRestBackoff(durationMs = FIRESTORE_QUOTA_COOLDOWN_MS) {
  firestoreRestBackoffUntil = Math.max(firestoreRestBackoffUntil, Date.now() + durationMs);
  firestoreMetrics.setCircuitBreaker(firestoreRestBackoffUntil);
}

export function isFirestoreRestBackoffActive(): boolean {
  return Date.now() < firestoreRestBackoffUntil || firestoreMetrics.isCircuitBreakerActive();
}

export function handleFirestoreQuotaOrError(err: any, caller: string, collection: string) {
  const msg = err?.message || String(err);
  firestoreMetrics.recordError(caller, collection, err);
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota') ||
    msg.includes('429') ||
    msg.includes('8 RESOURCE_EXHAUSTED')
  ) {
    setFirestoreRestBackoff(FIRESTORE_QUOTA_COOLDOWN_MS);
    console.warn(
      `[Salim DB] 🛡️ Firestore Quota Exceeded in ${caller} (${collection}). Entering 15-minute circuit breaker cooldown. All requests securely served from memory & local persistent store.`
    );
  } else {
    console.warn(`[Salim DB] Firestore notice in ${caller} (${collection}):`, msg);
  }
}

// ============================================================================
// IN-MEMORY TTL CACHES (ZERO-COST READ DEFENSE)
// ============================================================================
export const userCache = new Map<number, { user: UserRecord; cachedAt: number }>();
export const usernameCache = new Map<string, { user: UserRecord; cachedAt: number }>();
const USER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes (invalidated immediately on writes)

let cachedChannels: { channels: ChannelRecord[]; cachedAt: number } | null = null;
const CHANNELS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes (invalidated immediately on writes)

let cachedAllUsers: { users: Omit<UserRecord, 'passwordHash' | 'salt'>[]; cachedAt: number } | null = null;
const ALL_USERS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes (invalidated immediately on writes)

const channelMessagesCache = new Map<string, { messages: ChannelMessage[]; cachedAt: number; requestedLimit: number }>();
const CHANNEL_MESSAGES_TTL_MS = 3 * 60 * 1000; // 3 minutes (invalidated immediately on writes)

const privateMessagesCache = new Map<string, { messages: PrivateMessageRecord[]; cachedAt: number }>();
const PRIVATE_MESSAGES_TTL_MS = 3 * 60 * 1000; // 3 minutes (invalidated immediately on writes)

const userConversationsCache = new Map<number, { conversations: any[]; cachedAt: number }>();
const USER_CONVERSATIONS_TTL_MS = 5 * 60 * 1000; // 5 minutes

const challengeCache = new Map<number, { challenge: ChallengeRecord; cachedAt: number }>();
const tradesCache = new Map<number, { trades: TradeRecord[]; cachedAt: number }>();
const CHALLENGE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function invalidateUserCache(userId?: number) {
  if (userId) {
    userCache.delete(userId);
  } else {
    userCache.clear();
  }
  usernameCache.clear();
  cachedAllUsers = null;
}

export function invalidateChannelCache(channelId?: string) {
  cachedChannels = null;
  if (channelId) {
    channelMessagesCache.delete(channelId);
  }
}

export function invalidatePrivateMessagesCache(u1: number, u2: number) {
  const pairKey = [u1, u2].sort((a, b) => a - b).join('_');
  privateMessagesCache.delete(pairKey);
  userConversationsCache.delete(u1);
  userConversationsCache.delete(u2);
}

// Persistent local disk store file for data survival across container restarts if cloud ADC is pending
const isVercelRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DATA_DIR = isVercelRuntime ? path.join(os.tmpdir(), 'salim-data') : path.resolve('data');
const LOCAL_STORE_FILE = path.join(DATA_DIR, 'persistent_store.json');

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch {}

interface LocalDiskStore {
  users: Record<string, any>;
  channels: Record<string, any>;
  channelMessages: Record<string, any[]>;
  privateMessages: Record<string, any[]>;
  challenges: Record<string, any>;
  trades: Record<string, any[]>;
  appUpdates?: AppUpdateRecord;
  appUpdatesHistory?: AppUpdateRecord[];
  globalDistributionEnabled?: boolean;
  channelViewsConfig?: ChannelViewsAutoConfig;
  channelBanners?: ChannelBannerRecord[];
  channelReadStates?: Record<string, Record<string, ChannelReadState>>;
  aiAssistant?: {
    threads?: Record<string, any>;
    messages?: any[];
    drafts?: Record<string, any>;
    pendingActions?: Record<string, any>;
    auditLogs?: any[];
  };
}

export interface ChannelReadState {
  lastReadTimestamp: number;
  lastReadMessageId?: string | null;
  updatedAt: number;
}

export interface ChannelUnreadSummaryItem {
  channelId: string;
  unreadCount: number;
  firstUnreadMessageId: string | null;
  firstUnreadTimestamp: number | null;
  lastReadTimestamp: number;
  lastReadMessageId: string | null;
  latestMessageTimestamp: number;
  latestMessageId: string | null;
  unreadMessageIds: string[];
}

function loadLocalDiskStore(): LocalDiskStore {
  try {
    if (fs.existsSync(LOCAL_STORE_FILE)) {
      const content = fs.readFileSync(LOCAL_STORE_FILE, 'utf8');
      return JSON.parse(content);
    }
  } catch (e) {
    console.warn('[Salim DB] Notice reading persistent store file, initializing clean store');
  }
  return {
    users: {},
    channels: {},
    channelMessages: {},
    privateMessages: {},
    challenges: {},
    trades: {},
  };
}

function saveLocalDiskStore(store: LocalDiskStore): void {
  try {
    fs.writeFileSync(LOCAL_STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (e) {
    console.error('[Salim DB] Error persisting store to disk:', e);
  }
}

const diskStore = loadLocalDiskStore();

export function getAiAssistantDiskStore(): NonNullable<LocalDiskStore['aiAssistant']> {
  if (!diskStore.aiAssistant || typeof diskStore.aiAssistant !== 'object') {
    diskStore.aiAssistant = {
      threads: {},
      messages: [],
      drafts: {},
      pendingActions: {},
      auditLogs: [],
    };
  }
  if (!diskStore.aiAssistant.threads) diskStore.aiAssistant.threads = {};
  if (!Array.isArray(diskStore.aiAssistant.messages)) diskStore.aiAssistant.messages = [];
  if (!diskStore.aiAssistant.drafts) diskStore.aiAssistant.drafts = {};
  if (!diskStore.aiAssistant.pendingActions) diskStore.aiAssistant.pendingActions = {};
  if (!Array.isArray(diskStore.aiAssistant.auditLogs)) diskStore.aiAssistant.auditLogs = [];
  return diskStore.aiAssistant;
}

export function saveAiAssistantDiskStore(): void {
  saveLocalDiskStore(diskStore);
}

// Dynamic secure PBKDF2 Password Hashing with per-user salt
export function hashPasswordWithSalt(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha512').toString('hex');
}

export function generateSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function verifyUserPassword(password: string, hash: string, salt: string): boolean {
  try {
    if (!hash || !salt) return false;
    const calculated = hashPasswordWithSalt(password, salt);
    return crypto.timingSafeEqual(Buffer.from(calculated, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

export function verifyUserCredential(password: string, user: Partial<UserRecord> | null | undefined): boolean {
  if (!user) return false;
  const cleanPass = String(password ?? '').trim();
  if (!cleanPass) return false;
  if (typeof user.password === 'string' && user.password.trim() === cleanPass) {
    return true;
  }
  if (user.passwordHash && user.salt) {
    return verifyUserPassword(cleanPass, user.passwordHash, user.salt);
  }
  return false;
}

// ============================================================================
// FIRESTORE TEST & VERIFICATION
// ============================================================================

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  projectId: string;
  databaseId: string;
  error?: string;
  errorType?: 'PERMISSION_DENIED' | 'NOT_FOUND' | 'UNAVAILABLE' | 'QUOTA_EXCEEDED' | 'OTHER';
}> {
  if (!firestoreClient) {
    return {
      connected: false,
      projectId,
      databaseId,
      error: firestoreInitError || 'Firestore client was not initialized',
      errorType: 'UNAVAILABLE',
    };
  }

  try {
    // Attempt a live read from health ping collection
    const pingRef = firestoreClient.collection('_system_health').doc('ping');
    await pingRef.get();
    return {
      connected: true,
      projectId,
      databaseId,
    };
  } catch (err: any) {
    const msg = err?.message || String(err);
    let errorType: 'PERMISSION_DENIED' | 'NOT_FOUND' | 'UNAVAILABLE' | 'QUOTA_EXCEEDED' | 'OTHER' = 'OTHER';

    if (msg.includes('PERMISSION_DENIED') || msg.includes('7 PERMISSION_DENIED')) {
      errorType = 'PERMISSION_DENIED';
    } else if (msg.includes('NOT_FOUND') || msg.includes('5 NOT_FOUND')) {
      errorType = 'NOT_FOUND';
    } else if (msg.includes('Quota') || msg.includes('8 RESOURCE_EXHAUSTED')) {
      errorType = 'QUOTA_EXCEEDED';
    } else if (msg.includes('UNAVAILABLE') || msg.includes('14 UNAVAILABLE')) {
      errorType = 'UNAVAILABLE';
    }

    return {
      connected: false,
      projectId,
      databaseId,
      error: msg,
      errorType,
    };
  }
}

// ============================================================================
// USER PERSISTENCE (FIRESTORE PRIMARY WITH LOCAL DISK SURVIVAL)
// ============================================================================

export interface UserRecord {
  id: number;
  username: string;
  displayName: string;
  password: string;
  passwordHash: string;
  salt: string;
  role: 'owner' | 'moderator' | 'user' | 'guest';
  avatarUrl?: string | null;
  warningsCount?: number;
  verifiedChannels?: Record<string, string>;
  isRestrictedAdmin?: boolean;
  isMessagingBlocked?: boolean;
  createdAt: number;
  updatedAt: number;
}

export async function getUserById(userId: number): Promise<UserRecord | null> {
  // 0. Check in-memory cache first
  const cached = userCache.get(userId);
  if (cached && Date.now() - cached.cachedAt < USER_CACHE_TTL_MS) {
    firestoreMetrics.recordRead('getUserById', 'users', 'cache_hit', 1, true);
    return cached.user;
  }

  // 1. Try Google Cloud Firestore (community_users first, then users)
  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      const commSnap = await firestoreClient.collection('community_users').doc(String(userId)).get();
      if (commSnap.exists) {
        const raw = commSnap.data() as any;
        const u: UserRecord = {
          id: Number(raw.id || userId),
          username: String(raw.username || ''),
          displayName: String(raw.displayName || raw.username || ''),
          password: String(raw.password || ''),
          passwordHash: String(raw.passwordHash || ''),
          salt: String(raw.salt || ''),
          role: raw.role || 'user',
          avatarUrl: raw.avatarUrl || null,
          warningsCount: Number(raw.warningsCount || 0),
          verifiedChannels: raw.verifiedChannels && typeof raw.verifiedChannels === 'object' ? raw.verifiedChannels : {},
          isRestrictedAdmin: Boolean(raw.isRestrictedAdmin || Number(raw.id || userId) === 76 || Number(raw.id || userId) === 77),
          isMessagingBlocked: Number(raw.id || userId) !== 1 && raw.role !== 'owner' && Boolean(raw.isMessagingBlocked),
          createdAt: Number(raw.createdAt || Date.now()),
          updatedAt: Number(raw.updatedAt || Date.now()),
        };
        userCache.set(userId, { user: u, cachedAt: Date.now() });
        diskStore.users[String(userId)] = u;
        firestoreMetrics.recordRead('getUserById', 'community_users', 'getDoc', 1, false);
        return u;
      }

      const snap = await firestoreClient.collection('users').doc(String(userId)).get();
      if (snap.exists) {
        const u = snap.data() as UserRecord;
        userCache.set(userId, { user: u, cachedAt: Date.now() });
        diskStore.users[String(userId)] = u;
        firestoreMetrics.recordRead('getUserById', 'users', 'getDoc', 1, false);
        return u;
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getUserById', 'users');
    }
  }

  // 2. Try Supabase fallback if configured
  if (isSupabaseConfigured()) {
    try {
      const sbUser = await supabaseGetUserById(userId);
      if (sbUser) {
        userCache.set(userId, { user: sbUser, cachedAt: Date.now() });
        return sbUser;
      }
    } catch (err: any) {
      console.warn(`[Salim DB] Supabase read notice for user ${userId}:`, err.message);
    }
  }

  // 3. Persistent disk fallback
  const diskFallback = diskStore.users[String(userId)] || null;
  if (diskFallback) {
    userCache.set(userId, { user: diskFallback, cachedAt: Date.now() });
  }
  return diskFallback;
}

export async function getUserByUsername(username: string): Promise<UserRecord | null> {
  await ensureBaselineCloudSeed();
  const clean = username.trim().toLowerCase();

  // If username matches owner aliases, immediately resolve owner user (ID 1)
  if (clean === 'salim' || clean === 'sami' || clean === 'admin') {
    const owner = await getUserById(1);
    if (owner) return owner;
  }

  // Second dedicated restricted owner account (ID 76)
  if (clean === 'salim0') {
    const owner2 = await getUserById(76);
    if (owner2) return owner2;
  }

  // Third dedicated restricted owner account (ID 77 - Salim00)
  if (clean === 'salim00') {
    const owner3 = await getUserById(77);
    if (owner3) return owner3;
  }

  // 0. Check in-memory cache first
  const cached = usernameCache.get(clean);
  if (cached && Date.now() - cached.cachedAt < USER_CACHE_TTL_MS) {
    firestoreMetrics.recordRead('getUserByUsername', 'users', 'cache_hit', 1, true);
    return cached.user;
  }

  // 1. Try Google Cloud Firestore (community_users and users)
  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      // Search community_users first (handles case-insensitive match even if usernameLower wasn't written by older client)
      const commAll = await firestoreClient.collection('community_users').get();
      if (!commAll.empty) {
        for (const d of commAll.docs) {
          const raw = d.data();
          if (raw?.username && String(raw.username).trim().toLowerCase() === clean) {
            const uid = Number(raw.id || d.id);
            const u: UserRecord = {
              id: uid,
              username: String(raw.username),
              displayName: String(raw.displayName || raw.username),
              password: String(raw.password || ''),
              passwordHash: String(raw.passwordHash || ''),
              salt: String(raw.salt || ''),
              role: raw.role || 'user',
              avatarUrl: raw.avatarUrl || null,
              warningsCount: Number(raw.warningsCount || 0),
              verifiedChannels: raw.verifiedChannels && typeof raw.verifiedChannels === 'object' ? raw.verifiedChannels : {},
              isRestrictedAdmin: Boolean(raw.isRestrictedAdmin || uid === 76 || uid === 77),
              isMessagingBlocked: uid !== 1 && raw.role !== 'owner' && Boolean(raw.isMessagingBlocked),
              createdAt: Number(raw.createdAt || Date.now()),
              updatedAt: Number(raw.updatedAt || Date.now()),
            };
            usernameCache.set(clean, { user: u, cachedAt: Date.now() });
            userCache.set(u.id, { user: u, cachedAt: Date.now() });
            diskStore.users[String(u.id)] = u;
            return u;
          }
        }
      }

      const snap = await firestoreClient
        .collection('users')
        .where('usernameLower', '==', clean)
        .limit(1)
        .get();
      if (!snap.empty) {
        const u = snap.docs[0].data() as UserRecord;
        usernameCache.set(clean, { user: u, cachedAt: Date.now() });
        userCache.set(u.id, { user: u, cachedAt: Date.now() });
        diskStore.users[String(u.id)] = u;
        firestoreMetrics.recordRead('getUserByUsername', 'users', 'query', 1, false);
        return u;
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getUserByUsername', 'users');
    }
  }

  // 2. Try Supabase fallback if configured
  if (isSupabaseConfigured()) {
    try {
      const sbUser = await supabaseGetUserByUsername(clean);
      if (sbUser) {
        usernameCache.set(clean, { user: sbUser, cachedAt: Date.now() });
        userCache.set(sbUser.id, { user: sbUser, cachedAt: Date.now() });
        return sbUser;
      }
    } catch (err: any) {
      console.warn(`[Salim DB] Supabase read notice for username ${username}:`, err.message);
    }
  }

  // 3. Persistent disk fallback
  for (const u of Object.values(diskStore.users)) {
    if (u.username && u.username.toLowerCase() === clean) {
      usernameCache.set(clean, { user: u as UserRecord, cachedAt: Date.now() });
      userCache.set(u.id, { user: u as UserRecord, cachedAt: Date.now() });
      return u as UserRecord;
    }
  }

  return null;
}

export async function getUsersCount(): Promise<number> {
  if (firestoreClient) {
    try {
      const snap = await firestoreClient.collection('community_users').count().get();
      const c = snap.data().count;
      if (c > 0) return c;
      const uSnap = await firestoreClient.collection('users').count().get();
      return uSnap.data().count;
    } catch {
      // Ignore and fallback
    }
  }
  return Object.keys(diskStore.users).length;
}

export async function createUserRecord(user: {
  id?: number;
  username: string;
  displayName: string;
  password: string;
  role?: 'owner' | 'moderator' | 'user' | 'guest';
  avatarUrl?: string | null;
}): Promise<UserRecord> {
  const existingUsers = await getAllUsersList();
  const existingCount = existingUsers.length;
  const cleanUsername = user.username.trim();
  const requestedId = user.id && Number(user.id) > 0 ? Math.floor(Number(user.id)) : 0;
  const existingSame = existingUsers.find((u) => u.username.trim().toLowerCase() === cleanUsername.toLowerCase());
  if (existingSame && !(requestedId > 0 && Number(existingSame.id) === requestedId)) {
    throw new Error('اسم المستخدم موجود مسبقاً');
  }

  // Self-bootstrap: If zero users exist, first user is automatically Owner
  const role = user.role || (existingCount === 0 ? 'owner' : 'user');
  const now = Date.now();
  const salt = generateSalt();
  const cleanPassword = user.password.trim();
  const passwordHash = hashPasswordWithSalt(cleanPassword, salt);

  const maxExistingId = Math.max(
    20,
    ...existingUsers.map((u) => Number(u.id) || 0),
    ...Object.keys(diskStore.users).map((k) => Number(k) || 0)
  );
  const idTaken = requestedId > 0 && existingUsers.some((u) => Number(u.id) === requestedId && Number(u.id) !== Number(existingSame?.id || 0));
  const nextId = existingSame
    ? Number(existingSame.id)
    : existingCount === 0
      ? 1
      : (requestedId > 0 && !idTaken ? requestedId : maxExistingId + 1);

  const record: UserRecord = {
    id: nextId,
    username: cleanUsername,
    displayName: user.displayName.trim() || cleanUsername,
    password: cleanPassword,
    passwordHash,
    salt,
    role,
    avatarUrl: user.avatarUrl || null,
    warningsCount: 0,
    verifiedChannels: {},
    isMessagingBlocked: false,
    createdAt: now,
    updatedAt: now,
  };

  const firestoreDoc = {
    ...record,
    usernameLower: record.username.toLowerCase(),
  };

  // 1. Write to Google Cloud Firestore (both community_users and users)
  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('community_users').doc(String(record.id)).set(firestoreDoc, { merge: true }),
        firestoreClient.collection('users').doc(String(record.id)).set(firestoreDoc, { merge: true }),
      ]);
      console.log(`[Salim DB] User ${record.username} (ID: ${record.id}) saved to Firestore.`);
    } catch (err: any) {
      console.warn(`[Salim DB] Firestore write notice for user ${record.id}:`, err.message);
    }
  }

  // 2. Save to persistent disk store
  diskStore.users[String(record.id)] = record;
  saveLocalDiskStore(diskStore);
  invalidateUserCache();

  // 3. Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseUpsertUser(record).catch((e) =>
      console.warn('[Salim DB] Supabase dual-write user note:', e?.message || e)
    );
  }

  return record;
}

export async function updateUserRecord(
  userId: number,
  patch: {
    displayName?: string;
    password?: string;
    role?: 'owner' | 'moderator' | 'user' | 'guest';
    avatarUrl?: string | null;
    warningsCount?: number;
    verifiedChannels?: Record<string, string>;
    isMessagingBlocked?: boolean;
  }
): Promise<UserRecord | null> {
  const existing = await getUserById(userId);
  if (!existing) return null;

  const now = Date.now();
  const updated: UserRecord = {
    ...existing,
    updatedAt: now,
  };

  if (patch.displayName !== undefined) {
    updated.displayName = String(patch.displayName).trim() || existing.displayName;
  }
  if (patch.password !== undefined && String(patch.password).trim()) {
    const cleanPass = String(patch.password).trim();
    const salt = generateSalt();
    updated.password = cleanPass;
    updated.salt = salt;
    updated.passwordHash = hashPasswordWithSalt(cleanPass, salt);
  }
  if (patch.role !== undefined && userId !== 1) {
    updated.role = patch.role;
  }
  if (patch.avatarUrl !== undefined) {
    updated.avatarUrl = patch.avatarUrl;
  }
  if (patch.warningsCount !== undefined) {
    updated.warningsCount = Number(patch.warningsCount) || 0;
  }
  if (patch.verifiedChannels !== undefined && typeof patch.verifiedChannels === 'object') {
    updated.verifiedChannels = patch.verifiedChannels;
  }
  if (patch.isMessagingBlocked !== undefined && userId !== 1 && updated.role !== 'owner') {
    updated.isMessagingBlocked = Boolean(patch.isMessagingBlocked);
  }

  const firestoreDoc = {
    ...updated,
    usernameLower: updated.username.toLowerCase(),
  };

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('community_users').doc(String(userId)).set(firestoreDoc, { merge: true }),
        firestoreClient.collection('users').doc(String(userId)).set(firestoreDoc, { merge: true }),
      ]);
    } catch (err: any) {
      console.warn(`[Salim DB] Firestore update notice for user ${userId}:`, err?.message || err);
    }
  }

  diskStore.users[String(userId)] = updated;
  saveLocalDiskStore(diskStore);
  invalidateUserCache(userId);

  if (isSupabaseConfigured()) {
    supabaseUpsertUser(updated).catch(() => {});
  }

  return updated;
}

export async function deleteUserRecord(userId: number): Promise<boolean> {
  if (userId === 1) {
    throw new Error('لا يمكن حذف حساب القائد Salim.');
  }

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('community_users').doc(String(userId)).delete(),
        firestoreClient.collection('users').doc(String(userId)).delete(),
      ]);
    } catch (err: any) {
      console.warn(`[Salim DB] Firestore delete notice for user ${userId}:`, err?.message || err);
    }

    // Also strip deleted user from channel member lists in Firestore
    try {
      const chSnap = await firestoreClient.collection('community_channels').get();
      for (const d of chSnap.docs) {
        const ch = d.data();
        const mIds = Array.isArray(ch.memberIds) ? ch.memberIds.map(Number) : [];
        const aIds = Array.isArray(ch.allowedMemberIds) ? ch.allowedMemberIds.map(Number) : [];
        if (mIds.includes(userId) || aIds.includes(userId)) {
          const nextM = mIds.filter((x: number) => x !== userId);
          const nextA = aIds.filter((x: number) => x !== userId);
          await Promise.all([
            firestoreClient.collection('community_channels').doc(d.id).set({ memberIds: nextM, allowedMemberIds: nextA, updatedAt: Date.now() }, { merge: true }),
            firestoreClient.collection('channels').doc(d.id).set({ memberIds: nextM, allowedMemberIds: nextA, updatedAt: Date.now() }, { merge: true }),
          ]);
        }
      }
    } catch {}
  }

  delete diskStore.users[String(userId)];
  for (const ch of Object.values(diskStore.channels)) {
    if (ch && Array.isArray(ch.memberIds)) {
      ch.memberIds = ch.memberIds.filter((x: number) => x !== userId);
    }
    if (ch && Array.isArray(ch.allowedMemberIds)) {
      ch.allowedMemberIds = ch.allowedMemberIds.filter((x: number) => x !== userId);
    }
  }
  saveLocalDiskStore(diskStore);
  invalidateUserCache(userId);
  invalidateChannelCache();
  return true;
}

const BASELINE_INITIAL_USERS: Array<{
  id: number;
  username: string;
  displayName: string;
  password: string;
  role: 'owner' | 'moderator' | 'user' | 'guest';
  isRestrictedAdmin?: boolean;
}> = [
  { id: 1, username: 'Salim', displayName: 'القائد Salim', password: '12345678', role: 'owner' },
  { id: 76, username: 'Salim0', displayName: 'Salim0', password: '767676', role: 'owner', isRestrictedAdmin: true },
  { id: 77, username: 'Salim00', displayName: 'Salim', password: '787878', role: 'owner', isRestrictedAdmin: true },
];

let baselineSeedDone = false;
let baselineSeedPromise: Promise<void> | null = null;

export async function ensureBaselineCloudSeed(): Promise<void> {
  if (baselineSeedDone || !firestoreClient || isFirestoreRestBackoffActive()) return;
  if (baselineSeedPromise) return baselineSeedPromise;
  baselineSeedPromise = (async () => {
    try {
      const existingComm = await firestoreClient.collection('community_users').limit(1).get();
      if (existingComm.empty) {
        const now = Date.now();
        const batch = firestoreClient.batch();
        for (const u of BASELINE_INITIAL_USERS) {
          const salt = generateSalt();
          const passwordHash = hashPasswordWithSalt(u.password, salt);
          const rec: UserRecord = {
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            password: u.password,
            passwordHash,
            salt,
            role: u.role,
            avatarUrl: u.id === 1 || u.id === 76 || u.id === 77 ? '/logo.png' : null,
            warningsCount: 0,
            verifiedChannels: {},
            ...(u.isRestrictedAdmin ? { isRestrictedAdmin: true } : {}),
            createdAt: now,
            updatedAt: now,
          };
          const docData = { ...rec, usernameLower: rec.username.toLowerCase() };
          batch.set(firestoreClient.collection('community_users').doc(String(u.id)), docData, { merge: true });
          batch.set(firestoreClient.collection('users').doc(String(u.id)), docData, { merge: true });
          diskStore.users[String(u.id)] = rec;
        }
        await batch.commit();
        saveLocalDiskStore(diskStore);
        console.log('[Salim DB] Seeded baseline leader accounts into Cloud Firestore.');
      } else {
        // Ensure Salim0 (ID 76) and Salim00 (ID 77) exist in Cloud Firestore if DB was seeded earlier
        for (const extraId of [76, 77]) {
          const docRef = await firestoreClient.collection('community_users').doc(String(extraId)).get();
          if (!docRef.exists) {
            const extraU = BASELINE_INITIAL_USERS.find((u) => u.id === extraId);
            if (extraU) {
              const now = Date.now();
              const salt = generateSalt();
              const passwordHash = hashPasswordWithSalt(extraU.password, salt);
              const rec: UserRecord = {
                id: extraU.id,
                username: extraU.username,
                displayName: extraU.displayName,
                password: extraU.password,
                passwordHash,
                salt,
                role: extraU.role,
                avatarUrl: '/logo.png',
                warningsCount: 0,
                verifiedChannels: {},
                isRestrictedAdmin: true,
                createdAt: now,
                updatedAt: now,
              };
              const docData = { ...rec, usernameLower: rec.username.toLowerCase() };
              await Promise.all([
                firestoreClient.collection('community_users').doc(String(extraId)).set(docData, { merge: true }),
                firestoreClient.collection('users').doc(String(extraId)).set(docData, { merge: true }),
              ]);
              diskStore.users[String(extraId)] = rec;
              saveLocalDiskStore(diskStore);
              invalidateUserCache(extraId);
              console.log(`[Salim DB] Synced restricted owner ${extraU.username} (ID: ${extraId}) to Cloud Firestore.`);
            }
          }
        }
      }
      baselineSeedDone = true;
    } catch (err: any) {
      console.warn('[Salim DB] Baseline cloud seed notice:', err?.message || err);
    } finally {
      baselineSeedPromise = null;
    }
  })();
  return baselineSeedPromise;
}

export async function getAllUsersList(): Promise<Omit<UserRecord, 'passwordHash' | 'salt'>[]> {
  await ensureBaselineCloudSeed();

  // 0. Check short-lived memory cache first
  if (cachedAllUsers && Date.now() - cachedAllUsers.cachedAt < ALL_USERS_CACHE_TTL_MS) {
    firestoreMetrics.recordRead('getAllUsersList', 'users', 'cache_hit', cachedAllUsers.users.length, true);
    return cachedAllUsers.users;
  }

  const results: Record<string, Omit<UserRecord, 'passwordHash' | 'salt'>> = {};
  let firestoreUsersAuthoritative = false;

  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      // community_users is canonical across web & APK clients
      const commSnap = await firestoreClient.collection('community_users').get();
      if (!commSnap.empty) {
        firestoreUsersAuthoritative = true;
        commSnap.forEach((doc: any) => {
          const d = doc.data();
          const uid = Number(d.id || doc.id);
          if (!uid || uid <= 0 || uid >= 9000000) return;
          results[String(uid)] = {
            id: uid,
            username: d.username,
            displayName: d.displayName || d.username,
            password: d.password || '',
            role: uid === 1 ? 'owner' : (d.role || 'user'),
            avatarUrl: d.avatarUrl || null,
            warningsCount: Number(d.warningsCount || 0),
            verifiedChannels: d.verifiedChannels || {},
            isRestrictedAdmin: Boolean(d.isRestrictedAdmin || uid === 76 || uid === 77),
            isMessagingBlocked: uid !== 1 && (uid === 1 ? 'owner' : (d.role || 'user')) !== 'owner' && Boolean(d.isMessagingBlocked),
            createdAt: Number(d.createdAt || Date.now()),
            updatedAt: Number(d.updatedAt || Date.now()),
          };
        });
        firestoreMetrics.recordRead('getAllUsersList', 'community_users', 'getDocs', commSnap.size, false);
      } else {
        const snap = await firestoreClient.collection('users').get();
        if (!snap.empty) {
          firestoreUsersAuthoritative = true;
          snap.forEach((doc: any) => {
            const d = doc.data();
            const uid = Number(d.id || doc.id);
            if (!uid || uid <= 0 || uid >= 9000000) return;
            results[String(uid)] = {
              id: uid,
              username: d.username,
              displayName: d.displayName || d.username,
              password: d.password || '',
              role: uid === 1 ? 'owner' : (d.role || 'user'),
              avatarUrl: d.avatarUrl || null,
              warningsCount: Number(d.warningsCount || 0),
              verifiedChannels: d.verifiedChannels || {},
              isRestrictedAdmin: Boolean(d.isRestrictedAdmin || uid === 76 || uid === 77),
              isMessagingBlocked: uid !== 1 && (uid === 1 ? 'owner' : (d.role || 'user')) !== 'owner' && Boolean(d.isMessagingBlocked),
              createdAt: Number(d.createdAt || Date.now()),
              updatedAt: Number(d.updatedAt || Date.now()),
            };
          });
          firestoreMetrics.recordRead('getAllUsersList', 'users', 'getDocs', snap.size, false);
        }
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getAllUsersList', 'community_users');
    }
  }

  // Only fall back to diskStore if Firestore didn't return an authoritative list
  if (!firestoreUsersAuthoritative) {
    for (const [id, d] of Object.entries(diskStore.users)) {
      if (!results[id]) {
        results[id] = {
          id: d.id,
          username: d.username,
          displayName: d.displayName,
          password: d.password,
          role: d.role,
          avatarUrl: d.avatarUrl,
          warningsCount: d.warningsCount,
          verifiedChannels: d.verifiedChannels || {},
          isRestrictedAdmin: Boolean(d.isRestrictedAdmin || Number(d.id) === 76 || Number(d.id) === 77),
          isMessagingBlocked: Number(d.id) !== 1 && d.role !== 'owner' && Boolean(d.isMessagingBlocked),
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
        };
      }
    }
  }

  // Fallback: read from Supabase secondary replica if still empty
  if (Object.keys(results).length === 0 && isSupabaseConfigured()) {
    try {
      const sbUsers = await supabaseGetAllUsers();
      for (const u of sbUsers) {
        const key = String(u.id);
        if (!results[key]) {
          results[key] = u;
        }
      }
    } catch {}
  }

  const finalUsers = Object.values(results).sort((a, b) => a.id - b.id);
  cachedAllUsers = { users: finalUsers, cachedAt: Date.now() };
  return finalUsers;
}


// ============================================================================
// CHANNELS PERSISTENCE
// ============================================================================

export interface ChannelRecord {
  id: string;
  name: string;
  description: string;
  isPrivate: boolean;
  isOpenPublic?: boolean;
  password?: string;
  imageUrl?: string | null;
  storagePath?: string | null;
  visibility: 'public' | 'visible' | 'hidden';
  allowedMemberIds: number[];
  memberIds: number[];
  createdAt: number;
  updatedAt?: number;
  displayMemberCount?: number | null;
}

export function isChannelOpenPublic(channel: Partial<ChannelRecord> | null | undefined): boolean {
  if (!channel) return false;
  if (channel.visibility === 'hidden') return false;
  if (channel.isOpenPublic === true) return true;
  if (channel.isOpenPublic === false) return false;
  const hasPassword = typeof channel.password === 'string' && channel.password.trim().length > 0;
  return !channel.isPrivate && !hasPassword;
}

export const INITIAL_CHANNELS_CONFIG: ChannelRecord[] = [
  {
    id: 'general_trading',
    name: '💬 دردشة عامة - دفعة 3000$',
    description: 'القناة العامة لتبادل الأفكار والنقاشات بين جميع المشتركين.',
    isPrivate: false,
    visibility: 'public',
    allowedMemberIds: [],
    memberIds: [1],
    createdAt: 1735689600000,
  },
  {
    id: 'signals_vip',
    name: '👑 قناة Salim VIP الخاصة',
    description: 'قناة التوصيات والصفقات المتقدمة الخاصة بالأعضاء المصرح لهم فقط.',
    isPrivate: true,
    visibility: 'hidden',
    allowedMemberIds: [1],
    memberIds: [1],
    createdAt: 1735689600000,
  },
];

// Seed initial channels to persistent disk if missing
for (const c of INITIAL_CHANNELS_CONFIG) {
  if (!diskStore.channels[c.id]) {
    diskStore.channels[c.id] = c;
  }
}
saveLocalDiskStore(diskStore);

export async function getChannelsForUser(userId: number, role: string): Promise<ChannelRecord[]> {
  await ensureBaselineCloudSeed();

  let allChannels: ChannelRecord[];
  if (cachedChannels && Date.now() - cachedChannels.cachedAt < CHANNELS_CACHE_TTL_MS) {
    firestoreMetrics.recordRead('getChannelsForUser', 'channels', 'cache_hit', cachedChannels.channels.length, true);
    allChannels = cachedChannels.channels;
  } else {
    const channelMap: Record<string, ChannelRecord> = {};
    let firestoreChannelsAuthoritative = false;

    if (firestoreClient && !isFirestoreRestBackoffActive()) {
      try {
        const commSnap = await firestoreClient.collection('community_channels').get();
        if (!commSnap.empty) {
          firestoreChannelsAuthoritative = true;
          commSnap.forEach((doc: any) => {
            channelMap[doc.id] = doc.data() as ChannelRecord;
          });
          firestoreMetrics.recordRead('getChannelsForUser', 'community_channels', 'getDocs', commSnap.size, false);
        } else {
          // Only fall back to legacy channels collection when community_channels is empty (avoids double collection scan)
          const snap = await firestoreClient.collection('channels').get();
          if (!snap.empty) {
            firestoreChannelsAuthoritative = true;
            snap.forEach((doc: any) => {
              if (!channelMap[doc.id]) {
                channelMap[doc.id] = doc.data() as ChannelRecord;
              }
            });
            firestoreMetrics.recordRead('getChannelsForUser', 'channels', 'getDocs', snap.size, false);
          }
        }
      } catch (err: any) {
        handleFirestoreQuotaOrError(err, 'getChannelsForUser', 'community_channels');
      }
    }

    // Fallback / merge from Supabase secondary replica if configured
    if (!firestoreChannelsAuthoritative && isSupabaseConfigured()) {
      try {
        const sbChannels = await supabaseGetChannels();
        for (const c of sbChannels) {
          if (!channelMap[c.id]) {
            channelMap[c.id] = c;
          }
        }
      } catch (err: any) {
        console.warn('[Salim DB] Supabase channels read notice:', err.message);
      }
    }

    // Only fall back to disk store when Firestore had no channels yet
    if (!firestoreChannelsAuthoritative && Object.keys(channelMap).length === 0) {
      for (const [id, c] of Object.entries(diskStore.channels)) {
        if (!channelMap[id]) {
          channelMap[id] = c;
        }
      }
    }

    allChannels = Object.values(channelMap);
    if (allChannels.length > 0) {
      cachedChannels = { channels: allChannels, cachedAt: Date.now() };
      for (const c of allChannels) {
        if (c && c.id) diskStore.channels[c.id] = c;
      }
    }
  }

  // Filter based on Zero-Trust RBAC permissions
  return allChannels.filter((channel) => {
    // Owner sees all channels
    if (role === 'owner') return true;

    // Open public channels are visible to everyone including guests
    if (isChannelOpenPublic(channel)) {
      return true;
    }

    // Hidden channels require explicit membership (never shown to guests)
    if (channel.visibility === 'hidden') {
      if (role === 'guest') return false;
      return Boolean(channel.allowedMemberIds?.includes(userId) || channel.memberIds?.includes(userId));
    }

    // Visible closed / password-protected channels are shown in the channel list
    // to everyone (including guests and non-added users) so clicking opens the password prompt;
    // entry still requires administrator authorization + valid password.
    return true;
  });
}

export async function getChannelById(channelId: string): Promise<ChannelRecord | null> {
  if (cachedChannels && Date.now() - cachedChannels.cachedAt < CHANNELS_CACHE_TTL_MS) {
    const found = cachedChannels.channels.find((c) => c.id === channelId);
    if (found) {
      firestoreMetrics.recordRead('getChannelById', 'channels', 'cache_hit', 1, true);
      return found;
    }
  }

  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      const commDoc = await firestoreClient.collection('community_channels').doc(channelId).get();
      if (commDoc.exists) {
        firestoreMetrics.recordRead('getChannelById', 'community_channels', 'getDoc', 1, false);
        return commDoc.data() as ChannelRecord;
      }
      const doc = await firestoreClient.collection('channels').doc(channelId).get();
      if (doc.exists) {
        firestoreMetrics.recordRead('getChannelById', 'channels', 'getDoc', 1, false);
        return doc.data() as ChannelRecord;
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getChannelById', 'community_channels');
    }
  }

  // Fallback to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    try {
      const sbChannel = await supabaseGetChannelById(channelId);
      if (sbChannel) return sbChannel;
    } catch {}
  }

  if (diskStore.channels[channelId]) {
    return diskStore.channels[channelId];
  }
  // Fallback: read from shared Firestore community_channels via REST
  if (!isFirestoreRestBackoffActive()) {
    try {
      const dbSeg = encodeURIComponent(databaseId || '(default)');
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSeg}/documents/community_channels/${encodeURIComponent(channelId)}`;
      const res = await fetch(url, { method: 'GET', headers: { 'Cache-Control': 'no-cache' } });
      if (res.status === 429) {
        setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      } else if (res.ok) {
        const json: any = await res.json();
        const f = json?.fields;
        if (f) {
          const str = (v: any) => (v && 'stringValue' in v ? String(v.stringValue) : undefined);
          const bool = (v: any) => (v && 'booleanValue' in v ? Boolean(v.booleanValue) : undefined);
          const num = (v: any) => (v && 'integerValue' in v ? Number(v.integerValue) : v && 'doubleValue' in v ? Number(v.doubleValue) : undefined);
          const arrNums = (v: any): number[] =>
            Array.isArray(v?.arrayValue?.values)
              ? v.arrayValue.values.map((x: any) => num(x)).filter((n: any): n is number => typeof n === 'number' && !isNaN(n))
              : [];
          const pwd = str(f.password) ?? '';
          const vis = str(f.visibility) === 'hidden' ? 'hidden' : 'public';
          const openPub = bool(f.isOpenPublic) ?? (vis !== 'hidden' && !pwd.trim() && bool(f.isPrivate) !== true);
          return {
            id: str(f.id) || channelId,
            name: str(f.name) || 'قناة تداول',
            description: str(f.description) || '',
            password: pwd,
            isOpenPublic: openPub,
            isPrivate: !openPub && (bool(f.isPrivate) ?? Boolean(pwd.trim() || vis === 'hidden')),
            visibility: vis,
            allowedMemberIds: arrNums(f.allowedMemberIds),
            memberIds: arrNums(f.memberIds),
            createdAt: num(f.createdAt) || Date.now(),
            updatedAt: num(f.updatedAt) || Date.now(),
            displayMemberCount: num(f.displayMemberCount) ?? null,
          };
        }
      }
    } catch {}
  }
  return null;
}

export async function saveChannelRecord(channel: ChannelRecord): Promise<void> {
  diskStore.channels[channel.id] = channel;
  saveLocalDiskStore(diskStore);
  invalidateChannelCache(channel.id);

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('channels').doc(channel.id).set(channel, { merge: true }),
        firestoreClient.collection('community_channels').doc(channel.id).set(channel, { merge: true }),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore save channel note:', err?.message);
    }
  }

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseUpsertChannel(channel).catch((e) =>
      console.warn('[Salim DB] Supabase save channel note:', e?.message || e)
    );
  }
}

export async function deleteChannelRecord(channelId: string): Promise<boolean> {
  delete diskStore.channels[channelId];
  saveLocalDiskStore(diskStore);
  invalidateChannelCache(channelId);

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('channels').doc(channelId).delete(),
        firestoreClient.collection('community_channels').doc(channelId).delete(),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore delete channel note:', err?.message);
    }
  }
  return true;
}

export async function joinChannelWithAccessCheck(params: {
  channelId: string;
  userId: number;
  userRole: string;
  isGuest?: boolean;
  password?: string;
}): Promise<{ channel: ChannelRecord }> {
  const { channelId, userId, userRole, isGuest, password } = params;
  const channel = await getChannelById(channelId);
  if (!channel) {
    throw new Error('القناة غير موجودة');
  }

  const openPublic = isChannelOpenPublic(channel);
  const guestAccount = Boolean(isGuest || userRole === 'guest' || userId > 9000000);

  // 1. PUBLIC CHANNELS:
  // Accessible to all registered users directly without password or administrator approval.
  // The channel remains accessible even if the user is not listed in membership records.
  if (openPublic) {
    if (!guestAccount && userId > 0) {
      const updatedMembers = Array.from(new Set([1, ...(channel.memberIds || []), userId]));
      channel.memberIds = updatedMembers;
      channel.updatedAt = Date.now();
      await saveChannelRecord(channel);
    }
    return { channel };
  }

  // 2. CLOSED / PASSWORD-PROTECTED CHANNELS:
  const isOwner = userRole === 'owner' || userId === 1;

  // RULE 1: Verify channel password FIRST (for all non-owners including guests & non-added users)
  const hasPassword = typeof channel.password === 'string' && channel.password.trim().length > 0;
  if (hasPassword && !isOwner) {
    const entered = String(password || '').trim();
    const actual = channel.password!.trim();
    if (!entered || entered !== actual) {
      throw new Error('كلمة مرور القناة غير صحيحة');
    }
  }

  // RULE 2: Even with the correct password, guests are strictly prohibited from entering closed channels
  if (guestAccount && !isOwner) {
    throw new Error('كلمة المرور صحيحة، ولكن لا يمكن للضيف الدخول إلى القناة المغلقة إلا بعد التسجيل وإضافة حسابك من قِبل الإدارة');
  }

  // RULE 3: Even with the correct password, registered users MUST be explicitly added to allowedMemberIds!
  const isAddedByAdmin = isOwner || Boolean(channel.allowedMemberIds && channel.allowedMemberIds.includes(userId));
  if (!isAddedByAdmin) {
    throw new Error('كلمة المرور صحيحة، ولكن غير مصرح لك بالانضمام: لم يقم مسؤول القناة بإضافتك إلى قائمة الأعضاء المصرح لهم');
  }

  // BOTH conditions met: Authorized by Administrator AND Correct Password entered!
  if (userId > 0) {
    const updatedMembers = Array.from(new Set([1, ...(channel.memberIds || []), userId]));
    channel.memberIds = updatedMembers;
    channel.updatedAt = Date.now();
    await saveChannelRecord(channel);
  }

  return { channel };
}

export async function addChannelMembers(channelId: string, userIds: number[]): Promise<ChannelRecord | null> {
  const channel = await getChannelById(channelId);
  if (!channel) return null;

  const currentAllowed = Array.isArray(channel.allowedMemberIds) ? channel.allowedMemberIds : [1];
  const validUserIds = userIds.map(Number).filter((id) => !isNaN(id) && id > 0);

  // Prevent adding the same user more than once, always preserve owner (1)
  const merged = Array.from(new Set([1, ...currentAllowed, ...validUserIds]));
  channel.allowedMemberIds = merged;
  channel.updatedAt = Date.now();

  await saveChannelRecord(channel);
  return channel;
}

export async function removeChannelMember(channelId: string, userId: number): Promise<ChannelRecord | null> {
  const channel = await getChannelById(channelId);
  if (!channel) return null;

  if (userId === 1) {
    throw new Error('لا يمكن إزالة مالك التطبيق الرئيسي من القناة');
  }

  // Remove from allowedMemberIds (administrator authorization)
  channel.allowedMemberIds = (channel.allowedMemberIds || [1]).filter((id) => id !== userId);
  // Also remove from active memberIds
  channel.memberIds = (channel.memberIds || [1]).filter((id) => id !== userId);
  channel.updatedAt = Date.now();

  await saveChannelRecord(channel);
  return channel;
}

export async function getChannelMembersDetails(channelId: string): Promise<{
  channel: ChannelRecord;
  members: Array<{
    id: number;
    username: string;
    displayName: string;
    avatarUrl?: string | null;
    role: string;
    isOwner: boolean;
    status: string;
  }>;
} | null> {
  const channel = await getChannelById(channelId);
  if (!channel) return null;

  const allowedIds = channel.allowedMemberIds || [1];
  const members: Array<{
    id: number;
    username: string;
    displayName: string;
    avatarUrl?: string | null;
    role: string;
    isOwner: boolean;
    status: string;
  }> = [];

  for (const id of allowedIds) {
    const user = await getUserById(id);
    if (user) {
      members.push({
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || null,
        role: user.role,
        isOwner: user.id === 1 || user.role === 'owner',
        status: user.id === 1 ? 'مالك القناة (Owner)' : 'مصرح له (Authorized Member)',
      });
    } else {
      members.push({
        id,
        username: `user_${id}`,
        displayName: `مستخدم #${id}`,
        avatarUrl: null,
        role: 'user',
        isOwner: id === 1,
        status: id === 1 ? 'مالك القناة (Owner)' : 'مصرح له (Authorized Member)',
      });
    }
  }

  return { channel, members };
}

export async function updateChannelMembers(channelId: string, memberIds: number[]): Promise<ChannelRecord | null> {
  const channel = await getChannelById(channelId);
  if (!channel) return null;

  channel.allowedMemberIds = Array.from(new Set([...memberIds, 1])); // Owner always included
  channel.memberIds = channel.allowedMemberIds;
  channel.updatedAt = Date.now();

  await saveChannelRecord(channel);
  return channel;
}

// ============================================================================
// MESSAGES PERSISTENCE
// ============================================================================

export interface ChannelMessage {
  id: string;
  channelId: string;
  senderId: number;
  senderName: string;
  senderRole: string;
  senderAvatarUrl?: string | null;
  text?: string;
  imageUrl?: string;
  storagePath?: string;
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  fileUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  replyToId?: string | null;
  replyToText?: string | null;
  replyToSenderName?: string | null;
  replyToIsDeleted?: boolean;
  reactions?: Record<string, number[]>;
  isPinned?: boolean;
  isEdited?: boolean;
  isDeleted?: boolean;
  isVirtualPersona?: boolean;
  virtualPersonaLabel?: string;
  createdByOwnerId?: number;
  viewCount?: number;
  viewedBy?: string[];
  scheduledViewCount?: number;
  scheduledViewApplyAt?: number;
  scheduledViewApplied?: boolean;
  adminViewsUpdatedAt?: number;
  timestamp: number;
}

export interface ChannelViewsChannelRule {
  enabled: boolean;
  mode: 'range' | 'fixed';
  minCount: number;
  maxCount: number;
  fixedCount: number;
  delayMinutes: number;
  updatedAt: number;
}

export interface ChannelViewsAutoConfig {
  perChannel: Record<string, ChannelViewsChannelRule>;
  updatedAt: number;
}

const DEFAULT_CHANNEL_VIEWS_RULE: ChannelViewsChannelRule = {
  enabled: false,
  mode: 'range',
  minCount: 20,
  maxCount: 60,
  fixedCount: 50,
  delayMinutes: 3,
  updatedAt: 0,
};

const DEFAULT_CHANNEL_VIEWS_CONFIG: ChannelViewsAutoConfig = {
  perChannel: {},
  updatedAt: 0,
};

let channelViewsConfigLastCloudSyncAt = 0;
const CHANNEL_VIEWS_CONFIG_SYNC_TTL_MS = 5 * 60 * 1000; // 5 minutes (quota-friendly)
const scheduledViewTimers = new Map<string, ReturnType<typeof setTimeout>>();
let scheduledViewsSweepInterval: ReturnType<typeof setInterval> | null = null;

function normalizeChannelViewsRule(raw: any): ChannelViewsChannelRule {
  const mode: 'range' | 'fixed' = raw?.mode === 'fixed' ? 'fixed' : 'range';
  let minCount = Math.max(1, Math.min(1000000, Math.floor(Number(raw?.minCount ?? 20) || 20)));
  let maxCount = Math.max(1, Math.min(1000000, Math.floor(Number(raw?.maxCount ?? 60) || 60)));
  if (maxCount < minCount) {
    const tmp = minCount;
    minCount = maxCount;
    maxCount = tmp;
  }
  const fixedCount = Math.max(1, Math.min(1000000, Math.floor(Number(raw?.fixedCount ?? 50) || 50)));
  const rawDelay = Number(raw?.delayMinutes ?? 3);
  const delayMinutes = Number.isFinite(rawDelay) ? Math.max(0, Math.min(1440, Math.round(rawDelay * 100) / 100)) : 3;
  return {
    enabled: Boolean(raw?.enabled),
    mode,
    minCount,
    maxCount,
    fixedCount,
    delayMinutes,
    updatedAt: Number(raw?.updatedAt || 0),
  };
}

function normalizeChannelViewsAutoConfig(raw: any): ChannelViewsAutoConfig {
  const perChannel: Record<string, ChannelViewsChannelRule> = {};
  if (raw && typeof raw.perChannel === 'object' && raw.perChannel !== null) {
    for (const [chId, rule] of Object.entries(raw.perChannel)) {
      const cleanId = String(chId || '').trim();
      if (!cleanId) continue;
      perChannel[cleanId] = normalizeChannelViewsRule(rule);
    }
  }
  return {
    perChannel,
    updatedAt: Number(raw?.updatedAt || 0),
  };
}

function mergeChannelViewsConfigs(
  localCfg: ChannelViewsAutoConfig,
  cloudCfg: ChannelViewsAutoConfig
): ChannelViewsAutoConfig {
  const mergedPerChannel: Record<string, ChannelViewsChannelRule> = {};
  const allIds = new Set<string>([
    ...Object.keys(localCfg.perChannel || {}),
    ...Object.keys(cloudCfg.perChannel || {}),
  ]);
  for (const chId of allIds) {
    const lRule = localCfg.perChannel[chId];
    const cRule = cloudCfg.perChannel[chId];
    if (lRule && cRule) {
      mergedPerChannel[chId] = Number(cRule.updatedAt || 0) >= Number(lRule.updatedAt || 0) ? cRule : lRule;
    } else if (cRule) {
      mergedPerChannel[chId] = cRule;
    } else if (lRule) {
      mergedPerChannel[chId] = lRule;
    }
  }
  return {
    perChannel: mergedPerChannel,
    updatedAt: Math.max(Number(localCfg.updatedAt || 0), Number(cloudCfg.updatedAt || 0)),
  };
}

export async function getChannelViewsAutoConfig(options?: { forceCloudSync?: boolean }): Promise<ChannelViewsAutoConfig> {
  const forceCloudSync = Boolean(options?.forceCloudSync);
  const localNormalized = normalizeChannelViewsAutoConfig(diskStore.channelViewsConfig || DEFAULT_CHANNEL_VIEWS_CONFIG);
  const needsSync =
    forceCloudSync ||
    channelViewsConfigLastCloudSyncAt === 0 ||
    Date.now() - channelViewsConfigLastCloudSyncAt >= CHANNEL_VIEWS_CONFIG_SYNC_TTL_MS;

  if (needsSync && firestoreClient && !isFirestoreRestBackoffActive()) {
    channelViewsConfigLastCloudSyncAt = Date.now();
    try {
      const snap = await firestoreClient.collection('counters').doc('channel_views_config').get().catch(() => null);
      if (snap && snap.exists) {
        const cloudCfg = normalizeChannelViewsAutoConfig(snap.data());
        const merged = mergeChannelViewsConfigs(localNormalized, cloudCfg);
        diskStore.channelViewsConfig = merged;
        saveLocalDiskStore(diskStore);
        return merged;
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getChannelViewsAutoConfig', 'counters/channel_views_config');
    }
  }
  return localNormalized;
}

export async function saveChannelViewsAutoConfig(payload: {
  channelId?: string;
  rule?: Partial<ChannelViewsChannelRule>;
  perChannel?: Record<string, Partial<ChannelViewsChannelRule>>;
}): Promise<ChannelViewsAutoConfig> {
  const current = await getChannelViewsAutoConfig({ forceCloudSync: true });
  const nextPerChannel: Record<string, ChannelViewsChannelRule> = { ...current.perChannel };
  const now = Date.now();

  if (payload.channelId && typeof payload.channelId === 'string') {
    const cleanId = payload.channelId.trim();
    if (cleanId) {
      const prevRule = nextPerChannel[cleanId] || DEFAULT_CHANNEL_VIEWS_RULE;
      nextPerChannel[cleanId] = normalizeChannelViewsRule({
        ...prevRule,
        ...(payload.rule || {}),
        updatedAt: now,
      });
    }
  } else if (payload.perChannel && typeof payload.perChannel === 'object') {
    for (const [chId, rawRule] of Object.entries(payload.perChannel)) {
      const cleanId = String(chId || '').trim();
      if (!cleanId) continue;
      const prevRule = nextPerChannel[cleanId] || DEFAULT_CHANNEL_VIEWS_RULE;
      nextPerChannel[cleanId] = normalizeChannelViewsRule({
        ...prevRule,
        ...(rawRule || {}),
        updatedAt: now,
      });
    }
  }

  const next: ChannelViewsAutoConfig = {
    perChannel: nextPerChannel,
    updatedAt: now,
  };
  diskStore.channelViewsConfig = next;
  saveLocalDiskStore(diskStore);
  channelViewsConfigLastCloudSyncAt = now;

  if (firestoreClient) {
    try {
      await firestoreClient.collection('counters').doc('channel_views_config').set(next);
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'saveChannelViewsAutoConfig', 'counters/channel_views_config');
      console.warn('[Salim DB] Firestore channelViewsConfig write notice:', err?.message || err);
    }
  }
  return next;
}

async function applyScheduledViewToMessage(channelId: string, messageId: string): Promise<boolean> {
  const list = diskStore.channelMessages[channelId];
  if (!Array.isArray(list)) return false;
  const msg = list.find((m: any) => m && m.id === messageId) as ChannelMessage | undefined;
  if (!msg || msg.isDeleted) return false;
  const target = Number(msg.scheduledViewCount || 0);
  const applyAt = Number(msg.scheduledViewApplyAt || 0);
  if (target <= 0 || msg.scheduledViewApplied || (applyAt > 0 && Date.now() < applyAt)) {
    return false;
  }

  const nextViewCount = msg.adminViewsUpdatedAt
    ? Math.max(1, target)
    : Math.max(Number(msg.viewCount || 1), target);
  msg.viewCount = nextViewCount;
  msg.scheduledViewApplied = true;
  msg.adminViewsUpdatedAt = Date.now();

  saveLocalDiskStore(diskStore);
  channelMessagesCache.delete(channelId);

  if (firestoreClient) {
    const payload = {
      viewCount: nextViewCount,
      scheduledViewApplied: true,
      adminViewsUpdatedAt: msg.adminViewsUpdatedAt,
    };
    const fullSubPayload = {
      ...msg,
      ...payload,
      id: msg.id,
      channelId,
      timestamp: normalizeMessageTimestamp(msg.timestamp, msg.id),
    };
    await Promise.all([
      firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).set(fullSubPayload, { merge: true }).catch(() => {}),
      firestoreClient.collection('chat_messages').doc(messageId).set(payload, { merge: true }).catch(() => {}),
    ]);
  }
  return true;
}

function scheduleMessageViewBoostTimer(channelId: string, messageId: string, applyAt: number): void {
  const key = `${channelId}::${messageId}`;
  const existing = scheduledViewTimers.get(key);
  if (existing) clearTimeout(existing);

  const delayMs = Math.max(0, applyAt - Date.now());
  // Avoid ultra-long timers (> 24h); periodic sweep handles them if needed
  if (delayMs > 24 * 60 * 60 * 1000) return;

  const timer = setTimeout(() => {
    scheduledViewTimers.delete(key);
    applyScheduledViewToMessage(channelId, messageId).catch((err) => {
      console.warn('[Salim DB] Scheduled view apply notice:', err?.message || err);
    });
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  scheduledViewTimers.set(key, timer);
}

export async function sweepDueScheduledChannelViews(): Promise<number> {
  const now = Date.now();
  let appliedCount = 0;
  const allChannels = Object.keys(diskStore.channelMessages || {});
  for (const chId of allChannels) {
    const list = diskStore.channelMessages[chId];
    if (!Array.isArray(list)) continue;
    for (const m of list) {
      if (!m || m.isDeleted || m.scheduledViewApplied) continue;
      const target = Number(m.scheduledViewCount || 0);
      const applyAt = Number(m.scheduledViewApplyAt || 0);
      if (target <= 0 || applyAt <= 0) continue;
      if (now >= applyAt) {
        const didApply = await applyScheduledViewToMessage(chId, String(m.id));
        if (didApply) appliedCount++;
      } else if (!scheduledViewTimers.has(`${chId}::${m.id}`)) {
        scheduleMessageViewBoostTimer(chId, String(m.id), applyAt);
      }
    }
  }
  return appliedCount;
}

export function startScheduledViewsWatcher(): void {
  if (scheduledViewsSweepInterval) return;
  sweepDueScheduledChannelViews().catch(() => {});
  scheduledViewsSweepInterval = setInterval(() => {
    sweepDueScheduledChannelViews().catch(() => {});
  }, 60000);
  if (typeof scheduledViewsSweepInterval.unref === 'function') {
    scheduledViewsSweepInterval.unref();
  }
}

export function stopScheduledViewsWatcher(): void {
  if (scheduledViewsSweepInterval) {
    clearInterval(scheduledViewsSweepInterval);
    scheduledViewsSweepInterval = null;
  }
  for (const timer of scheduledViewTimers.values()) {
    clearTimeout(timer);
  }
  scheduledViewTimers.clear();
}

export async function getChannelMessages(
  channelId: string,
  limitCount = 80,
  beforeTimestamp?: number,
  options?: { bypassCache?: boolean }
): Promise<ChannelMessage[]> {
  const bypassCache = Boolean(options?.bypassCache);

  // Fast zero-cost cache hit for latest channel messages (invalidated immediately on every write)
  if (!bypassCache && (!beforeTimestamp || beforeTimestamp <= 0)) {
    const cachedMsgs = channelMessagesCache.get(channelId);
    if (
      cachedMsgs &&
      Date.now() - cachedMsgs.cachedAt < CHANNEL_MESSAGES_TTL_MS &&
      (limitCount <= 0 || cachedMsgs.requestedLimit >= limitCount || cachedMsgs.messages.length < cachedMsgs.requestedLimit)
    ) {
      firestoreMetrics.recordRead('getChannelMessages', 'messages', 'cache_hit', cachedMsgs.messages.length, true);
      return limitCount > 0 ? cachedMsgs.messages.slice(-limitCount) : cachedMsgs.messages;
    }
  }

  const byId = new Map<string, ChannelMessage>();

  const isFullMessageDoc = (m: any): m is ChannelMessage =>
    Boolean(m && typeof m === 'object' && m.id && m.timestamp !== undefined && m.timestamp !== null && Number(m.timestamp) > 0);

  const mergeMessageViewFields = (existing: ChannelMessage | undefined, incoming: Partial<ChannelMessage>): ChannelMessage => {
    const prevViewed = Array.isArray(existing?.viewedBy) ? existing!.viewedBy.map(String).filter(Boolean) : [];
    const nextViewed = Array.isArray(incoming.viewedBy) ? incoming.viewedBy.map(String).filter(Boolean) : [];
    const mergedViewed = Array.from(new Set([...prevViewed, ...nextViewed]));
    const prevAdminAt = Number(existing?.adminViewsUpdatedAt || 0);
    const nextAdminAt = Number(incoming.adminViewsUpdatedAt || 0);
    const mergedAdminAt = Math.max(prevAdminAt, nextAdminAt);
    const mergedCount =
      nextAdminAt > prevAdminAt
        ? Math.max(1, Number(incoming.viewCount || 0))
        : prevAdminAt > nextAdminAt
          ? Math.max(1, Number(existing?.viewCount || 0))
          : Math.max(
              Number(existing?.viewCount || 0),
              Number(incoming.viewCount || 0),
              mergedViewed.length
            );

    const prevSchedAt = Number(existing?.scheduledViewApplyAt || 0);
    const nextSchedAt = Number(incoming.scheduledViewApplyAt || 0);
    const useIncomingSched = nextAdminAt > prevAdminAt || (nextSchedAt > 0 && nextSchedAt >= prevSchedAt);

    const incomingIsFull = isFullMessageDoc(incoming);
    const existingIsFull = isFullMessageDoc(existing);

    const base: ChannelMessage = incomingIsFull
      ? ({ ...(existing || {}), ...incoming } as ChannelMessage)
      : existingIsFull
        ? ({ ...existing! } as ChannelMessage)
        : ({ ...(existing || {}), ...incoming } as ChannelMessage);

    return {
      ...base,
      viewedBy: mergedViewed,
      viewCount: mergedCount,
      ...(mergedAdminAt > 0 ? { adminViewsUpdatedAt: mergedAdminAt } : {}),
      ...(useIncomingSched && incoming.scheduledViewCount !== undefined
        ? {
            scheduledViewCount: incoming.scheduledViewCount,
            scheduledViewApplyAt: incoming.scheduledViewApplyAt,
            scheduledViewApplied: Boolean(incoming.scheduledViewApplied),
          }
        : existing?.scheduledViewCount !== undefined
          ? {
              scheduledViewCount: existing.scheduledViewCount,
              scheduledViewApplyAt: existing.scheduledViewApplyAt,
              scheduledViewApplied: Boolean(existing.scheduledViewApplied),
            }
          : {}),
    };
  };

  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      const effectiveLimit = Math.max(1, Math.min(limitCount > 0 ? limitCount : 200, 500));
      let subQ = firestoreClient
        .collection('channels')
        .doc(channelId)
        .collection('messages')
        .orderBy('timestamp', 'asc');
      if (beforeTimestamp && beforeTimestamp > 0) {
        subQ = subQ.where('timestamp', '<', beforeTimestamp);
      }

      let flatQ = firestoreClient
        .collection('chat_messages')
        .where('channelId', '==', channelId)
        .orderBy('timestamp', 'asc');
      if (beforeTimestamp && beforeTimestamp > 0) {
        flatQ = flatQ.where('timestamp', '<', beforeTimestamp);
      }

      // Query both subcollection and flat chat_messages so client-sent messages (e.g. trade templates) are never missed
      const [subSnap, flatSnap] = await Promise.all([
        subQ.limitToLast(effectiveLimit).get().catch((err: any) => {
          handleFirestoreQuotaOrError(err, 'getChannelMessages', 'channels/messages');
          return null;
        }),
        flatQ.limitToLast(effectiveLimit).get().catch(async (err: any) => {
          const msg = String(err?.message || '').toLowerCase();
          if (msg.includes('index') || msg.includes('failed_precondition')) {
            return firestoreClient
              .collection('chat_messages')
              .where('channelId', '==', channelId)
              .limit(Math.max(effectiveLimit, 200))
              .get()
              .catch(() => null);
          }
          handleFirestoreQuotaOrError(err, 'getChannelMessages', 'chat_messages');
          return null;
        }),
      ]);

      const stubPatches = new Map<string, Partial<ChannelMessage>>();

      if (subSnap && !subSnap.empty) {
        subSnap.docs.forEach((d: any) => {
          const m = d.data() as any;
          if (!m) return;
          if (m.isDeleted) {
            if (m.id || d.id) byId.delete(String(m.id || d.id));
            return;
          }
          if (isFullMessageDoc(m)) {
            const id = String(m.id);
            const normTs = normalizeMessageTimestamp(m.timestamp, id);
            if (beforeTimestamp && beforeTimestamp > 0 && normTs >= beforeTimestamp) return;
            byId.set(id, mergeMessageViewFields(byId.get(id), { ...m, id, channelId: m.channelId || channelId, timestamp: normTs }));
          } else if (d.id) {
            stubPatches.set(String(d.id), m);
          }
        });
        firestoreMetrics.recordRead('getChannelMessages', 'channels/messages', 'getDocs', subSnap.size, false);
      }

      if (flatSnap && !flatSnap.empty) {
        flatSnap.docs.forEach((d: any) => {
          const m = d.data() as any;
          if (!m) return;
          const id = String(m.id || d.id || '');
          if (!id) return;
          if (m.isDeleted) {
            byId.delete(id);
            return;
          }
          const normTs = normalizeMessageTimestamp(m.timestamp, id);
          if (beforeTimestamp && beforeTimestamp > 0 && normTs >= beforeTimestamp) return;
          byId.set(id, mergeMessageViewFields(byId.get(id), { ...m, id, channelId: m.channelId || channelId, timestamp: normTs }));
        });
        firestoreMetrics.recordRead('getChannelMessages', 'chat_messages', 'getDocs', flatSnap.size, false);
      }

      // Apply any view-only ghost stub patches onto their full docs without losing text/timestamp
      for (const [stubId, patch] of stubPatches.entries()) {
        const existing = byId.get(stubId);
        if (existing) {
          byId.set(stubId, mergeMessageViewFields(existing, patch));
        }
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'getChannelMessages', 'messages');
    }
  }

  // Fallback to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    try {
      const sbMsgs = await supabaseGetChannelMessages(channelId, limitCount);
      if (sbMsgs && sbMsgs.length > 0) {
        for (const m of sbMsgs) {
          if (m && m.id && !m.isDeleted) {
            if (beforeTimestamp && beforeTimestamp > 0 && m.timestamp >= beforeTimestamp) continue;
            m.timestamp = normalizeMessageTimestamp(m.timestamp, m.id);
            byId.set(m.id, mergeMessageViewFields(byId.get(m.id), m));
          }
        }
      }
    } catch (err: any) {
      console.warn(`[Salim DB] Supabase messages read notice for ${channelId}:`, err.message);
    }
  }

  // Merge with persistent disk store (preserve highest viewCount/viewedBy across stores)
  const list = diskStore.channelMessages[channelId] || [];
  for (const raw of list) {
    if (raw && raw.id && !raw.isDeleted) {
      if (beforeTimestamp && beforeTimestamp > 0 && Number(raw.timestamp) >= beforeTimestamp) {
        continue;
      }
      const normTs = normalizeMessageTimestamp(raw.timestamp, raw.id);
      const existing = byId.get(raw.id);
      if (!existing) {
        if (isFullMessageDoc({ ...raw, timestamp: normTs })) {
          byId.set(raw.id, mergeMessageViewFields(undefined, { ...raw, timestamp: normTs }));
        }
      } else {
        const merged = mergeMessageViewFields(existing, { ...raw, timestamp: normTs });
        byId.set(raw.id, merged);
      }
    }
  }

  // Final guard: drop any incomplete/deleted docs
  for (const [id, msg] of byId.entries()) {
    if (!msg || msg.isDeleted || !msg.id) {
      byId.delete(id);
    }
  }

  // Deterministic chronological ordering: authoritative timestamp ASC, then unique message ID ASC
  let merged = Array.from(byId.values()).sort(
    (a, b) => (a.timestamp - b.timestamp) || String(a.id).localeCompare(String(b.id))
  );

  if (beforeTimestamp && beforeTimestamp > 0) {
    merged = merged.filter((m) => m.timestamp < beforeTimestamp);
  }

  const slice = limitCount > 0 ? merged.slice(-limitCount) : merged;
  const nowRead = Date.now();
  const dueToPersist: ChannelMessage[] = [];
  const mappedSlice = slice.map((m) => {
    const viewedBy = Array.isArray(m.viewedBy) ? Array.from(new Set(m.viewedBy.map(String).filter(Boolean))) : [];
    let viewCount = Math.max(Number(m.viewCount || 0), viewedBy.length);
    let scheduledViewApplied = Boolean(m.scheduledViewApplied);
    const scheduledViewCount = Number(m.scheduledViewCount || 0);
    const scheduledViewApplyAt = Number(m.scheduledViewApplyAt || 0);
    if (scheduledViewCount > 0 && !scheduledViewApplied && scheduledViewApplyAt > 0 && nowRead >= scheduledViewApplyAt) {
      viewCount = m.adminViewsUpdatedAt ? Math.max(1, scheduledViewCount) : Math.max(viewCount, scheduledViewCount);
      scheduledViewApplied = true;
      dueToPersist.push({ ...m, viewCount, scheduledViewApplied, adminViewsUpdatedAt: nowRead });
    }
    if (m.senderRole === 'virtual_persona' || m.isVirtualPersona || m.virtualPersonaLabel) {
      const normalized: ChannelMessage = {
        ...m,
        viewedBy,
        viewCount,
        scheduledViewApplied,
        senderRole: m.senderRole === 'virtual_persona' ? 'user' : m.senderRole,
      };
      delete normalized.isVirtualPersona;
      delete normalized.virtualPersonaLabel;
      return normalized;
    }
    return { ...m, viewedBy, viewCount, scheduledViewApplied };
  });

  if (dueToPersist.length > 0) {
    for (const dm of dueToPersist) {
      const listRef = diskStore.channelMessages[channelId];
      if (Array.isArray(listRef)) {
        const idx = listRef.findIndex((x: any) => x && x.id === dm.id);
        if (idx >= 0) {
          listRef[idx].viewCount = dm.viewCount;
          listRef[idx].scheduledViewApplied = true;
          listRef[idx].adminViewsUpdatedAt = dm.adminViewsUpdatedAt;
        }
      }
      if (firestoreClient) {
        const payload = { viewCount: dm.viewCount, scheduledViewApplied: true, adminViewsUpdatedAt: dm.adminViewsUpdatedAt };
        const fullSubPayload = {
          ...dm,
          ...payload,
          id: dm.id,
          channelId,
          timestamp: normalizeMessageTimestamp(dm.timestamp, dm.id),
        };
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(dm.id).set(fullSubPayload, { merge: true }).catch(() => {});
        firestoreClient.collection('chat_messages').doc(dm.id).set(payload, { merge: true }).catch(() => {});
      }
    }
    saveLocalDiskStore(diskStore);
    channelMessagesCache.delete(channelId);
  }

  if ((!beforeTimestamp || beforeTimestamp <= 0) && dueToPersist.length === 0) {
    channelMessagesCache.set(channelId, {
      messages: mappedSlice,
      cachedAt: Date.now(),
      requestedLimit: limitCount > 0 ? limitCount : mappedSlice.length,
    });
  }

  return mappedSlice;
}

export async function applyChannelViewsToLastMessages(payload: {
  channelId: string;
  lastCount?: number;
  messageIds?: string[];
  mode?: 'range' | 'fixed';
  minCount?: number;
  maxCount?: number;
  fixedCount?: number;
  delayMinutes?: number;
}): Promise<{
  channelId: string;
  updatedCount: number;
  appliedImmediately: boolean;
  delayMinutes: number;
  adminViewsUpdatedAt: number;
  messages: {
    id: string;
    viewCount: number;
    scheduledViewCount: number;
    scheduledViewApplyAt: number;
    scheduledViewApplied: boolean;
    adminViewsUpdatedAt: number;
  }[];
}> {
  const channelId = String(payload.channelId || '').trim();
  if (!channelId) {
    throw new Error('معرف القناة مطلوب');
  }

  const rule = normalizeChannelViewsRule({
    enabled: true,
    mode: payload.mode === 'fixed' ? 'fixed' : 'range',
    minCount: payload.minCount ?? 20,
    maxCount: payload.maxCount ?? 60,
    fixedCount: payload.fixedCount ?? 50,
    delayMinutes: payload.delayMinutes ?? 0,
  });

  const hasExplicitIds = Array.isArray(payload.messageIds) && payload.messageIds.length > 0;
  const count = Math.max(1, Math.min(100, Math.floor(Number(payload.lastCount || 4) || 4)));
  const fetchLimit = hasExplicitIds ? 120 : Math.min(200, Math.max(count + 15, 40));

  const channelMessages = await getChannelMessages(channelId, fetchLimit, undefined, { bypassCache: true });
  const eligible = channelMessages.filter((m) => m && m.id && !m.isDeleted);

  let targets: ChannelMessage[] = [];
  if (hasExplicitIds) {
    const wantedIds = Array.from(
      new Set(payload.messageIds!.map((id) => String(id || '').trim()).filter(Boolean))
    ).slice(0, 100);
    const byEligibleId = new Map<string, ChannelMessage>();
    for (const m of eligible) byEligibleId.set(m.id, m);

    const missingIds = wantedIds.filter((id) => !byEligibleId.has(id));
    if (missingIds.length > 0 && firestoreClient && !isFirestoreRestBackoffActive()) {
      await Promise.all(
        missingIds.slice(0, 40).map(async (messageId) => {
          try {
            const [flatSnap, subSnap] = await Promise.all([
              firestoreClient.collection('chat_messages').doc(messageId).get().catch(() => null),
              firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).get().catch(() => null),
            ]);
            const flatData = flatSnap?.exists ? (flatSnap.data() as any) : null;
            const subData = subSnap?.exists ? (subSnap.data() as any) : null;
            const full = flatData?.id && flatData?.timestamp
              ? ({ ...subData, ...flatData } as ChannelMessage)
              : subData?.id && subData?.timestamp
                ? ({ ...flatData, ...subData } as ChannelMessage)
                : null;
            if (full && full.id && !full.isDeleted) {
              full.timestamp = normalizeMessageTimestamp(full.timestamp, full.id);
              byEligibleId.set(full.id, full);
            }
          } catch {}
        })
      );
    }

    targets = wantedIds
      .map((id) => byEligibleId.get(id))
      .filter((m): m is ChannelMessage => Boolean(m && m.id && !m.isDeleted))
      .slice(-100);
  } else {
    targets = eligible.slice(-count);
  }

  if (!Array.isArray(diskStore.channelMessages[channelId])) {
    diskStore.channelMessages[channelId] = [];
  }
  const diskList = diskStore.channelMessages[channelId];
  const now = Date.now();
  const delayMs = Math.max(0, Number(rule.delayMinutes || 0)) * 60 * 1000;
  const applyImmediately = delayMs <= 0;

  const updatedResults: {
    id: string;
    viewCount: number;
    scheduledViewCount: number;
    scheduledViewApplyAt: number;
    scheduledViewApplied: boolean;
    adminViewsUpdatedAt: number;
  }[] = [];

  const firestoreWrites: Promise<any>[] = [];

  for (const targetMsg of targets) {
    const targetCount =
      rule.mode === 'fixed'
        ? rule.fixedCount
        : crypto.randomInt(rule.minCount, rule.maxCount + 1);
    const applyAt = now + delayMs;

    let diskItem = diskList.find((x: any) => x && x.id === targetMsg.id) as ChannelMessage | undefined;
    if (!diskItem) {
      diskItem = { ...targetMsg };
      diskList.push(diskItem);
    }

    diskItem.scheduledViewCount = targetCount;
    diskItem.scheduledViewApplyAt = applyAt;
    diskItem.adminViewsUpdatedAt = now;

    if (applyImmediately) {
      diskItem.viewCount = targetCount;
      diskItem.scheduledViewApplied = true;
    } else {
      diskItem.scheduledViewApplied = false;
      scheduleMessageViewBoostTimer(channelId, targetMsg.id, applyAt);
    }

    const fsPayload: Record<string, any> = {
      scheduledViewCount: targetCount,
      scheduledViewApplyAt: applyAt,
      scheduledViewApplied: diskItem.scheduledViewApplied,
      adminViewsUpdatedAt: now,
    };
    if (applyImmediately) {
      fsPayload.viewCount = targetCount;
    }

    if (firestoreClient) {
      const fullSubPayload = {
        ...diskItem,
        ...fsPayload,
        id: diskItem.id || targetMsg.id,
        channelId: diskItem.channelId || channelId,
        timestamp: normalizeMessageTimestamp(diskItem.timestamp || targetMsg.timestamp, targetMsg.id),
      };
      firestoreWrites.push(
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(targetMsg.id).set(fullSubPayload, { merge: true }).catch(() => {}),
        firestoreClient.collection('chat_messages').doc(targetMsg.id).set(fsPayload, { merge: true }).catch(() => {})
      );
    }

    updatedResults.push({
      id: targetMsg.id,
      viewCount: Number(diskItem.viewCount || targetMsg.viewCount || 1),
      scheduledViewCount: targetCount,
      scheduledViewApplyAt: applyAt,
      scheduledViewApplied: Boolean(diskItem.scheduledViewApplied),
      adminViewsUpdatedAt: now,
    });
  }

  if (updatedResults.length > 0) {
    diskList.sort((a: any, b: any) => (a.timestamp - b.timestamp) || String(a.id).localeCompare(String(b.id)));
    saveLocalDiskStore(diskStore);
    channelMessagesCache.delete(channelId);
    if (firestoreWrites.length > 0) {
      await Promise.all(firestoreWrites);
    }
  }

  return {
    channelId,
    updatedCount: updatedResults.length,
    appliedImmediately: applyImmediately,
    delayMinutes: rule.delayMinutes,
    adminViewsUpdatedAt: now,
    messages: updatedResults,
  };
}

export async function saveChannelMessage(message: ChannelMessage): Promise<void> {
  // Enforce authoritative timestamp & normalization
  if (!message.timestamp || message.timestamp <= 0) {
    message.timestamp = Date.now();
  }
  message.timestamp = normalizeMessageTimestamp(message.timestamp, message.id);

  if (!diskStore.channelMessages[message.channelId]) {
    diskStore.channelMessages[message.channelId] = [];
  }
  const existingIdx = diskStore.channelMessages[message.channelId].findIndex((m: any) => m.id === message.id);
  const isBrandNewMessage = existingIdx < 0 && !message.isDeleted;

  // Initialize Telegram-style view counter with at least the sender's own view
  const initialViewer = message.senderId ? `u_${Number(message.senderId)}` : '';
  const viewedBy = Array.isArray(message.viewedBy)
    ? Array.from(new Set(message.viewedBy.map(String).filter(Boolean)))
    : [];
  if (initialViewer && !viewedBy.includes(initialViewer)) {
    viewedBy.push(initialViewer);
  }
  message.viewedBy = viewedBy;
  message.viewCount = Math.max(1, Number(message.viewCount || 0), viewedBy.length);

  // Apply admin-configured scheduled views ONLY for channels explicitly enabled by the admin
  if (isBrandNewMessage && message.scheduledViewCount === undefined && (Date.now() - message.timestamp) < 5 * 60 * 1000) {
    try {
      const cfg = await getChannelViewsAutoConfig();
      const rule = cfg.perChannel?.[message.channelId];
      if (rule && rule.enabled) {
        const targetCount =
          rule.mode === 'fixed'
            ? rule.fixedCount
            : crypto.randomInt(rule.minCount, rule.maxCount + 1);
        const delayMs = Math.max(0, Number(rule.delayMinutes ?? 3)) * 60 * 1000;
        const applyAt = message.timestamp + delayMs;
        message.scheduledViewCount = targetCount;
        message.scheduledViewApplyAt = applyAt;
        if (applyAt <= Date.now()) {
          message.viewCount = Math.max(message.viewCount, targetCount);
          message.scheduledViewApplied = true;
        } else {
          message.scheduledViewApplied = false;
        }
      }
    } catch (err: any) {
      console.warn('[Salim DB] Auto view config read notice:', err?.message || err);
    }
  }

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient
          .collection('channels')
          .doc(message.channelId)
          .collection('messages')
          .doc(message.id)
          .set(message, { merge: true }),
        firestoreClient
          .collection('chat_messages')
          .doc(message.id)
          .set(message, { merge: true }),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore message write notice:', err.message);
    }
  }

  // Safe deduplication by ID: update if present, append if new
  if (existingIdx >= 0) {
    diskStore.channelMessages[message.channelId][existingIdx] = message;
  } else {
    diskStore.channelMessages[message.channelId].push(message);
  }

  // Preserve deterministic sorted order
  diskStore.channelMessages[message.channelId].sort(
    (a: any, b: any) => (a.timestamp - b.timestamp) || String(a.id).localeCompare(String(b.id))
  );
  saveLocalDiskStore(diskStore);

  if (
    message.scheduledViewCount &&
    !message.scheduledViewApplied &&
    message.scheduledViewApplyAt &&
    message.scheduledViewApplyAt > Date.now()
  ) {
    scheduleMessageViewBoostTimer(message.channelId, message.id, message.scheduledViewApplyAt);
  }

  channelMessagesCache.delete(message.channelId);

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseInsertChannelMessage(message).catch((e) =>
      console.warn('[Salim DB] Supabase message write notice:', e?.message || e)
    );
  }
}

export async function recordChannelMessagesViews(
  channelId: string,
  messageIds: string[],
  viewerKey: string
): Promise<Record<string, { viewCount: number; viewedBy: string[] }>> {
  const cleanViewer = String(viewerKey || '').trim().slice(0, 64);
  const results: Record<string, { viewCount: number; viewedBy: string[] }> = {};
  if (!cleanViewer || !Array.isArray(messageIds) || messageIds.length === 0) {
    return results;
  }

  const uniqueIds = Array.from(
    new Set(messageIds.map((id) => String(id || '').trim()).filter(Boolean))
  ).slice(0, 100);
  if (uniqueIds.length === 0) return results;

  if (!diskStore.channelMessages[channelId]) {
    diskStore.channelMessages[channelId] = [];
  }
  const list = diskStore.channelMessages[channelId];
  const byId = new Map<string, ChannelMessage>();
  for (const m of list) {
    if (m && m.id) byId.set(String(m.id), m);
  }

  // Fetch missing messages from Firestore in parallel if not yet in diskStore (prefer full doc over ghost stub)
  const missingIds = uniqueIds.filter((id) => !byId.has(id));
  if (missingIds.length > 0 && firestoreClient && !isFirestoreRestBackoffActive()) {
    await Promise.all(
      missingIds.slice(0, 40).map(async (messageId) => {
        try {
          const [flatSnap, subSnap] = await Promise.all([
            firestoreClient.collection('chat_messages').doc(messageId).get().catch(() => null),
            firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).get().catch(() => null),
          ]);
          const flatData = flatSnap?.exists ? (flatSnap.data() as any) : null;
          const subData = subSnap?.exists ? (subSnap.data() as any) : null;
          const hasFullFlat = Boolean(flatData && flatData.id && flatData.timestamp);
          const hasFullSub = Boolean(subData && subData.id && subData.timestamp);
          const loaded = hasFullSub
            ? ({ ...(flatData || {}), ...subData } as ChannelMessage)
            : hasFullFlat
              ? ({ ...(subData || {}), ...flatData } as ChannelMessage)
              : null;
          if (loaded && loaded.id) {
            const subViews = Array.isArray(subData?.viewedBy) ? subData.viewedBy.map(String).filter(Boolean) : [];
            const flatViews = Array.isArray(flatData?.viewedBy) ? flatData.viewedBy.map(String).filter(Boolean) : [];
            const mergedViews = Array.from(new Set([...subViews, ...flatViews]));
            loaded.viewedBy = mergedViews;
            loaded.viewCount = Math.max(
              Number(subData?.viewCount || 0),
              Number(flatData?.viewCount || 0),
              mergedViews.length
            );
            loaded.timestamp = normalizeMessageTimestamp(loaded.timestamp, loaded.id);
            list.push(loaded);
            byId.set(String(loaded.id), loaded);
          }
        } catch {}
      })
    );
  }

  let anyChanged = false;
  const firestoreUpdates: Promise<any>[] = [];

  for (const messageId of uniqueIds) {
    const msg = byId.get(messageId);
    if (!msg || msg.isDeleted) continue;

    const viewedBy = Array.isArray(msg.viewedBy)
      ? Array.from(new Set(msg.viewedBy.map(String).filter(Boolean)))
      : [];
    if (msg.senderId && !viewedBy.includes(`u_${Number(msg.senderId)}`)) {
      viewedBy.push(`u_${Number(msg.senderId)}`);
    }

    const prevCount = Math.max(Number(msg.viewCount || 0), viewedBy.length);
    let msgChanged = false;

    if (!viewedBy.includes(cleanViewer)) {
      if (viewedBy.length < 2000) {
        viewedBy.push(cleanViewer);
      }
      msg.viewedBy = viewedBy;
      msg.viewCount = Math.max(prevCount + 1, viewedBy.length);
      msgChanged = true;
    } else if (Number(msg.viewCount || 0) < prevCount) {
      msg.viewedBy = viewedBy;
      msg.viewCount = prevCount;
      msgChanged = true;
    } else {
      msg.viewedBy = viewedBy;
      msg.viewCount = prevCount;
    }

    results[messageId] = {
      viewCount: Number(msg.viewCount || 1),
      viewedBy: Array.isArray(msg.viewedBy) ? msg.viewedBy : [],
    };

    if (msgChanged) {
      anyChanged = true;
      if (firestoreClient) {
        const payload = {
          viewedBy: msg.viewedBy,
          viewCount: msg.viewCount,
        };
        const fullSubPayload = {
          ...msg,
          ...payload,
          id: msg.id,
          channelId: msg.channelId || channelId,
          timestamp: normalizeMessageTimestamp(msg.timestamp, msg.id),
        };
        firestoreUpdates.push(
          firestoreClient
            .collection('channels')
            .doc(channelId)
            .collection('messages')
            .doc(messageId)
            .set(fullSubPayload, { merge: true })
            .catch((err: any) => console.warn('[Salim DB] Firestore view write notice:', err?.message || err)),
          firestoreClient
            .collection('chat_messages')
            .doc(messageId)
            .set(payload, { merge: true })
            .catch((err: any) => console.warn('[Salim DB] Firestore flat view write notice:', err?.message || err))
        );
      }
    }
  }

  if (firestoreUpdates.length > 0) {
    await Promise.all(firestoreUpdates);
  }

  if (anyChanged) {
    saveLocalDiskStore(diskStore);
    channelMessagesCache.delete(channelId);
  }

  return results;
}

function isSafeRecordKey(key: string): boolean {
  return Boolean(key) && key !== '__proto__' && key !== 'constructor' && key !== 'prototype' && key.length <= 160;
}

export async function getChannelReadStatesForUser(userId: number): Promise<Record<string, ChannelReadState>> {
  const uid = Math.floor(Number(userId || 0));
  const merged: Record<string, ChannelReadState> = Object.create(null);
  if (!Number.isFinite(uid) || uid <= 0 || uid >= 9_000_000) {
    return merged;
  }
  const userKey = String(uid);

  const mergeEntry = (chId: string, incoming: any) => {
    if (!isSafeRecordKey(chId) || !incoming || typeof incoming !== 'object') return;
    const ts = Math.floor(Number(incoming.lastReadTimestamp || 0));
    const upd = Math.floor(Number(incoming.updatedAt || 0));
    if (!Number.isFinite(ts) || ts <= 0) return;
    const msgId = typeof incoming.lastReadMessageId === 'string' && incoming.lastReadMessageId.trim()
      ? incoming.lastReadMessageId.trim().slice(0, 160)
      : null;
    const prev = merged[chId];
    if (!prev || ts > prev.lastReadTimestamp || (ts === prev.lastReadTimestamp && upd >= prev.updatedAt)) {
      merged[chId] = {
        lastReadTimestamp: ts,
        lastReadMessageId: msgId || prev?.lastReadMessageId || null,
        updatedAt: Math.max(prev?.updatedAt || 0, upd || Date.now()),
      };
    }
  };

  const localBucket = diskStore.channelReadStates?.[userKey];
  if (localBucket && typeof localBucket === 'object') {
    for (const [chId, entry] of Object.entries(localBucket)) {
      mergeEntry(chId, entry);
    }
  }

  if (firestoreClient) {
    try {
      const snap = await firestoreClient
        .collection('counters')
        .doc(`ch_read_state_${userKey}`)
        .get()
        .catch(() => null);
      if (snap && snap.exists) {
        const data = snap.data() || {};
        const states = data.channels && typeof data.channels === 'object' ? data.channels : {};
        for (const [chId, entry] of Object.entries(states)) {
          mergeEntry(chId, entry);
        }
      }
    } catch (err: any) {
      console.warn('[Salim DB] Firestore read states load notice:', err?.message || err);
    }
  }

  return merged;
}

export async function markChannelReadForUser(
  userId: number,
  channelId: string,
  requestedTimestamp?: number,
  requestedMessageId?: string | null
): Promise<ChannelReadState> {
  const uid = Math.floor(Number(userId || 0));
  const cleanChannelId = String(channelId || '').trim().slice(0, 160);
  if (!Number.isFinite(uid) || uid <= 0 || uid >= 9_000_000) {
    throw new Error('معرف المستخدم غير صالح');
  }
  if (!isSafeRecordKey(cleanChannelId)) {
    throw new Error('معرف القناة غير صالح');
  }

  const now = Date.now();
  const messages = await getChannelMessages(cleanChannelId, 200);
  const eligible = messages.filter((m) => m && m.id && !m.isDeleted);
  const latestMsg = eligible.length > 0 ? eligible[eligible.length - 1] : null;
  const latestTs = latestMsg ? Number(latestMsg.timestamp || 0) : 0;

  let nextTs = Math.floor(Number(requestedTimestamp || 0));
  if (!Number.isFinite(nextTs) || nextTs <= 0) {
    nextTs = latestTs > 0 ? latestTs : now;
  }
  // Clamp timestamp so callers cannot suppress future incoming messages.
  const maxAllowedTs = Math.max(latestTs, now + 5_000);
  if (nextTs > maxAllowedTs) {
    nextTs = maxAllowedTs;
  }

  let nextMsgId: string | null = null;
  if (typeof requestedMessageId === 'string' && requestedMessageId.trim()) {
    const cleanReqId = requestedMessageId.trim().slice(0, 160);
    const matched = eligible.find((m) => String(m.id) === cleanReqId);
    if (matched) {
      nextMsgId = String(matched.id);
      if (Number(matched.timestamp || 0) > nextTs) {
        nextTs = Number(matched.timestamp);
      }
    }
  }
  if (!nextMsgId && latestMsg && latestTs <= nextTs) {
    nextMsgId = String(latestMsg.id);
  }

  const userKey = String(uid);
  const existingMap = await getChannelReadStatesForUser(uid);
  const prev = existingMap[cleanChannelId];

  // Never rewind read progress backward.
  const finalTs = prev ? Math.max(prev.lastReadTimestamp, nextTs) : nextTs;
  const finalMsgId = prev && prev.lastReadTimestamp > nextTs
    ? (prev.lastReadMessageId || null)
    : (nextMsgId || prev?.lastReadMessageId || null);

  // Skip no-op writes when read state did not advance
  if (prev && prev.lastReadTimestamp === finalTs && (prev.lastReadMessageId || null) === finalMsgId) {
    return prev;
  }

  const nextState: ChannelReadState = {
    lastReadTimestamp: finalTs,
    lastReadMessageId: finalMsgId,
    updatedAt: now,
  };

  if (!diskStore.channelReadStates || typeof diskStore.channelReadStates !== 'object') {
    diskStore.channelReadStates = {};
  }
  if (!diskStore.channelReadStates[userKey] || typeof diskStore.channelReadStates[userKey] !== 'object') {
    diskStore.channelReadStates[userKey] = {};
  }
  diskStore.channelReadStates[userKey][cleanChannelId] = nextState;
  saveLocalDiskStore(diskStore);

  if (firestoreClient) {
    try {
      await firestoreClient
        .collection('counters')
        .doc(`ch_read_state_${userKey}`)
        .set(
          {
            userId: uid,
            updatedAt: now,
            channels: {
              [cleanChannelId]: nextState,
            },
          },
          { merge: true }
        );
    } catch (err: any) {
      console.warn('[Salim DB] Firestore read state save notice:', err?.message || err);
    }
  }

  return nextState;
}

export async function getChannelsUnreadSummaryForUser(
  userId: number,
  role: string,
  isGuest = false
): Promise<Record<string, ChannelUnreadSummaryItem>> {
  const uid = Math.floor(Number(userId || 0));
  const summary: Record<string, ChannelUnreadSummaryItem> = Object.create(null);
  if (!Number.isFinite(uid) || uid <= 0 || uid >= 9_000_000 || isGuest) {
    return summary;
  }

  const [channels, readStates] = await Promise.all([
    getChannelsForUser(uid, role),
    getChannelReadStatesForUser(uid),
  ]);

  const isOwner = role === 'owner' || uid === 1;
  const viewerKey = `u_${uid}`;

  const accessibleChannels = channels.filter((ch) => {
    if (!ch || !ch.id || !isSafeRecordKey(ch.id)) return false;
    if (isOwner) return true;
    if (isChannelOpenPublic(ch)) return true;
    const allowed = Array.isArray(ch.allowedMemberIds) ? ch.allowedMemberIds.map(Number) : [];
    const members = Array.isArray(ch.memberIds) ? ch.memberIds.map(Number) : [];
    return allowed.includes(uid) || members.includes(uid);
  });

  await Promise.all(
    accessibleChannels.map(async (ch) => {
      try {
        const rawMessages = await getChannelMessages(ch.id, 200);
        const eligible = rawMessages
          .filter((m) => m && m.id && !m.isDeleted)
          .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0) || String(a.id).localeCompare(String(b.id)));

        const state = readStates[ch.id];
        const lastReadTs = state ? Number(state.lastReadTimestamp || 0) : 0;
        const lastReadMsgId = state?.lastReadMessageId ? String(state.lastReadMessageId) : null;
        const hasExplicitState = lastReadTs > 0;

        const unread = eligible.filter((m) => {
          if (Number(m.senderId) === uid) return false;
          const ts = Number(m.timestamp || 0);
          const id = String(m.id);
          const viewedArr = Array.isArray(m.viewedBy) ? m.viewedBy.map(String) : [];
          if (hasExplicitState) {
            if (ts > lastReadTs) return true;
            if (ts === lastReadTs && lastReadMsgId && id !== lastReadMsgId && !viewedArr.includes(viewerKey)) {
              return true;
            }
            return false;
          }
          // First-time bootstrap before user has a saved read state: rely on viewedBy
          return !viewedArr.includes(viewerKey);
        });

        const latestMsg = eligible.length > 0 ? eligible[eligible.length - 1] : null;
        summary[ch.id] = {
          channelId: ch.id,
          unreadCount: unread.length,
          firstUnreadMessageId: unread.length > 0 ? String(unread[0].id) : null,
          firstUnreadTimestamp: unread.length > 0 ? Number(unread[0].timestamp || 0) : null,
          lastReadTimestamp: lastReadTs,
          lastReadMessageId: lastReadMsgId,
          latestMessageTimestamp: latestMsg ? Number(latestMsg.timestamp || 0) : 0,
          latestMessageId: latestMsg ? String(latestMsg.id) : null,
          unreadMessageIds: unread.slice(0, 50).map((m) => String(m.id)),
        };
      } catch (err: any) {
        console.warn(`[Salim DB] Unread summary notice for ${ch.id}:`, err?.message || err);
      }
    })
  );

  return summary;
}

export async function toggleChannelMessageReaction(
  channelId: string,
  messageId: string,
  userId: number,
  emoji: string
): Promise<Record<string, number[]>> {
  const cleanEmoji = emoji.trim();
  if (!cleanEmoji) return {};

  if (!diskStore.channelMessages[channelId]) {
    diskStore.channelMessages[channelId] = [];
  }

  const list = diskStore.channelMessages[channelId];
  let msg = list.find((m: any) => m.id === messageId);

  if (!msg && firestoreClient) {
    try {
      const [snap, flatSnap] = await Promise.all([
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).get(),
        firestoreClient.collection('chat_messages').doc(messageId).get(),
      ]);
      const src = snap.exists ? snap : (flatSnap.exists ? flatSnap : null);
      if (src) {
        msg = src.data() as ChannelMessage;
        list.push(msg);
      }
    } catch {}
  }

  if (!msg) {
    throw new Error('الرسالة غير موجودة');
  }

  const reactions: Record<string, number[]> = { ...(msg.reactions || {}) };
  const currentUsers = Array.isArray(reactions[cleanEmoji]) ? [...reactions[cleanEmoji]] : [];

  const userIdx = currentUsers.indexOf(userId);
  if (userIdx >= 0) {
    currentUsers.splice(userIdx, 1);
  } else {
    currentUsers.push(userId);
  }

  if (currentUsers.length > 0) {
    reactions[cleanEmoji] = currentUsers;
  } else {
    delete reactions[cleanEmoji];
  }

  msg.reactions = reactions;

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).set(
          { reactions },
          { merge: true }
        ),
        firestoreClient.collection('chat_messages').doc(messageId).set(
          { reactions },
          { merge: true }
        ),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore reaction write notice:', err.message);
    }
  }

  saveLocalDiskStore(diskStore);
  channelMessagesCache.delete(channelId);

  return reactions;
}

export async function togglePinChannelMessage(channelId: string, messageId: string): Promise<boolean> {
  if (!diskStore.channelMessages[channelId]) {
    diskStore.channelMessages[channelId] = [];
  }

  const list = diskStore.channelMessages[channelId];
  let msg = list.find((m: any) => m.id === messageId);

  if (!msg && firestoreClient) {
    try {
      const [snap, flatSnap] = await Promise.all([
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).get(),
        firestoreClient.collection('chat_messages').doc(messageId).get(),
      ]);
      const src = snap.exists ? snap : (flatSnap.exists ? flatSnap : null);
      if (src) {
        msg = src.data() as ChannelMessage;
        list.push(msg);
      }
    } catch {}
  }

  if (!msg) {
    throw new Error('الرسالة غير موجودة');
  }

  msg.isPinned = !msg.isPinned;

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('channels').doc(channelId).collection('messages').doc(messageId).set(
          { isPinned: msg.isPinned },
          { merge: true }
        ),
        firestoreClient.collection('chat_messages').doc(messageId).set(
          { isPinned: msg.isPinned },
          { merge: true }
        ),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore pin write notice:', err.message);
    }
  }

  saveLocalDiskStore(diskStore);
  channelMessagesCache.delete(channelId);

  return Boolean(msg.isPinned);
}

export async function getPinnedChannelMessages(channelId: string): Promise<ChannelMessage[]> {
  const all = await getChannelMessages(channelId, 200);
  return all.filter((m) => Boolean(m.isPinned));
}

// ============================================================================
// CHALLENGE & TRADES PERSISTENCE (150 MILESTONES)
// ============================================================================

export interface ChallengeRecord {
  id: string;
  userId: number;
  userName: string;
  initialCapitalCents: number;
  currentBalanceCents: number;
  targetBalanceCents: number;
  tradeCount: number;
  challengeStarted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TradeRecord {
  id: string;
  challengeId: string;
  userId: number;
  tradeNumber: number;
  resultCents: number;
  oldBalanceCents: number;
  newBalanceCents: number;
  type: 'WIN' | 'LOSS';
  attachmentPath?: string | null;
  timestamp: number;
}

export async function getUserChallenge(userId: number, userName = ''): Promise<ChallengeRecord> {
  const challengeId = `challenge_${userId}`;

  if (firestoreClient) {
    try {
      const doc = await firestoreClient.collection('challenges').doc(challengeId).get();
      if (doc.exists) {
        return doc.data() as ChallengeRecord;
      }
    } catch {}
  }

  // Fallback to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    try {
      const sbChal = await supabaseGetUserChallenge(userId);
      if (sbChal) return sbChal;
    } catch {}
  }

  if (diskStore.challenges[String(userId)]) {
    return diskStore.challenges[String(userId)];
  }

  const defaultChallenge: ChallengeRecord = {
    id: challengeId,
    userId,
    userName: userName || `متداول #${userId}`,
    initialCapitalCents: 10000, // $100.00
    currentBalanceCents: 10000,
    targetBalanceCents: 300000, // $3,000.00
    tradeCount: 0,
    challengeStarted: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await saveUserChallenge(defaultChallenge);
  return defaultChallenge;
}

export async function saveUserChallenge(challenge: ChallengeRecord): Promise<void> {
  challenge.updatedAt = Date.now();

  if (firestoreClient) {
    try {
      await firestoreClient.collection('challenges').doc(challenge.id).set(challenge);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore challenge save notice:', err.message);
    }
  }

  diskStore.challenges[String(challenge.userId)] = challenge;
  saveLocalDiskStore(diskStore);

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseUpsertUserChallenge(challenge).catch((e) =>
      console.warn('[Salim DB] Supabase save challenge note:', e?.message || e)
    );
  }
}

export async function getUserTrades(userId: number): Promise<TradeRecord[]> {
  if (firestoreClient) {
    try {
      const snap = await firestoreClient
        .collection('challenges')
        .doc(`challenge_${userId}`)
        .collection('trades')
        .orderBy('tradeNumber', 'asc')
        .get();

      if (!snap.empty) {
        return snap.docs.map((d: any) => d.data() as TradeRecord);
      }
    } catch {}
  }

  // Fallback to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    try {
      const sbTrades = await supabaseGetUserTrades(userId);
      if (sbTrades && sbTrades.length > 0) return sbTrades;
    } catch {}
  }

  return diskStore.trades[String(userId)] || [];
}

export async function addTradeRecord(userId: number, trade: TradeRecord, updatedChallenge: ChallengeRecord): Promise<void> {
  if (firestoreClient) {
    try {
      const batch = firestoreClient.batch();
      const chalRef = firestoreClient.collection('challenges').doc(updatedChallenge.id);
      const tradeRef = chalRef.collection('trades').doc(trade.id);

      batch.set(chalRef, updatedChallenge);
      batch.set(tradeRef, trade);
      await batch.commit();
    } catch (err: any) {
      console.warn('[Salim DB] Firestore addTrade notice:', err.message);
    }
  }

  if (!diskStore.trades[String(userId)]) {
    diskStore.trades[String(userId)] = [];
  }
  diskStore.trades[String(userId)].push(trade);
  diskStore.challenges[String(userId)] = updatedChallenge;
  saveLocalDiskStore(diskStore);

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseInsertTrade(trade, updatedChallenge).catch((e) =>
      console.warn('[Salim DB] Supabase insert trade note:', e?.message || e)
    );
  }
}

// ============================================================================
// PRIVATE MESSAGES PERSISTENCE
// ============================================================================

export interface PrivateMessageRecord {
  id: string;
  conversationId?: string;
  participantId?: number;
  participantName?: string;
  participantIds?: number[];
  senderId: number;
  receiverId: number;
  senderName: string;
  senderRole: string;
  senderAvatarUrl?: string | null;
  text?: string;
  imageUrl?: string;
  storagePath?: string;
  audioUrl?: string;
  audioDuration?: number;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  replyToId?: string | null;
  replyToSenderName?: string | null;
  replyToText?: string | null;
  replyToIsDeleted?: boolean;
  reactions?: Record<string, number[]>;
  isPinned?: boolean;
  isEdited?: boolean;
  isDeleted?: boolean;
  timestamp: number;
}

export function buildCanonicalConversationId(userId1: number | string, userId2: number | string): string {
  const a = Number(userId1) || 0;
  const b = Number(userId2) || 0;
  return [a, b].sort((x, y) => x - y).join('_');
}

function normalizeMessageTimestamp(rawTs: any, fallbackId?: string): number {
  if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0) {
    return rawTs < 1e11 ? Math.floor(rawTs * 1000) : Math.floor(rawTs);
  }
  if (typeof rawTs === 'string' && rawTs.trim()) {
    const trimmed = rawTs.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n > 0) return n < 1e11 ? Math.floor(n * 1000) : Math.floor(n);
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  if (rawTs && typeof rawTs === 'object') {
    if (typeof rawTs.toMillis === 'function') {
      const ms = Number(rawTs.toMillis());
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof rawTs.seconds === 'number') {
      return rawTs.seconds * 1000 + Math.floor((Number(rawTs.nanoseconds) || 0) / 1e6);
    }
  }
  if (fallbackId) {
    const m = /^(?:pm|msg|m|chan_msg)_(\d{10,15})_/.exec(fallbackId) || /^(\d{10,15})$/.exec(fallbackId);
    if (m) return Number(m[1]);
  }
  return Date.now();
}

function normalizeRawPrivateMessage(raw: any, fallbackDocId = ''): PrivateMessageRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || fallbackDocId || '').trim();
  const senderId = Number(raw.senderId || 0);
  if (!id || senderId <= 0) return null;

  const legacyParticipantId = Number(raw.participantId || 0);
  let receiverId = Number(raw.receiverId || 0);
  if (receiverId <= 0 && Array.isArray(raw.participantIds)) {
    const other = raw.participantIds.map(Number).find((n: number) => n > 0 && n !== senderId);
    if (other) receiverId = other;
  }
  if (receiverId <= 0 && typeof raw.conversationId === 'string' && raw.conversationId.includes('_')) {
    const parts = raw.conversationId.split('_').map(Number).filter((n: number) => n > 0);
    const other = parts.find((n: number) => n !== senderId);
    if (other) receiverId = other;
  }
  if (receiverId <= 0) {
    receiverId = (senderId === 1 || raw.senderRole === 'owner') && legacyParticipantId > 0 ? legacyParticipantId : 1;
  }

  const isSenderOwner = senderId === 1 || raw.senderRole === 'owner';
  const conversationId = buildCanonicalConversationId(senderId, receiverId);
  const participantIds = [Math.min(senderId, receiverId), Math.max(senderId, receiverId)];
  const participantId =
    legacyParticipantId > 0
      ? legacyParticipantId
      : isSenderOwner
        ? receiverId
        : receiverId === 1
          ? senderId
          : raw.senderRole === 'moderator'
            ? receiverId
            : senderId;

  return {
    id,
    conversationId,
    participantId,
    participantName: typeof raw.participantName === 'string' ? raw.participantName : undefined,
    participantIds,
    senderId,
    receiverId,
    senderName: String(raw.senderName || 'مستخدم'),
    senderRole: isSenderOwner ? 'owner' : String(raw.senderRole || 'user'),
    senderAvatarUrl: typeof raw.senderAvatarUrl === 'string' ? raw.senderAvatarUrl : null,
    text: typeof raw.text === 'string' ? raw.text : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    storagePath: typeof raw.storagePath === 'string' ? raw.storagePath : undefined,
    audioUrl: typeof raw.audioUrl === 'string' ? raw.audioUrl : undefined,
    audioDuration: typeof raw.audioDuration === 'number' ? raw.audioDuration : undefined,
    fileUrl: typeof raw.fileUrl === 'string' ? raw.fileUrl : undefined,
    fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
    fileSize: typeof raw.fileSize === 'number' ? raw.fileSize : undefined,
    fileType: typeof raw.fileType === 'string' ? raw.fileType : undefined,
    replyToId: typeof raw.replyToId === 'string' ? raw.replyToId : null,
    replyToSenderName: typeof raw.replyToSenderName === 'string' ? raw.replyToSenderName : null,
    replyToText: typeof raw.replyToText === 'string' ? raw.replyToText : null,
    replyToIsDeleted: Boolean(raw.replyToIsDeleted),
    reactions: raw.reactions && typeof raw.reactions === 'object' ? raw.reactions : undefined,
    isPinned: Boolean(raw.isPinned),
    isEdited: Boolean(raw.isEdited),
    isDeleted: Boolean(raw.isDeleted),
    timestamp: normalizeMessageTimestamp(raw.timestamp ?? raw.createdAt ?? raw.updatedAt, id),
  };
}

async function queryRestPrivateMessagesByField(fieldName: 'senderId' | 'receiverId', userId: number): Promise<PrivateMessageRecord[]> {
  if (isFirestoreRestBackoffActive()) return [];
  try {
    const dbSeg = encodeURIComponent(databaseId || '(default)');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSeg}/documents:runQuery`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'private_messages' }],
          where: {
            fieldFilter: {
              field: { fieldPath: fieldName },
              op: 'EQUAL',
              value: { integerValue: String(Math.floor(userId)) },
            },
          },
        },
      }),
    });
    if (res.status === 429) {
      setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      return [];
    }
    if (!res.ok) return [];
    const rows: any[] = await res.json();
    if (!Array.isArray(rows)) return [];
    const out: PrivateMessageRecord[] = [];
    const decodeField = (v: any): any => {
      if (!v || typeof v !== 'object') return undefined;
      if ('stringValue' in v) return v.stringValue;
      if ('integerValue' in v) return Number(v.integerValue);
      if ('doubleValue' in v) return Number(v.doubleValue);
      if ('booleanValue' in v) return Boolean(v.booleanValue);
      if ('timestampValue' in v) return Date.parse(v.timestampValue);
      if ('nullValue' in v) return null;
      if ('arrayValue' in v) return Array.isArray(v.arrayValue?.values) ? v.arrayValue.values.map(decodeField) : [];
      return undefined;
    };
    for (const row of rows) {
      const doc = row?.document;
      const fields = doc?.fields;
      if (!fields) continue;
      const raw: Record<string, any> = {};
      for (const [k, fv] of Object.entries(fields)) {
        raw[k] = decodeField(fv);
      }
      const docId = String(doc?.name || '').split('/').pop() || '';
      const norm = normalizeRawPrivateMessage(raw, docId);
      if (norm) out.push(norm);
    }
    return out;
  } catch {
    return [];
  }
}

export async function getPrivateMessagesList(userId1: number, userId2: number, limitCount = 80, beforeTimestamp?: number): Promise<PrivateMessageRecord[]> {
  const u1 = Number(userId1);
  const u2 = Number(userId2);
  const pairKey = buildCanonicalConversationId(u1, u2);
  const byId = new Map<string, PrivateMessageRecord>();

  const addIfMatch = (raw: any, docId = '') => {
    const norm = normalizeRawPrivateMessage(raw, docId);
    if (!norm) return;
    if (beforeTimestamp && beforeTimestamp > 0 && norm.timestamp >= beforeTimestamp) return;
    if (u2 > 0) {
      if ((norm.senderId === u1 && norm.receiverId === u2) || (norm.senderId === u2 && norm.receiverId === u1)) {
        byId.set(norm.id, norm);
      }
    } else {
      if (norm.senderId === u1 || norm.receiverId === u1) {
        byId.set(norm.id, norm);
      }
    }
  };

  if (firestoreClient) {
    try {
      const [sentSnap, recvSnap, subSnap] = await Promise.all([
        firestoreClient.collection('private_messages').where('senderId', '==', u1).get().catch(() => null),
        firestoreClient.collection('private_messages').where('receiverId', '==', u1).get().catch(() => null),
        u2 > 0
          ? firestoreClient
              .collection('private_conversations')
              .doc(pairKey)
              .collection('messages')
              .get()
              .catch(() => null)
          : null,
      ]);
      sentSnap?.forEach((d: any) => addIfMatch(d.data(), d.id));
      recvSnap?.forEach((d: any) => addIfMatch(d.data(), d.id));
      subSnap?.forEach((d: any) => addIfMatch(d.data(), d.id));
    } catch (err: any) {
      console.warn('[Salim DB] Firestore private messages notice:', err.message);
    }
  } else {
    const [restSent, restRecv] = await Promise.all([
      queryRestPrivateMessagesByField('senderId', u1),
      queryRestPrivateMessagesByField('receiverId', u1),
    ]);
    for (const m of [...restSent, ...restRecv]) {
      addIfMatch(m, m.id);
    }
  }

  if (u2 > 0) {
    for (const m of diskStore.privateMessages[pairKey] || []) {
      addIfMatch(m, m?.id);
    }
  } else {
    for (const [k, msgs] of Object.entries(diskStore.privateMessages || {})) {
      if (k.split('_').includes(String(u1))) {
        for (const m of (msgs as any[]) || []) {
          addIfMatch(m, m?.id);
        }
      }
    }
  }

  // Fallback / merge from Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    try {
      const sbPms = await supabaseGetPrivateMessages(u1, u2, limitCount);
      for (const m of sbPms) {
        addIfMatch(m, m.id);
      }
    } catch (err: any) {
      console.warn('[Salim DB] Supabase private messages notice:', err.message);
    }
  }

  let merged = Array.from(byId.values()).sort(
    (a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)
  );
  if (beforeTimestamp && beforeTimestamp > 0) {
    merged = merged.filter((m) => m.timestamp < beforeTimestamp);
  }
  return limitCount > 0 ? merged.slice(-limitCount) : merged;
}

export async function getUserConversationsList(userId: number, userRole: string): Promise<{
  conversationId: string;
  partnerId: number;
  partnerName: string;
  partnerRole: string;
  partnerAvatarUrl?: string | null;
  lastMessageText?: string;
  lastMessageTimestamp: number;
  isGuest: boolean;
}[]> {
  const uid = Number(userId);

  // 0. Check in-memory conversations cache first (ZERO network reads!)
  const cachedConv = userConversationsCache.get(uid);
  if (cachedConv && Date.now() - cachedConv.cachedAt < USER_CONVERSATIONS_TTL_MS) {
    firestoreMetrics.recordRead('getUserConversationsList', 'private_conversations', 'cache_hit', cachedConv.conversations.length, true);
    return cachedConv.conversations;
  }
  const map = new Map<number, {
    conversationId: string;
    partnerId: number;
    partnerName: string;
    partnerRole: string;
    partnerAvatarUrl?: string | null;
    lastMessageText?: string;
    lastMessageTimestamp: number;
    isGuest: boolean;
  }>();

  // If moderator, ensure Salim (ID: 1) is always available as a primary conversation option
  if (userRole === 'moderator' && uid !== 1) {
    const salimUser = await getUserById(1);
    map.set(1, {
      conversationId: buildCanonicalConversationId(1, uid),
      partnerId: 1,
      partnerName: salimUser?.displayName || 'القائد Salim',
      partnerRole: 'owner',
      partnerAvatarUrl: salimUser?.avatarUrl || null,
      lastMessageText: 'محادثة خاصة ومباشرة مع القائد Salim',
      lastMessageTimestamp: salimUser?.createdAt || Date.now(),
      isGuest: false,
    });
  }

  const allUserMsgs = new Map<string, PrivateMessageRecord>();
  if (firestoreClient) {
    try {
      const [sentSnap, recvSnap] = await Promise.all([
        firestoreClient.collection('private_messages').where('senderId', '==', uid).get().catch(() => null),
        firestoreClient.collection('private_messages').where('receiverId', '==', uid).get().catch(() => null),
      ]);
      sentSnap?.forEach((d: any) => {
        const m = normalizeRawPrivateMessage(d.data(), d.id);
        if (m) allUserMsgs.set(m.id, m);
      });
      recvSnap?.forEach((d: any) => {
        const m = normalizeRawPrivateMessage(d.data(), d.id);
        if (m) allUserMsgs.set(m.id, m);
      });
    } catch {}
  } else {
    const [restSent, restRecv] = await Promise.all([
      queryRestPrivateMessagesByField('senderId', uid),
      queryRestPrivateMessagesByField('receiverId', uid),
    ]);
    for (const m of [...restSent, ...restRecv]) {
      allUserMsgs.set(m.id, m);
    }
  }

  for (const msgs of Object.values(diskStore.privateMessages)) {
    if (!Array.isArray(msgs)) continue;
    for (const raw of msgs) {
      const m = normalizeRawPrivateMessage(raw, raw?.id);
      if (m && (m.senderId === uid || m.receiverId === uid)) {
        allUserMsgs.set(m.id, m);
      }
    }
  }

  const groupedByPartner = new Map<number, PrivateMessageRecord[]>();
  for (const m of allUserMsgs.values()) {
    const partnerId = m.senderId === uid ? m.receiverId : m.senderId;
    if (!partnerId || partnerId === uid) continue;
    const arr = groupedByPartner.get(partnerId) || [];
    arr.push(m);
    groupedByPartner.set(partnerId, arr);
  }

  for (const [partnerId, msgs] of groupedByPartner.entries()) {
    msgs.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
    const isOwnerViewer = uid === 1 || userRole === 'owner';
    const visibleMsgs = isOwnerViewer ? msgs : msgs.filter((m) => !m.isDeleted);
    if (visibleMsgs.length === 0) continue;
    const lastMsg = visibleMsgs[visibleMsgs.length - 1];
    const isGuest = partnerId > 9000000;
    const partnerUser = await getUserById(partnerId);

    // If moderator: only list conversations with Salim or users, never other moderators
    if (userRole === 'moderator' && partnerUser?.role === 'moderator' && partnerId !== 1) {
      continue;
    }

    map.set(partnerId, {
      conversationId: buildCanonicalConversationId(uid, partnerId),
      partnerId,
      partnerName: partnerUser?.displayName || lastMsg.participantName || (isGuest ? `ضيف رقم ${partnerId - 9000000}` : `مستخدم #${partnerId}`),
      partnerRole: partnerId === 1 ? 'owner' : (partnerUser?.role || (isGuest ? 'guest' : 'user')),
      partnerAvatarUrl: partnerUser?.avatarUrl || null,
      lastMessageText: lastMsg?.isDeleted
        ? 'تم حذف هذه الرسالة.'
        : (lastMsg?.text || (lastMsg?.audioUrl ? '🎤 رسالة صوتية' : (lastMsg?.imageUrl ? '📷 صورة مرفقة' : (lastMsg?.fileName ? `📎 ملف: ${lastMsg.fileName}` : 'رسالة جديدة')))),
      lastMessageTimestamp: lastMsg?.timestamp || Date.now(),
      isGuest,
    });
  }

  const finalConversations = Array.from(map.values()).sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp);
  userConversationsCache.set(uid, { conversations: finalConversations, cachedAt: Date.now() });
  return finalConversations;
}

export async function savePrivateMessageRecord(msg: PrivateMessageRecord): Promise<void> {
  const senderId = Number(msg.senderId);
  const receiverId = Number(msg.receiverId);
  const pairKey = buildCanonicalConversationId(senderId, receiverId);
  const participantIds = [Math.min(senderId, receiverId), Math.max(senderId, receiverId)];
  const participantId =
    msg.participantId && Number(msg.participantId) > 0
      ? Number(msg.participantId)
      : (senderId === 1 || msg.senderRole === 'owner')
        ? receiverId
        : receiverId === 1
          ? senderId
          : msg.senderRole === 'moderator'
            ? receiverId
            : senderId;

  const fullRecord: PrivateMessageRecord = {
    ...msg,
    senderId,
    receiverId,
    conversationId: pairKey,
    participantIds,
    participantId,
    timestamp: normalizeMessageTimestamp(msg.timestamp, msg.id),
  };

  let savedToCloud = false;
  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('private_messages').doc(fullRecord.id).set(fullRecord, { merge: true }),
        firestoreClient
          .collection('private_conversations')
          .doc(pairKey)
          .collection('messages')
          .doc(fullRecord.id)
          .set(fullRecord, { merge: true }),
      ]);
      savedToCloud = true;
    } catch (err: any) {
      console.warn('[Salim DB] Firestore savePrivateMessage notice:', err.message);
    }
  }

  if (!savedToCloud && !isFirestoreRestBackoffActive()) {
    try {
      const dbSeg = encodeURIComponent(databaseId || '(default)');
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSeg}/documents/private_messages/${encodeURIComponent(fullRecord.id)}`;
      const restFields: Record<string, any> = {
        id: { stringValue: fullRecord.id },
        conversationId: { stringValue: pairKey },
        participantId: { integerValue: String(participantId) },
        participantIds: {
          arrayValue: { values: participantIds.map((id) => ({ integerValue: String(id) })) },
        },
        senderId: { integerValue: String(senderId) },
        receiverId: { integerValue: String(receiverId) },
        senderName: { stringValue: fullRecord.senderName || 'مستخدم' },
        senderRole: { stringValue: fullRecord.senderRole || 'user' },
        timestamp: { integerValue: String(fullRecord.timestamp) },
        isDeleted: { booleanValue: Boolean(fullRecord.isDeleted) },
      };
      if (fullRecord.senderAvatarUrl) restFields.senderAvatarUrl = { stringValue: fullRecord.senderAvatarUrl };
      if (fullRecord.participantName) restFields.participantName = { stringValue: fullRecord.participantName };
      if (fullRecord.text) restFields.text = { stringValue: fullRecord.text };
      if (fullRecord.imageUrl) restFields.imageUrl = { stringValue: fullRecord.imageUrl };
      if (fullRecord.storagePath) restFields.storagePath = { stringValue: fullRecord.storagePath };
      if (fullRecord.audioUrl) restFields.audioUrl = { stringValue: fullRecord.audioUrl };
      if (typeof fullRecord.audioDuration === 'number') restFields.audioDuration = { integerValue: String(Math.floor(fullRecord.audioDuration)) };
      if (fullRecord.fileUrl) restFields.fileUrl = { stringValue: fullRecord.fileUrl };
      if (fullRecord.fileName) restFields.fileName = { stringValue: fullRecord.fileName };
      if (typeof fullRecord.fileSize === 'number') restFields.fileSize = { integerValue: String(Math.floor(fullRecord.fileSize)) };
      if (fullRecord.fileType) restFields.fileType = { stringValue: fullRecord.fileType };

      const patchRes = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: restFields }),
      });
      if (patchRes.status === 429) {
        setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      }
    } catch {}
  }

  if (!diskStore.privateMessages[pairKey]) {
    diskStore.privateMessages[pairKey] = [];
  }
  const existingIdx = diskStore.privateMessages[pairKey].findIndex((m: any) => m?.id === fullRecord.id);
  if (existingIdx >= 0) {
    diskStore.privateMessages[pairKey][existingIdx] = fullRecord;
  } else {
    diskStore.privateMessages[pairKey].push(fullRecord);
  }
  diskStore.privateMessages[pairKey].sort(
    (a: any, b: any) => (a.timestamp - b.timestamp) || String(a.id).localeCompare(String(b.id))
  );
  saveLocalDiskStore(diskStore);

  // Invalidate and update memory caches
  invalidatePrivateMessagesCache(senderId, receiverId);
  const existingPm = privateMessagesCache.get(pairKey);
  if (existingPm) {
    const pmIdx = existingPm.messages.findIndex(m => m.id === fullRecord.id);
    if (pmIdx >= 0) {
      existingPm.messages[pmIdx] = fullRecord;
    } else {
      existingPm.messages.push(fullRecord);
    }
  } else {
    privateMessagesCache.set(pairKey, { messages: [fullRecord], cachedAt: Date.now() });
  }

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseInsertPrivateMessage(fullRecord).catch((e) =>
      console.warn('[Salim DB] Supabase insert private message note:', e?.message || e)
    );
  }
}

export async function togglePrivateMessageReaction(
  conversationId: string,
  messageId: string,
  userId: number,
  emoji: string
): Promise<Record<string, number[]>> {
  const cleanEmoji = emoji.trim();
  if (!cleanEmoji) return {};

  let targetKey = conversationId;
  let list = diskStore.privateMessages[targetKey];

  if (!list || list.length === 0) {
    for (const [k, msgs] of Object.entries(diskStore.privateMessages)) {
      if (Array.isArray(msgs) && msgs.some((m: any) => m.id === messageId)) {
        targetKey = k;
        list = msgs;
        break;
      }
    }
  }

  if (!list) {
    diskStore.privateMessages[targetKey] = [];
    list = diskStore.privateMessages[targetKey];
  }

  let msg = list.find((m: any) => m.id === messageId);

  if (!msg && firestoreClient) {
    try {
      const snap = await firestoreClient.collection('private_messages').doc(messageId).get();
      if (snap.exists) {
        msg = normalizeRawPrivateMessage(snap.data(), snap.id) || undefined;
        if (msg) list.push(msg);
      }
    } catch {}
  }

  if (!msg) {
    throw new Error('الرسالة الخاصة غير موجودة');
  }

  const reactions: Record<string, number[]> = { ...(msg.reactions || {}) };
  const currentUsers = Array.isArray(reactions[cleanEmoji]) ? [...reactions[cleanEmoji]] : [];

  const userIdx = currentUsers.indexOf(userId);
  if (userIdx >= 0) {
    currentUsers.splice(userIdx, 1);
  } else {
    currentUsers.push(userId);
  }

  if (currentUsers.length > 0) {
    reactions[cleanEmoji] = currentUsers;
  } else {
    delete reactions[cleanEmoji];
  }

  msg.reactions = reactions;

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('private_messages').doc(messageId).set({ reactions }, { merge: true }),
        firestoreClient.collection('private_conversations').doc(targetKey).collection('messages').doc(messageId).set({ reactions }, { merge: true }),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore private reaction notice:', err.message);
    }
  }

  saveLocalDiskStore(diskStore);
  if (msg.senderId && msg.receiverId) {
    invalidatePrivateMessagesCache(msg.senderId, msg.receiverId);
  }

  return reactions;
}

export async function togglePinPrivateMessage(conversationId: string, messageId: string): Promise<boolean> {
  let targetKey = conversationId;
  let list = diskStore.privateMessages[targetKey];

  if (!list || list.length === 0) {
    for (const [k, msgs] of Object.entries(diskStore.privateMessages)) {
      if (Array.isArray(msgs) && msgs.some((m: any) => m.id === messageId)) {
        targetKey = k;
        list = msgs;
        break;
      }
    }
  }

  if (!list) {
    diskStore.privateMessages[targetKey] = [];
    list = diskStore.privateMessages[targetKey];
  }

  let msg = list.find((m: any) => m.id === messageId);

  if (!msg && firestoreClient) {
    try {
      const snap = await firestoreClient.collection('private_messages').doc(messageId).get();
      if (snap.exists) {
        msg = normalizeRawPrivateMessage(snap.data(), snap.id) || undefined;
        if (msg) list.push(msg);
      }
    } catch {}
  }

  if (!msg) {
    throw new Error('الرسالة الخاصة غير موجودة');
  }

  msg.isPinned = !msg.isPinned;

  if (firestoreClient) {
    try {
      await Promise.all([
        firestoreClient.collection('private_messages').doc(messageId).set({ isPinned: msg.isPinned }, { merge: true }),
        firestoreClient.collection('private_conversations').doc(targetKey).collection('messages').doc(messageId).set({ isPinned: msg.isPinned }, { merge: true }),
      ]);
    } catch (err: any) {
      console.warn('[Salim DB] Firestore private pin notice:', err.message);
    }
  }

  saveLocalDiskStore(diskStore);
  if (msg.senderId && msg.receiverId) {
    invalidatePrivateMessagesCache(msg.senderId, msg.receiverId);
  }

  return Boolean(msg.isPinned);
}

export async function getPinnedPrivateMessages(conversationId: string): Promise<PrivateMessageRecord[]> {
  const parts = conversationId.split('_').map((n) => parseInt(n, 10)).filter((n) => !isNaN(n));
  if (parts.length >= 2) {
    const all = await getPrivateMessagesList(parts[0], parts[1], 200);
    return all.filter((m) => Boolean(m.isPinned));
  }
  return [];
}

export async function saveFullChallengeAndTrades(userId: number, challenge: ChallengeRecord, trades: TradeRecord[]): Promise<void> {
  if (firestoreClient) {
    try {
      const batch = firestoreClient.batch();
      const chalRef = firestoreClient.collection('challenges').doc(`challenge_${userId}`);
      batch.set(chalRef, challenge);

      for (const t of trades) {
        const tradeRef = chalRef.collection('trades').doc(t.id);
        batch.set(tradeRef, t);
      }
      await batch.commit();
    } catch (err: any) {
      console.warn('[Salim DB] Firestore saveFullChallengeAndTrades notice:', err.message);
    }
  }

  diskStore.challenges[String(userId)] = challenge;
  diskStore.trades[String(userId)] = trades;
  saveLocalDiskStore(diskStore);

  // Dual-write to Supabase secondary replica if configured
  if (isSupabaseConfigured()) {
    supabaseUpsertUserChallenge(challenge).catch(() => {});
    for (const t of trades) {
      supabaseInsertTrade(t, challenge).catch(() => {});
    }
  }
}

// ============================================================================
// APP UPDATES & VERSION MANAGEMENT (SHARED DATABASE STORE)
// ============================================================================

export interface AppUpdateRecord {
  id: string; // 'latest' or 'v_<versionCode>' or 'ext_<timestamp>_<versionCode>'
  updateId?: string; // Unique update identifier for granular per-update tracking
  title?: string;
  versionName: string;
  versionCode: number;
  description: string;
  fileSize?: number;
  fileName?: string;
  applicationId?: string;
  storagePath?: string; // Firebase Storage object path (e.g., 'apk_releases/salim_v19.apk')
  storageSource?: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url' | 'legacy';
  deliveryMethod?: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url';
  externalDownloadUrl?: string;
  isEligibleForDistribution?: boolean; // Critical marker: TRUE only for newly published updates, FALSE/undefined for historical
  distributionStatus?: 'enabled' | 'disabled';
  githubOwner?: string;
  githubRepo?: string;
  githubReleaseId?: number;
  releaseTag?: string;
  githubAssetId?: number;
  isRepoPrivate?: boolean;
  downloadUrl: string;
  secureDownloadPath?: string;
  sha256?: string;
  signingCertSha256?: string;
  uploadedAt?: number;
  publishedAt?: number;
  republishedAt?: number;
  updatedAt: number;
  status?: 'draft' | 'published' | 'paused';
  isMandatory: boolean;
  minSupportedVersionCode?: number;
  publishedBy?: string;
  isActive: boolean;
  isHidden?: boolean;
  // Non-secret cloud configuration persisted in Cloud Firestore (`app_updates/latest`)
  configuredGithubOwner?: string;
  configuredGithubRepo?: string;
  configuredSettingsUpdatedAt?: number;
  configuredSettingsUpdatedBy?: string;
  configuredApiServerUrl?: string;
}

const DEFAULT_APP_UPDATE: AppUpdateRecord = {
  id: 'latest',
  updateId: 'v_15',
  versionName: '1.3.1',
  versionCode: 15,
  description: 'إصدار Salim 1.3.1 مستقر ومحدّث.',
  applicationId: 'com.salim.tradingchallengetracker',
  storageSource: 'github_releases',
  deliveryMethod: 'github_releases',
  downloadUrl: '',
  status: 'paused',
  isMandatory: false,
  minSupportedVersionCode: 15,
  publishedBy: 'Salim',
  updatedAt: 0,
  isActive: false,
  isHidden: true,
  isEligibleForDistribution: false,
  distributionStatus: 'disabled',
};

function normalizeAppUpdateRecord(data: any, fallbackId = 'latest'): AppUpdateRecord {
  const rawStatus = typeof data?.status === 'string' ? data.status : '';

  // Determine individual distribution status accurately:
  const isExplicitlyDisabled = data?.distributionStatus === 'disabled' || data?.isActive === false || data?.isHidden === true;
  const isExplicitlyEnabled = data?.distributionStatus === 'enabled' || (data?.isActive === true && data?.isHidden !== true);
  const isActive = isExplicitlyEnabled ? true : isExplicitlyDisabled ? false : rawStatus === 'published';

  const deliveryMethod: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url' =
    data?.deliveryMethod === 'server_upload' || data?.storageSource === 'server_upload'
      ? 'server_upload'
      : data?.deliveryMethod === 'firebase_storage' ||
          data?.storageSource === 'firebase_storage' ||
          (typeof data?.storagePath === 'string' && data.storagePath.trim().length > 0)
        ? 'firebase_storage'
        : data?.deliveryMethod === 'external_url' ||
            data?.storageSource === 'external_url' ||
            (typeof data?.externalDownloadUrl === 'string' && data.externalDownloadUrl.trim().length > 0 && !data?.githubReleaseId)
          ? 'external_url'
          : 'github_releases';

  const inferredSource: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url' | 'legacy' =
    deliveryMethod === 'server_upload'
      ? 'server_upload'
      : deliveryMethod === 'firebase_storage'
        ? 'firebase_storage'
        : deliveryMethod === 'external_url'
          ? 'external_url'
          : data?.storageSource === 'github_releases' ||
              Boolean(data?.githubReleaseId) ||
              Boolean(data?.githubAssetId) ||
              (typeof data?.downloadUrl === 'string' && data.downloadUrl.includes('/releases/download/'))
            ? 'github_releases'
            : 'legacy';

  const status: 'draft' | 'published' | 'paused' =
    rawStatus === 'draft'
      ? 'draft'
      : isActive
        ? 'published'
        : 'paused';

  const downloadUrl =
    typeof data?.downloadUrl === 'string'
      ? data.downloadUrl
      : typeof data?.externalDownloadUrl === 'string'
        ? data.externalDownloadUrl
        : '';

  const externalDownloadUrl =
    typeof data?.externalDownloadUrl === 'string' && data.externalDownloadUrl.trim()
      ? data.externalDownloadUrl.trim()
      : deliveryMethod === 'external_url' && downloadUrl
        ? downloadUrl
        : undefined;

  const isEligible = Boolean(data?.isEligibleForDistribution);

  const rec: AppUpdateRecord = {
    id: String(data?.id || fallbackId),
    updateId: String(data?.updateId || data?.id || fallbackId),
    title: typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : undefined,
    versionName: String(data?.versionName || DEFAULT_APP_UPDATE.versionName),
    versionCode: Number(data?.versionCode) || DEFAULT_APP_UPDATE.versionCode,
    description: typeof data?.description === 'string' ? data.description : '',
    downloadUrl,
    externalDownloadUrl,
    storageSource: inferredSource,
    deliveryMethod,
    status,
    isMandatory: Boolean(data?.isMandatory),
    publishedBy: String(data?.publishedBy || 'Salim'),
    updatedAt: Number(data?.updatedAt) || 0,
    isActive,
    isHidden: !isActive,
    isEligibleForDistribution: isEligible,
    distributionStatus: isActive ? 'enabled' : 'disabled',
  };

  if (data?.republishedAt !== undefined && data?.republishedAt !== null && Number(data.republishedAt) > 0) {
    rec.republishedAt = Math.floor(Number(data.republishedAt));
  }
  if (typeof data?.storagePath === 'string' && data.storagePath.trim()) {
    rec.storagePath = data.storagePath.trim();
  }
  if (data?.fileSize !== undefined && data?.fileSize !== null && Number(data.fileSize) > 0) {
    rec.fileSize = Math.floor(Number(data.fileSize));
  }
  if (typeof data?.fileName === 'string' && data.fileName.trim()) {
    rec.fileName = data.fileName.trim();
  }
  if (typeof data?.applicationId === 'string' && data.applicationId.trim()) {
    rec.applicationId = data.applicationId.trim();
  }
  if (typeof data?.githubOwner === 'string' && data.githubOwner.trim()) {
    rec.githubOwner = data.githubOwner.trim();
  }
  if (typeof data?.githubRepo === 'string' && data.githubRepo.trim()) {
    rec.githubRepo = data.githubRepo.trim();
  }
  if (data?.githubReleaseId !== undefined && data?.githubReleaseId !== null && Number(data.githubReleaseId) > 0) {
    rec.githubReleaseId = Math.floor(Number(data.githubReleaseId));
  }
  if (typeof data?.releaseTag === 'string' && data.releaseTag.trim()) {
    rec.releaseTag = data.releaseTag.trim();
  }
  if (data?.githubAssetId !== undefined && data?.githubAssetId !== null && Number(data.githubAssetId) > 0) {
    rec.githubAssetId = Math.floor(Number(data.githubAssetId));
  }
  if (typeof data?.isRepoPrivate === 'boolean') {
    rec.isRepoPrivate = data.isRepoPrivate;
  }
  if (typeof data?.secureDownloadPath === 'string' && data.secureDownloadPath.trim()) {
    rec.secureDownloadPath = data.secureDownloadPath.trim();
  }
  if (typeof data?.sha256 === 'string' && data.sha256.trim()) {
    rec.sha256 = data.sha256.trim().toLowerCase();
  }
  if (typeof data?.signingCertSha256 === 'string' && data.signingCertSha256.trim()) {
    rec.signingCertSha256 = data.signingCertSha256.trim().toUpperCase();
  }
  if (data?.uploadedAt !== undefined && data?.uploadedAt !== null && Number(data.uploadedAt) > 0) {
    rec.uploadedAt = Math.floor(Number(data.uploadedAt));
  }
  if (data?.publishedAt !== undefined && data?.publishedAt !== null && Number(data.publishedAt) > 0) {
    rec.publishedAt = Math.floor(Number(data.publishedAt));
  }
  if (data?.minSupportedVersionCode !== undefined && data?.minSupportedVersionCode !== null) {
    rec.minSupportedVersionCode = Math.floor(Number(data.minSupportedVersionCode));
  }
  if (typeof data?.configuredGithubOwner === 'string' && data.configuredGithubOwner.trim()) {
    rec.configuredGithubOwner = data.configuredGithubOwner.trim();
  }
  if (typeof data?.configuredGithubRepo === 'string' && data.configuredGithubRepo.trim()) {
    rec.configuredGithubRepo = data.configuredGithubRepo.trim();
  }
  if (
    data?.configuredSettingsUpdatedAt !== undefined &&
    data?.configuredSettingsUpdatedAt !== null &&
    Number(data.configuredSettingsUpdatedAt) > 0
  ) {
    rec.configuredSettingsUpdatedAt = Math.floor(Number(data.configuredSettingsUpdatedAt));
  }
  if (typeof data?.configuredSettingsUpdatedBy === 'string' && data.configuredSettingsUpdatedBy.trim()) {
    rec.configuredSettingsUpdatedBy = data.configuredSettingsUpdatedBy.trim();
  }
  if (typeof data?.configuredApiServerUrl === 'string' && data.configuredApiServerUrl.trim()) {
    const cleanServerUrl = isValidProductionServerUrl(data.configuredApiServerUrl);
    if (cleanServerUrl) {
      rec.configuredApiServerUrl = cleanServerUrl;
    }
  }

  return rec;
}

function getFirestoreRestDocUrl(docId: string): string {
  const dbSegment = encodeURIComponent(databaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents/app_updates/${encodeURIComponent(docId)}`;
}

function getFirestoreRestCollectionUrl(): string {
  const dbSegment = encodeURIComponent(databaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents/app_updates?pageSize=40`;
}

function parseFirestoreRestFields(fields: Record<string, any> | undefined, docId = 'latest'): AppUpdateRecord | null {
  if (!fields || typeof fields !== 'object') return null;
  const readVal = (f: any): any => {
    if (!f || typeof f !== 'object') return undefined;
    if ('stringValue' in f) return f.stringValue;
    if ('booleanValue' in f) return Boolean(f.booleanValue);
    if ('integerValue' in f) return Number(f.integerValue);
    if ('doubleValue' in f) return Number(f.doubleValue);
    if ('nullValue' in f) return null;
    return undefined;
  };
  const raw: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    raw[k] = readVal(v);
  }
  return normalizeAppUpdateRecord(raw, docId);
}

function toFirestoreRestFields(record: AppUpdateRecord): Record<string, any> {
  const fields: Record<string, any> = {
    id: { stringValue: record.id || 'latest' },
    versionName: { stringValue: record.versionName },
    versionCode: { integerValue: String(Math.floor(Number(record.versionCode) || 15)) },
    downloadUrl: { stringValue: record.downloadUrl || '' },
    description: { stringValue: record.description || '' },
    storageSource: { stringValue: record.storageSource || 'github_releases' },
    status: { stringValue: record.status || (record.isActive ? 'published' : 'paused') },
    isMandatory: { booleanValue: Boolean(record.isMandatory) },
    publishedBy: { stringValue: record.publishedBy || 'Salim' },
    updatedAt: { integerValue: String(Math.floor(Number(record.updatedAt) || Date.now())) },
    isActive: { booleanValue: Boolean(record.isActive) },
    isHidden: { booleanValue: Boolean(!record.isActive) },
    isEligibleForDistribution: { booleanValue: Boolean(record.isEligibleForDistribution) },
    distributionStatus: { stringValue: record.distributionStatus || (record.isActive ? 'enabled' : 'disabled') },
  };
  if (record.title) {
    fields.title = { stringValue: record.title };
  }
  if (record.storagePath) {
    fields.storagePath = { stringValue: record.storagePath };
  }
  if (record.deliveryMethod) {
    fields.deliveryMethod = { stringValue: record.deliveryMethod };
  }
  if (record.externalDownloadUrl) {
    fields.externalDownloadUrl = { stringValue: record.externalDownloadUrl };
  }
  if (record.updateId) {
    fields.updateId = { stringValue: record.updateId };
  }
  if (record.fileSize !== undefined) {
    fields.fileSize = { integerValue: String(Math.floor(Number(record.fileSize))) };
  }
  if (record.fileName) {
    fields.fileName = { stringValue: record.fileName };
  }
  if (record.applicationId) {
    fields.applicationId = { stringValue: record.applicationId };
  }
  if (record.githubOwner) {
    fields.githubOwner = { stringValue: record.githubOwner };
  }
  if (record.githubRepo) {
    fields.githubRepo = { stringValue: record.githubRepo };
  }
  if (record.githubReleaseId !== undefined) {
    fields.githubReleaseId = { integerValue: String(Math.floor(Number(record.githubReleaseId))) };
  }
  if (record.releaseTag) {
    fields.releaseTag = { stringValue: record.releaseTag };
  }
  if (record.githubAssetId !== undefined) {
    fields.githubAssetId = { integerValue: String(Math.floor(Number(record.githubAssetId))) };
  }
  if (typeof record.isRepoPrivate === 'boolean') {
    fields.isRepoPrivate = { booleanValue: record.isRepoPrivate };
  }
  if (record.secureDownloadPath) {
    fields.secureDownloadPath = { stringValue: record.secureDownloadPath };
  }
  if (record.sha256) {
    fields.sha256 = { stringValue: record.sha256 };
  }
  if (record.signingCertSha256) {
    fields.signingCertSha256 = { stringValue: record.signingCertSha256 };
  }
  if (record.uploadedAt !== undefined) {
    fields.uploadedAt = { integerValue: String(Math.floor(Number(record.uploadedAt))) };
  }
  if (record.publishedAt !== undefined) {
    fields.publishedAt = { integerValue: String(Math.floor(Number(record.publishedAt))) };
  }
  if (record.republishedAt !== undefined) {
    fields.republishedAt = { integerValue: String(Math.floor(Number(record.republishedAt))) };
  }
  if (record.minSupportedVersionCode !== undefined) {
    fields.minSupportedVersionCode = { integerValue: String(Math.floor(Number(record.minSupportedVersionCode))) };
  }
  if (record.configuredGithubOwner) {
    fields.configuredGithubOwner = { stringValue: record.configuredGithubOwner };
  }
  if (record.configuredGithubRepo) {
    fields.configuredGithubRepo = { stringValue: record.configuredGithubRepo };
  }
  if (record.configuredSettingsUpdatedAt !== undefined && record.configuredSettingsUpdatedAt > 0) {
    fields.configuredSettingsUpdatedAt = {
      integerValue: String(Math.floor(Number(record.configuredSettingsUpdatedAt))),
    };
  }
  if (record.configuredSettingsUpdatedBy) {
    fields.configuredSettingsUpdatedBy = { stringValue: record.configuredSettingsUpdatedBy };
  }
  if (record.configuredApiServerUrl) {
    const cleanServerUrl = isValidProductionServerUrl(record.configuredApiServerUrl);
    if (cleanServerUrl) {
      fields.configuredApiServerUrl = { stringValue: cleanServerUrl };
    }
  }
  return fields;
}

let cachedAppUpdate: { record: AppUpdateRecord; cachedAt: number } | null = null;
const APP_UPDATE_CACHE_TTL_MS = 15 * 60 * 1000; // 15m cache (invalidated immediately on writes)

async function readSharedAppUpdateDoc(docId = 'latest', bypassCache = false): Promise<AppUpdateRecord | null> {
  // Check memory cache first
  if (!bypassCache && docId === 'latest' && cachedAppUpdate && Date.now() - cachedAppUpdate.cachedAt < APP_UPDATE_CACHE_TTL_MS) {
    return cachedAppUpdate.record;
  }

  if (firestoreClient && !isFirestoreRestBackoffActive()) {
    try {
      const doc = await firestoreClient.collection('app_updates').doc(docId).get();
      if (doc.exists) {
        const rec = normalizeAppUpdateRecord(doc.data(), docId);
        if (docId === 'latest') {
          cachedAppUpdate = { record: rec, cachedAt: Date.now() };
        }
        return rec;
      }
    } catch (err: any) {
      handleFirestoreQuotaOrError(err, 'readSharedAppUpdateDoc', 'app_updates');
    }
  }

  // If in rate-limit backoff, check Supabase replica first before local persistent store
  if (isFirestoreRestBackoffActive()) {
    if (docId === 'latest' && isSupabaseConfigured()) {
      try {
        const sbUpdate = await supabaseGetLatestAppUpdate();
        if (sbUpdate) {
          cachedAppUpdate = { record: sbUpdate, cachedAt: Date.now() };
          return sbUpdate;
        }
      } catch {}
    }
    if (docId === 'latest' && diskStore.appUpdates) {
      return normalizeAppUpdateRecord(diskStore.appUpdates, docId);
    }
    const histMatch = (diskStore.appUpdatesHistory || []).find(
      (h) => h.id === docId || `v_${h.versionCode}` === docId
    );
    if (histMatch) return normalizeAppUpdateRecord(histMatch, docId);
    return docId === 'latest' && cachedAppUpdate ? cachedAppUpdate.record : null;
  }

  try {
    const res = await fetch(getFirestoreRestDocUrl(docId), {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status === 404) {
      return null;
    }

    if (res.status === 429) {
      setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      if (docId === 'latest' && isSupabaseConfigured()) {
        try {
          const sbUpdate = await supabaseGetLatestAppUpdate();
          if (sbUpdate) {
            cachedAppUpdate = { record: sbUpdate, cachedAt: Date.now() };
            return sbUpdate;
          }
        } catch {}
      }
      if (docId === 'latest' && diskStore.appUpdates) {
        const localRec = normalizeAppUpdateRecord(diskStore.appUpdates, docId);
        cachedAppUpdate = { record: localRec, cachedAt: Date.now() };
        return localRec;
      }
      return docId === 'latest' && cachedAppUpdate ? cachedAppUpdate.record : null;
    }

    if (!res.ok) {
      if (docId === 'latest' && diskStore.appUpdates) {
        return normalizeAppUpdateRecord(diskStore.appUpdates, docId);
      }
      return null;
    }

    const json: any = await res.json();
    const parsed = parseFirestoreRestFields(json?.fields, docId);
    if (parsed && docId === 'latest') {
      cachedAppUpdate = { record: parsed, cachedAt: Date.now() };
    }
    return parsed;
  } catch {
    setFirestoreRestBackoff(30_000);
    if (docId === 'latest' && diskStore.appUpdates) {
      return normalizeAppUpdateRecord(diskStore.appUpdates, docId);
    }
    return null;
  }
}

async function writeAndVerifySharedAppUpdateDoc(docId: string, record: AppUpdateRecord): Promise<AppUpdateRecord> {
  // Preserve non-secret cloud GitHub & API server configuration on `latest` across release writes/toggles/rollbacks
  let mergedInput: AppUpdateRecord = record;
  if (docId === 'latest') {
    const existingLatest =
      cachedAppUpdate?.record || (await readSharedAppUpdateDoc('latest').catch(() => null)) || diskStore.appUpdates || null;
    if (existingLatest) {
      mergedInput = {
        ...record,
        configuredGithubOwner: record.configuredGithubOwner ?? existingLatest.configuredGithubOwner,
        configuredGithubRepo: record.configuredGithubRepo ?? existingLatest.configuredGithubRepo,
        configuredSettingsUpdatedAt: record.configuredSettingsUpdatedAt ?? existingLatest.configuredSettingsUpdatedAt,
        configuredSettingsUpdatedBy: record.configuredSettingsUpdatedBy ?? existingLatest.configuredSettingsUpdatedBy,
        configuredApiServerUrl: record.configuredApiServerUrl ?? existingLatest.configuredApiServerUrl,
      };
    }
  }

  const normalized = normalizeAppUpdateRecord(mergedInput, docId);
  const cleanForAdmin = JSON.parse(JSON.stringify(normalized));

  // Always commit locally first so local state and visibility toggles are instantly persistent
  if (docId === 'latest') {
    diskStore.appUpdates = { ...normalized };
    saveLocalDiskStore(diskStore);
    cachedAppUpdate = { record: normalized, cachedAt: Date.now() };
  }

  let wroteViaAdmin = false;
  if (firestoreClient) {
    try {
      await firestoreClient.collection('app_updates').doc(docId).set(cleanForAdmin, { merge: true });
      wroteViaAdmin = true;
    } catch (err: any) {
      console.log('[Salim DB] Admin Firestore write notice, using REST/local store:', err?.message);
    }
  }

  if (!wroteViaAdmin && !isFirestoreRestBackoffActive()) {
    try {
      const res = await fetch(getFirestoreRestDocUrl(docId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        body: JSON.stringify({ fields: toFirestoreRestFields(normalized) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 429) {
        setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      }
    } catch {}
  }

  // Dual-write to Supabase secondary replica if configured
  if (docId === 'latest' && isSupabaseConfigured()) {
    supabaseUpsertAppUpdate(normalized).catch((e) =>
      console.warn('[Salim DB] Supabase app update save note:', e?.message || e)
    );
  }

  // Invalidate cache before Read-After-Write verification
  if (docId === 'latest') {
    cachedAppUpdate = null;
  }
  const verified = await readSharedAppUpdateDoc(docId, true);
  if (docId === 'latest') {
    cachedAppUpdate = { record: verified || normalized, cachedAt: Date.now() };
  }
  return verified || normalized;
}

// ============================================================================
// PERMANENT CLOUD GITHUB SETTINGS & PRODUCTION SERVER URL PERSISTENCE
// (Strictly non-secret fields ONLY — GITHUB_TOKEN is NEVER stored here!)
// ============================================================================

export function isValidProductionServerUrl(rawUrl: string | undefined | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === 'appassets.androidplatform.net' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host.endsWith('.usercontent.goog')
    ) {
      return null;
    }
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export interface CloudGitHubSettings {
  githubOwner: string;
  githubRepo: string;
  apiServerUrl: string;
  updatedAt: number | null;
  updatedBy: string | null;
  source: 'firestore' | 'none';
}

export async function getCloudGitHubSettings(forceFresh = false): Promise<CloudGitHubSettings> {
  // Always read from authoritative Cloud Firestore (`app_updates/latest`)
  let rec: AppUpdateRecord | null = null;
  try {
    rec = await readSharedAppUpdateDoc('latest', forceFresh);
  } catch {
    rec = null;
  }

  const owner = String(rec?.configuredGithubOwner || '').trim();
  const repo = String(rec?.configuredGithubRepo || '').trim();
  const apiServerUrl = isValidProductionServerUrl(rec?.configuredApiServerUrl) || '';
  const updatedAt = rec?.configuredSettingsUpdatedAt && rec.configuredSettingsUpdatedAt > 0 ? rec.configuredSettingsUpdatedAt : null;
  const updatedBy = rec?.configuredSettingsUpdatedBy ? String(rec.configuredSettingsUpdatedBy) : null;

  if (owner || repo || apiServerUrl) {
    return {
      githubOwner: owner,
      githubRepo: repo,
      apiServerUrl,
      updatedAt,
      updatedBy,
      source: 'firestore',
    };
  }

  return {
    githubOwner: '',
    githubRepo: '',
    apiServerUrl: '',
    updatedAt: null,
    updatedBy: null,
    source: 'none',
  };
}

export async function saveCloudGitHubSettings(input: {
  githubOwner: string;
  githubRepo: string;
  apiServerUrl?: string;
  updatedBy?: string;
}): Promise<CloudGitHubSettings> {
  const cleanOwner = String(input.githubOwner || '').trim();
  const cleanRepo = String(input.githubRepo || '').trim();
  if (!cleanOwner || !cleanRepo) {
    throw new Error('يرجى إدخال GITHUB_OWNER وGITHUB_REPO بشكل صحيح قبل الحفظ في السحابة');
  }

  let cleanServerUrl: string | undefined;
  if (input.apiServerUrl !== undefined && String(input.apiServerUrl).trim() !== '') {
    const validated = isValidProductionServerUrl(input.apiServerUrl);
    if (!validated) {
      throw new Error(
        'عنوان الخادم المنشور غير صالح؛ يجب أن يبدأ بـ https:// وألا يكون عنوان معاينة (ais-pre / ais-dev) أو localhost.'
      );
    }
    cleanServerUrl = validated;
  }

  const now = Date.now();
  const actor = String(input.updatedBy || 'Salim').trim() || 'Salim';
  let wroteToCloud = false;

  if (firestoreClient) {
    try {
      const mergePayload: Record<string, unknown> = {
        configuredGithubOwner: cleanOwner,
        configuredGithubRepo: cleanRepo,
        configuredSettingsUpdatedAt: now,
        configuredSettingsUpdatedBy: actor,
      };
      if (cleanServerUrl) {
        mergePayload.configuredApiServerUrl = cleanServerUrl;
      }
      await firestoreClient.collection('app_updates').doc('latest').set(mergePayload, { merge: true });
      wroteToCloud = true;
    } catch (err: any) {
      console.warn('[Salim DB] Admin SDK cloud settings write notice, falling back to REST:', err?.message);
    }
  }

  if (!wroteToCloud) {
    const maskParams = [
      'updateMask.fieldPaths=configuredGithubOwner',
      'updateMask.fieldPaths=configuredGithubRepo',
      'updateMask.fieldPaths=configuredSettingsUpdatedAt',
      'updateMask.fieldPaths=configuredSettingsUpdatedBy',
    ];
    const patchFields: Record<string, any> = {
      configuredGithubOwner: { stringValue: cleanOwner },
      configuredGithubRepo: { stringValue: cleanRepo },
      configuredSettingsUpdatedAt: { integerValue: String(now) },
      configuredSettingsUpdatedBy: { stringValue: actor },
    };
    if (cleanServerUrl) {
      maskParams.push('updateMask.fieldPaths=configuredApiServerUrl');
      patchFields.configuredApiServerUrl = { stringValue: cleanServerUrl };
    }

    const patchUrl = `${getFirestoreRestDocUrl('latest')}?${maskParams.join('&')}`;
    const res = await fetch(patchUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      body: JSON.stringify({ fields: patchFields }),
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status === 404) {
      // Create baseline paused `latest` doc if not yet present in Firestore
      const initRec: AppUpdateRecord = {
        ...DEFAULT_APP_UPDATE,
        configuredGithubOwner: cleanOwner,
        configuredGithubRepo: cleanRepo,
        configuredSettingsUpdatedAt: now,
        configuredSettingsUpdatedBy: actor,
        ...(cleanServerUrl ? { configuredApiServerUrl: cleanServerUrl } : {}),
      };
      const createRes = await fetch(getFirestoreRestDocUrl('latest'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        body: JSON.stringify({ fields: toFirestoreRestFields(initRec) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!createRes.ok) {
        throw new Error(`تعذر إنشاء سجل إعدادات السحابة في Firestore (HTTP ${createRes.status})`);
      }
      wroteToCloud = true;
    } else if (!res.ok) {
      if (res.status === 429) {
        setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      }
      throw new Error(`تعذر حفظ إعدادات المستودع في قاعدة بيانات السحابة Firestore (HTTP ${res.status})`);
    } else {
      wroteToCloud = true;
    }
  }

  // Invalidate cache and perform strict read-after-write verification from live Cloud Firestore
  cachedAppUpdate = null;
  const verifiedRec = await readSharedAppUpdateDoc('latest', true);
  if (
    !verifiedRec ||
    verifiedRec.configuredGithubOwner !== cleanOwner ||
    verifiedRec.configuredGithubRepo !== cleanRepo
  ) {
    throw new Error('لم يتم التحقق من ثبات إعدادات GitHub في قاعدة بيانات السحابة (Firestore)؛ لم يتم مسح الإعدادات السابقة.');
  }

  diskStore.appUpdates = { ...verifiedRec };
  saveLocalDiskStore(diskStore);

  return {
    githubOwner: verifiedRec.configuredGithubOwner,
    githubRepo: verifiedRec.configuredGithubRepo,
    apiServerUrl: isValidProductionServerUrl(verifiedRec.configuredApiServerUrl) || '',
    updatedAt: verifiedRec.configuredSettingsUpdatedAt || now,
    updatedBy: verifiedRec.configuredSettingsUpdatedBy || actor,
    source: 'firestore',
  };
}

let lastSyncedProdServerUrl = '';

export async function syncProductionApiServerUrlToCloud(rawOrigin: string): Promise<boolean> {
  const validOrigin = isValidProductionServerUrl(rawOrigin);
  if (!validOrigin) return false;
  if (lastSyncedProdServerUrl === validOrigin) return true;

  try {
    const existing = await getCloudGitHubSettings(false);
    if (existing.apiServerUrl === validOrigin) {
      lastSyncedProdServerUrl = validOrigin;
      return true;
    }

    lastSyncedProdServerUrl = validOrigin;
    if (firestoreClient) {
      await firestoreClient
        .collection('app_updates')
        .doc('latest')
        .set({ configuredApiServerUrl: validOrigin }, { merge: true });
      cachedAppUpdate = null;
      return true;
    }

    const patchUrl = `${getFirestoreRestDocUrl('latest')}?updateMask.fieldPaths=configuredApiServerUrl`;
    const res = await fetch(patchUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
      body: JSON.stringify({
        fields: {
          configuredApiServerUrl: { stringValue: validOrigin },
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      cachedAppUpdate = null;
      return true;
    }
    lastSyncedProdServerUrl = '';
    return false;
  } catch {
    lastSyncedProdServerUrl = '';
    return false;
  }
}

export async function getLatestAppUpdate(): Promise<AppUpdateRecord> {
  try {
    const cloudRecord = await readSharedAppUpdateDoc('latest');
    if (cloudRecord) {
      if (
        !diskStore.appUpdates ||
        diskStore.appUpdates.isActive !== cloudRecord.isActive ||
        diskStore.appUpdates.versionCode !== cloudRecord.versionCode ||
        diskStore.appUpdates.updatedAt !== cloudRecord.updatedAt ||
        diskStore.appUpdates.sha256 !== cloudRecord.sha256
      ) {
        diskStore.appUpdates = { ...cloudRecord };
        saveLocalDiskStore(diskStore);
      }
      return cloudRecord;
    }
  } catch {}

  if (diskStore.appUpdates) {
    return normalizeAppUpdateRecord(diskStore.appUpdates, 'latest');
  }

  return { ...DEFAULT_APP_UPDATE };
}

export async function getAppUpdateByVersionOrId(target: string | number): Promise<AppUpdateRecord | null> {
  const raw = String(target || '').trim();
  if (!raw || raw === 'latest') {
    return getLatestAppUpdate();
  }

  const docId = /^\d+$/.test(raw) ? `v_${raw}` : raw;
  const direct = await readSharedAppUpdateDoc(docId);
  if (direct) return direct;

  const latest = await getLatestAppUpdate();
  if (
    latest.id === docId ||
    `v_${latest.versionCode}` === docId ||
    String(latest.versionCode) === raw
  ) {
    return latest;
  }

  const localMatch = (diskStore.appUpdatesHistory || []).find(
    (h) => h.id === docId || `v_${h.versionCode}` === docId || String(h.versionCode) === raw
  );
  return localMatch ? normalizeAppUpdateRecord(localMatch, docId) : null;
}

export async function getAppUpdatesHistory(): Promise<AppUpdateRecord[]> {
  const current = await getLatestAppUpdate();
  const byVersion = new Map<number, AppUpdateRecord>();

  // 1. Seed from local persistent history
  for (const h of diskStore.appUpdatesHistory || []) {
    const norm = normalizeAppUpdateRecord(h, h.id || `v_${h.versionCode}`);
    if (norm.versionCode > 0) {
      byVersion.set(norm.versionCode, norm);
    }
  }

  // 2. Merge archived version documents from shared Firestore `app_updates` collection
  if (firestoreClient) {
    try {
      const snap = await firestoreClient.collection('app_updates').get();
      snap.forEach((doc: any) => {
        if (doc.id === 'latest') return;
        const norm = normalizeAppUpdateRecord(doc.data(), doc.id);
        if (norm.versionCode > 0) {
          byVersion.set(norm.versionCode, norm);
        }
      });
    } catch {}
  } else if (!isFirestoreRestBackoffActive()) {
    try {
      const res = await fetch(getFirestoreRestCollectionUrl(), {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.status === 429) {
        setFirestoreRestBackoff(FIRESTORE_BACKOFF_DURATION_MS);
      } else if (res.ok) {
        const json: any = await res.json();
        const docs: any[] = Array.isArray(json?.documents) ? json.documents : [];
        for (const d of docs) {
          const nameParts = String(d?.name || '').split('/');
          const docId = nameParts[nameParts.length - 1] || '';
          if (!docId || docId === 'latest') continue;
          const parsed = parseFirestoreRestFields(d.fields, docId);
          if (parsed && parsed.versionCode > 0) {
            byVersion.set(parsed.versionCode, parsed);
          }
        }
      }
    } catch {}
  }

  // 3. Synchronize active status with `latest`
  if (current && current.versionCode > 0) {
    const existing = byVersion.get(current.versionCode);
    const mergedCurrent: AppUpdateRecord = {
      ...(existing || {}),
      ...current,
      id: `v_${current.versionCode}`,
      isActive: current.isActive,
      isHidden: !current.isActive,
      status: current.isActive ? 'published' : 'paused',
    };
    byVersion.set(current.versionCode, mergedCurrent);
  }

  // Return updates sorted by versionCode descending without overwriting each update's independent distribution status
  const result = Array.from(byVersion.values()).sort((a, b) => b.versionCode - a.versionCode);

  diskStore.appUpdatesHistory = result;
  saveLocalDiskStore(diskStore);
  return result;
}

export function getGlobalUpdateDistribution(): boolean {
  return diskStore.globalDistributionEnabled !== false;
}

export async function setGlobalUpdateDistribution(enabled: boolean): Promise<boolean> {
  const flag = Boolean(enabled);
  diskStore.globalDistributionEnabled = flag;
  saveLocalDiskStore(diskStore);

  // Sync to shared Firestore doc if possible
  try {
    if (firestoreClient) {
      await firestoreClient.collection('app_updates').doc('settings_global').set(
        {
          globalDistributionEnabled: flag,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    }
  } catch (err: any) {
    console.warn('[Salim DB] Global distribution setting Firestore note:', err?.message);
  }
  return flag;
}

export async function getActiveDistributableUpdate(clientVersionCode?: number): Promise<AppUpdateRecord | null> {
  if (!getGlobalUpdateDistribution()) {
    return null;
  }

  const history = await getAppUpdatesHistory();
  // Filter for updates that meet ALL conditions:
  // 1. Must be eligible for distribution (isEligibleForDistribution === true)
  // 2. Individual distribution status must be enabled (isActive === true && distributionStatus === 'enabled')
  // 3. Not hidden, status === 'published'
  // 4. If clientVersionCode is provided, update's versionCode must be strictly greater than clientVersionCode
  const eligibleUpdates = history.filter((item) => {
    if (!item.isEligibleForDistribution) return false;
    if (!item.isActive || item.isHidden || item.status === 'paused') return false;
    if (clientVersionCode !== undefined && Number(clientVersionCode) >= item.versionCode) {
      return false;
    }
    return true;
  });

  if (eligibleUpdates.length === 0) {
    return null;
  }

  // Pick the highest versionCode eligible update
  eligibleUpdates.sort((a, b) => b.versionCode - a.versionCode);
  return eligibleUpdates[0];
}

export async function toggleIndividualUpdateDistribution(
  targetIdOrVersion: string | number | undefined,
  isActive: boolean
): Promise<AppUpdateRecord> {
  const desiredActive = Boolean(isActive);
  const raw = String(targetIdOrVersion ?? 'latest').trim();
  const history = await getAppUpdatesHistory();
  const target = history.find(
    (h) => h.updateId === raw || h.id === raw || `v_${h.versionCode}` === raw || String(h.versionCode) === raw
  );

  if (!target) {
    throw new Error(`لم يتم العثور على سجل التحديث المطلوب (${raw})`);
  }

  // Update ONLY this specific update's distribution status
  // CRITICAL REQUIREMENT: Enabling or disabling the distribution switch of a historical update
  // must NEVER automatically make that historical update eligible for the new notification system.
  // We preserve target.isEligibleForDistribution exactly as it was!
  const now = Date.now();
  target.isActive = desiredActive;
  target.isHidden = !desiredActive;
  target.status = desiredActive ? 'published' : 'paused';
  target.distributionStatus = desiredActive ? 'enabled' : 'disabled';
  target.updatedAt = now;

  // Persist to history document in Firestore
  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${target.versionCode}`, target);
  } catch {}

  // Update in local diskStore
  if (!diskStore.appUpdatesHistory) {
    diskStore.appUpdatesHistory = [];
  }
  const histIdx = diskStore.appUpdatesHistory.findIndex(
    (h) => h.updateId === target.updateId || h.id === target.id || h.versionCode === target.versionCode
  );
  if (histIdx >= 0) {
    diskStore.appUpdatesHistory[histIdx] = { ...target };
  } else {
    diskStore.appUpdatesHistory.unshift({ ...target });
  }

  // If this target corresponds to latest, update latest doc too
  const current = diskStore.appUpdates;
  if (current && (current.versionCode === target.versionCode || current.updateId === target.updateId)) {
    diskStore.appUpdates = {
      ...current,
      isActive: desiredActive,
      isHidden: !desiredActive,
      status: target.status,
      distributionStatus: target.distributionStatus,
      updatedAt: now,
    };
    try {
      await writeAndVerifySharedAppUpdateDoc('latest', diskStore.appUpdates);
    } catch {}
  }

  saveLocalDiskStore(diskStore);
  console.log(
    `[Salim DB] Independent update distribution toggled for ${target.versionName} (v${target.versionCode}): ${target.distributionStatus}`
  );
  return target;
}

export async function toggleAppUpdateVisibility(
  targetIdOrVersion: string | number | undefined,
  isActive: boolean
): Promise<AppUpdateRecord> {
  return toggleIndividualUpdateDistribution(targetIdOrVersion, isActive);
}

export async function setAppUpdateMandatory(
  targetIdOrVersion: string | number | undefined,
  isMandatory: boolean
): Promise<AppUpdateRecord> {
  const desiredMandatory = Boolean(isMandatory);
  const raw = String(targetIdOrVersion ?? 'latest').trim();
  const history = await getAppUpdatesHistory();
  const target = history.find(
    (h) => h.updateId === raw || h.id === raw || `v_${h.versionCode}` === raw || String(h.versionCode) === raw
  );

  if (!target) {
    throw new Error(`لم يتم العثور على سجل التحديث المطلوب (${raw})`);
  }

  const now = Date.now();
  const updatedTarget: AppUpdateRecord = {
    ...target,
    isMandatory: desiredMandatory,
    updatedAt: now,
  };

  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${updatedTarget.versionCode}`, {
      ...updatedTarget,
      id: `v_${updatedTarget.versionCode}`,
    });
  } catch {}

  if (!diskStore.appUpdatesHistory) {
    diskStore.appUpdatesHistory = [];
  }
  const histIdx = diskStore.appUpdatesHistory.findIndex(
    (h) =>
      h.updateId === updatedTarget.updateId ||
      h.id === updatedTarget.id ||
      h.versionCode === updatedTarget.versionCode
  );
  if (histIdx >= 0) {
    diskStore.appUpdatesHistory[histIdx] = { ...updatedTarget };
  } else {
    diskStore.appUpdatesHistory.unshift({ ...updatedTarget });
  }

  const current = diskStore.appUpdates;
  if (
    raw === 'latest' ||
    (current &&
      (current.versionCode === updatedTarget.versionCode || current.updateId === updatedTarget.updateId))
  ) {
    const updatedLatest: AppUpdateRecord = {
      ...(current || updatedTarget),
      ...updatedTarget,
      id: 'latest',
      isMandatory: desiredMandatory,
      updatedAt: now,
    };
    diskStore.appUpdates = updatedLatest;
    try {
      await writeAndVerifySharedAppUpdateDoc('latest', updatedLatest);
    } catch {}
  }

  saveLocalDiskStore(diskStore);
  console.log(
    `[Salim DB] Updated mandatory mode for ${updatedTarget.versionName} (v${updatedTarget.versionCode}): ${desiredMandatory ? 'mandatory' : 'optional'}`
  );
  return updatedTarget;
}

export async function republishAppUpdate(
  targetIdOrVersion: string | number | undefined,
  opts?: { isMandatory?: boolean; actorName?: string }
): Promise<AppUpdateRecord> {
  const raw = String(targetIdOrVersion ?? 'latest').trim();
  const history = await getAppUpdatesHistory();
  const target = history.find(
    (h) => h.updateId === raw || h.id === raw || `v_${h.versionCode}` === raw || String(h.versionCode) === raw
  );

  if (!target) {
    throw new Error(`لم يتم العثور على سجل التحديث المطلوب (${raw})`);
  }

  const now = Date.now();
  const desiredMandatory =
    typeof opts?.isMandatory === 'boolean' ? opts.isMandatory : Boolean(target.isMandatory);

  const promotedLatest: AppUpdateRecord = {
    ...target,
    id: 'latest',
    status: 'published',
    isActive: true,
    isHidden: false,
    distributionStatus: 'enabled',
    isEligibleForDistribution: true,
    isMandatory: desiredMandatory,
    publishedBy: opts?.actorName || target.publishedBy || 'Salim',
    publishedAt: target.publishedAt || now,
    republishedAt: now,
    updatedAt: now,
  };

  // Persist to 'latest' and versioned history document in Firestore
  const verified = await writeAndVerifySharedAppUpdateDoc('latest', promotedLatest);
  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${promotedLatest.versionCode}`, {
      ...verified,
      id: `v_${promotedLatest.versionCode}`,
    });
  } catch {}

  diskStore.appUpdates = { ...verified, id: 'latest' };
  if (!diskStore.appUpdatesHistory) {
    diskStore.appUpdatesHistory = [];
  }
  const histIdx = diskStore.appUpdatesHistory.findIndex(
    (h) =>
      h.updateId === verified.updateId ||
      h.id === verified.id ||
      h.versionCode === verified.versionCode
  );
  if (histIdx >= 0) {
    diskStore.appUpdatesHistory[histIdx] = { ...verified, id: `v_${verified.versionCode}` };
  } else {
    diskStore.appUpdatesHistory.unshift({ ...verified, id: `v_${verified.versionCode}` });
  }
  saveLocalDiskStore(diskStore);
  console.log(
    `[Salim DB] Republished app update ${verified.versionName} (v${verified.versionCode}), mandatory=${desiredMandatory}`
  );
  return verified;
}

export async function publishExternalAppUpdate(input: {
  versionName: string;
  versionCode: number;
  externalDownloadUrl: string;
  title?: string;
  description: string;
  isMandatory: boolean;
  distributionStatus?: 'enabled' | 'disabled';
  publishedBy?: string;
}): Promise<AppUpdateRecord> {
  const url = (input.externalDownloadUrl || '').trim();
  if (!url.startsWith('https://')) {
    throw new Error('رابط تحميل APK الخارجي غير صالح. يجب أن يبدأ بـ https:// حصراً لضمان أمان التحميل.');
  }

  const verCode = Math.floor(Number(input.versionCode));
  if (!verCode || verCode <= 0) {
    throw new Error('رقم الإصدار (versionCode) غير صالح. يجب أن يكون رقماً صحيحاً وموجباً.');
  }

  const verName = (input.versionName || '').trim();
  if (!verName) {
    throw new Error('اسم الإصدار (versionName) مطلوب ولا يمكن تركه فارغاً.');
  }

  const isEnabled = input.distributionStatus !== 'disabled';
  const now = Date.now();
  const updateId = `ext_${now}_${verCode}`;

  const record: AppUpdateRecord = {
    id: `v_${verCode}`,
    updateId,
    title: (input.title || '').trim() || `تحديث Salim v${verName}`,
    versionName: verName,
    versionCode: verCode,
    downloadUrl: url,
    externalDownloadUrl: url,
    storageSource: 'external_url',
    deliveryMethod: 'external_url',
    description: (input.description || '').trim(),
    isMandatory: Boolean(input.isMandatory),
    publishedBy: (input.publishedBy || 'Salim').trim(),
    uploadedAt: now,
    publishedAt: now,
    updatedAt: now,
    status: isEnabled ? 'published' : 'paused',
    isActive: isEnabled,
    isHidden: !isEnabled,
    distributionStatus: isEnabled ? 'enabled' : 'disabled',
    isEligibleForDistribution: true, // Critical: explicitly marked eligible for new notification system!
    applicationId: 'com.salim.tradingchallengetracker',
  };

  // Persist record to shared Firestore by version ID
  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${verCode}`, record);
  } catch (err: any) {
    console.warn('[Salim DB] Firestore publish external note:', err?.message);
  }

  // Update in local disk store history
  if (!diskStore.appUpdatesHistory) {
    diskStore.appUpdatesHistory = [];
  }
  const existingIndex = diskStore.appUpdatesHistory.findIndex(
    (h) => h.versionCode === verCode || h.updateId === updateId
  );
  if (existingIndex >= 0) {
    diskStore.appUpdatesHistory[existingIndex] = { ...record };
  } else {
    diskStore.appUpdatesHistory.unshift({ ...record });
  }

  // If enabled and higher than or equal to current latest, update latest
  if (isEnabled) {
    diskStore.appUpdates = { ...record, id: 'latest' };
    try {
      await writeAndVerifySharedAppUpdateDoc('latest', { ...record, id: 'latest' });
    } catch {}
  }

  saveLocalDiskStore(diskStore);
  console.log('[Salim DB] Successfully published external APK update:', verName, `(v${verCode})`);
  return record;
}

export async function updateAppUpdateDownloadUrl(
  updateIdOrCode: string | number,
  newUrl: string
): Promise<AppUpdateRecord> {
  const url = (newUrl || '').trim();
  if (!url.startsWith('https://')) {
    throw new Error('رابط التحميل الجديد غير صالح. يجب أن يبدأ بـ https:// حصراً.');
  }

  const raw = String(updateIdOrCode).trim();
  const history = await getAppUpdatesHistory();
  const target = history.find(
    (h) => h.updateId === raw || h.id === raw || `v_${h.versionCode}` === raw || String(h.versionCode) === raw
  );

  if (!target) {
    throw new Error(`لم يتم العثور على سجل التحديث المحدد (${raw})`);
  }

  const now = Date.now();
  target.downloadUrl = url;
  if (target.deliveryMethod === 'external_url' || target.storageSource === 'external_url') {
    target.externalDownloadUrl = url;
  }
  target.updatedAt = now;

  // Persist to history in Firestore
  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${target.versionCode}`, target);
  } catch {}

  // If this target is currently active as 'latest', update 'latest' too
  const current = diskStore.appUpdates;
  if (current && (current.versionCode === target.versionCode || current.updateId === target.updateId)) {
    diskStore.appUpdates = { ...target, id: 'latest' };
    try {
      await writeAndVerifySharedAppUpdateDoc('latest', diskStore.appUpdates);
    } catch {}
  }

  saveLocalDiskStore(diskStore);
  console.log('[Salim DB] Successfully updated download URL for update:', target.versionName, `(v${target.versionCode})`);
  return target;
}

export async function rollbackAppUpdateToVersion(
  targetVersionCode: number,
  actorName = 'Salim'
): Promise<AppUpdateRecord> {
  const code = Math.floor(Number(targetVersionCode));
  if (!code || code <= 0) {
    throw new Error('رقم الإصدار المطلوب للرجوع إليه غير صالح');
  }

  const targetRecord = await getAppUpdateByVersionOrId(`v_${code}`);
  if (!targetRecord) {
    throw new Error(`لم يتم العثور على سجل الإصدار (versionCode: ${code}) في قاعدة البيانات`);
  }

  const current = await getLatestAppUpdate();
  const now = Date.now();

  // Pause the superseded release in history without deleting it
  if (current && current.versionCode > 0 && current.versionCode !== code) {
    try {
      await writeAndVerifySharedAppUpdateDoc(`v_${current.versionCode}`, {
        ...current,
        id: `v_${current.versionCode}`,
        status: 'paused',
        isActive: false,
        isHidden: true,
        updatedAt: now,
      });
    } catch {}
  }

  const promotedLatest: AppUpdateRecord = {
    ...targetRecord,
    id: 'latest',
    status: 'published',
    isActive: true,
    isHidden: false,
    publishedBy: actorName || targetRecord.publishedBy || 'Salim',
    publishedAt: now,
    updatedAt: now,
  };

  const verified = await writeAndVerifySharedAppUpdateDoc('latest', promotedLatest);

  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${code}`, {
      ...verified,
      id: `v_${code}`,
    });
  } catch {}

  await getAppUpdatesHistory();
  console.log('[Salim DB] Rolled back active app update to version:', verified.versionName, `(v${verified.versionCode})`);
  return verified;
}

export async function saveAppUpdateRecord(update: {
  versionName: string;
  versionCode: number;
  downloadUrl: string;
  description: string;
  isMandatory: boolean;
  minSupportedVersionCode?: number;
  publishedBy?: string;
  fileSize?: number;
  fileName?: string;
  applicationId?: string;
  storagePath?: string;
  storageSource?: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url' | 'legacy';
  deliveryMethod?: 'firebase_storage' | 'server_upload' | 'github_releases' | 'external_url';
  updateId?: string;
  title?: string;
  externalDownloadUrl?: string;
  isEligibleForDistribution?: boolean;
  githubOwner?: string;
  githubRepo?: string;
  githubReleaseId?: number;
  releaseTag?: string;
  githubAssetId?: number;
  isRepoPrivate?: boolean;
  secureDownloadPath?: string;
  sha256?: string;
  signingCertSha256?: string;
  uploadedAt?: number;
  publishedAt?: number;
  status?: 'draft' | 'published' | 'paused';
}): Promise<AppUpdateRecord> {
  const now = Date.now();
  const updateId = update.updateId || `fb_${now}_${update.versionCode}`;
  const isEnabled = (update.status || 'published') === 'published';

  const record: AppUpdateRecord = {
    id: 'latest',
    updateId,
    title: update.title?.trim() || `تحديث Salim v${update.versionName.trim()}`,
    versionName: update.versionName.trim(),
    versionCode: Math.floor(Number(update.versionCode) || 15),
    downloadUrl: update.downloadUrl.trim(),
    storagePath: update.storagePath?.trim(),
    externalDownloadUrl: update.externalDownloadUrl?.trim(),
    description: update.description ? update.description.trim() : '',
    fileSize: update.fileSize ? Math.floor(Number(update.fileSize)) : undefined,
    fileName: update.fileName?.trim(),
    applicationId: update.applicationId?.trim() || 'com.salim.tradingchallengetracker',
    storageSource: update.storageSource || 'firebase_storage',
    deliveryMethod: update.deliveryMethod || 'firebase_storage',
    githubOwner: update.githubOwner?.trim(),
    githubRepo: update.githubRepo?.trim(),
    githubReleaseId: update.githubReleaseId ? Math.floor(Number(update.githubReleaseId)) : undefined,
    releaseTag: update.releaseTag?.trim(),
    githubAssetId: update.githubAssetId ? Math.floor(Number(update.githubAssetId)) : undefined,
    isRepoPrivate: typeof update.isRepoPrivate === 'boolean' ? update.isRepoPrivate : undefined,
    secureDownloadPath: update.secureDownloadPath?.trim(),
    sha256: update.sha256?.trim().toLowerCase(),
    signingCertSha256: update.signingCertSha256?.trim().toUpperCase(),
    uploadedAt: update.uploadedAt || now,
    publishedAt: update.publishedAt || now,
    status: isEnabled ? 'published' : 'paused',
    isMandatory: Boolean(update.isMandatory),
    minSupportedVersionCode: update.minSupportedVersionCode
      ? Math.floor(Number(update.minSupportedVersionCode))
      : undefined,
    publishedBy: update.publishedBy || 'Salim',
    updatedAt: now,
    isActive: isEnabled,
    isHidden: !isEnabled,
    distributionStatus: isEnabled ? 'enabled' : 'disabled',
    isEligibleForDistribution: update.isEligibleForDistribution !== undefined ? update.isEligibleForDistribution : true,
  };

  // Persist and verify in authoritative shared Firestore database first
  const verified = await writeAndVerifySharedAppUpdateDoc('latest', record);

  // Archive into history collection by versionCode without overwriting older releases
  try {
    await writeAndVerifySharedAppUpdateDoc(`v_${verified.versionCode}`, {
      ...verified,
      id: `v_${verified.versionCode}`,
    });
  } catch {}

  diskStore.appUpdates = { ...verified };
  if (!diskStore.appUpdatesHistory) {
    diskStore.appUpdatesHistory = [];
  }
  const existingIdx = diskStore.appUpdatesHistory.findIndex((h) => h.versionCode === verified.versionCode || h.updateId === updateId);
  const archivedEntry: AppUpdateRecord = { ...verified, id: `v_${verified.versionCode}` };
  if (existingIdx >= 0) {
    diskStore.appUpdatesHistory[existingIdx] = archivedEntry;
  } else {
    diskStore.appUpdatesHistory.unshift(archivedEntry);
  }

  saveLocalDiskStore(diskStore);
  console.log('[Salim DB] Verified saved app update in shared store:', verified.versionName, `(v${verified.versionCode})`);
  return verified;
}

/**
 * Triggers safe one-way sync of all existing records (snapshot of users, channels,
 * messages, private messages, challenges, trades, updates) into Supabase PostgreSQL.
 * Does not delete, alter, or disconnect any Firestore documents.
 */
export async function triggerFullDataSyncToSupabase() {
  return syncAllToSupabase({
    users: diskStore.users,
    channels: diskStore.channels,
    channelMessages: diskStore.channelMessages,
    privateMessages: diskStore.privateMessages,
    challenges: diskStore.challenges,
    trades: diskStore.trades,
    appUpdates: diskStore.appUpdates,
  });
}

/**
 * Generates an audit reconciliation report comparing record counts in the
 * system snapshot vs the secondary Supabase replica.
 * Completely non-destructive (zero writes/deletions).
 */
export async function getDatabaseReconciliationReport() {
  const sourceCounts = {
    users: Object.keys(diskStore.users || {}).length,
    channels: Object.keys(diskStore.channels || {}).length,
    messages: Object.values(diskStore.channelMessages || {}).reduce((acc, msgs) => acc + (msgs?.length || 0), 0),
    privateMessages: Object.values(diskStore.privateMessages || {}).reduce((acc, msgs) => acc + (msgs?.length || 0), 0),
    challenges: Object.keys(diskStore.challenges || {}).length,
    trades: Object.values(diskStore.trades || {}).reduce((acc, trs) => acc + (trs?.length || 0), 0),
    appUpdates: diskStore.appUpdates ? 1 : 0,
  };

  return reconcileSupabaseData(sourceCounts);
}

// ============================================================================
// CHANNEL ADVERTISING BANNERS (CAROUSEL)
// ============================================================================

export type ChannelBannerLinkType = 'section' | 'package' | 'channel' | 'private_chat' | 'url';

export interface ChannelBannerRecord {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  ctaLabel: string;
  imageUrl: string;
  linkType: ChannelBannerLinkType;
  linkTarget: string;
  order: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

const DEFAULT_CHANNEL_BANNERS: ChannelBannerRecord[] = [
  {
    id: 'banner_salim_vip',
    title: 'قناة Salim VIP',
    subtitle: 'توصيات وتحليلات حصرية وإدارة صفقات احترافية بأعلى دقة',
    badge: 'VIP حصري',
    ctaLabel: 'عرض باقة VIP',
    imageUrl: '/assets/banners/banner-vip.jpg',
    linkType: 'package',
    linkTarget: 'VIP',
    order: 1,
    isActive: true,
    createdAt: 1766000001000,
    updatedAt: 1766000001000,
  },
  {
    id: 'banner_salim_analysis',
    title: 'التحليل والتداول الاحترافي',
    subtitle: 'متابعة يومية لحركة الأسواق العالمية ومناطق الدخول الذكية',
    badge: 'تحليل يومي',
    ctaLabel: 'دخول القناة العامة',
    imageUrl: '/assets/banners/banner-analysis.jpg',
    linkType: 'channel',
    linkTarget: 'العامة',
    order: 2,
    isActive: true,
    createdAt: 1766000002000,
    updatedAt: 1766000002000,
  },
  {
    id: 'banner_salim_scalping',
    title: 'قناة Salim Scalping',
    subtitle: 'صفقات سريعة ومدروسة لاقتناص الفرص اللحظية بثقة وانضباط',
    badge: 'Scalping',
    ctaLabel: 'استكشف Scalping',
    imageUrl: '/assets/banners/banner-scalping.jpg',
    linkType: 'package',
    linkTarget: 'Scalping',
    order: 3,
    isActive: true,
    createdAt: 1766000003000,
    updatedAt: 1766000003000,
  },
  {
    id: 'banner_salim_journey',
    title: 'باقات الرحلة إلى 3000$ · 5000$ · 10,000$',
    subtitle: 'خطط نمو متدرجة لتطوير رأس المال وفق استراتيجية واضحة',
    badge: 'باقات الرحلة',
    ctaLabel: 'تصفح الباقات',
    imageUrl: '/assets/banners/banner-journey.jpg',
    linkType: 'section',
    linkTarget: 'packages',
    order: 4,
    isActive: true,
    createdAt: 1766000004000,
    updatedAt: 1766000004000,
  },
  {
    id: 'banner_salim_gold',
    title: 'Physical Gold — شراء وبيع الذهب',
    subtitle: 'تغطية شاملة لفرص الذهب المادي ونقاط الشراء والبيع المميزة',
    badge: 'الذهب المادي',
    ctaLabel: 'تصفح قناة الذهب',
    imageUrl: '/assets/banners/banner-gold.jpg',
    linkType: 'channel',
    linkTarget: 'Gold',
    order: 5,
    isActive: true,
    createdAt: 1766000005000,
    updatedAt: 1766000005000,
  },
];

const ALLOWED_BANNER_LINK_TYPES = new Set<ChannelBannerLinkType>([
  'section',
  'package',
  'channel',
  'private_chat',
  'url',
]);

export function sanitizeBannerUrl(raw: unknown, allowRelative = true): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (allowRelative && val.startsWith('/') && !val.startsWith('//')) {
    if (/[\r\n\t\\]/.test(val)) return '';
    return val.slice(0, 500);
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {}
  return '';
}

function normalizeBannerRecord(raw: any, fallbackOrder: number): ChannelBannerRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const title = String(raw.title || '').trim().slice(0, 140);
  const subtitle = String(raw.subtitle || '').trim().slice(0, 260);
  const badge = String(raw.badge || '').trim().slice(0, 48);
  const ctaLabel = String(raw.ctaLabel || 'التفاصيل').trim().slice(0, 60) || 'التفاصيل';
  const imageUrl = sanitizeBannerUrl(raw.imageUrl, true);
  if (!id || !title || !imageUrl) return null;

  const rawLinkType = String(raw.linkType || 'section') as ChannelBannerLinkType;
  const linkType: ChannelBannerLinkType = ALLOWED_BANNER_LINK_TYPES.has(rawLinkType) ? rawLinkType : 'section';
  let linkTarget = String(raw.linkTarget || '').trim().slice(0, 500);
  if (linkType === 'url') {
    linkTarget = sanitizeBannerUrl(linkTarget, false);
  }

  const orderNum = Number(raw.order);
  const order = Number.isFinite(orderNum) ? Math.max(0, Math.min(10000, Math.floor(orderNum))) : fallbackOrder;
  const now = Date.now();
  return {
    id,
    title,
    subtitle,
    badge,
    ctaLabel,
    imageUrl,
    linkType,
    linkTarget,
    order,
    isActive: raw.isActive !== false,
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
  };
}

let channelBannersLoadedFromCloud = false;

async function persistChannelBanners(list: ChannelBannerRecord[]): Promise<void> {
  diskStore.channelBanners = list;
  saveLocalDiskStore(diskStore);
  if (firestoreClient) {
    try {
      await firestoreClient.collection('counters').doc('channel_banners').set({
        items: list,
        updatedAt: Date.now(),
      });
    } catch (err: any) {
      console.warn('[Salim DB] Firestore channelBanners write notice:', err?.message || err);
    }
  }
}

export async function getChannelBanners(includeInactive = false): Promise<ChannelBannerRecord[]> {
  if (!channelBannersLoadedFromCloud && firestoreClient) {
    channelBannersLoadedFromCloud = true;
    if (!Array.isArray(diskStore.channelBanners)) {
      try {
        const snap = await firestoreClient.collection('counters').doc('channel_banners').get().catch(() => null);
        if (snap && snap.exists) {
          const data = snap.data() as any;
          if (Array.isArray(data?.items)) {
            const normalized = data.items
              .map((item: any, idx: number) => normalizeBannerRecord(item, idx + 1))
              .filter(Boolean) as ChannelBannerRecord[];
            diskStore.channelBanners = normalized;
            saveLocalDiskStore(diskStore);
          }
        }
      } catch {}
    }
  }

  if (!Array.isArray(diskStore.channelBanners)) {
    diskStore.channelBanners = DEFAULT_CHANNEL_BANNERS.map((b) => ({ ...b }));
    saveLocalDiskStore(diskStore);
  }

  const normalized = diskStore.channelBanners
    .map((item, idx) => normalizeBannerRecord(item, idx + 1))
    .filter(Boolean) as ChannelBannerRecord[];

  normalized.sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt));
  return includeInactive ? normalized : normalized.filter((b) => b.isActive);
}

export async function createChannelBanner(input: {
  title: string;
  subtitle?: string;
  badge?: string;
  ctaLabel?: string;
  imageUrl: string;
  linkType?: ChannelBannerLinkType;
  linkTarget?: string;
  order?: number;
  isActive?: boolean;
}): Promise<ChannelBannerRecord> {
  const existing = await getChannelBanners(true);
  const now = Date.now();
  const id = `banner_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const nextOrder = Number.isFinite(Number(input.order))
    ? Math.max(0, Math.min(10000, Math.floor(Number(input.order))))
    : existing.length > 0
      ? Math.max(...existing.map((b) => b.order)) + 1
      : 1;

  const record = normalizeBannerRecord(
    {
      id,
      title: input.title,
      subtitle: input.subtitle || '',
      badge: input.badge || '',
      ctaLabel: input.ctaLabel || 'التفاصيل',
      imageUrl: input.imageUrl,
      linkType: input.linkType || 'section',
      linkTarget: input.linkTarget || '',
      order: nextOrder,
      isActive: input.isActive !== false,
      createdAt: now,
      updatedAt: now,
    },
    nextOrder
  );

  if (!record) {
    throw new Error('بيانات الإعلان غير صالحة');
  }

  const updated = [...existing, record].sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt));
  await persistChannelBanners(updated);
  return record;
}

export async function updateChannelBanner(
  id: string,
  input: Partial<{
    title: string;
    subtitle: string;
    badge: string;
    ctaLabel: string;
    imageUrl: string;
    linkType: ChannelBannerLinkType;
    linkTarget: string;
    order: number;
    isActive: boolean;
  }>
): Promise<{ banner: ChannelBannerRecord; previousImageUrl: string } | null> {
  const cleanId = String(id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return null;

  const existing = await getChannelBanners(true);
  const idx = existing.findIndex((b) => b.id === cleanId);
  if (idx < 0) return null;

  const prev = existing[idx];
  const merged = normalizeBannerRecord(
    {
      ...prev,
      title: input.title !== undefined ? input.title : prev.title,
      subtitle: input.subtitle !== undefined ? input.subtitle : prev.subtitle,
      badge: input.badge !== undefined ? input.badge : prev.badge,
      ctaLabel: input.ctaLabel !== undefined ? input.ctaLabel : prev.ctaLabel,
      imageUrl: input.imageUrl !== undefined ? input.imageUrl : prev.imageUrl,
      linkType: input.linkType !== undefined ? input.linkType : prev.linkType,
      linkTarget: input.linkTarget !== undefined ? input.linkTarget : prev.linkTarget,
      order: input.order !== undefined ? input.order : prev.order,
      isActive: input.isActive !== undefined ? Boolean(input.isActive) : prev.isActive,
      id: prev.id,
      createdAt: prev.createdAt,
      updatedAt: Date.now(),
    },
    prev.order
  );

  if (!merged) {
    throw new Error('بيانات الإعلان المحدّثة غير صالحة');
  }

  const next = [...existing];
  next[idx] = merged;
  next.sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt));
  await persistChannelBanners(next);
  return { banner: merged, previousImageUrl: prev.imageUrl };
}

export async function deleteChannelBanner(id: string): Promise<ChannelBannerRecord | null> {
  const cleanId = String(id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return null;

  const existing = await getChannelBanners(true);
  const target = existing.find((b) => b.id === cleanId);
  if (!target) return null;

  const next = existing.filter((b) => b.id !== cleanId);
  await persistChannelBanners(next);
  return target;
}

const VOICE_MEDIA_CHUNK_CHARS = 700_000;

export async function saveVoiceMediaToCloud(opts: {
  mediaId: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  uploaderId: number;
}): Promise<string | null> {
  if (!firestoreClient || isFirestoreRestBackoffActive()) {
    return null;
  }
  const cleanId = String(opts.mediaId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId || !opts.buffer || opts.buffer.length === 0) {
    return null;
  }
  const mime = String(opts.mimeType || 'audio/mpeg').trim() || 'audio/mpeg';
  const dataUrl = `data:${mime};base64,${opts.buffer.toString('base64')}`;
  const createdAt = Date.now();
  const baseDoc = {
    id: cleanId,
    folder: 'voice_messages',
    fileName: String(opts.fileName || `${cleanId}.mp3`).slice(0, 120),
    fileSize: opts.buffer.length,
    fileType: mime,
    uploaderId: Number(opts.uploaderId || 1),
    createdAt,
  };

  try {
    if (dataUrl.length <= VOICE_MEDIA_CHUNK_CHARS) {
      await firestoreClient.collection('media_files').doc(cleanId).set({
        ...baseDoc,
        dataUrl,
        chunkCount: 0,
      });
      return cleanId;
    }

    const chunks: string[] = [];
    for (let i = 0; i < dataUrl.length; i += VOICE_MEDIA_CHUNK_CHARS) {
      chunks.push(dataUrl.slice(i, i + VOICE_MEDIA_CHUNK_CHARS));
    }
    for (let i = 0; i < chunks.length; i += 4) {
      const batch = chunks.slice(i, i + 4);
      await Promise.all(
        batch.map((chunkData, offset) => {
          const chunkIndex = i + offset;
          const chunkId = `${cleanId}__chunk_${chunkIndex}`;
          return firestoreClient.collection('media_files').doc(chunkId).set({
            id: chunkId,
            parentId: cleanId,
            chunkIndex,
            data: chunkData,
            uploaderId: Number(opts.uploaderId || 1),
            createdAt,
          });
        })
      );
    }
    await firestoreClient.collection('media_files').doc(cleanId).set({
      ...baseDoc,
      dataUrl: '',
      chunkCount: chunks.length,
    });
    return cleanId;
  } catch (err: any) {
    handleFirestoreQuotaOrError(err, 'saveVoiceMediaToCloud', 'media_files');
    console.warn('[Salim DB] Voice cloud media upload notice:', err?.message || err);
    return null;
  }
}
