import type { CargoPartner } from '../src/types/partner.ts';
import { hashAdminPassword, issueCargoSessionToken, verifyAdminPassword } from './adminAuth.ts';
import {
  buildRevisionAuthEmail,
  checkRateLimit,
  computeCargoLoginHash,
  DEFAULT_CARGO_LOGO_URL,
  EXCLUSIVE_ADMIN_EMAIL,
  isValidPartnerId,
  normalizeServerCargoLoginIdentifier,
  sanitizeCargoPartnerForPublic,
  sanitizeCargoPartnerInput,
  sanitizeCargoPartnerOwnerUpdate,
  sanitizeCargoRegistrationInput,
  sanitizeText,
  verifyRequestAuth,
} from './security.ts';
import {
  deletePartnerInFirestoreRest,
  extractBearerToken,
  fetchCargoAccountFromFirestoreRest,
  firebaseDeleteUserWithIdToken,
  firebaseSignInWithEmailPassword,
  firebaseSignUpWithEmailPassword,
  firebaseUpdatePasswordWithIdToken,
  isFirebaseJwtToken,
  isFirestoreRestSyncDisabled,
  resolveCargoCaller,
  writeCargoAccountToFirestoreRest,
  writePartnerToFirestoreRest,
} from './firebaseCargo.ts';
import {
  deletePartnerById,
  findCargoCredentialByEmail,
  findCargoCredentialByIdentifier,
  findCargoCredentialByPartnerId,
  findCargoCredentialByUid,
  getAllCargoCredentials,
  getAllPartners,
  getPartnerById,
  savePartner,
  updatePartnerById,
  upsertCargoCredential,
} from './storage.ts';
import { resolveCallerAdmin } from './adminHandlers.ts';

export function buildCargoUserPayload(partner: CargoPartner, identifierOrEmail: string, uidOverride?: string) {
  const cleanContactEmail = partner.contacts?.email || '';
  const displayEmail = identifierOrEmail.includes('@')
    ? identifierOrEmail
    : cleanContactEmail || identifierOrEmail;
  return {
    id: uidOverride || partner.ownerUid || `cargo-${partner.id}`,
    name: partner.shortName || partner.name,
    email: displayEmail,
    avatarUrl: partner.logoUrl || DEFAULT_CARGO_LOGO_URL,
    bio: partner.tagline || partner.description,
    isVerified: partner.subscriptionTier === 'cargo_partner',
    authProvider: 'cargo_token' as const,
    role: 'cargo' as const,
    cargoPartnerId: partner.id,
    contacts: {
      whatsapp: partner.contacts?.whatsapp?.[0]?.value || '',
      viber: partner.contacts?.viber?.[0]?.value || '',
      facebook: partner.contacts?.facebook?.[0]?.url || '',
      phone: partner.contacts?.phones?.[0]?.number || '',
      preferred: 'whatsapp' as const,
    },
    createdAt: partner.createdAt || new Date().toISOString(),
    memberSince: (partner.createdAt || new Date().toISOString()).slice(0, 10),
  };
}

export function buildAuthenticatedCargoPartnerResponse(
  partner: CargoPartner,
  opts?: { accountEmail?: string; accountUsername?: string; hasAccount?: boolean }
) {
  const accountEmail = opts?.accountEmail ?? partner.accountEmail ?? '';
  const accountUsername = opts?.accountUsername ?? partner.accountUsername ?? '';
  const hasAccount = Boolean(opts?.hasAccount || partner.hasAccount || partner.ownerUid || accountEmail || accountUsername);
  return {
    ...sanitizeCargoPartnerForPublic(partner),
    ...(accountEmail ? { accountEmail } : {}),
    ...(accountUsername ? { accountUsername } : {}),
    ...(hasAccount ? { hasAccount: true } : {}),
    ...(partner.ownerUid ? { ownerUid: partner.ownerUid } : {}),
  };
}

function hasKvStorageConfigured(): boolean {
  return Boolean(
    (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.VERCEL_KV_REST_API_URL) &&
      (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.VERCEL_KV_REST_API_TOKEN)
  );
}

export function hasDurableServerStorage(): boolean {
  return hasKvStorageConfigured() || process.env.VERCEL !== '1';
}

/**
 * Provisions a fresh Firebase Auth user for a Cargo Service using revisioned synthetic emails
 * when needed so usernames, email changes, or password resets never collide on stale Firebase users.
 */
export async function provisionFirebaseAuthForPartner(params: {
  partnerId: string;
  preferredKind: 'email' | 'username';
  preferredValue: string;
  password: string;
  startingRevision: number;
  allowDirectEmail: boolean;
}): Promise<
  | { ok: true; uid: string; idToken: string; authEmail: string; authRevision: number }
  | { ok: false; status: number; error: string }
> {
  if (params.allowDirectEmail && params.preferredKind === 'email') {
    const directRes = await firebaseSignUpWithEmailPassword(params.preferredValue, params.password);
    if (directRes.ok && directRes.data) {
      return {
        ok: true,
        uid: directRes.data.localId,
        idToken: directRes.data.idToken,
        authEmail: directRes.data.email,
        authRevision: 0,
      };
    }
    if (directRes.code && !directRes.code.includes('EMAIL_EXISTS')) {
      return { ok: false, status: directRes.status, error: directRes.error || 'Failed to provision Firebase account' };
    }
  }

  let rev = Math.max(1, params.startingRevision);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidateEmail = buildRevisionAuthEmail(params.partnerId, rev);
    const revRes = await firebaseSignUpWithEmailPassword(candidateEmail, params.password);
    if (revRes.ok && revRes.data) {
      return {
        ok: true,
        uid: revRes.data.localId,
        idToken: revRes.data.idToken,
        authEmail: candidateEmail,
        authRevision: rev,
      };
    }
    if (revRes.code && revRes.code.includes('EMAIL_EXISTS')) {
      rev += 1;
      continue;
    }
    return {
      ok: false,
      status: revRes.status,
      error: revRes.error || 'Failed to provision Cargo login credentials in Firebase Auth',
    };
  }

  return {
    ok: false,
    status: 409,
    error: 'Unable to allocate unique Cargo login revision. Please try again.',
  };
}

export async function handleGetPartners(req: any, res: any) {
  if (!checkRateLimit(req, 'partners-read', 120)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const [partners, creds] = await Promise.all([getAllPartners(), getAllCargoCredentials()]);
    const credPartnerIds = new Set(creds.map((c) => c.partnerId.toLowerCase()));
    return res.status(200).json(
      partners.map((p) => ({
        ...sanitizeCargoPartnerForPublic(p),
        hasAccount: Boolean(p.ownerUid || p.hasAccount || p.loginHash || credPartnerIds.has(p.id.toLowerCase())),
      }))
    );
  } catch (err) {
    console.error('Error fetching cargo services:', err);
    return res.status(500).json({ error: 'Failed to fetch cargo services' });
  }
}

export async function handleCargoRegister(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'cargo-register', 15)) {
    return res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
  }
  try {
    const { email, password, partner, error } = sanitizeCargoRegistrationInput(body);
    if (error || !email || !password || !partner) {
      return res.status(400).json({ error: error || 'Invalid registration payload' });
    }

    const loginHash = computeCargoLoginHash(email);
    const [allPartners, existingCred] = await Promise.all([
      getAllPartners({ forceRemoteSync: true }),
      findCargoCredentialByIdentifier(email),
    ]);

    const duplicatePartner = allPartners.find(
      (p) => !p.isDeleted && ((p.loginHash && p.loginHash === loginHash) || p.accountEmail?.toLowerCase() === email)
    );
    if (existingCred || duplicatePartner) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    }

    const existingIds = new Set(allPartners.filter((p) => !p.isDeleted).map((p) => p.id.toLowerCase()));
    if (existingIds.has(partner.id.toLowerCase())) {
      let suffix = 2;
      const base = partner.id.slice(0, 54);
      while (existingIds.has(`${base}-${suffix}`)) {
        suffix += 1;
      }
      partner.id = `${base}-${suffix}`;
    }

    const nowIso = new Date().toISOString();
    let ownerUid = `cargo-${partner.id}`;
    let firebaseIdToken = '';
    let authEmail = email;
    let authRevision = 0;

    if (!isFirestoreRestSyncDisabled()) {
      const signUpRes = await firebaseSignUpWithEmailPassword(email, password);
      if (!signUpRes.ok || !signUpRes.data) {
        return res.status(signUpRes.status).json({ error: signUpRes.error || 'Failed to create Firebase account' });
      }
      ownerUid = signUpRes.data.localId;
      firebaseIdToken = signUpRes.data.idToken;
      authEmail = signUpRes.data.email;
    }

    const partnerToSave: CargoPartner = {
      ...partner,
      subscriptionTier: 'free',
      freightModes: [],
      isDeleted: false,
      isActive: true,
      ownerUid,
      loginHash,
      authRevision,
      hasAccount: true,
      createdAt: partner.createdAt || nowIso,
      updatedAt: nowIso,
    };

    if (!isFirestoreRestSyncDisabled() && firebaseIdToken) {
      const fsPartnerRes = await writePartnerToFirestoreRest(partnerToSave, firebaseIdToken);
      if (!fsPartnerRes.ok) {
        if ((fsPartnerRes.status === 403 || fsPartnerRes.code === 'PERMISSION_DENIED') && hasDurableServerStorage()) {
          console.warn(
            `[cargo/register] Firestore partners write returned PERMISSION_DENIED; persisting "${partnerToSave.id}" via server storage.`
          );
        } else {
          await firebaseDeleteUserWithIdToken(firebaseIdToken);
          return res.status(fsPartnerRes.status >= 400 ? fsPartnerRes.status : 500).json({
            error:
              fsPartnerRes.code === 'PERMISSION_DENIED'
                ? 'Registration blocked by Firestore security rules. Please deploy updated firestore.rules and try again.'
                : fsPartnerRes.error || 'Failed to save cargo service profile in Firestore.',
          });
        }
      }

      if (fsPartnerRes.ok) {
        const fsAccountRes = await writeCargoAccountToFirestoreRest(
          {
            uid: ownerUid,
            partnerId: partnerToSave.id,
            identifier: email,
            email,
            loginHash,
            authRevision,
            authEmail,
            role: 'cargo',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          firebaseIdToken
        );
        if (!fsAccountRes.ok && fsAccountRes.code === 'PERMISSION_DENIED') {
          if (hasDurableServerStorage()) {
            console.warn(
              `[cargo/register] Firestore cargo_accounts write returned PERMISSION_DENIED; persisting "${partnerToSave.id}" via server storage.`
            );
          } else {
            await firebaseDeleteUserWithIdToken(firebaseIdToken);
            return res.status(403).json({
              error: 'Cargo account registration blocked by Firestore security rules. Please deploy updated firestore.rules.',
            });
          }
        }
      }
    }

    const savedPartner = await savePartner(partnerToSave);

    const credResult = await upsertCargoCredential({
      partnerId: savedPartner.id,
      email,
      identifier: email,
      uid: ownerUid,
      authRevision,
      authEmail,
      passwordHash: hashAdminPassword(password),
      firebaseManaged: true,
    });
    if (credResult.error || !credResult.credential) {
      return res.status(credResult.status || 400).json({ error: credResult.error || 'Failed to save credentials' });
    }

    const user = buildCargoUserPayload(savedPartner, email, ownerUid);
    const token =
      firebaseIdToken ||
      issueCargoSessionToken({
        uid: user.id,
        email,
        name: user.name,
        cargoPartnerId: savedPartner.id,
      });

    return res.status(201).json({
      token,
      authEmail,
      ...(firebaseIdToken ? { firebaseIdToken } : {}),
      user,
      partner: buildAuthenticatedCargoPartnerResponse(savedPartner, {
        accountEmail: email,
        hasAccount: true,
      }),
    });
  } catch (err) {
    console.error('Error registering cargo service:', err);
    return res.status(500).json({ error: 'Failed to create cargo service account' });
  }
}

export async function handleCargoLogin(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'cargo-login', 20)) {
    return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  }
  try {
    const rawIdentifier = body?.identifier ?? body?.username ?? body?.email ?? '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const norm = normalizeServerCargoLoginIdentifier(rawIdentifier);
    if (norm.kind === 'invalid' || !password) {
      return res.status(400).json({ error: norm.error || 'Login email or username and password are required' });
    }

    const identifier = norm.value;
    const loginHash = computeCargoLoginHash(identifier);

    const [allPartners, localCred] = await Promise.all([
      getAllPartners({ forceRemoteSync: true }),
      findCargoCredentialByIdentifier(identifier),
    ]);

    let partner: CargoPartner | null =
      allPartners.find((p) => !p.isDeleted && p.loginHash === loginHash) ||
      (localCred ? allPartners.find((p) => !p.isDeleted && p.id.toLowerCase() === localCred.partnerId.toLowerCase()) || null : null);

    if (!partner && localCred) {
      partner = await getPartnerById(localCred.partnerId);
    }

    if (!partner || partner.isDeleted) {
      // Fallback: check local credential offline or reject invalid login
      return res.status(401).json({ error: 'Invalid cargo service login email/username or password' });
    }

    let firebaseIdToken = '';
    let uid = partner.ownerUid || localCred?.uid || `cargo-${partner.id}`;
    let authEmail =
      localCred?.authEmail ||
      (typeof partner.authRevision === 'number' && partner.authRevision >= 1
        ? buildRevisionAuthEmail(partner.id, partner.authRevision)
        : norm.kind === 'email'
        ? identifier
        : '');

    let authenticatedViaFirebase = false;

    if (!isFirestoreRestSyncDisabled()) {
      const candidateEmails: string[] = [];
      if (authEmail) candidateEmails.push(authEmail);
      if (typeof partner.authRevision === 'number' && partner.authRevision >= 1) {
        const revEmail = buildRevisionAuthEmail(partner.id, partner.authRevision);
        if (!candidateEmails.includes(revEmail)) candidateEmails.push(revEmail);
      }
      if (norm.kind === 'email' && !candidateEmails.includes(identifier)) {
        candidateEmails.push(identifier);
      }

      for (const candidate of candidateEmails) {
        const signInRes = await firebaseSignInWithEmailPassword(candidate, password);
        if (signInRes.ok && signInRes.data) {
          // Enforce ownerUid pinning if partner specifies an ownerUid
          if (partner.ownerUid && partner.ownerUid !== signInRes.data.localId) {
            continue;
          }
          authenticatedViaFirebase = true;
          firebaseIdToken = signInRes.data.idToken;
          uid = signInRes.data.localId;
          authEmail = signInRes.data.email;
          break;
        }
      }
    }

    if (!authenticatedViaFirebase) {
      if (!localCred || !verifyAdminPassword(password, localCred.passwordHash)) {
        return res.status(401).json({ error: 'Invalid cargo service login email/username or password' });
      }
    }

    let accountEmail = norm.kind === 'email' ? identifier : localCred?.email || '';
    let accountUsername = norm.kind === 'username' ? identifier : localCred?.username || partner.accountUsername || '';
    if (firebaseIdToken) {
      const fsAccount = await fetchCargoAccountFromFirestoreRest(uid, firebaseIdToken);
      if (fsAccount) {
        if (fsAccount.email) accountEmail = fsAccount.email;
        if (fsAccount.username) accountUsername = fsAccount.username;
      }
    }

    // Refresh local credential cache so container-local operations also stay aligned
    await upsertCargoCredential({
      partnerId: partner.id,
      email: accountEmail || identifier,
      ...(accountUsername ? { username: accountUsername } : {}),
      identifier,
      uid,
      authRevision: partner.authRevision ?? 0,
      ...(authEmail ? { authEmail } : {}),
      passwordHash: hashAdminPassword(password),
      firebaseManaged: true,
    });

    const user = buildCargoUserPayload(partner, accountEmail || accountUsername || identifier, uid);
    const token =
      firebaseIdToken ||
      issueCargoSessionToken({
        uid: user.id,
        email: accountEmail || identifier,
        name: user.name,
        cargoPartnerId: partner.id,
      });

    return res.status(200).json({
      token,
      ...(firebaseIdToken && authEmail ? { authEmail } : {}),
      ...(firebaseIdToken ? { firebaseIdToken } : {}),
      user,
      partner: buildAuthenticatedCargoPartnerResponse(partner, {
        accountEmail: accountEmail || undefined,
        accountUsername: accountUsername || undefined,
        hasAccount: true,
      }),
    });
  } catch (err) {
    console.error('Error signing into cargo service:', err);
    return res.status(500).json({ error: 'Failed to sign in' });
  }
}

export async function handleCargoMe(req: any, res: any) {
  if (!checkRateLimit(req, 'cargo-read', 60)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const caller = await resolveCargoCaller(req.headers?.authorization);
    if (!caller) {
      return res.status(401).json({ error: 'Cargo service authentication required' });
    }
    const { partner, cargoAccount, authUser } = caller;
    const localCred = (await findCargoCredentialByPartnerId(partner.id)) || (await findCargoCredentialByUid(authUser.uid));
    const accountEmail = cargoAccount?.email || localCred?.email || authUser.email || '';
    const accountUsername = cargoAccount?.username || localCred?.username || partner.accountUsername || '';
    const displayIdentifier = cargoAccount?.identifier || accountUsername || accountEmail;

    return res.status(200).json({
      user: buildCargoUserPayload(partner, displayIdentifier, authUser.uid),
      partner: buildAuthenticatedCargoPartnerResponse(partner, {
        accountEmail: accountEmail || undefined,
        accountUsername: accountUsername || undefined,
        hasAccount: true,
      }),
    });
  } catch (err) {
    console.error('Error loading cargo profile:', err);
    return res.status(500).json({ error: 'Failed to load cargo service profile' });
  }
}

export async function handlePatchCargoMe(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'cargo-write', 30)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const caller = await resolveCargoCaller(req.headers?.authorization);
    if (!caller) {
      return res.status(401).json({ error: 'Cargo service authentication required' });
    }

    const { partner: existing, cargoAccount, authUser, bearerToken } = caller;
    const { partner, error, statusCode } = sanitizeCargoPartnerOwnerUpdate(existing, body);
    if (error || !partner) {
      return res.status(statusCode || 400).json({ error: error || 'Invalid cargo service update payload' });
    }

    if (!isFirestoreRestSyncDisabled() && isFirebaseJwtToken(bearerToken)) {
      const fsRes = await writePartnerToFirestoreRest(partner, bearerToken);
      if (!fsRes.ok) {
        if (!hasDurableServerStorage()) {
          const status = fsRes.status === 403 || fsRes.status === 400 ? fsRes.status : 502;
          return res.status(status).json({
            error: fsRes.error || 'Failed to update Cargo Service in Firestore.',
          });
        }
        console.warn('[Firestore] Cargo self-update sync warning:', fsRes.status, fsRes.error);
      }
    }

    const saved = (await updatePartnerById(existing.id, partner)) || partner;
    const localCred = await findCargoCredentialByPartnerId(saved.id);
    const accountEmail = cargoAccount?.email || localCred?.email || authUser.email || '';
    const accountUsername = cargoAccount?.username || localCred?.username || saved.accountUsername || '';
    const displayIdentifier = cargoAccount?.identifier || accountUsername || accountEmail;

    return res.status(200).json({
      user: buildCargoUserPayload(saved, displayIdentifier, authUser.uid),
      partner: buildAuthenticatedCargoPartnerResponse(saved, {
        accountEmail: accountEmail || undefined,
        accountUsername: accountUsername || undefined,
        hasAccount: true,
      }),
    });
  } catch (err) {
    console.error('Error updating own cargo service:', err);
    return res.status(500).json({ error: 'Failed to update cargo service profile' });
  }
}

export async function handleCargoChangePassword(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'cargo-write', 15)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const caller = await resolveCargoCaller(req.headers?.authorization);
    if (!caller) {
      return res.status(401).json({ error: 'Cargo service authentication required' });
    }

    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 8 and 128 characters' });
    }

    const { partner, cargoAccount, authUser } = caller;
    const localCred = (await findCargoCredentialByPartnerId(partner.id)) || (await findCargoCredentialByUid(authUser.uid));
    const authEmail =
      cargoAccount?.authEmail ||
      localCred?.authEmail ||
      (typeof partner.authRevision === 'number' && partner.authRevision >= 1
        ? buildRevisionAuthEmail(partner.id, partner.authRevision)
        : cargoAccount?.email || localCred?.email || '');

    let newFirebaseToken = '';

    if (!isFirestoreRestSyncDisabled() && authEmail) {
      const verifyRes = await firebaseSignInWithEmailPassword(authEmail, currentPassword);
      if (!verifyRes.ok || !verifyRes.data) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }
      const updateRes = await firebaseUpdatePasswordWithIdToken(verifyRes.data.idToken, newPassword);
      if (!updateRes.ok || !updateRes.data) {
        return res.status(updateRes.status || 400).json({ error: updateRes.error || 'Failed to update Firebase password' });
      }
      newFirebaseToken = updateRes.data.idToken;
    } else {
      if (!localCred || !verifyAdminPassword(currentPassword, localCred.passwordHash)) {
        return res.status(401).json({ error: 'Incorrect current password' });
      }
    }

    const credResult = await upsertCargoCredential({
      partnerId: partner.id,
      email: cargoAccount?.email || localCred?.email || cargoAccount?.identifier || authEmail,
      username: cargoAccount?.username || localCred?.username,
      identifier: cargoAccount?.identifier || localCred?.identifier || cargoAccount?.username || cargoAccount?.email,
      uid: authUser.uid,
      authRevision: partner.authRevision ?? localCred?.authRevision ?? 0,
      authEmail,
      passwordHash: hashAdminPassword(newPassword),
      firebaseManaged: true,
    });
    if (credResult.error) {
      return res.status(credResult.status || 400).json({ error: credResult.error });
    }
    return res.status(200).json({
      success: true,
      ...(newFirebaseToken ? { token: newFirebaseToken } : {}),
    });
  } catch (err) {
    console.error('Error updating cargo password:', err);
    return res.status(500).json({ error: 'Failed to update password' });
  }
}

export async function handleCreatePartner(req: any, res: any, body: any) {
  if (!checkRateLimit(req, 'partners-write', 30)) {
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

    const { partner, error } = sanitizeCargoPartnerInput(body);
    if (error || !partner) {
      return res.status(400).json({ error: error || 'Invalid cargo service payload' });
    }

    const explicitIdProvided = typeof body?.id === 'string' && body.id.trim().length > 0;
    const allPartners = await getAllPartners({ forceRemoteSync: true });
    const existing = allPartners.find((p) => p.id.toLowerCase() === partner.id.toLowerCase()) || null;
    if (existing && !existing.isDeleted) {
      if (explicitIdProvided) {
        return res.status(409).json({ error: `A cargo service with ID "${partner.id}" already exists` });
      }
      const existingIds = new Set(allPartners.filter((p) => !p.isDeleted).map((p) => p.id.toLowerCase()));
      let suffix = 2;
      const base = partner.id.slice(0, 54);
      while (existingIds.has(`${base}-${suffix}`)) {
        suffix += 1;
      }
      partner.id = `${base}-${suffix}`;
    }

    const rawLogin = body?.accountIdentifier ?? body?.accountUsername ?? body?.accountEmail ?? '';
    const accountPassword = typeof body?.accountPassword === 'string' ? body.accountPassword : '';
    const hasLoginInput = Boolean(sanitizeText(rawLogin, 160)) || Boolean(accountPassword);

    let normIdentifier: ReturnType<typeof normalizeServerCargoLoginIdentifier> | null = null;
    let loginHash = '';
    if (hasLoginInput) {
      normIdentifier = normalizeServerCargoLoginIdentifier(rawLogin);
      if (normIdentifier.kind === 'invalid' || normIdentifier.value === EXCLUSIVE_ADMIN_EMAIL) {
        return res.status(400).json({ error: normIdentifier.error || 'Valid non-admin cargo login email or username is required' });
      }
      if (!accountPassword || accountPassword.length < 8 || accountPassword.length > 128) {
        return res.status(400).json({ error: 'Cargo login password must be between 8 and 128 characters' });
      }
      loginHash = computeCargoLoginHash(normIdentifier.value);
      const dupPartner = allPartners.find((p) => !p.isDeleted && p.loginHash === loginHash);
      const dupCred = await findCargoCredentialByIdentifier(normIdentifier.value);
      if (dupPartner || dupCred) {
        return res.status(409).json({ error: 'That login email or username is already assigned to another Cargo Service' });
      }
    }

    const adminBearer = extractBearerToken(req.headers?.authorization);
    let vendorIdToken = '';
    let nowIso = new Date().toISOString();

    if (hasLoginInput && normIdentifier && normIdentifier.kind !== 'invalid') {
      partner.loginHash = loginHash;
      partner.hasAccount = true;
      if (normIdentifier.kind === 'username') {
        partner.accountUsername = normIdentifier.value;
      }
      if (!isFirestoreRestSyncDisabled()) {
        const prov = await provisionFirebaseAuthForPartner({
          partnerId: partner.id,
          preferredKind: normIdentifier.kind,
          preferredValue: normIdentifier.value,
          password: accountPassword,
          startingRevision: 1,
          allowDirectEmail: true,
        });
        if (!prov.ok) {
          return res.status(prov.status).json({ error: prov.error });
        }
        partner.ownerUid = prov.uid;
        partner.authRevision = prov.authRevision;
        vendorIdToken = prov.idToken;
      }
    }

    if (!isFirestoreRestSyncDisabled()) {
      const writeToken = isFirebaseJwtToken(adminBearer) ? adminBearer : vendorIdToken;
      if (writeToken) {
        const fsRes = await writePartnerToFirestoreRest(partner, writeToken);
        if (!fsRes.ok) {
          if (!hasDurableServerStorage()) {
            const status = fsRes.status === 403 || fsRes.status === 400 ? fsRes.status : 502;
            return res.status(status).json({
              error: fsRes.error || 'Failed to create Cargo Service in Firestore.',
            });
          }
          console.warn('[Firestore] Create partner sync warning:', fsRes.status, fsRes.error);
        }
      }
      if (partner.ownerUid && normIdentifier && (isFirebaseJwtToken(adminBearer) || vendorIdToken)) {
        await writeCargoAccountToFirestoreRest(
          {
            uid: partner.ownerUid,
            partnerId: partner.id,
            identifier: normIdentifier.value,
            ...(normIdentifier.kind === 'email' ? { email: normIdentifier.value } : { username: normIdentifier.value }),
            loginHash,
            authRevision: partner.authRevision ?? 0,
            authEmail:
              partner.authRevision && partner.authRevision >= 1
                ? buildRevisionAuthEmail(partner.id, partner.authRevision)
                : normIdentifier.value,
            role: 'cargo',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          isFirebaseJwtToken(adminBearer) ? adminBearer : vendorIdToken
        );
      }
    }

    const saved = await savePartner(partner);
    let credentialSummary: any = null;
    if (hasLoginInput && normIdentifier && accountPassword) {
      const authEmail =
        saved.authRevision && saved.authRevision >= 1
          ? buildRevisionAuthEmail(saved.id, saved.authRevision)
          : normIdentifier.kind === 'email'
          ? normIdentifier.value
          : '';
      const credRes = await upsertCargoCredential({
        partnerId: saved.id,
        email: normIdentifier.kind === 'email' ? normIdentifier.value : normIdentifier.value,
        ...(normIdentifier.kind === 'username' ? { username: normIdentifier.value } : {}),
        identifier: normIdentifier.value,
        uid: saved.ownerUid,
        authRevision: saved.authRevision ?? 0,
        authEmail,
        passwordHash: hashAdminPassword(accountPassword),
        firebaseManaged: true,
      });
      if (credRes.credential) {
        credentialSummary = {
          partnerId: credRes.credential.partnerId,
          email: credRes.credential.email,
          username: credRes.credential.username,
          identifier: credRes.credential.identifier || credRes.credential.username || credRes.credential.email,
          uid: credRes.credential.uid,
          hasPassword: Boolean(credRes.credential.passwordHash),
          updatedAt: credRes.credential.updatedAt,
        };
      }
    }

    return res.status(201).json({
      partner: buildAuthenticatedCargoPartnerResponse(saved, {
        accountEmail: normIdentifier?.kind === 'email' ? normIdentifier.value : undefined,
        accountUsername: normIdentifier?.kind === 'username' ? normIdentifier.value : undefined,
        hasAccount: Boolean(credentialSummary?.hasPassword || saved.ownerUid),
      }),
      credentialSummary,
    });
  } catch (err) {
    console.error('Error creating cargo service:', err);
    return res.status(500).json({ error: 'Failed to create cargo service' });
  }
}

export async function handleUpdatePartner(req: any, res: any, body: any, rawIdParam?: string) {
  if (!checkRateLimit(req, 'partners-write', 30)) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  try {
    const rawHeader = req.headers?.authorization;
    const authUser = await verifyRequestAuth(rawHeader);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { isAdmin } = await resolveCallerAdmin(authUser);
    const id = String(rawIdParam || req.params?.id || req.query?.id || body?.id || '')
      .trim()
      .toLowerCase();
    if (!isValidPartnerId(id)) {
      return res.status(400).json({ error: 'Valid cargo service ID is required' });
    }

    let isCargoOwner = Boolean(authUser.isCargoSession && authUser.cargoPartnerId === id);
    let resolvedCaller = null;
    if (!isAdmin && !isCargoOwner) {
      resolvedCaller = await resolveCargoCaller(rawHeader);
      isCargoOwner = Boolean(resolvedCaller && resolvedCaller.partnerId === id);
    }

    if (!isAdmin && !isCargoOwner) {
      return res.status(403).json({ error: 'Forbidden: you do not have permission to edit this cargo service' });
    }

    const existing = await getPartnerById(id);

    if (!isAdmin && isCargoOwner) {
      if (!existing || existing.isDeleted) {
        return res.status(404).json({ error: 'Cargo service not found' });
      }
      const ownerRes = sanitizeCargoPartnerOwnerUpdate(existing, body);
      if (ownerRes.error || !ownerRes.partner) {
        return res.status(ownerRes.statusCode || 400).json({ error: ownerRes.error || 'Invalid cargo service payload' });
      }
      if (!isFirestoreRestSyncDisabled() && isFirebaseJwtToken(rawHeader)) {
        const fsRes = await writePartnerToFirestoreRest(ownerRes.partner, rawHeader);
        if (!fsRes.ok) {
          if (!hasDurableServerStorage()) {
            const status = fsRes.status === 403 || fsRes.status === 400 ? fsRes.status : 502;
            return res.status(status).json({
              error: fsRes.error || 'Failed to save Cargo Service in Firestore.',
            });
          }
          console.warn('[Firestore] Owner partner update sync warning:', fsRes.status, fsRes.error);
        }
      }
      const saved = (await updatePartnerById(id, ownerRes.partner)) || ownerRes.partner;
      const cred = await findCargoCredentialByPartnerId(id);
      return res.status(200).json(
        buildAuthenticatedCargoPartnerResponse(saved, {
          accountEmail: cred?.email || resolvedCaller?.cargoAccount?.email,
          accountUsername: cred?.username || resolvedCaller?.cargoAccount?.username || saved.accountUsername,
          hasAccount: Boolean(cred || saved.ownerUid),
        })
      );
    }

    const { partner, error } = sanitizeCargoPartnerInput({ ...(body || {}), id }, existing);
    if (error || !partner) {
      return res.status(400).json({ error: error || 'Invalid cargo service payload' });
    }

    if (!isFirestoreRestSyncDisabled() && isFirebaseJwtToken(rawHeader)) {
      const fsRes = await writePartnerToFirestoreRest(partner, rawHeader);
      if (!fsRes.ok) {
        if (!hasDurableServerStorage()) {
          const status = fsRes.status === 403 || fsRes.status === 400 ? fsRes.status : 502;
          return res.status(status).json({
            error: fsRes.error || 'Failed to save Cargo Service update in Firestore.',
          });
        }
        console.warn('[Firestore] Admin partner update sync warning:', fsRes.status, fsRes.error);
      }
    }
    const saved = (await updatePartnerById(id, partner)) || partner;
    const cred = await findCargoCredentialByPartnerId(id);
    return res.status(200).json(
      buildAuthenticatedCargoPartnerResponse(saved, {
        accountEmail: cred?.email,
        accountUsername: cred?.username || saved.accountUsername,
        hasAccount: Boolean(cred?.passwordHash || saved.ownerUid),
      })
    );
  } catch (err) {
    console.error('Error updating cargo service:', err);
    return res.status(500).json({ error: 'Failed to update cargo service' });
  }
}

export async function handleDeletePartner(req: any, res: any, body: any, rawIdParam?: string) {
  if (!checkRateLimit(req, 'partners-write', 30)) {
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

    const id = String(rawIdParam || req.params?.id || req.query?.id || body?.id || '')
      .trim()
      .toLowerCase();
    if (!isValidPartnerId(id)) {
      return res.status(400).json({ error: 'Valid cargo service ID is required' });
    }

    const deleted = await deletePartnerById(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Cargo service not found' });
    }
    if (!isFirestoreRestSyncDisabled() && isFirebaseJwtToken(req.headers?.authorization)) {
      await deletePartnerInFirestoreRest(id, req.headers?.authorization);
    }
    return res.status(200).json({ success: true, id });
  } catch (err) {
    console.error('Error deleting cargo service:', err);
    return res.status(500).json({ error: 'Failed to delete cargo service' });
  }
}
