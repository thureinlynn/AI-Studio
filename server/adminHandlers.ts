import type { CargoPartner } from '../src/types/partner.ts';
import { hashAdminPassword, issueAdminSessionToken, verifyAdminPassword } from './adminAuth.ts';
import {
  buildRevisionAuthEmail,
  checkRateLimit,
  computeCargoLoginHash,
  EXCLUSIVE_ADMIN_EMAIL,
  isServerAdmin,
  isValidPartnerId,
  normalizeServerCargoLoginIdentifier,
  sanitizeAdminUserUpdate,
  sanitizeCargoPartnerInput,
  sanitizeHttpUrl,
  sanitizeText,
  sanitizeUserForClient,
  verifyRequestAuth,
  type VerifiedFirebaseUser,
} from './security.ts';
import {
  extractBearerToken,
  fetchAllCargoAccountsFromFirestoreRest,
  firebaseDeleteUserWithIdToken,
  isFirebaseJwtToken,
  isFirestoreRestSyncDisabled,
  writeCargoAccountToFirestoreRest,
  writePartnerToFirestoreRest,
} from './firebaseCargo.ts';
import {
  buildAuthenticatedCargoPartnerResponse,
  hasDurableServerStorage,
  provisionFirebaseAuthForPartner,
} from './cargoHandlers.ts';
import {
  findCargoCredentialByIdentifier,
  findCargoCredentialByPartnerId,
  findUserByEmail,
  findUserById,
  getAllCargoCredentials,
  getAllPartners,
  getAllUsers,
  getPartnerById,
  savePartner,
  saveUser,
  syncUserInfoToTrips,
  updatePartnerById,
  updateUserById,
  upsertCargoCredential,
  type UserAccount,
} from './storage.ts';

export async function resolveCallerAdmin(
  authUser: VerifiedFirebaseUser | null
): Promise<{ storedCaller: UserAccount | null; isAdmin: boolean }> {
  if (!authUser) return { storedCaller: null, isAdmin: false };
  const storedCaller =
    (await findUserById(authUser.uid)) ||
    (authUser.email ? await findUserByEmail(authUser.email) : null);
  return { storedCaller, isAdmin: isServerAdmin(authUser, storedCaller) };
}

export async function handleAdminSession(req: any, res: any) {
  if (!checkRateLimit(req, 'admin-read', 60)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { storedCaller, isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(401).json({ error: 'Invalid or expired admin session' });
    }
    return res.status(200).json({
      authenticated: true,
      user: storedCaller ? sanitizeUserForClient(storedCaller) : null,
    });
  } catch (err) {
    console.error('Error checking admin session:', err);
    return res.status(500).json({ error: 'Failed to verify admin session' });
  }
}

export async function handleAdminLogin(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'admin-login', 10)) {
    return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  }
  try {
    const email = sanitizeText(body?.email, 160).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const account = await findUserByEmail(email);
    if (
      email !== EXCLUSIVE_ADMIN_EMAIL ||
      !account ||
      account.role !== 'admin' ||
      !account.passwordHash ||
      !verifyAdminPassword(password, account.passwordHash)
    ) {
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }

    const token = issueAdminSessionToken({
      uid: account.id,
      email: account.email,
      name: account.name,
    });

    return res.status(200).json({
      token,
      user: sanitizeUserForClient(account),
    });
  } catch (err) {
    console.error('Error in admin login:', err);
    return res.status(500).json({ error: 'Failed to sign in' });
  }
}

export async function handleAdminGetUsers(req: any, res: any) {
  if (!checkRateLimit(req, 'admin-read', 60)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const users = await getAllUsers();
    return res.status(200).json(users.map(sanitizeUserForClient));
  } catch (err) {
    console.error('Error listing users for admin:', err);
    return res.status(500).json({ error: 'Failed to list users' });
  }
}

export async function handleAdminPostUser(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'admin-write', 30)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const email = sanitizeText(body?.email, 160).toLowerCase();
    const name = sanitizeText(body?.name, 80);
    const password = typeof body?.password === 'string' ? body.password : '';
    const role: 'admin' | 'user' = email === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }
    if (!name) {
      return res.status(400).json({ error: 'Account name is required' });
    }
    if (password && password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const existing = await findUserByEmail(email);
    if (!existing && !password && !body?.id) {
      return res.status(400).json({ error: 'Password (min 8 characters) is required for a new credentialed account' });
    }

    const rawContacts = body?.contacts && typeof body.contacts === 'object' ? body.contacts : {};
    const nowIso = new Date().toISOString();
    const newOrUpdated = await saveUser({
      id: existing?.id || sanitizeText(body?.id, 128) || `${role}-${Date.now()}`,
      email,
      name,
      role,
      bio: sanitizeText(body?.bio, 400) || existing?.bio || (role === 'admin' ? 'Platform Administrator' : 'Community traveler'),
      isVerified: true,
      avatarUrl: sanitizeHttpUrl(body?.avatarUrl, 512) || existing?.avatarUrl || '',
      authProvider: password ? 'admin_token' : existing?.authProvider || 'password',
      ...(password ? { passwordHash: hashAdminPassword(password) } : {}),
      contacts: {
        whatsapp: sanitizeText(rawContacts.whatsapp, 40) || existing?.contacts?.whatsapp || '',
        viber: sanitizeText(rawContacts.viber, 40) || existing?.contacts?.viber || '',
        telegram: sanitizeText(rawContacts.telegram, 64) || existing?.contacts?.telegram || '',
        facebook: sanitizeText(rawContacts.facebook, 200) || existing?.contacts?.facebook || '',
        phone: sanitizeText(rawContacts.phone, 40) || existing?.contacts?.phone || '',
        preferred: existing?.contacts?.preferred || 'whatsapp',
      },
      languages: Array.isArray(body?.languages)
        ? body.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
        : existing?.languages || ['English', 'Myanmar'],
      createdAt: existing?.createdAt || nowIso,
      memberSince: existing?.memberSince || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    });

    return res.status(existing ? 200 : 201).json(sanitizeUserForClient(newOrUpdated));
  } catch (err) {
    console.error('Error creating/updating admin account:', err);
    return res.status(500).json({ error: 'Failed to save account' });
  }
}

export async function handleAdminPatchUser(req: any, res: any, body: any, rawIdParam?: string) {
  if (!checkRateLimit(req, 'admin-write', 30)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const authUser = await verifyRequestAuth(req.headers?.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const targetId = sanitizeText(rawIdParam || req.params?.id || req.query?.id || body?.id, 128);
    if (!targetId) {
      return res.status(400).json({ error: 'Target user ID is required' });
    }

    let existing = await findUserById(targetId);
    if (!existing && typeof body?.email === 'string' && body.email.trim()) {
      existing = await saveUser({
        id: targetId,
        email: sanitizeText(body.email, 160).toLowerCase(),
        name: sanitizeText(body.name, 80) || 'Traveler',
        role: 'user',
        bio: sanitizeText(body.bio, 400),
        contacts: {},
        languages: ['English', 'Myanmar'],
        createdAt: new Date().toISOString(),
      });
    }

    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { user: sanitized, error } = sanitizeAdminUserUpdate(existing, body);
    if (error || !sanitized) {
      return res.status(400).json({ error: error || 'Invalid user update' });
    }

    if (typeof body?.password === 'string' && body.password.length > 0) {
      if (body.password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
      }
      sanitized.passwordHash = hashAdminPassword(body.password);
    }

    const saved = await updateUserById(targetId, sanitized);
    if (!saved) {
      return res.status(404).json({ error: 'User not found' });
    }

    let syncedTrips = 0;
    if (body?.syncTrips === true) {
      syncedTrips = await syncUserInfoToTrips(saved);
    }

    return res.status(200).json({
      user: sanitizeUserForClient(saved),
      syncedTrips,
    });
  } catch (err) {
    console.error('Error updating user as admin:', err);
    return res.status(500).json({ error: 'Failed to update user' });
  }
}

export async function handleAdminGetCargoCredentials(req: any, res: any) {
  if (!checkRateLimit(req, 'admin-read', 60)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const rawHeader = req.headers?.authorization;
    const authUser = await verifyRequestAuth(rawHeader);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const [localCreds, fsAccounts, partners] = await Promise.all([
      getAllCargoCredentials(),
      fetchAllCargoAccountsFromFirestoreRest(rawHeader),
      getAllPartners({ forceRemoteSync: true }),
    ]);

    const summaryByPartnerId = new Map<
      string,
      {
        partnerId: string;
        email: string;
        username?: string;
        identifier?: string;
        uid?: string;
        hasPassword: boolean;
        updatedAt?: string;
      }
    >();

    for (const c of localCreds) {
      const pid = c.partnerId.toLowerCase();
      summaryByPartnerId.set(pid, {
        partnerId: pid,
        email: c.email,
        ...(c.username ? { username: c.username } : {}),
        identifier: c.identifier || c.username || c.email,
        ...(c.uid ? { uid: c.uid } : {}),
        hasPassword: Boolean(c.passwordHash),
        updatedAt: c.updatedAt,
      });
    }

    for (const acc of fsAccounts) {
      const pid = acc.partnerId.toLowerCase();
      const prev = summaryByPartnerId.get(pid);
      const prevTs = prev?.updatedAt ? new Date(prev.updatedAt).getTime() : 0;
      const accTs = acc.updatedAt ? new Date(acc.updatedAt).getTime() : 0;
      if (!prev || accTs >= prevTs) {
        summaryByPartnerId.set(pid, {
          partnerId: pid,
          email: acc.email || acc.identifier,
          ...(acc.username ? { username: acc.username } : {}),
          identifier: acc.identifier || acc.username || acc.email,
          uid: acc.uid,
          hasPassword: true,
          updatedAt: acc.updatedAt,
        });
      }
    }

    for (const p of partners) {
      if (p.isDeleted) continue;
      const pid = p.id.toLowerCase();
      if (!summaryByPartnerId.has(pid) && (p.ownerUid || p.hasAccount || p.loginHash)) {
        const display = p.accountUsername || p.accountEmail || '';
        summaryByPartnerId.set(pid, {
          partnerId: pid,
          email: display,
          ...(p.accountUsername ? { username: p.accountUsername } : {}),
          ...(display ? { identifier: display } : {}),
          ...(p.ownerUid ? { uid: p.ownerUid } : {}),
          hasPassword: true,
          updatedAt: p.updatedAt,
        });
      }
    }

    return res.status(200).json(Array.from(summaryByPartnerId.values()));
  } catch (err) {
    console.error('Error listing cargo credentials:', err);
    return res.status(500).json({ error: 'Failed to fetch cargo credentials' });
  }
}

export async function handleAdminPutPartnerCredentials(req: any, res: any, body: any, rawIdParam?: string) {
  if (!checkRateLimit(req, 'admin-write', 30)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const rawHeader = req.headers?.authorization;
    const authUser = await verifyRequestAuth(rawHeader);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: admin privileges required' });
    }

    const id = String(rawIdParam || req.params?.id || req.query?.id || body?.id || '')
      .trim()
      .toLowerCase();
    if (!isValidPartnerId(id)) {
      return res.status(400).json({ error: 'Valid cargo service ID is required' });
    }

    let partner = await getPartnerById(id);
    if (!partner && body?.partnerSnapshot && typeof body.partnerSnapshot === 'object') {
      const snapshotRes = sanitizeCargoPartnerInput({
        ...(body.partnerSnapshot as Record<string, unknown>),
        id,
      });
      if (snapshotRes.partner && !snapshotRes.error) {
        partner = await savePartner(snapshotRes.partner);
      }
    }
    if (!partner || partner.isDeleted) {
      return res.status(404).json({ error: 'Cargo service not found' });
    }

    const rawIdentifierInput =
      body?.identifier !== undefined
        ? body.identifier
        : body?.username !== undefined
        ? body.username
        : body?.email !== undefined
        ? body.email
        : undefined;
    const rawIdentifierStr = rawIdentifierInput !== undefined ? sanitizeText(rawIdentifierInput, 160) : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    const [existingCred, fsAccounts, allPartners] = await Promise.all([
      findCargoCredentialByPartnerId(id),
      fetchAllCargoAccountsFromFirestoreRest(rawHeader),
      getAllPartners({ forceRemoteSync: true }),
    ]);

    const existingFsAcc = fsAccounts.find((a) => a.partnerId.toLowerCase() === id) || null;
    const existingIdentifier = existingFsAcc?.identifier || existingCred?.identifier || existingCred?.username || existingCred?.email || '';
    const existingUid = partner.ownerUid || existingFsAcc?.uid || existingCred?.uid || '';
    const existingRevision = partner.authRevision ?? existingFsAcc?.authRevision ?? existingCred?.authRevision ?? 0;

    const requestedTier =
      body?.subscriptionTier === 'cargo_partner' || body?.subscriptionTier === 'free'
        ? body.subscriptionTier
        : partner.subscriptionTier === 'cargo_partner'
        ? 'cargo_partner'
        : 'free';

    const shouldTouchCredentials = Boolean(rawIdentifierStr || rawPassword || existingCred || existingFsAcc || existingUid);
    let targetNorm: ReturnType<typeof normalizeServerCargoLoginIdentifier> | null = null;
    let targetLoginHash = partner.loginHash || '';

    if (shouldTouchCredentials) {
      const candidateRaw = rawIdentifierStr || existingIdentifier;
      targetNorm = normalizeServerCargoLoginIdentifier(candidateRaw);
      if (targetNorm.kind === 'invalid') {
        return res.status(400).json({
          error: targetNorm.error || 'Valid login username or email address is required',
        });
      }
      if (targetNorm.value === EXCLUSIVE_ADMIN_EMAIL) {
        return res.status(400).json({ error: 'Admin email cannot be assigned to a Cargo Service login' });
      }
      if (rawPassword && (rawPassword.length < 8 || rawPassword.length > 128)) {
        return res.status(400).json({ error: 'Password must be between 8 and 128 characters' });
      }
      const hasExistingAuth = Boolean(existingUid || existingCred?.passwordHash);
      if (!rawPassword && !hasExistingAuth) {
        return res.status(400).json({
          error: 'Password (min 8 characters) is required when creating new login credentials',
        });
      }

      targetLoginHash = computeCargoLoginHash(targetNorm.value);

      // Enforce global uniqueness across Firestore partners, cargo_accounts, and local credentials
      const conflictingPartner = allPartners.find(
        (p) => !p.isDeleted && p.id.toLowerCase() !== id && p.loginHash === targetLoginHash
      );
      const conflictingAcc = fsAccounts.find(
        (a) =>
          a.partnerId.toLowerCase() !== id &&
          (a.loginHash === targetLoginHash ||
            a.identifier.toLowerCase() === targetNorm!.value ||
            a.email?.toLowerCase() === targetNorm!.value ||
            a.username?.toLowerCase() === targetNorm!.value)
      );
      const conflictingCred = await findCargoCredentialByIdentifier(targetNorm.value);
      if (conflictingPartner || conflictingAcc || (conflictingCred && conflictingCred.partnerId.toLowerCase() !== id)) {
        return res.status(409).json({
          error: 'That login username or email is already assigned to another Cargo Service.',
        });
      }

      // If changing identifier on a revision-0 email-based Firebase user without supplying a password,
      // require a password so Firebase Auth can issue a clean revisioned login identity.
      const identifierChanged = Boolean(existingIdentifier && existingIdentifier !== targetNorm.value);
      if (!rawPassword && identifierChanged && existingUid && existingRevision === 0) {
        return res.status(400).json({
          error: 'Please enter a password (at least 8 characters) when changing this Cargo Service login email or username.',
        });
      }
    }

    const nowIso = new Date().toISOString();
    const adminBearer = extractBearerToken(rawHeader);
    let finalUid = existingUid;
    let finalAuthRevision = existingRevision;
    let finalAuthEmail =
      existingFsAcc?.authEmail ||
      existingCred?.authEmail ||
      (existingRevision >= 1 ? buildRevisionAuthEmail(id, existingRevision) : targetNorm?.kind === 'email' ? targetNorm.value : '');
    let vendorIdToken = '';

    if (
      shouldTouchCredentials &&
      targetNorm &&
      targetNorm.kind !== 'invalid' &&
      rawPassword &&
      !isFirestoreRestSyncDisabled()
    ) {
      const prov = await provisionFirebaseAuthForPartner({
        partnerId: id,
        preferredKind: targetNorm.kind,
        preferredValue: targetNorm.value,
        password: rawPassword,
        startingRevision: existingUid ? existingRevision + 1 : 1,
        allowDirectEmail: !existingUid && targetNorm.kind === 'email',
      });
      if (!prov.ok) {
        return res.status(prov.status).json({ error: prov.error });
      }
      finalUid = prov.uid;
      finalAuthRevision = prov.authRevision;
      finalAuthEmail = prov.authEmail;
      vendorIdToken = prov.idToken;
    }

    const updatedPartnerPayload: CargoPartner = {
      ...partner,
      subscriptionTier: requestedTier,
      ...(finalUid ? { ownerUid: finalUid } : {}),
      ...(targetLoginHash ? { loginHash: targetLoginHash } : {}),
      ...(shouldTouchCredentials ? { authRevision: finalAuthRevision, hasAccount: true } : {}),
      ...(targetNorm?.kind === 'username'
        ? { accountUsername: targetNorm.value }
        : targetNorm?.kind === 'email'
        ? { accountUsername: undefined }
        : {}),
      updatedAt: nowIso,
    };

    if (!isFirestoreRestSyncDisabled()) {
      const writePartnerToken = isFirebaseJwtToken(adminBearer) ? adminBearer : vendorIdToken;
      if (writePartnerToken) {
        const fsPartnerRes = await writePartnerToFirestoreRest(updatedPartnerPayload, writePartnerToken);
        if (!fsPartnerRes.ok && isFirebaseJwtToken(adminBearer) && vendorIdToken) {
          if (hasDurableServerStorage()) {
            console.warn(
              `[admin/credentials] Firestore partners write failed (${fsPartnerRes.code || fsPartnerRes.status}); keeping provisioned auth & persisting "${id}" via server storage.`
            );
          } else {
            await firebaseDeleteUserWithIdToken(vendorIdToken);
            return res.status(fsPartnerRes.status >= 400 ? fsPartnerRes.status : 500).json({
              error: fsPartnerRes.error || 'Failed to persist Cargo Service updates to Firestore',
            });
          }
        }
      }

      if (shouldTouchCredentials && targetNorm && finalUid && (isFirebaseJwtToken(adminBearer) || vendorIdToken)) {
        const fsAccRes = await writeCargoAccountToFirestoreRest(
          {
            uid: finalUid,
            partnerId: id,
            identifier: targetNorm.value,
            ...(targetNorm.kind === 'email' ? { email: targetNorm.value } : { username: targetNorm.value }),
            loginHash: targetLoginHash,
            authRevision: finalAuthRevision,
            authEmail: finalAuthEmail || buildRevisionAuthEmail(id, Math.max(1, finalAuthRevision)),
            role: 'cargo',
            createdAt: existingFsAcc?.createdAt || existingCred?.createdAt || nowIso,
            updatedAt: nowIso,
          },
          isFirebaseJwtToken(adminBearer) ? adminBearer : vendorIdToken
        );
        if (!fsAccRes.ok && fsAccRes.code === 'PERMISSION_DENIED' && vendorIdToken) {
          // Retry with vendor ID token if partner doc already points ownerUid -> finalUid
          await writeCargoAccountToFirestoreRest(
            {
              uid: finalUid,
              partnerId: id,
              identifier: targetNorm.value,
              ...(targetNorm.kind === 'email' ? { email: targetNorm.value } : { username: targetNorm.value }),
              loginHash: targetLoginHash,
              authRevision: finalAuthRevision,
              authEmail: finalAuthEmail || buildRevisionAuthEmail(id, Math.max(1, finalAuthRevision)),
              role: 'cargo',
              createdAt: existingFsAcc?.createdAt || existingCred?.createdAt || nowIso,
              updatedAt: nowIso,
            },
            vendorIdToken
          );
        }
      }
    }

    let credentialSummary: {
      partnerId: string;
      email: string;
      username?: string;
      identifier?: string;
      uid?: string;
      hasPassword: boolean;
      updatedAt: string;
    } | null = null;

    if (shouldTouchCredentials && targetNorm) {
      const credRes = await upsertCargoCredential({
        partnerId: id,
        email: targetNorm.value,
        ...(targetNorm.kind === 'username' ? { username: targetNorm.value } : {}),
        identifier: targetNorm.value,
        uid: finalUid || undefined,
        authRevision: finalAuthRevision,
        authEmail: finalAuthEmail || undefined,
        ...(rawPassword ? { passwordHash: hashAdminPassword(rawPassword) } : {}),
        firebaseManaged: true,
      });
      if (credRes.error || !credRes.credential) {
        return res.status(credRes.status || 400).json({ error: credRes.error || 'Failed to save cargo credentials' });
      }
      credentialSummary = {
        partnerId: credRes.credential.partnerId,
        email: credRes.credential.email,
        ...(credRes.credential.username ? { username: credRes.credential.username } : {}),
        identifier: credRes.credential.identifier || credRes.credential.username || credRes.credential.email,
        ...(credRes.credential.uid ? { uid: credRes.credential.uid } : {}),
        hasPassword: Boolean(credRes.credential.passwordHash),
        updatedAt: credRes.credential.updatedAt,
      };
    }

    const savedPartner = (await updatePartnerById(id, updatedPartnerPayload)) || updatedPartnerPayload;

    return res.status(200).json({
      credentialSummary,
      partner: buildAuthenticatedCargoPartnerResponse(savedPartner, {
        accountEmail: targetNorm?.kind === 'email' ? targetNorm.value : credentialSummary?.email,
        accountUsername: targetNorm?.kind === 'username' ? targetNorm.value : credentialSummary?.username,
        hasAccount: Boolean(credentialSummary?.hasPassword || savedPartner.ownerUid),
      }),
    });
  } catch (err) {
    console.error('Error saving admin cargo credentials:', err);
    return res.status(500).json({ error: 'Failed to save cargo login credentials' });
  }
}
