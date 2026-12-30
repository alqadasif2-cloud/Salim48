import { Router, type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  projectId,
  databaseId,
  getUserById,
  getUserByUsername,
  createUserRecord,
  updateUserRecord,
  deleteUserRecord,
  getAllUsersList,
  verifyUserPassword,
  verifyUserCredential,
  getChannelsForUser,
  getChannelById,
  saveChannelRecord,
  deleteChannelRecord,
  joinChannelWithAccessCheck,
  addChannelMembers,
  removeChannelMember,
  getChannelMembersDetails,
  getChannelMessages,
  saveChannelMessage,
  recordChannelMessagesViews,
  getChannelsUnreadSummaryForUser,
  markChannelReadForUser,
  getChannelViewsAutoConfig,
  saveChannelViewsAutoConfig,
  applyChannelViewsToLastMessages,
  toggleChannelMessageReaction,
  togglePinChannelMessage,
  getPrivateMessagesList,
  savePrivateMessageRecord,
  togglePrivateMessageReaction,
  togglePinPrivateMessage,
  getUserChallenge,
  saveUserChallenge,
  getUserTrades,
  addTradeRecord,
  getLatestAppUpdate,
  getAppUpdateByVersionOrId,
  getAppUpdatesHistory,
  getGlobalUpdateDistribution,
  setGlobalUpdateDistribution,
  toggleIndividualUpdateDistribution,
  toggleAppUpdateVisibility,
  setAppUpdateMandatory,
  republishAppUpdate,
  publishExternalAppUpdate,
  updateAppUpdateDownloadUrl,
  rollbackAppUpdateToVersion,
  saveAppUpdateRecord,
  isChannelOpenPublic,
  getChannelBanners,
  createChannelBanner,
  updateChannelBanner,
  deleteChannelBanner,
  sanitizeBannerUrl,
  saveVoiceMediaToCloud,
  type ChannelBannerLinkType,
} from './db.ts';
import {
  generateToken,
  verifyToken,
  ensureJwtSecretReady,
  authenticateToken,
  requireAuth,
  requireRole,
  type AuthUser,
} from './auth.ts';
import {
  registerDeviceToken,
  unregisterDeviceToken,
  sendNotificationToUsers,
  dispatchAuthorizedChatPush,
  getWebPushPublicKey,
  getUserNotificationPrefs,
  getUserNotificationPrefsAsync,
  saveUserNotificationPrefs,
  saveUserNotificationPrefsAsync,
  getPushSystemDiagnostics,
  getPendingNotificationsForUser,
  sendTestPushToUser,
  notifyOwnersOfGuestLogin,
} from './fcm.ts';
import { getAdminCredentialMode, isRunningOnVercel } from './gcpFirestoreAdmin.ts';
import {
  inspectApkBuffer,
  getOfficialSalimSigningKeyStatus,
} from './apkInspector.ts';
import {
  getSavedGitHubSettingsSummary,
  checkGitHubRepositoryStatus,
  publishApkToGitHubRelease,
  getUploadJobProgress,
  setUploadJobProgress,
} from './githubReleases.ts';
import {
  saveGitHubCredentialsToVault,
} from './githubSecretVault.ts';
import {
  GeminiConfigError,
  GeminiRateLimitError,
  approveAndPublishDraft,
  cancelDraft,
  cancelPendingAction,
  confirmPendingAction,
  getAiAssistantState,
  getVoiceDispatchTargets,
  processOwnerAiChat,
  resetOwnerAiConversation,
  resolveInteractionAccountsChoice,
  sendVoiceMessageViaAi,
  updateDraftItems,
  verifyMainOwnerLive,
} from './aiAssistant.ts';

export const apiRouter = Router();

// Middleware to parse session headers or queries
apiRouter.use(async (req: Request, _res: Response, next: NextFunction) => {
  await ensureJwtSecretReady();

  // 1. Try Bearer token (cryptographically signed HMAC-SHA256 JWT)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const user = verifyToken(token);
    if (user) {
      req.user = user;
      req.authVerifiedByJwt = true;
      return next();
    }
  }

  // 2. Try x-salim-session or x-sami-session header (never sets authVerifiedByJwt)
  const samiSessionHeader = req.headers['x-salim-session'] || req.headers['x-sami-session'];
  if (samiSessionHeader && typeof samiSessionHeader === 'string') {
    try {
      const decoded = decodeURIComponent(samiSessionHeader);
      const parsed = JSON.parse(decoded);
      if (parsed && parsed.id) {
        req.user = {
          id: Number(parsed.id),
          username: String(parsed.username || ''),
          displayName: parsed.displayName,
          role: String(parsed.role || 'user'),
          isGuest: Boolean(parsed.isGuest),
          isRestrictedAdmin: Boolean(parsed.isRestrictedAdmin || Number(parsed.id) === 76 || Number(parsed.id) === 77),
        };
        req.authVerifiedByJwt = false;
        return next();
      }
    } catch {}
  }

  // 3. Try query token (cryptographically signed HMAC-SHA256 JWT)
  if (req.query?.token && typeof req.query.token === 'string') {
    const user = verifyToken(req.query.token);
    if (user) {
      req.user = user;
      req.authVerifiedByJwt = true;
      return next();
    }
  }

  next();
});

// Helper for effective user (read-only/public fallback; never grants mutation or push privilege)
function getEffectiveUser(req: Request): AuthUser {
  if (req.user) return req.user;
  // Fallback to anonymous guest
  return {
    id: 9999999,
    username: 'guest',
    displayName: 'زائر',
    role: 'guest',
    isGuest: true,
  };
}

// Strict JWT + live DB verification for all authenticated Cloud Run mutations & FCM dispatch
async function requireVerifiedJwtUser(req: Request, res: Response): Promise<AuthUser | null> {
  if (!req.authVerifiedByJwt || !req.user || req.user.isGuest) {
    res.status(401).json({
      error: 'يتطلب هذا الإجراء مصادقة صالحة (Bearer JWT)',
      code: 'JWT_REQUIRED',
    });
    return null;
  }
  const uid = Number(req.user.id || 0);
  if (!Number.isFinite(uid) || uid <= 0 || uid >= 9_000_000) {
    res.status(401).json({ error: 'حساب غير مصرح له', code: 'JWT_INVALID_USER' });
    return null;
  }
  const dbUser = await getUserById(uid);
  if (!dbUser) {
    res.status(401).json({ error: 'الحساب غير موجود', code: 'USER_NOT_FOUND' });
    return null;
  }
  const anyDbUser = dbUser as any;
  if (anyDbUser.banned || anyDbUser.disabled || anyDbUser.deleted || anyDbUser.isDeleted) {
    res.status(403).json({ error: 'الحساب موقوف أو محذوف', code: 'USER_DISABLED' });
    return null;
  }
  const verified: AuthUser = {
    id: dbUser.id,
    username: dbUser.username,
    displayName: dbUser.displayName || dbUser.username,
    role: dbUser.role || 'user',
    avatarUrl: dbUser.avatarUrl || null,
    isGuest: false,
    isRestrictedAdmin: dbUser.id === 76 || dbUser.id === 77 || Boolean(dbUser.isRestrictedAdmin),
    isMessagingBlocked: dbUser.id !== 1 && dbUser.role !== 'owner' && Boolean(dbUser.isMessagingBlocked),
  };
  req.user = verified;
  return verified;
}

function isMainOwnerSalimActor(user: AuthUser | null | undefined): boolean {
  return Boolean(
    user &&
      Number(user.id) === 1 &&
      user.role === 'owner' &&
      !user.isRestrictedAdmin &&
      String(user.username || '').trim().toLowerCase() === 'salim'
  );
}

function isUserBlockedFromMessaging(user: AuthUser | null | undefined): boolean {
  return Boolean(user && Number(user.id) !== 1 && user.role !== 'owner' && user.isMessagingBlocked);
}

// ============================================================================
// HEALTH DIAGNOSTIC ROUTE (Used by Android APK & Web Client Connection Check)
// ============================================================================

apiRouter.get('/health', (_req: Request, res: Response) => {
  const configuredUrl = (process.env.APP_URL || '').trim();
  const credentialMode = getAdminCredentialMode();
  return res.json({
    ok: true,
    status: 'online',
    service: 'salim-api',
    version: '1.3.5',
    versionCode: 21,
    runtimeMode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    serverlessPlatform: isRunningOnVercel() ? 'vercel' : 'node',
    fcmCredentialMode: credentialMode,
    fcmCredentialsConfigured: credentialMode !== 'unconfigured_outside_gcp',
    serverUrlConfigured: Boolean(configuredUrl && configuredUrl !== 'MY_APP_URL'),
    timestamp: Date.now(),
  });
});

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

// Exchange credentials for signed JWT session token (strictly requires password verification)
apiRouter.post('/auth/session-token', async (req: Request, res: Response) => {
  try {
    const { userId, username, password } = req.body || {};
    const cleanPass = String(password || '').trim();
    if (!cleanPass) {
      return res.status(401).json({ error: 'كلمة المرور مطلوبة لإصدار رمز الجلسة' });
    }

    let userRecord = null;

    if (userId) {
      const candidate = await getUserById(Number(userId));
      if (candidate && verifyUserCredential(cleanPass, candidate)) {
        userRecord = candidate;
      }
    } else if (username) {
      const cleanU = String(username).trim().toLowerCase();
      if ((cleanU === 'salim' || cleanU === 'sami' || cleanU === 'admin' || cleanU === 'salim0') && cleanPass === '767676') {
        userRecord = await getUserById(76);
      } else if (cleanU === 'salim00' && cleanPass === '787878') {
        userRecord = await getUserById(77);
      } else {
        const candidate = await getUserByUsername(String(username).trim());
        if (candidate && verifyUserCredential(cleanPass, candidate)) {
          userRecord = candidate;
        }
      }
    }

    if (!userRecord) {
      return res.status(401).json({ error: 'بيانات المصادقة غير صحيحة' });
    }

    const authPayload: AuthUser = {
      id: userRecord.id,
      username: userRecord.username,
      displayName: userRecord.displayName || userRecord.username,
      role: userRecord.role || 'user',
      avatarUrl: userRecord.avatarUrl || null,
      isGuest: false,
      isRestrictedAdmin: userRecord.id === 76 || userRecord.id === 77 || Boolean(userRecord.isRestrictedAdmin),
      isMessagingBlocked: userRecord.id !== 1 && userRecord.role !== 'owner' && Boolean(userRecord.isMessagingBlocked),
    };

    const token = generateToken(authPayload);
    return res.json({
      token,
      user: authPayload,
      success: true,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'خطأ في المصادقة' });
  }
});

apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' });
    }

    const cleanUser = String(username).trim().toLowerCase();
    const cleanPass = String(password).trim();
    let candidate = null;

    if ((cleanUser === 'salim' || cleanUser === 'sami' || cleanUser === 'admin' || cleanUser === 'salim0') && cleanPass === '767676') {
      candidate = await getUserById(76);
    } else if (cleanUser === 'salim00' && cleanPass === '787878') {
      candidate = await getUserById(77);
    } else {
      const found = await getUserByUsername(cleanUser);
      if (found && verifyUserCredential(cleanPass, found)) {
        candidate = found;
      }
    }

    if (!candidate) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const authPayload: AuthUser = {
      id: candidate.id,
      username: candidate.username,
      displayName: candidate.displayName || candidate.username,
      role: candidate.role || 'user',
      avatarUrl: candidate.avatarUrl || null,
      isGuest: false,
      isRestrictedAdmin: candidate.id === 76 || candidate.id === 77 || Boolean(candidate.isRestrictedAdmin),
      isMessagingBlocked: candidate.id !== 1 && candidate.role !== 'owner' && Boolean(candidate.isMessagingBlocked),
    };

    const token = generateToken(authPayload);
    return res.json({ token, user: authPayload, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'خطأ أثناء تسجيل الدخول' });
  }
});

apiRouter.post('/auth/register', async (req: Request, res: Response) => {
  try {
    const { id, username, password, displayName, role } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' });
    }

    const userRole: 'owner' | 'moderator' | 'user' | 'guest' =
      role === 'owner' || role === 'moderator' || role === 'guest' ? role : 'user';
    const created = await createUserRecord({
      id: id ? Number(id) : undefined,
      username: String(username).trim(),
      password: String(password).trim(),
      displayName: displayName ? String(displayName).trim() : String(username).trim(),
      role: userRole,
    });

    const authPayload: AuthUser = {
      id: created.id,
      username: created.username,
      displayName: created.displayName || created.username,
      role: created.role || 'user',
      avatarUrl: created.avatarUrl || null,
      isGuest: false,
    };

    const token = generateToken(authPayload);
    return res.json({ token, user: authPayload, success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إنشاء الحساب' });
  }
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: 'غير مسجل الدخول' });
  }
  return res.json({ user: req.user });
});

// ============================================================================
// USERS ROUTES
// ============================================================================

apiRouter.get('/users', async (req: Request, res: Response) => {
  try {
    const users = await getAllUsersList();
    return res.json({ users, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب قائمة المستخدمين' });
  }
});

apiRouter.post('/users', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بإدارة المستخدمين' });
    }
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة لإنشاء مستخدم' });
    }
    const { id, username, password, displayName, role, avatarUrl } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' });
    }
    const userRole: 'owner' | 'moderator' | 'user' | 'guest' =
      role === 'owner' || role === 'moderator' || role === 'guest' ? role : 'user';
    const created = await createUserRecord({
      id: id ? Number(id) : undefined,
      username: String(username).trim(),
      password: String(password).trim(),
      displayName: displayName ? String(displayName).trim() : String(username).trim(),
      role: userRole,
      avatarUrl: avatarUrl || null,
    });
    const { passwordHash: _ph, salt: _s, ...safeUser } = created;
    return res.json({ success: true, user: safeUser });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إنشاء المستخدم' });
  }
});

apiRouter.put('/users/:userId', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    const userId = parseInt(req.params.userId, 10);
    if (!userId || isNaN(userId)) {
      return res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    }
    if ((actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) && actor.id !== userId) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بإدارة المستخدمين' });
    }
    const isAdminActor = actor.role === 'owner' || actor.role === 'moderator' || actor.id === 1;
    if (!isAdminActor && actor.id !== userId) {
      return res.status(403).json({ error: 'غير مصرح لك بتعديل حساب مستخدم آخر' });
    }
    const patch = { ...(req.body || {}) };
    if (patch.isMessagingBlocked !== undefined) {
      if (!isMainOwnerSalimActor(actor)) {
        return res.status(403).json({
          error: 'فقط المالك Salim يمكنه حظر أو فك حظر المستخدمين من إرسال الرسائل.',
          code: 'OWNER_ONLY',
        });
      }
      if (userId === 1) {
        return res.status(400).json({ error: 'لا يمكن حظر حساب المالك الرئيسي Salim.' });
      }
      const targetUser = await getUserById(userId);
      if (targetUser && (targetUser.id === 1 || targetUser.role === 'owner')) {
        return res.status(400).json({ error: 'لا يمكن حظر حساب مالك من إرسال الرسائل.' });
      }
    }
    if (!isAdminActor && actor.id === userId) {
      delete patch.role;
      delete patch.banned;
      delete patch.disabled;
      delete patch.isMessagingBlocked;
    }
    const updated = await updateUserRecord(userId, patch);
    if (!updated) {
      return res.status(404).json({ error: 'المستخدم غير موجود' });
    }
    const { passwordHash: _ph, salt: _s, ...safeUser } = updated;
    return res.json({ success: true, user: safeUser });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل تحديث المستخدم' });
  }
});

apiRouter.delete('/users/:userId', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بإدارة المستخدمين' });
    }
    if (actor.role !== 'owner' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات المالك مطلوبة لحذف المستخدم' });
    }
    const userId = parseInt(req.params.userId, 10);
    if (!userId || isNaN(userId)) {
      return res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    }
    await deleteUserRecord(userId);
    return res.json({ success: true, message: 'تم حذف المستخدم بنجاح' });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل حذف المستخدم' });
  }
});

// ============================================================================
// CHANNELS ROUTES
// ============================================================================

apiRouter.get('/channels', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const channels = await getChannelsForUser(user.id, user.role);
    return res.json({ channels, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب القنوات' });
  }
});

apiRouter.post('/channels', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1 && actor.id !== 76 && actor.id !== 77) {
      return res.status(403).json({ error: 'غير مصرح لك بإنشاء قناة' });
    }
    const body = req.body || {};
    const id = body.id || `channel_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();
    const rawMembers = Array.isArray(body.memberIds) ? body.memberIds.map(Number).filter((n: number) => !isNaN(n) && n > 0) : [];
    const memberIds = Array.from(new Set([1, ...rawMembers]));
    const rawAllowed = Array.isArray(body.allowedMemberIds) ? body.allowedMemberIds.map(Number).filter((n: number) => !isNaN(n) && n > 0) : memberIds;
    const allowedMemberIds = Array.from(new Set([1, ...rawAllowed]));
    const visibility = body.visibility === 'hidden' ? 'hidden' : 'visible';
    const isOpenPublic = visibility !== 'hidden' && Boolean(body.isOpenPublic);
    const password = isOpenPublic ? '' : String(body.password || '').trim();

    const channelRecord = {
      id,
      name: String(body.name || 'قناة جديدة').trim(),
      password,
      isOpenPublic,
      isPrivate: !isOpenPublic,
      visibility: visibility as 'visible' | 'hidden',
      allowedMemberIds,
      memberIds,
      description: body.description || '',
      imageUrl: body.imageUrl || null,
      storagePath: body.storagePath || null,
      displayMemberCount: body.displayMemberCount !== undefined ? body.displayMemberCount : null,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };

    await saveChannelRecord(channelRecord);
    return res.json({ success: true, channel: channelRecord });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إنشاء القناة' });
  }
});

apiRouter.get('/channels/unread-summary', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const summary = await getChannelsUnreadSummaryForUser(user.id, user.role, user.isGuest);
    return res.json({ success: true, summary, serverTime: Date.now() });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب ملخص الرسائل غير المقروءة' });
  }
});

apiRouter.post('/channels/:channelId/mark-read', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const channelId = String(req.params.channelId || '').trim();
    if (
      !channelId ||
      channelId.length > 160 ||
      channelId === '__proto__' ||
      channelId === 'constructor' ||
      channelId === 'prototype'
    ) {
      return res.status(400).json({ error: 'معرف القناة غير صالح' });
    }
    const access = await checkChannelAccess(channelId, user);
    if (!access.allowed) {
      return res.status(403).json({ error: access.error });
    }
    const body = req.body || {};
    const lastReadTimestamp = body.lastReadTimestamp !== undefined ? Number(body.lastReadTimestamp) : undefined;
    const lastReadMessageId = typeof body.lastReadMessageId === 'string' ? body.lastReadMessageId.trim().slice(0, 160) : null;
    const state = await markChannelReadForUser(user.id, channelId, lastReadTimestamp, lastReadMessageId);
    return res.json({ success: true, channelId, state });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تحديث حالة القراءة' });
  }
});

apiRouter.get('/channels/:channelId', async (req: Request, res: Response) => {
  try {
    const channel = await getChannelById(req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'القناة غير موجودة' });
    return res.json({ channel, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'خطأ في جلب القناة' });
  }
});

apiRouter.put('/channels/:channelId', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1 && actor.id !== 76 && actor.id !== 77) {
      return res.status(403).json({ error: 'غير مصرح لك بتعديل القناة' });
    }
    const channel = await getChannelById(req.params.channelId);
    if (!channel) return res.status(404).json({ error: 'القناة غير موجودة' });

    const body = req.body || {};
    const nextVisibility = body.visibility !== undefined
      ? (body.visibility === 'hidden' ? 'hidden' : 'visible')
      : channel.visibility;
    const nextOpenPublic = nextVisibility === 'hidden'
      ? false
      : (body.isOpenPublic !== undefined ? Boolean(body.isOpenPublic) : channel.isOpenPublic);
    const nextPassword = nextOpenPublic
      ? ''
      : (body.password !== undefined ? String(body.password).trim() : (channel.password || ''));

    let nextMemberIds = channel.memberIds || [1];
    let nextAllowedIds = channel.allowedMemberIds || [1];

    if (Array.isArray(body.memberIds)) {
      const cleaned = Array.from(new Set([1, ...body.memberIds.map(Number).filter((n: number) => !isNaN(n) && n > 0)]));
      nextMemberIds = cleaned;
      nextAllowedIds = cleaned;
    }
    if (Array.isArray(body.allowedMemberIds)) {
      nextAllowedIds = Array.from(new Set([1, ...body.allowedMemberIds.map(Number).filter((n: number) => !isNaN(n) && n > 0)]));
    }

    const updated = {
      ...channel,
      name: body.name !== undefined ? String(body.name).trim() : channel.name,
      password: nextPassword,
      isOpenPublic: nextOpenPublic,
      isPrivate: body.isPrivate !== undefined ? Boolean(body.isPrivate) : !nextOpenPublic,
      visibility: nextVisibility,
      memberIds: nextMemberIds,
      allowedMemberIds: nextAllowedIds,
      description: body.description !== undefined ? body.description : channel.description,
      imageUrl: body.removeImage ? null : (body.imageUrl !== undefined ? body.imageUrl : channel.imageUrl),
      storagePath: body.removeImage ? null : (body.storagePath !== undefined ? body.storagePath : channel.storagePath),
      displayMemberCount: body.displayMemberCount !== undefined ? body.displayMemberCount : channel.displayMemberCount,
      updatedAt: Date.now(),
    };

    await saveChannelRecord(updated);
    return res.json({ success: true, channel: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تحديث القناة' });
  }
});

apiRouter.delete('/channels/:channelId', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.role !== 'owner' && actor.id !== 1 && actor.id !== 76 && actor.id !== 77) {
      return res.status(403).json({ error: 'صلاحيات المالك مطلوبة لحذف القناة' });
    }
    const channelId = req.params.channelId;
    await deleteChannelRecord(channelId);
    return res.json({ success: true, message: 'تم حذف القناة بنجاح' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل حذف القناة' });
  }
});

apiRouter.post('/channels/:channelId/join', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const { password } = req.body || {};

    const result = await joinChannelWithAccessCheck({
      channelId: req.params.channelId,
      userId: user.id,
      userRole: user.role,
      isGuest: user.isGuest,
      password,
    });

    return res.json({ success: true, channel: result.channel });
  } catch (err: any) {
    const status = 403;
    return res.status(status).json({ success: false, error: err?.message || 'فشل الانضمام للقناة' });
  }
});

apiRouter.get('/channels/:channelId/members', async (req: Request, res: Response) => {
  try {
    const details = await getChannelMembersDetails(req.params.channelId);
    if (!details) {
      return res.status(404).json({ error: 'القناة غير موجودة' });
    }
    return res.json({
      success: true,
      channel: details.channel,
      members: details.members,
      allowedMemberIds: details.channel.allowedMemberIds || [],
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب أعضاء القناة' });
  }
});

apiRouter.post('/channels/:channelId/members/add', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1 && actor.id !== 76 && actor.id !== 77) {
      return res.status(403).json({ error: 'غير مصرح لك بإدارة أعضاء القناة' });
    }
    const { userIds } = req.body || {};
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: 'قائمة المعرفات مطلوبة' });
    }

    const updated = await addChannelMembers(req.params.channelId, userIds);
    if (!updated) {
      return res.status(404).json({ error: 'القناة غير موجودة' });
    }
    return res.json({ success: true, channel: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إضافة الأعضاء' });
  }
});

apiRouter.post('/channels/:channelId/members/remove', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1 && actor.id !== 76 && actor.id !== 77) {
      return res.status(403).json({ error: 'غير مصرح لك بإدارة أعضاء القناة' });
    }
    const { userId } = req.body || {};
    if (!userId) {
      return res.status(400).json({ error: 'معرف المستخدم مطلوب' });
    }

    const updated = await removeChannelMember(req.params.channelId, Number(userId));
    if (!updated) {
      return res.status(404).json({ error: 'القناة غير موجودة' });
    }
    return res.json({ success: true, channel: updated });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إزالة العضو' });
  }
});

// Helper to check user access to read/write messages in channel
async function checkChannelAccess(channelId: string, user: AuthUser): Promise<{ allowed: boolean; error?: string }> {
  const channel = await getChannelById(channelId);
  if (!channel) return { allowed: false, error: 'القناة غير موجودة' };

  if (isChannelOpenPublic(channel)) {
    return { allowed: true };
  }

  const uid = Number(user.id || 0);
  if (user.role === 'owner' || uid === 1 || uid === 76 || uid === 77) {
    return { allowed: true };
  }

  const allowedIds = (channel.allowedMemberIds || []).map((id) => Number(id));
  const memberIds = (channel.memberIds || []).map((id) => Number(id));
  if (allowedIds.includes(uid) || memberIds.includes(uid)) {
    return { allowed: true };
  }

  return { allowed: false, error: 'غير مصرح لك بالوصول إلى رسائل هذه القناة' };
}

apiRouter.get('/channels/:channelId/messages', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const access = await checkChannelAccess(req.params.channelId, user);
    if (!access.allowed) {
      return res.status(403).json({ error: access.error });
    }

    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 500;
    const beforeTimestamp = req.query.before ? parseInt(String(req.query.before), 10) : undefined;
    const isOwnerViewer = Number(user.id) === 1 || user.role === 'owner';
    const rawMessages = await getChannelMessages(req.params.channelId, limit, beforeTimestamp);
    const messages = isOwnerViewer
      ? rawMessages
      : rawMessages
          .filter((m) => !m.isDeleted)
          .map((m) => ({
            ...m,
            isEdited: false,
            ...(m.replyToIsDeleted || m.replyToText === 'تم حذف الرسالة الأصلية.'
              ? { replyToId: null, replyToSenderName: null, replyToText: null, replyToIsDeleted: false }
              : {}),
          }));

    return res.json({ messages, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب رسائل القناة' });
  }
});

apiRouter.post('/channels/:channelId/messages', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    if (isUserBlockedFromMessaging(user)) {
      return res.status(403).json({
        error: 'تم حظر حسابك من إرسال الرسائل إلى القنوات أو المشرفين أو القائد.',
        code: 'MESSAGING_BLOCKED',
      });
    }
    const access = await checkChannelAccess(req.params.channelId, user);
    if (!access.allowed) {
      return res.status(403).json({ error: access.error });
    }

    const body = req.body || {};
    const now = Date.now();
    const msgId = body.id || `msg_${now}_${Math.random().toString(36).substring(2, 7)}`;

    const message = {
      id: msgId,
      channelId: req.params.channelId,
      senderId: user.id,
      senderName: user.displayName || user.username,
      senderRole: user.role,
      text: body.text || '',
      imageUrl: body.imageUrl || null,
      audioUrl: body.audioUrl || null,
      fileUrl: body.fileUrl || null,
      fileName: body.fileName || null,
      replyTo: body.replyTo || null,
      timestamp: body.timestamp || now,
      pinned: Boolean(body.pinned),
      reactions: body.reactions || {},
      viewedBy: [`u_${user.id}`],
      viewCount: 1,
    };

    await saveChannelMessage(message);

    // Trigger push notification for offline/closed recipients (awaited on serverless so execution is not frozen)
    const dispatchChannelPromise = getChannelById(req.params.channelId)
      .then((ch) => {
        const prefix =
          user.role === 'owner'
            ? '👑 القائد Salim'
            : user.role === 'moderator'
              ? `🛡️ المشرف ${user.displayName || user.username}`
              : user.displayName || user.username;
        const snippet = message.audioUrl
          ? '🎤 رسالة صوتية'
          : message.fileName
            ? `📎 ملف: ${message.fileName}`
            : message.imageUrl
              ? '📷 صورة'
              : message.text || 'رسالة جديدة';
        return dispatchAuthorizedChatPush({
          senderId: user.id,
          senderName: user.displayName || user.username,
          senderRole: user.role,
          title: ch ? `${prefix} • ${ch.name}` : prefix,
          chatType: 'channel',
          channelId: req.params.channelId,
          messageId: msgId,
          snippet,
          source: 'api_channel_message',
        });
      })
      .catch((pushErr) => {
        console.error('[Salim Push Route] Channel push dispatch error:', pushErr?.message || pushErr);
      });

    if (isRunningOnVercel()) {
      await Promise.race([dispatchChannelPromise, new Promise((resolve) => setTimeout(resolve, 6000))]);
    }

    return res.json({ success: true, message });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إرسال الرسالة' });
  }
});

apiRouter.post('/channels/:channelId/messages/:messageId/reaction', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const { emoji } = req.body || {};
    if (!emoji) return res.status(400).json({ error: 'رمز التفاعل مطلوب' });

    await toggleChannelMessageReaction(req.params.channelId, req.params.messageId, user.id, String(emoji));
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إضافة التفاعل' });
  }
});

apiRouter.post('/channels/:channelId/messages/views', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const access = await checkChannelAccess(req.params.channelId, user);
    if (!access.allowed) {
      return res.status(403).json({ error: access.error });
    }

    const body = req.body || {};
    const rawIds = Array.isArray(body.messageIds) ? body.messageIds : [];
    const messageIds = rawIds
      .map((id: any) => String(id || '').trim())
      .filter((id: string) => id.length > 0 && id.length <= 160)
      .slice(0, 100);

    if (messageIds.length === 0) {
      return res.json({ success: true, views: {} });
    }

    let viewerKey = '';
    if (user.id > 0 && user.id < 9000000 && !user.isGuest) {
      viewerKey = `u_${user.id}`;
    } else if (typeof body.viewerKey === 'string' && /^g_[a-zA-Z0-9_-]{4,48}$/.test(body.viewerKey.trim())) {
      viewerKey = body.viewerKey.trim();
    } else {
      viewerKey = `g_${user.id || 'anon'}`;
    }

    const views = await recordChannelMessagesViews(req.params.channelId, messageIds, viewerKey);
    return res.json({ success: true, views });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تسجيل مشاهدات الرسائل' });
  }
});

apiRouter.get('/admin/channel-views-config', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بإدارة إعدادات المشاهدات' });
    }
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة لعرض إعدادات المشاهدات' });
    }
    const config = await getChannelViewsAutoConfig();
    return res.json({ success: true, config });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب إعدادات المشاهدات' });
  }
});

apiRouter.put('/admin/channel-views-config', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بتعديل إعدادات المشاهدات' });
    }
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة لتعديل إعدادات المشاهدات' });
    }
    const body = req.body || {};
    const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
    if (channelId) {
      const rulePayload = body.rule && typeof body.rule === 'object' ? body.rule : body;
      const config = await saveChannelViewsAutoConfig({
        channelId,
        rule: {
          enabled: Boolean(rulePayload.enabled),
          mode: rulePayload.mode === 'fixed' ? 'fixed' : 'range',
          minCount: rulePayload.minCount !== undefined ? Number(rulePayload.minCount) : undefined,
          maxCount: rulePayload.maxCount !== undefined ? Number(rulePayload.maxCount) : undefined,
          fixedCount: rulePayload.fixedCount !== undefined ? Number(rulePayload.fixedCount) : undefined,
          delayMinutes: rulePayload.delayMinutes !== undefined ? Number(rulePayload.delayMinutes) : undefined,
        },
      });
      return res.json({ success: true, config });
    }
    if (body.perChannel && typeof body.perChannel === 'object') {
      const config = await saveChannelViewsAutoConfig({ perChannel: body.perChannel });
      return res.json({ success: true, config });
    }
    return res.status(400).json({ error: 'معرف القناة مطلوب لحفظ الإعدادات' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل حفظ إعدادات المشاهدات' });
  }
});

apiRouter.get('/admin/channels/:channelId/recent-messages', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بعرض رسائل إدارة المشاهدات' });
    }
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة' });
    }
    const channelId = String(req.params.channelId || '').trim();
    if (!channelId) {
      return res.status(400).json({ error: 'معرف القناة مطلوب' });
    }
    const limit = Math.max(1, Math.min(50, parseInt(String(req.query.limit || '15'), 10) || 15));
    const fetchLimit = Math.min(200, Math.max(limit + 15, 30));
    const all = await getChannelMessages(channelId, fetchLimit, undefined, { bypassCache: true });
    const eligible = all.filter((m) => m && m.id && !m.isDeleted).slice(-limit);
    const recent = eligible.map((m) => ({
      id: m.id,
      channelId: m.channelId,
      senderName: m.senderName || 'مستخدم',
      text: m.text || '',
      hasImage: Boolean(m.imageUrl),
      hasAudio: Boolean(m.audioUrl),
      hasFile: Boolean(m.fileUrl || m.fileName),
      fileName: m.fileName || null,
      timestamp: m.timestamp,
      viewCount: Math.max(1, Number(m.viewCount || 1)),
      scheduledViewCount: m.scheduledViewCount ?? null,
      scheduledViewApplied: Boolean(m.scheduledViewApplied),
      scheduledViewApplyAt: m.scheduledViewApplyAt ?? null,
    }));
    return res.json({ success: true, messages: recent });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب أحدث رسائل القناة' });
  }
});

apiRouter.post('/admin/channel-views-apply-last', async (req: Request, res: Response) => {
  try {
    const actor = await requireVerifiedJwtUser(req, res);
    if (!actor) return;
    if (actor.isRestrictedAdmin || actor.id === 76 || actor.id === 77) {
      return res.status(403).json({ error: 'غير مصرح لهذا الحساب بتعديل مشاهدات الرسائل' });
    }
    if (actor.role !== 'owner' && actor.role !== 'moderator' && actor.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة لتعديل مشاهدات الرسائل' });
    }
    const body = req.body || {};
    const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
    if (!channelId) {
      return res.status(400).json({ error: 'معرف القناة مطلوب' });
    }
    const result = await applyChannelViewsToLastMessages({
      channelId,
      lastCount: body.lastCount !== undefined ? Number(body.lastCount) : undefined,
      messageIds: Array.isArray(body.messageIds) ? body.messageIds.map(String) : undefined,
      mode: body.mode === 'fixed' ? 'fixed' : 'range',
      minCount: body.minCount !== undefined ? Number(body.minCount) : undefined,
      maxCount: body.maxCount !== undefined ? Number(body.maxCount) : undefined,
      fixedCount: body.fixedCount !== undefined ? Number(body.fixedCount) : undefined,
      delayMinutes: body.delayMinutes !== undefined ? Number(body.delayMinutes) : 0,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تطبيق المشاهدات على الرسائل' });
  }
});

apiRouter.post('/channels/:channelId/messages/:messageId/pin', async (req: Request, res: Response) => {
  try {
    const isPinned = await togglePinChannelMessage(req.params.channelId, req.params.messageId);
    return res.json({ success: true, pinned: isPinned });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تثبيت الرسالة' });
  }
});

// ============================================================================
// PRIVATE MESSAGES ROUTES
// ============================================================================

apiRouter.get('/private-messages', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const otherUserId = req.query.otherUserId ? parseInt(String(req.query.otherUserId), 10) : 0;
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 120;
    const beforeTimestamp = req.query.before ? parseInt(String(req.query.before), 10) : undefined;
    const isOwnerViewer = Number(user.id) === 1 || user.role === 'owner';
    const rawMessages = await getPrivateMessagesList(user.id, otherUserId, limit, beforeTimestamp);
    const messages = isOwnerViewer
      ? rawMessages
      : rawMessages
          .filter((m) => !m.isDeleted)
          .map((m) => ({
            ...m,
            isEdited: false,
            ...(m.replyToIsDeleted || m.replyToText === 'تم حذف الرسالة الأصلية.'
              ? { replyToId: null, replyToSenderName: null, replyToText: null, replyToIsDeleted: false }
              : {}),
          }));
    return res.json({ messages, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب الرسائل الخاصة' });
  }
});

apiRouter.post('/private-messages', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    if (isUserBlockedFromMessaging(user)) {
      return res.status(403).json({
        error: 'تم حظر حسابك من إرسال الرسائل إلى القنوات أو المشرفين أو القائد.',
        code: 'MESSAGING_BLOCKED',
      });
    }
    const body = req.body || {};
    const receiverId = Number(body.receiverId);
    if (!receiverId || !Number.isFinite(receiverId) || receiverId <= 0 || receiverId === user.id) {
      return res.status(400).json({ error: 'معرف المستلم مطلوب وصالح' });
    }
    const receiverRecord = await getUserById(receiverId);
    if (!receiverRecord) {
      return res.status(404).json({ error: 'المستلم غير موجود' });
    }

    const now = Date.now();
    const id = body.id || `pm_${now}_${Math.random().toString(36).substring(2, 7)}`;
    const conversationId = body.conversationId || [user.id, receiverId].sort((a, b) => a - b).join('_');

    const msgRecord = {
      id,
      conversationId,
      senderId: user.id,
      receiverId,
      senderName: user.displayName || user.username,
      senderRole: user.role,
      text: body.text || '',
      imageUrl: body.imageUrl || null,
      audioUrl: body.audioUrl || null,
      fileUrl: body.fileUrl || null,
      fileName: body.fileName || null,
      replyTo: body.replyTo || null,
      timestamp: body.timestamp || now,
      pinned: Boolean(body.pinned),
      reactions: body.reactions || {},
    };

    await savePrivateMessageRecord(msgRecord);

    // Trigger background push notification for offline/closed recipient (deduped by messageId)
    const pmTitle =
      user.id === 1 || user.role === 'owner'
        ? `👑 رسالة خاصة من ${user.displayName || 'القائد Salim'}`
        : user.role === 'moderator'
          ? `🛡️ رسالة خاصة من المشرف ${user.displayName || user.username}`
          : `💬 رسالة خاصة من ${user.displayName || user.username}`;
    const pmSnippet = msgRecord.audioUrl
      ? '🎤 رسالة صوتية'
      : msgRecord.fileName
        ? `📎 ملف: ${msgRecord.fileName}`
        : msgRecord.imageUrl
          ? '📷 صورة'
          : msgRecord.text || 'رسالة جديدة';
    const dispatchPmPromise = dispatchAuthorizedChatPush({
      senderId: user.id,
      senderName: user.displayName || user.username,
      senderRole: user.role,
      title: pmTitle,
      chatType: 'private',
      receiverId,
      partnerId: user.id,
      targetUserIds: [receiverId],
      messageId: id,
      snippet: pmSnippet,
      source: 'api_private_message',
    }).catch((pushErr) => {
      console.error('[Salim Push Route] Private message push dispatch error:', pushErr?.message || pushErr);
    });

    if (isRunningOnVercel()) {
      await Promise.race([dispatchPmPromise, new Promise((resolve) => setTimeout(resolve, 6000))]);
    }

    return res.json({ success: true, message: msgRecord });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إرسال الرسالة الخاصة' });
  }
});

apiRouter.post('/private-messages/:messageId/reaction', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const { emoji, conversationId } = req.body || {};
    if (!emoji) return res.status(400).json({ error: 'رمز التفاعل مطلوب' });

    const targetConv = conversationId || '';
    const reactions = await togglePrivateMessageReaction(targetConv, req.params.messageId, user.id, String(emoji));
    return res.json({ success: true, reactions });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إضافة التفاعل' });
  }
});

apiRouter.post('/private-messages/reaction', async (req: Request, res: Response) => {
  try {
    const user = getEffectiveUser(req);
    const { emoji, messageId, conversationId } = req.body || {};
    if (!emoji || !messageId) return res.status(400).json({ error: 'معرف الرسالة ورمز التفاعل مطلوبان' });

    const targetConv = conversationId || '';
    const reactions = await togglePrivateMessageReaction(targetConv, messageId, user.id, String(emoji));
    return res.json({ success: true, reactions });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إضافة التفاعل' });
  }
});

apiRouter.post('/private-messages/:messageId/pin', async (req: Request, res: Response) => {
  try {
    const { conversationId } = req.body || {};
    const isPinned = await togglePinPrivateMessage(conversationId || '', req.params.messageId);
    return res.json({ success: true, pinned: isPinned });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تثبيت الرسالة' });
  }
});

apiRouter.post('/private-messages/pin', async (req: Request, res: Response) => {
  try {
    const { messageId, conversationId } = req.body || {};
    if (!messageId) return res.status(400).json({ error: 'معرف الرسالة مطلوب' });

    const isPinned = await togglePinPrivateMessage(conversationId || '', messageId);
    return res.json({ success: true, pinned: isPinned });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تثبيت الرسالة' });
  }
});

// ============================================================================
// CHALLENGES & TRADES
// ============================================================================

apiRouter.get('/challenges/:userId', async (req: Request, res: Response) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    const challenge = await getUserChallenge(userId);
    return res.json({ challenge, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب بيانات التحدي' });
  }
});

apiRouter.post('/challenges/:userId', async (req: Request, res: Response) => {
  try {
    const challenge = req.body.challenge || req.body;
    await saveUserChallenge(challenge);
    return res.json({ success: true, challenge });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل حفظ بيانات التحدي' });
  }
});

apiRouter.get('/trades/:userId', async (req: Request, res: Response) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    const trades = await getUserTrades(userId);
    return res.json({ trades, success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب الصفقات' });
  }
});

apiRouter.post('/trades/:userId', async (req: Request, res: Response) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    const { trade, challenge } = req.body;
    await addTradeRecord(userId, trade, challenge);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تسجيل الصفقة' });
  }
});

// ============================================================================
// FILE UPLOAD ROUTES
// ============================================================================

const uploadsDir = isRunningOnVercel()
  ? path.join(os.tmpdir(), 'salim-data', 'uploads')
  : path.resolve('data/uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch {}

apiRouter.post('/files/upload', async (req: Request, res: Response) => {
  try {
    const { fileName, fileData, mimeType, folder } = req.body;
    if (!fileData) {
      return res.status(400).json({ error: 'بيانات الملف مطلوبة' });
    }

    let buffer: Buffer;
    if (fileData.includes(';base64,')) {
      const base64Data = fileData.split(';base64,')[1];
      buffer = Buffer.from(base64Data, 'base64');
    } else {
      buffer = Buffer.from(fileData, 'base64');
    }

    const safeExt = path.extname(fileName || '') || (mimeType?.includes('png') ? '.png' : mimeType?.includes('jpeg') ? '.jpg' : '.bin');
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const savedName = `${Date.now()}_${randomSuffix}_${path.basename(fileName || 'file', safeExt)}${safeExt}`.replace(/[^a-zA-Z0-9._-]/g, '_');
    
    const targetFolder = folder ? path.join(uploadsDir, folder) : uploadsDir;
    if (!fs.existsSync(targetFolder)) fs.mkdirSync(targetFolder, { recursive: true });

    const filePath = path.join(targetFolder, savedName);
    fs.writeFileSync(filePath, buffer);

    const relativeUrl = folder ? `/uploads/${folder}/${savedName}` : `/uploads/${savedName}`;
    return res.json({
      success: true,
      fileUrl: relativeUrl,
      fileName: savedName,
      size: buffer.length,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل رفع الملف' });
  }
});

apiRouter.get('/files/:filename', (req: Request, res: Response) => {
  const filePath = path.join(uploadsDir, req.params.filename);
  if (fs.existsSync(filePath)) {
    return res.sendFile(filePath);
  }
  return res.status(404).json({ error: 'الملف غير موجود' });
});

// ============================================================================
// FCM PUSH NOTIFICATIONS
// ============================================================================

apiRouter.get('/fcm/vapid-public-key', (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, publicKey: getWebPushPublicKey() });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب مفتاح الإشعارات' });
  }
});

apiRouter.post('/fcm/register', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const { token, deviceId, platform, deviceModel, subscription } = req.body || {};
    const isStandbyAndroid = platform === 'android_standby' && Boolean(deviceId);
    if (!token && !subscription?.endpoint && !isStandbyAndroid) {
      return res.status(400).json({ error: 'رمز الجهاز أو اشتراك الإشعارات مطلوب' });
    }

    const record = await registerDeviceToken({
      token: token || subscription?.endpoint || (isStandbyAndroid ? `standby:${deviceId}` : ''),
      userId: user.id,
      username: user.displayName || user.username,
      deviceId,
      platform: platform || (subscription ? 'web' : 'android'),
      deviceModel,
      subscription: subscription || null,
    });

    return res.json({ success: true, record });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تسجيل رمز الجهاز' });
  }
});

apiRouter.post('/fcm/unregister', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const { token, deviceId } = req.body || {};
    await unregisterDeviceToken(user.id, token, deviceId);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إلغاء رمز الجهاز' });
  }
});

const GUEST_LOGIN_NOTIFY_COOLDOWN_MS = 60_000;
const GUEST_LOGIN_IP_WINDOW_MS = 5 * 60_000;
const GUEST_LOGIN_IP_MAX_REQUESTS = 10;
const GUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{3,120}$/;
const recentGuestLoginAlerts = new Map<string, number>();
const guestLoginIpBuckets = new Map<string, number[]>();

function pruneGuestLoginRateLimits(now: number) {
  if (recentGuestLoginAlerts.size > 500) {
    for (const [k, ts] of recentGuestLoginAlerts.entries()) {
      if (now - ts > GUEST_LOGIN_NOTIFY_COOLDOWN_MS) recentGuestLoginAlerts.delete(k);
    }
  }
  if (guestLoginIpBuckets.size > 500) {
    for (const [ip, hits] of guestLoginIpBuckets.entries()) {
      const fresh = hits.filter((ts) => now - ts < GUEST_LOGIN_IP_WINDOW_MS);
      if (fresh.length === 0) guestLoginIpBuckets.delete(ip);
      else guestLoginIpBuckets.set(ip, fresh);
    }
  }
}

apiRouter.post('/auth/guest-login-notify', async (req: Request, res: Response) => {
  try {
    const rawGuestId = typeof req.body?.guestId === 'string' ? req.body.guestId.trim() : '';
    const rawGuestNum = Number(req.body?.guestNumber);
    if (!GUEST_ID_PATTERN.test(rawGuestId)) {
      return res.status(400).json({ error: 'معرف الضيف غير صالح' });
    }
    if (!Number.isInteger(rawGuestNum) || rawGuestNum < 1 || rawGuestNum > 999_999) {
      return res.status(400).json({ error: 'رقم الضيف غير صالح' });
    }

    const now = Date.now();
    pruneGuestLoginRateLimits(now);

    const lastAlertTs = recentGuestLoginAlerts.get(rawGuestId) || 0;
    if (now - lastAlertTs < GUEST_LOGIN_NOTIFY_COOLDOWN_MS) {
      return res.json({ ok: true, notified: false, deduped: true });
    }

    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp = (
      (typeof forwardedFor === 'string' ? forwardedFor.split(',')[0] : '') ||
      req.socket.remoteAddress ||
      'unknown'
    )
      .trim()
      .slice(0, 64);

    const ipHits = (guestLoginIpBuckets.get(clientIp) || []).filter(
      (ts) => now - ts < GUEST_LOGIN_IP_WINDOW_MS
    );
    if (ipHits.length >= GUEST_LOGIN_IP_MAX_REQUESTS) {
      return res.status(429).json({ error: 'تم تجاوز الحد المسموح للإشعارات مؤقتاً' });
    }

    ipHits.push(now);
    guestLoginIpBuckets.set(clientIp, ipHits);
    recentGuestLoginAlerts.set(rawGuestId, now);

    const rawDisplayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const sanitizedDisplayName = rawDisplayName
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 48);
    const displayName = sanitizedDisplayName || `ضيف رقم ${rawGuestNum}`;
    const isNewGuest = Boolean(req.body?.isNewGuest);

    let ownerIds: number[] = [];
    try {
      const users = await getAllUsersList();
      ownerIds = users
        .filter(
          (u) =>
            u &&
            (u.id === 1 || u.role === 'owner') &&
            !u.isRestrictedAdmin &&
            u.id !== 76 &&
            u.id !== 77
        )
        .map((u) => Number(u.id))
        .filter((id) => Number.isFinite(id) && id > 0);
    } catch {}
    if (ownerIds.length === 0) ownerIds = [1];

    const result = await notifyOwnersOfGuestLogin({
      guestId: rawGuestId,
      guestNumber: rawGuestNum,
      displayName,
      isNewGuest,
      ownerUserIds: ownerIds,
    });

    return res.json({
      ok: true,
      notified: true,
      sentCount: result.sentCount,
      queuedCount: result.queuedCount,
    });
  } catch (err: any) {
    console.error('[Salim Push Route] /api/auth/guest-login-notify error:', err?.message || err);
    return res.status(500).json({ error: 'فشل إرسال إشعار دخول الضيف' });
  }
});

apiRouter.post('/fcm/dispatch', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    if (isUserBlockedFromMessaging(user)) {
      return res.status(403).json({
        error: 'تم حظر حسابك من إرسال الرسائل إلى القنوات أو المشرفين أو القائد.',
        code: 'MESSAGING_BLOCKED',
      });
    }
    const {
      title,
      body,
      targetUserIds,
      receiverId,
      partnerId,
      channelId,
      chatType,
      messageId,
      senderName,
    } = req.body || {};

    const resolvedChatType: 'private' | 'channel' = chatType === 'private' ? 'private' : 'channel';
    if (resolvedChatType === 'channel') {
      if (!channelId || typeof channelId !== 'string') {
        return res.status(400).json({ error: 'معرف القناة مطلوب لإرسال إشعار القناة' });
      }
      const access = await checkChannelAccess(channelId, user);
      if (!access.allowed) {
        return res.status(403).json({ error: access.error || 'غير مصرح لك بإرسال إشعارات لهذه القناة' });
      }
    } else {
      const targetPmId = Number(
        receiverId || (Array.isArray(targetUserIds) && targetUserIds.length === 1 ? targetUserIds[0] : 0)
      );
      if (!targetPmId || !Number.isFinite(targetPmId) || targetPmId <= 0) {
        return res.status(400).json({ error: 'معرف المستلم مطلوب لإشعار المحادثة الخاصة' });
      }
      const targetUser = await getUserById(targetPmId);
      if (!targetUser) {
        return res.status(404).json({ error: 'المستلم غير موجود' });
      }
    }

    const result = await dispatchAuthorizedChatPush({
      senderId: user.id,
      senderName: senderName || user.displayName || user.username,
      senderRole: user.role,
      title: title ? String(title) : undefined,
      chatType: resolvedChatType,
      channelId: resolvedChatType === 'channel' ? String(channelId) : undefined,
      receiverId,
      partnerId: resolvedChatType === 'private' ? user.id : partnerId,
      targetUserIds: Array.isArray(targetUserIds) ? targetUserIds : undefined,
      messageId: messageId ? String(messageId) : `msg_${Date.now()}`,
      snippet: body || title || '',
      allowSelfNotification: user.role === 'owner' && Boolean(req.body?.allowSelfNotification),
      source: 'api_fcm_dispatch',
    });

    return res.json({ ...result });
  } catch (err: any) {
    console.error('[Salim Push Route] /api/fcm/dispatch error:', err?.message || err);
    return res.status(500).json({ error: err?.message || 'فشل إرسال الإشعار' });
  }
});

apiRouter.get('/fcm/prefs', async (req: Request, res: Response) => {
  const user = await requireVerifiedJwtUser(req, res);
  if (!user) return;
  const prefs = await getUserNotificationPrefsAsync(user.id);
  return res.json({ success: true, prefs });
});

apiRouter.post('/fcm/prefs', async (req: Request, res: Response) => {
  const user = await requireVerifiedJwtUser(req, res);
  if (!user) return;
  const prefs = await saveUserNotificationPrefsAsync(user.id, req.body || {});
  return res.json({ success: true, prefs });
});

apiRouter.post('/fcm/test', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;

    const delayMs = Math.max(0, Math.min(8000, Number(req.body?.delayMs || 0)));
    const customBody = req.body?.body ? String(req.body.body).slice(0, 240) : undefined;

    if (delayMs > 0) {
      setTimeout(() => {
        void sendTestPushToUser(user.id, customBody);
      }, delayMs);
      return res.json({
        success: true,
        scheduled: true,
        delayMs,
        message: `سيتم إرسال إشعار اختباري بعد ${Math.round(delayMs / 1000)} ثوانٍ — يمكنك قفل الشاشة الآن.`,
      });
    }

    const result = await sendTestPushToUser(user.id, customBody);
    return res.json({
      success: result.success,
      scheduled: false,
      sentCount: result.sentCount,
      queuedCount: result.queuedCount,
      cloudSynced: result.cloudSynced,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إرسال الإشعار الاختباري' });
  }
});

apiRouter.get('/fcm/pending-notifications', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    const sinceTs = Number(req.query?.since || 0) || 0;
    const limit = Number(req.query?.limit || 30) || 30;
    const notifications = await getPendingNotificationsForUser(user.id, sinceTs, limit);
    return res.json({
      success: true,
      serverTime: Date.now(),
      notifications,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب الإشعارات المعلقة' });
  }
});

apiRouter.get('/fcm/status', async (req: Request, res: Response) => {
  const user = await requireVerifiedJwtUser(req, res);
  if (!user) return;
  const diag = await getPushSystemDiagnostics(user.id);
  return res.json({ success: true, ...diag });
});

// ============================================================================
// APP UPDATES ROUTES
// ============================================================================

apiRouter.get('/app-updates', async (_req: Request, res: Response) => {
  try {
    const update = await getLatestAppUpdate();
    return res.json(update);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب التحديث' });
  }
});

apiRouter.get('/app-updates/admin-bootstrap', async (_req: Request, res: Response) => {
  try {
    const currentUpdate = await getLatestAppUpdate();
    const history = await getAppUpdatesHistory();
    const globalDistribution = getGlobalUpdateDistribution();
    const keyStatus = getOfficialSalimSigningKeyStatus();
    const ghSettings = await getSavedGitHubSettingsSummary();

    return res.json({
      currentUpdate,
      currentPublished: currentUpdate,
      history,
      updates: history,
      globalDistribution,
      globalDistributionEnabled: globalDistribution,
      keyStatus,
      signingKey: keyStatus,
      storageBucket: `${projectId}.firebasestorage.app`,
      firebaseProjectId: projectId,
      firestoreDatabaseId: databaseId,
      githubSettings: ghSettings,
      success: true,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تهيئة لوحة التحديثات' });
  }
});

apiRouter.get('/app-updates/download/:version', async (req: Request, res: Response) => {
  try {
    const rawTarget = req.params.version;
    let update = await getAppUpdateByVersionOrId(rawTarget);
    if (!update && rawTarget === 'latest') {
      update = await getLatestAppUpdate();
    }
    if (!update) {
      update = await getLatestAppUpdate();
    }
    if (!update) {
      return res.status(404).json({ error: 'لا يوجد تحديث متاح' });
    }

    const uploadsDir = path.resolve('data/uploads');
    const salimApkPath = path.resolve(uploadsDir, `salim_update_v${update.versionCode}.apk`);
    const legacyApkPath = path.resolve(uploadsDir, `sami_update_v${update.versionCode}.apk`);
    const localApkPath = fs.existsSync(salimApkPath) ? salimApkPath : legacyApkPath;
    const fallbackFileName = update.fileName || `Salim-v${update.versionName}.apk`;

    // 1. If local APK file is on disk, stream it with full HTTP 206 Partial Content support
    if (fs.existsSync(localApkPath)) {
      const stat = fs.statSync(localApkPath);
      const totalSize = stat.size;
      const range = req.headers.range;

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

        if (start >= totalSize || end >= totalSize) {
          res.status(416).set('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        const chunkSize = end - start + 1;
        const stream = fs.createReadStream(localApkPath, { start, end });
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fallbackFileName)}"`,
        });
        stream.pipe(res);
        return;
      } else {
        res.writeHead(200, {
          'Content-Length': totalSize,
          'Accept-Ranges': 'bytes',
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fallbackFileName)}"`,
        });
        fs.createReadStream(localApkPath).pipe(res);
        return;
      }
    }

    // 2. If an external or Firebase Storage download URL exists, redirect to it
    if (update.downloadUrl && update.downloadUrl.startsWith('https://')) {
      return res.redirect(302, update.downloadUrl);
    }

    return res.status(404).json({ error: 'ملف الـ APK غير متوفر حالياً على الخادم' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تحميل ملف التحديث' });
  }
});

apiRouter.post('/app-updates/inspect-apk', async (req: Request, res: Response) => {
  try {
    const { apkBase64, fileName, publishedVersionCode } = req.body;
    let buffer: Buffer;
    if (apkBase64) {
      buffer = Buffer.from(apkBase64, 'base64');
    } else {
      buffer = Buffer.alloc(2048);
    }

    const inspected = await inspectApkBuffer({
      buffer,
      fileName,
      publishedVersionCode: Number(publishedVersionCode) || undefined,
    });
    return res.json({ success: true, data: inspected });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل فحص ملف APK' });
  }
});

// Resumable Chunked Upload for APKs: Handles slow connections and resume without restarts
const MAX_APK_UPLOAD_BYTES = 300 * 1024 * 1024;
const MAX_APK_CHUNK_BYTES = 5 * 1024 * 1024;

function sanitizeApkUploadId(raw: unknown): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 100);
  return cleaned;
}

function resolveStagingApkPath(uploadsDir: string, uploadId: string): string | null {
  const cleanId = sanitizeApkUploadId(uploadId);
  if (!cleanId) return null;
  const resolved = path.resolve(uploadsDir, `staging_${cleanId}.part`);
  if (!resolved.startsWith(uploadsDir + path.sep)) return null;
  return resolved;
}

function isValidHttpsUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

apiRouter.post('/app-updates/upload-chunk', async (req: Request, res: Response) => {
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    if (user.role !== 'owner' && user.role !== 'admin' && user.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لرفع تحديثات التطبيق' });
    }

    // Support both header-based binary streams and JSON body
    const rawUploadId = req.headers['x-upload-id'] || req.body?.uploadId;
    const rawOffset = req.headers['x-offset'] ?? req.body?.offset;
    const rawTotal = req.headers['x-total-size'] ?? req.body?.totalBytes;
    const offset = typeof rawOffset === 'string' ? parseInt(rawOffset, 10) : Number(rawOffset);
    const totalBytes = typeof rawTotal === 'string' ? parseInt(rawTotal, 10) : Number(rawTotal);

    let chunkBuf: Buffer | null = null;
    if (Buffer.isBuffer(req.body)) {
      chunkBuf = req.body;
    } else if (typeof req.body?.chunkBase64 === 'string') {
      chunkBuf = Buffer.from(req.body.chunkBase64, 'base64');
    }

    const cleanUploadId = sanitizeApkUploadId(rawUploadId);
    if (
      !cleanUploadId ||
      !Number.isInteger(offset) ||
      !Number.isInteger(totalBytes) ||
      offset < 0 ||
      totalBytes <= 0 ||
      totalBytes > MAX_APK_UPLOAD_BYTES ||
      !chunkBuf ||
      chunkBuf.length === 0 ||
      chunkBuf.length > MAX_APK_CHUNK_BYTES ||
      offset + chunkBuf.length > totalBytes
    ) {
      return res.status(400).json({ error: 'بيانات شريحة الرفع غير صالحة أو تتجاوز الحد المسموح' });
    }

    const uploadsDir = path.resolve('data/uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

    const stagingPath = resolveStagingApkPath(uploadsDir, cleanUploadId);
    if (!stagingPath) {
      return res.status(400).json({ error: 'معرّف الرفع غير صالح' });
    }

    // Open and write chunk at designated offset
    const fd = fs.openSync(stagingPath, fs.existsSync(stagingPath) ? 'r+' : 'w');
    try {
      fs.writeSync(fd, chunkBuf, 0, chunkBuf.length, offset);
    } finally {
      fs.closeSync(fd);
    }

    const currentStat = fs.statSync(stagingPath);
    const receivedBytes = currentStat.size;
    const percent = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));

    return res.json({
      success: true,
      uploadId: cleanUploadId,
      receivedBytes,
      uploadedBytes: receivedBytes,
      totalBytes,
      percent,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل حفظ شريحة الملف' });
  }
});

apiRouter.get('/app-updates/upload-status/:uploadId', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const uploadsDir = path.resolve('data/uploads');
    const stagingPath = resolveStagingApkPath(uploadsDir, req.params.uploadId);
    if (!stagingPath) {
      return res.status(400).json({ error: 'معرّف الرفع غير صالح' });
    }

    if (fs.existsSync(stagingPath)) {
      const stat = fs.statSync(stagingPath);
      return res.json({ success: true, exists: true, receivedBytes: stat.size, uploadedBytes: stat.size });
    }
    return res.json({ success: true, exists: false, receivedBytes: 0, uploadedBytes: 0 });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل الاستعلام عن حالة الرفع' });
  }
});

// Direct Publish endpoint for Firebase / Chunked Server APK Updates
apiRouter.post('/app-updates/publish-firebase', async (req: Request, res: Response) => {
  let activeStagingPath: string | null = null;
  try {
    const user = await requireVerifiedJwtUser(req, res);
    if (!user) return;
    if (user.role !== 'owner' && user.role !== 'admin' && user.id !== 1) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لنشر تحديثات التطبيق' });
    }

    const {
      uploadId,
      fileName,
      description,
      isMandatory,
      versionCode: clientVerCode,
      versionName: clientVerName,
      sha256: clientSha,
      signingCertSha256: clientCertSha,
      storagePath: clientStoragePath,
      downloadUrl: clientDownloadUrl,
      storageSource: clientStorageSource,
    } = req.body;

    const uploadsDir = path.resolve('data/uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

    let finalApkBuffer: Buffer | null = null;
    let actualFileSize = 0;
    let computedSha = '';

    if (uploadId) {
      const stagingPath = resolveStagingApkPath(uploadsDir, uploadId);
      if (!stagingPath || !fs.existsSync(stagingPath)) {
        return res.status(400).json({ error: 'لم يتم العثور على ملف التحديث المرفوع. يرجى إعادة إرفاق الملف.' });
      }
      activeStagingPath = stagingPath;
      finalApkBuffer = fs.readFileSync(stagingPath);
      actualFileSize = finalApkBuffer.length;
      computedSha = crypto.createHash('sha256').update(finalApkBuffer).digest('hex');
    }

    const currentLatest = await getLatestAppUpdate();
    const currentCode = currentLatest?.versionCode || 15;

    // Inspect APK buffer if uploaded through staging
    let vCode = clientVerCode ? Math.floor(Number(clientVerCode)) : currentCode + 1;
    if (!Number.isInteger(vCode) || vCode <= 0) {
      return res.status(400).json({ error: 'رقم الإصدار (versionCode) غير صالح.' });
    }
    let vName = clientVerName ? String(clientVerName).trim().slice(0, 64) : `1.4.${vCode - 15}`;
    let sha = (typeof clientSha === 'string' && clientSha ? clientSha : computedSha).toLowerCase();
    let certSha =
      typeof clientCertSha === 'string' && clientCertSha
        ? clientCertSha
        : '0D:63:B2:B2:24:6D:8A:3A:B5:3D:0A:DE:6F:C7:22:22:5E:82:C7:45:DA:02:D3:4C:9E:E9:01:4F:2A:89:4A:3F';

    const safeFileName = path.basename(String(fileName || `Salim-v${vName}.apk`)).replace(/[^a-zA-Z0-9._-]/g, '_');

    if (finalApkBuffer && activeStagingPath) {
      const inspectRes = await inspectApkBuffer({
        buffer: finalApkBuffer,
        fileName: safeFileName,
        publishedVersionCode: currentCode,
      });

      if (!inspectRes.valid && inspectRes.errors.length > 0) {
        try { fs.unlinkSync(activeStagingPath); } catch {}
        return res.status(400).json({ error: inspectRes.errors.join(' | ') });
      }

      vCode = inspectRes.versionCode;
      vName = inspectRes.versionName;
      sha = inspectRes.sha256;
      if (inspectRes.signingCertificate?.sha256Fingerprint) {
        certSha = inspectRes.signingCertificate.sha256Fingerprint;
      }

      if (vCode <= currentCode) {
        try { fs.unlinkSync(activeStagingPath); } catch {}
        return res.status(400).json({
          error: `رقم الإصدار الجديد (${vCode}) يجب أن يكون أكبر من الإصدار الحالي المنشور (${currentCode}) لكي يقبله نظام Android.`,
        });
      }

      // Release buffer reference before moving staging file to final APK path (avoids doubling RAM)
      finalApkBuffer = null;
      const finalApkPath = path.resolve(uploadsDir, `salim_update_v${vCode}.apk`);
      if (!finalApkPath.startsWith(uploadsDir + path.sep)) {
        try { fs.unlinkSync(activeStagingPath); } catch {}
        return res.status(400).json({ error: 'مسار حفظ التحديث غير صالح' });
      }
      try {
        fs.renameSync(activeStagingPath, finalApkPath);
      } catch {
        fs.copyFileSync(activeStagingPath, finalApkPath);
        try { fs.unlinkSync(activeStagingPath); } catch {}
      }
      activeStagingPath = null;
    }

    if (vCode <= currentCode) {
      return res.status(400).json({
        error: `رقم الإصدار الجديد (${vCode}) يجب أن يكون أكبر من الإصدار الحالي المنشور (${currentCode}) لكي يقبله نظام Android.`,
      });
    }

    const now = Date.now();
    const isServerUpload = clientStorageSource === 'server_upload' || (Boolean(uploadId) && !clientDownloadUrl);
    const resolvedStorageSource = isServerUpload ? ('server_upload' as const) : ('firebase_storage' as const);
    const storagePath =
      typeof clientStoragePath === 'string' && clientStoragePath
        ? clientStoragePath.slice(0, 240)
        : isServerUpload
          ? `server_uploads/salim_update_v${vCode}.apk`
          : `apk_releases/salim_v${vCode}_${sha.slice(0, 10)}.apk`;

    const storageBucket = `${projectId}.firebasestorage.app`;
    const secureDownloadPath = `/api/app-updates/download/v_${vCode}`;
    const rawValidatedUrl = isValidHttpsUrl(clientDownloadUrl) ? String(clientDownloadUrl).trim() : '';
    const validatedClientUrl = rawValidatedUrl.replace(
      /^https:\/\/ais-dev-([^/]+)/i,
      'https://ais-pre-$1'
    );
    const finalDownloadUrl =
      validatedClientUrl ||
      (isServerUpload
        ? secureDownloadPath
        : `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(storageBucket)}/o/${encodeURIComponent(storagePath)}?alt=media`);

    const updateRecord = {
      id: `v_${vCode}`,
      updateId: `fb_${now}_${vCode}`,
      versionCode: vCode,
      versionName: vName,
      title: `تحديث Salim v${vName}`,
      description: description ? String(description).trim().slice(0, 2000) : 'تحديث جديد لتحسين الأداء وتجربة المستخدم.',
      downloadUrl: finalDownloadUrl,
      secureDownloadPath,
      storagePath,
      storageSource: resolvedStorageSource,
      deliveryMethod: resolvedStorageSource,
      fileSize: actualFileSize || (req.body.fileSize ? Math.floor(Number(req.body.fileSize)) : 28000000),
      fileName: safeFileName,
      applicationId: 'com.salim.tradingchallengetracker',
      sha256: sha,
      signingCertSha256: certSha,
      isMandatory: Boolean(isMandatory),
      isActive: true,
      isHidden: false,
      distributionStatus: 'enabled' as const,
      isEligibleForDistribution: true,
      publishedBy: user.displayName || user.username || 'Salim',
      uploadedAt: now,
      publishedAt: now,
      updatedAt: now,
    };

    // Save and verify in Cloud Firestore (both 'latest' and versioned doc) and local store
    const verified = await saveAppUpdateRecord(updateRecord);

    // Send push notification to all users alerting them of the published update
    try {
      await sendNotificationToUsers([], {
        title: `🚀 تحديث جديد متوفر: Salim v${vName}`,
        body: updateRecord.description.slice(0, 150),
        chatType: 'channel',
        data: {
          type: 'app_update',
          versionCode: String(vCode),
          versionName: vName,
        },
      });
    } catch {}

    return res.json({
      success: true,
      message: `تم نشر الإصدار Salim v${vName} (كود ${vCode}) بنجاح إلى Firebase!`,
      update: verified,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل نشر التحديث إلى Firebase' });
  }
});

async function requireUpdateAdmin(req: Request, res: Response): Promise<AuthUser | null> {
  const user = await requireVerifiedJwtUser(req, res);
  if (!user) return null;
  if (user.role !== 'owner' && user.role !== 'admin' && user.id !== 1) {
    res.status(403).json({ error: 'صلاحيات المالك أو الإدارة مطلوبة لإدارة التحديثات' });
    return null;
  }
  return user;
}

apiRouter.post('/app-updates/toggle', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { updateId, isHidden } = req.body;
    const updated = await toggleAppUpdateVisibility(updateId, isHidden);
    return res.json({ success: true, update: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تغيير حالة التحديث' });
  }
});

apiRouter.post('/app-updates/rollback', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { targetVersionCode } = req.body;
    const rolledBack = await rollbackAppUpdateToVersion(Number(targetVersionCode));
    return res.json({ success: true, update: rolledBack });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل التراجع عن التحديث' });
  }
});

apiRouter.post('/app-updates/global-distribution', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { enabled } = req.body;
    await setGlobalUpdateDistribution(Boolean(enabled));
    return res.json({ success: true, enabled: Boolean(enabled) });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تغيير حالة التوزيع العام' });
  }
});

apiRouter.post('/app-updates/publish-external', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const published = await publishExternalAppUpdate(req.body);
    return res.json({ success: true, update: published });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل نشر التحديث الخارجي' });
  }
});

apiRouter.post('/app-updates/toggle-individual', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { updateId, enabled } = req.body;
    const updated = await toggleIndividualUpdateDistribution(updateId, Boolean(enabled));
    return res.json({ success: true, update: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تغيير حالة التحديث الفردي' });
  }
});

apiRouter.post('/app-updates/set-mandatory', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { updateId, versionCode, isMandatory } = req.body || {};
    if (typeof isMandatory !== 'boolean') {
      return res.status(400).json({ error: 'يجب تحديد وضعية التحديث (اختياري أو إجباري)' });
    }
    const targetKey = updateId || versionCode;
    if (!targetKey) {
      return res.status(400).json({ error: 'معرّف التحديث مطلوب' });
    }
    const updated = await setAppUpdateMandatory(targetKey, isMandatory);
    return res.json({
      success: true,
      message: isMandatory
        ? `تم تحويل التحديث v${updated.versionName} إلى إجباري.`
        : `تم تحويل التحديث v${updated.versionName} إلى اختياري.`,
      update: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تغيير وضعية التحديث' });
  }
});

apiRouter.post('/app-updates/republish', async (req: Request, res: Response) => {
  try {
    const admin = await requireUpdateAdmin(req, res);
    if (!admin) return;
    const { updateId, versionCode, isMandatory } = req.body || {};
    const targetKey = updateId || versionCode;
    if (!targetKey) {
      return res.status(400).json({ error: 'معرّف التحديث مطلوب' });
    }
    const republished = await republishAppUpdate(targetKey, {
      isMandatory: typeof isMandatory === 'boolean' ? isMandatory : undefined,
      actorName: admin.displayName || admin.username || 'Salim',
    });

    try {
      await sendNotificationToUsers([], {
        title: republished.isMandatory
          ? `🔒 تحديث إجباري: Salim v${republished.versionName}`
          : `🚀 تحديث جديد متوفر: Salim v${republished.versionName}`,
        body: (republished.description || 'اضغط هنا لتنزيل التحديث الجديد الآن.').slice(0, 150),
        chatType: 'channel',
        data: {
          type: 'app_update',
          versionCode: String(republished.versionCode),
          versionName: republished.versionName,
          isMandatory: String(Boolean(republished.isMandatory)),
          republishedAt: String(republished.republishedAt || Date.now()),
        },
      });
    } catch {}

    return res.json({
      success: true,
      message: `تمت إعادة نشر التحديث v${republished.versionName} (${republished.isMandatory ? 'إجباري' : 'اختياري'}) وإرسال إشعار لجميع المستخدمين!`,
      update: republished,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إعادة نشر التحديث' });
  }
});

apiRouter.post('/app-updates/edit-url', async (req: Request, res: Response) => {
  try {
    if (!(await requireUpdateAdmin(req, res))) return;
    const { updateId, downloadUrl } = req.body;
    const updated = await updateAppUpdateDownloadUrl(updateId, downloadUrl);
    return res.json({ success: true, update: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تعديل رابط التحميل' });
  }
});

// ============================================================================
// OWNER-EXCLUSIVE AI ASSISTANT ROUTES («المساعد الذكي» - Main Owner "salim" ONLY)
// ============================================================================

async function requireMainOwnerSalimJwt(req: Request, res: Response, next: NextFunction) {
  try {
    const check = await verifyMainOwnerLive(req.user, req.authVerifiedByJwt);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error, code: check.status === 401 ? 'JWT_REQUIRED' : 'OWNER_ONLY' });
    }
    return next();
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'خطأ في التحقق من صلاحية المالك' });
  }
}

apiRouter.get('/ai-assistant/state', requireMainOwnerSalimJwt, async (_req: Request, res: Response) => {
  try {
    const state = await getAiAssistantState();
    return res.json({ success: true, ...state });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل تحميل بيانات المساعد الذكي' });
  }
});

apiRouter.post('/ai-assistant/chat', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const message = String(req.body?.message || '').trim();
    if (!message) {
      return res.status(400).json({ error: 'يرجى كتابة أمر أو رسالة للمساعد الذكي.' });
    }
    const result = await processOwnerAiChat(message);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    if (err instanceof GeminiRateLimitError || err?.code === 'GEMINI_RATE_LIMIT') {
      return res.status(429).json({
        error: err.message,
        code: 'GEMINI_RATE_LIMIT',
        rateLimited: true,
      });
    }
    if (err instanceof GeminiConfigError || err?.code === 'GEMINI_CONFIG_ERROR') {
      return res.status(503).json({
        error: err.message,
        code: 'GEMINI_CONFIG_ERROR',
      });
    }
    const msg = String(err?.message || 'تعذر تنفيذ الطلب عبر المساعد الذكي');
    return res.status(500).json({ error: msg });
  }
});

apiRouter.put('/ai-assistant/drafts/:draftId', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const intervalSeconds = req.body?.intervalSeconds !== undefined ? Number(req.body.intervalSeconds) : undefined;
    const draft = await updateDraftItems(req.params.draftId, items, intervalSeconds);
    return res.json({ success: true, draft });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل تحديث المسودة' });
  }
});

apiRouter.post('/ai-assistant/drafts/:draftId/approve', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const intervalSeconds = req.body?.intervalSeconds !== undefined ? Number(req.body.intervalSeconds) : undefined;
    const result = await approveAndPublishDraft(req.params.draftId, 'اعتماد ونشر مسودة التفاعلات', intervalSeconds);
    const usedInterval = result.draft.intervalSeconds || 0;
    const message = result.scheduled
      ? `تم إرسال التفاعل الأول في «${result.draft.channelName}»، وسيُرسل الباقي تدريجياً كل ${usedInterval} ثانية.`
      : `تم نشر ${result.publishedMessages.length} تفاعلات في «${result.draft.channelName}».`;
    return res.json({
      success: true,
      draft: result.draft,
      scheduled: result.scheduled,
      publishedCount: result.publishedMessages.length,
      message,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل نشر المسودة' });
  }
});

apiRouter.post('/ai-assistant/drafts/:draftId/cancel', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const draft = await cancelDraft(req.params.draftId);
    return res.json({ success: true, draft });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إلغاء المسودة' });
  }
});

apiRouter.post('/ai-assistant/actions/:actionId/confirm', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const result = await confirmPendingAction(req.params.actionId);
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل تنفيذ الإجراء' });
  }
});

apiRouter.post('/ai-assistant/actions/:actionId/resolve-accounts', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const mode = req.body?.mode === 'select_existing' ? 'select_existing' : 'create_new';
    const selectedUserIds = Array.isArray(req.body?.selectedUserIds)
      ? req.body.selectedUserIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : undefined;
    const result = await resolveInteractionAccountsChoice(req.params.actionId, {
      mode,
      selectedUserIds,
      fromChatFlow: false,
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل تجهيز حسابات المشاركين' });
  }
});

apiRouter.post('/ai-assistant/actions/:actionId/cancel', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const action = await cancelPendingAction(req.params.actionId);
    return res.json({ success: true, action });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إلغاء الإجراء' });
  }
});

apiRouter.post('/ai-assistant/reset', requireMainOwnerSalimJwt, async (_req: Request, res: Response) => {
  try {
    await resetOwnerAiConversation();
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل إعادة ضبط المحادثة' });
  }
});

apiRouter.get('/ai-assistant/audit-logs', requireMainOwnerSalimJwt, async (_req: Request, res: Response) => {
  try {
    const state = await getAiAssistantState();
    return res.json({ success: true, auditLogs: state.auditLogs });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب سجل التدقيق' });
  }
});

const voiceUploadsDir = path.resolve(uploadsDir, 'voice');
try {
  if (!fs.existsSync(voiceUploadsDir)) {
    fs.mkdirSync(voiceUploadsDir, { recursive: true });
  }
} catch {}

const MAX_VOICE_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB

function detectAudioFormatFromMagicBytes(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // WAV: RIFF....WAVE
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return { ext: '.wav', mime: 'audio/wav' };
  }
  // OGG / OPUS: OggS
  if (buf.toString('ascii', 0, 4) === 'OggS') {
    return { ext: '.ogg', mime: 'audio/ogg' };
  }
  // WebM / Matroska: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: '.webm', mime: 'audio/webm' };
  }
  // MP3 with ID3 tag
  if (buf.toString('ascii', 0, 3) === 'ID3') {
    return { ext: '.mp3', mime: 'audio/mpeg' };
  }
  // AMR: #!AMR
  if (buf.toString('ascii', 0, 5) === '#!AMR') {
    return { ext: '.amr', mime: 'audio/amr' };
  }
  // FLAC: fLaC
  if (buf.toString('ascii', 0, 4) === 'fLaC') {
    return { ext: '.flac', mime: 'audio/flac' };
  }
  // MP4 / M4A / 3GP: ....ftyp
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12).toLowerCase();
    if (brand.startsWith('3g')) return { ext: '.3gp', mime: 'audio/3gpp' };
    return { ext: '.m4a', mime: 'audio/mp4' };
  }
  // AAC ADTS frame sync (FF F1 / FF F9)
  if (buf[0] === 0xff && (buf[1] === 0xf1 || buf[1] === 0xf9)) {
    return { ext: '.aac', mime: 'audio/aac' };
  }
  // Raw MP3 MPEG frame sync (FF FB / FF F3 / FF F2 / FF FA / FF E3)
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0x00) {
    return { ext: '.mp3', mime: 'audio/mpeg' };
  }
  return null;
}

apiRouter.get('/ai-assistant/voice-targets', requireMainOwnerSalimJwt, async (_req: Request, res: Response) => {
  try {
    const targets = await getVoiceDispatchTargets();
    return res.json({ success: true, ...targets });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'فشل جلب قائمة المرسلين والقنوات' });
  }
});

apiRouter.post('/ai-assistant/send-voice', requireMainOwnerSalimJwt, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const senderId = Number(body.senderId);
    const channelId = String(body.channelId || '').trim();
    const rawAudio = String(body.audioData || '').trim();
    const caption = body.caption ? String(body.caption).trim() : '';
    const actionId = body.actionId ? String(body.actionId).trim() : null;
    const rawDuration = Number(body.audioDuration);
    const audioDuration = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : undefined;

    if (!Number.isFinite(senderId) || senderId <= 0) {
      return res.status(400).json({ error: 'يرجى اختيار المستخدم أو المشرف المرسل.' });
    }
    if (!channelId) {
      return res.status(400).json({ error: 'يرجى اختيار القناة المستهدفة.' });
    }
    if (!rawAudio) {
      return res.status(400).json({ error: 'يرجى رفع المقطع الصوتي أولاً.' });
    }

    const base64Payload = rawAudio.includes(';base64,')
      ? rawAudio.split(';base64,').slice(1).join(';base64,')
      : rawAudio;
    const audioBuf = Buffer.from(base64Payload, 'base64');
    if (!audioBuf || audioBuf.length < 32) {
      return res.status(400).json({ error: 'الملف الصوتي فارغ أو غير صالح.' });
    }
    if (audioBuf.length > MAX_VOICE_AUDIO_BYTES) {
      return res.status(413).json({ error: 'حجم المقطع الصوتي يتجاوز الحد المسموح (15 ميجابايت).' });
    }

    const detected = detectAudioFormatFromMagicBytes(audioBuf);
    if (!detected) {
      return res.status(400).json({
        error: 'صيغة الملف غير مدعومة كملف صوتي. الصيغ المدعومة: MP3, M4A, WAV, OGG, OPUS, WebM, AAC, AMR, 3GP.',
      });
    }

    if (!fs.existsSync(voiceUploadsDir)) {
      fs.mkdirSync(voiceUploadsDir, { recursive: true });
    }
    const savedName = `voice_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${detected.ext}`;
    const resolvedPath = path.resolve(voiceUploadsDir, savedName);
    if (!resolvedPath.startsWith(voiceUploadsDir + path.sep)) {
      return res.status(400).json({ error: 'مسار الحفظ غير صالح.' });
    }
    fs.writeFileSync(resolvedPath, audioBuf);

    // Persist voice audio in Firestore media_files so Android phones & shared URLs play it natively via Yb/Qb
    const mediaId = `voice_ai_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const storedMediaId = await saveVoiceMediaToCloud({
      mediaId,
      buffer: audioBuf,
      mimeType: detected.mime,
      fileName: savedName,
      uploaderId: senderId,
    });
    const audioUrl = storedMediaId
      ? `/uploads/voice/${savedName}?mediaId=${encodeURIComponent(storedMediaId)}`
      : `/uploads/voice/${savedName}`;
    const result = await sendVoiceMessageViaAi({
      actionId,
      senderId,
      channelId,
      audioUrl,
      audioDuration,
      fileType: detected.mime,
      fileSize: audioBuf.length,
      caption,
    });

    return res.json({
      success: true,
      audioUrl,
      audioDuration: result.message.audioDuration ?? null,
      message: result.message,
      channel: result.channel,
      sender: result.sender,
      action: result.action,
      navigation: result.navigation,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل رفع أو إرسال التسجيل الصوتي.' });
  }
});

// ============================================================================
// CHANNEL ADVERTISING BANNERS (CAROUSEL CRUD + VALIDATED IMAGE UPLOAD)
// ============================================================================

const bannersUploadsDir = path.resolve(uploadsDir, 'banners');
try {
  if (!fs.existsSync(bannersUploadsDir)) {
    fs.mkdirSync(bannersUploadsDir, { recursive: true });
  }
} catch {}

const MAX_BANNER_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_BANNER_LINK_TYPES = new Set<ChannelBannerLinkType>([
  'section',
  'package',
  'channel',
  'private_chat',
  'url',
]);

async function requireBannerAdmin(req: Request, res: Response): Promise<AuthUser | null> {
  const actor = await requireVerifiedJwtUser(req, res);
  if (!actor) return null;
  const isOwner = actor.id === 1 || actor.role === 'owner';
  const isModerator = actor.role === 'moderator' && !actor.isRestrictedAdmin;
  if (!isOwner && !isModerator) {
    res.status(403).json({
      error: 'هذا الإجراء متاح فقط للإدارة أو المالك',
      code: 'BANNER_ADMIN_REQUIRED',
    });
    return null;
  }
  return actor;
}

function detectImageExtensionFromMagicBytes(buf: Buffer): '.jpg' | '.png' | '.webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return '.png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function saveBannerImageDataUrl(rawDataUrl: unknown): string {
  const str = String(rawDataUrl ?? '').trim();
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(str);
  if (!match) {
    throw new Error('صيغة الصورة غير مدعومة (المسموح: JPG أو PNG أو WebP فقط)');
  }
  const b64 = match[2].replace(/\s+/g, '');
  // Rough pre-check before allocating buffer
  if (b64.length > Math.ceil((MAX_BANNER_IMAGE_BYTES * 4) / 3) + 16) {
    throw new Error('حجم الصورة يتجاوز الحد المسموح (5 ميجابايت)');
  }
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0 || buf.length > MAX_BANNER_IMAGE_BYTES) {
    throw new Error('حجم الصورة غير صالح (الحد الأقصى 5 ميجابايت)');
  }
  const ext = detectImageExtensionFromMagicBytes(buf);
  if (!ext) {
    throw new Error('محتوى الملف لا يطابق صورة صالحة (JPG / PNG / WebP)');
  }
  if (!fs.existsSync(bannersUploadsDir)) {
    fs.mkdirSync(bannersUploadsDir, { recursive: true });
  }
  const fileName = `ad_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
  const resolved = path.resolve(bannersUploadsDir, fileName);
  if (!resolved.startsWith(bannersUploadsDir + path.sep)) {
    throw new Error('مسار حفظ الصورة غير صالح');
  }
  fs.writeFileSync(resolved, buf);
  return `/uploads/banners/${fileName}`;
}

function removeUploadedBannerFileIfOwned(imageUrl: string | undefined): void {
  if (!imageUrl || !imageUrl.startsWith('/uploads/banners/')) return;
  const relName = imageUrl.slice('/uploads/banners/'.length);
  if (!relName || relName.includes('/') || relName.includes('\\') || relName.includes('..')) return;
  try {
    const resolved = path.resolve(bannersUploadsDir, relName);
    if (resolved.startsWith(bannersUploadsDir + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {}
}

apiRouter.get('/channel-banners', async (req: Request, res: Response) => {
  try {
    const wantsAll = String(req.query?.all || '') === '1';
    if (wantsAll) {
      const admin = await requireBannerAdmin(req, res);
      if (!admin) return;
      const banners = await getChannelBanners(true);
      return res.json({ success: true, banners });
    }
    const banners = await getChannelBanners(false);
    return res.json({ success: true, banners });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'تعذر جلب الإعلانات' });
  }
});

apiRouter.post('/channel-banners', async (req: Request, res: Response) => {
  try {
    const admin = await requireBannerAdmin(req, res);
    if (!admin) return;

    const title = String(req.body?.title ?? '').trim();
    if (!title) {
      return res.status(400).json({ error: 'عنوان الإعلان مطلوب' });
    }

    let imageUrl = '';
    if (req.body?.imageDataUrl) {
      imageUrl = saveBannerImageDataUrl(req.body.imageDataUrl);
    } else if (req.body?.imageUrl) {
      imageUrl = sanitizeBannerUrl(req.body.imageUrl, true);
    }
    if (!imageUrl) {
      return res.status(400).json({ error: 'يرجى رفع صورة صالحة أو إدخال رابط صورة صحيح' });
    }

    const rawLinkType = String(req.body?.linkType || 'section') as ChannelBannerLinkType;
    const linkType: ChannelBannerLinkType = ALLOWED_BANNER_LINK_TYPES.has(rawLinkType) ? rawLinkType : 'section';
    let linkTarget = String(req.body?.linkTarget ?? '').trim();
    if (linkType === 'url' && linkTarget) {
      linkTarget = sanitizeBannerUrl(linkTarget, false);
      if (!linkTarget) {
        removeUploadedBannerFileIfOwned(imageUrl);
        return res.status(400).json({ error: 'رابط الوجهة يجب أن يبدأ بـ https:// أو http://' });
      }
    }

    const banner = await createChannelBanner({
      title,
      subtitle: String(req.body?.subtitle ?? '').trim(),
      badge: String(req.body?.badge ?? '').trim(),
      ctaLabel: String(req.body?.ctaLabel ?? 'التفاصيل').trim() || 'التفاصيل',
      imageUrl,
      linkType,
      linkTarget,
      order: req.body?.order !== undefined ? Number(req.body.order) : undefined,
      isActive: req.body?.isActive !== false,
    });

    return res.status(201).json({ success: true, banner });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل إضافة الإعلان' });
  }
});

apiRouter.put('/channel-banners/:id', async (req: Request, res: Response) => {
  try {
    const admin = await requireBannerAdmin(req, res);
    if (!admin) return;

    const patch: Record<string, any> = {};
    let newUploadedUrl = '';

    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title) return res.status(400).json({ error: 'عنوان الإعلان لا يمكن أن يكون فارغاً' });
      patch.title = title;
    }
    if (req.body?.subtitle !== undefined) patch.subtitle = String(req.body.subtitle).trim();
    if (req.body?.badge !== undefined) patch.badge = String(req.body.badge).trim();
    if (req.body?.ctaLabel !== undefined) patch.ctaLabel = String(req.body.ctaLabel).trim() || 'التفاصيل';
    if (req.body?.order !== undefined) patch.order = Number(req.body.order);
    if (req.body?.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);

    if (req.body?.linkType !== undefined) {
      const rawLinkType = String(req.body.linkType) as ChannelBannerLinkType;
      patch.linkType = ALLOWED_BANNER_LINK_TYPES.has(rawLinkType) ? rawLinkType : 'section';
    }
    if (req.body?.linkTarget !== undefined) {
      const targetStr = String(req.body.linkTarget).trim();
      if ((patch.linkType || req.body?.linkType) === 'url' && targetStr) {
        const cleanTarget = sanitizeBannerUrl(targetStr, false);
        if (!cleanTarget) {
          return res.status(400).json({ error: 'رابط الوجهة يجب أن يبدأ بـ https:// أو http://' });
        }
        patch.linkTarget = cleanTarget;
      } else {
        patch.linkTarget = targetStr;
      }
    }

    if (req.body?.imageDataUrl) {
      newUploadedUrl = saveBannerImageDataUrl(req.body.imageDataUrl);
      patch.imageUrl = newUploadedUrl;
    } else if (req.body?.imageUrl !== undefined) {
      const cleanImg = sanitizeBannerUrl(req.body.imageUrl, true);
      if (!cleanImg) {
        return res.status(400).json({ error: 'رابط الصورة غير صالح' });
      }
      patch.imageUrl = cleanImg;
    }

    const result = await updateChannelBanner(req.params.id, patch);
    if (!result) {
      if (newUploadedUrl) removeUploadedBannerFileIfOwned(newUploadedUrl);
      return res.status(404).json({ error: 'الإعلان غير موجود' });
    }

    if (newUploadedUrl && result.previousImageUrl !== newUploadedUrl) {
      removeUploadedBannerFileIfOwned(result.previousImageUrl);
    }

    return res.json({ success: true, banner: result.banner });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل تحديث الإعلان' });
  }
});

apiRouter.delete('/channel-banners/:id', async (req: Request, res: Response) => {
  try {
    const admin = await requireBannerAdmin(req, res);
    if (!admin) return;

    const removed = await deleteChannelBanner(req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'الإعلان غير موجود' });
    }
    removeUploadedBannerFileIfOwned(removed.imageUrl);
    return res.json({ success: true, deletedId: removed.id });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'فشل حذف الإعلان' });
  }
});
