import type { CargoPartner } from '../src/types/partner.ts';
import { getFirebaseProjectId, sanitizeCargoPartnerInput } from './security.ts';

interface FirestoreValue {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string | number;
  doubleValue?: number;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDocumentResponse {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

interface FirestoreListResponse {
  documents?: FirestoreDocumentResponse[];
  nextPageToken?: string;
}

export function parseFirestoreValue(value: FirestoreValue | unknown): any {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as FirestoreValue;
  if (typeof v.stringValue === 'string') return v.stringValue;
  if (typeof v.booleanValue === 'boolean') return v.booleanValue;
  if (v.integerValue !== undefined) {
    const n = Number(v.integerValue);
    return Number.isFinite(n) ? n : String(v.integerValue);
  }
  if (typeof v.doubleValue === 'number') return v.doubleValue;
  if (typeof v.timestampValue === 'string') return v.timestampValue;
  if ('nullValue' in v) return null;
  if (v.arrayValue && typeof v.arrayValue === 'object') {
    const arr = Array.isArray(v.arrayValue.values) ? v.arrayValue.values : [];
    return arr.map(parseFirestoreValue).filter((item) => item !== undefined);
  }
  if (v.mapValue && typeof v.mapValue === 'object') {
    const fields = v.mapValue.fields || {};
    const out: Record<string, any> = {};
    for (const [k, fv] of Object.entries(fields)) {
      const parsed = parseFirestoreValue(fv);
      if (parsed !== undefined) {
        out[k] = parsed;
      }
    }
    return out;
  }
  return undefined;
}

export function parseFirestorePartnerDocument(
  doc: FirestoreDocumentResponse | null | undefined
): CargoPartner | null {
  if (!doc || typeof doc !== 'object' || !doc.fields) {
    return null;
  }

  const rawObj: Record<string, any> = {};
  for (const [key, fieldVal] of Object.entries(doc.fields)) {
    const parsed = parseFirestoreValue(fieldVal);
    if (parsed !== undefined) {
      rawObj[key] = parsed;
    }
  }

  const docId =
    typeof doc.name === 'string' && doc.name.includes('/')
      ? doc.name.split('/').pop()?.trim().toLowerCase() || ''
      : '';
  const resolvedId = (typeof rawObj.id === 'string' && rawObj.id.trim()) || docId;
  if (!resolvedId) return null;

  rawObj.id = resolvedId.toLowerCase();
  if (rawObj.isDeleted === true) {
    return {
      ...(rawObj as CargoPartner),
      id: rawObj.id,
      isActive: false,
      isDeleted: true,
    };
  }

  const { partner } = sanitizeCargoPartnerInput(rawObj);
  if (!partner) return null;

  return {
    ...partner,
    ...(typeof rawObj.ownerUid === 'string' && rawObj.ownerUid.trim()
      ? { ownerUid: rawObj.ownerUid.trim() }
      : {}),
    ...(typeof rawObj.loginHash === 'string' && rawObj.loginHash.trim()
      ? { loginHash: rawObj.loginHash.trim() }
      : {}),
    ...(typeof rawObj.authRevision === 'number' && Number.isFinite(rawObj.authRevision)
      ? { authRevision: rawObj.authRevision }
      : {}),
    ...(rawObj.hasAccount === true || (typeof rawObj.ownerUid === 'string' && rawObj.ownerUid.trim())
      ? { hasAccount: true }
      : {}),
    createdAt: typeof rawObj.createdAt === 'string' && rawObj.createdAt ? rawObj.createdAt : partner.createdAt,
    updatedAt: typeof rawObj.updatedAt === 'string' && rawObj.updatedAt ? rawObj.updatedAt : partner.updatedAt,
  };
}

const VALID_PARTNER_DOC_ID_RE = /^[a-z0-9][a-z0-9-_]{1,79}$/;

export async function fetchPartnerFromFirestoreRest(partnerId: string): Promise<CargoPartner | null> {
  const cleanId = partnerId.trim().toLowerCase();
  if (!VALID_PARTNER_DOC_ID_RE.test(cleanId)) return null;

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/partners/${encodeURIComponent(cleanId)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return null;
    const doc = (await res.json()) as FirestoreDocumentResponse;
    return parseFirestorePartnerDocument(doc);
  } catch {
    return null;
  }
}

export async function fetchAllPartnersFromFirestoreRest(): Promise<CargoPartner[]> {
  const projectId = getFirebaseProjectId();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/partners`;

  const collected: CargoPartner[] = [];
  let pageToken = '';
  let pages = 0;

  try {
    do {
      pages += 1;
      const url = `${baseUrl}?pageSize=50${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!res.ok) break;
      const body = (await res.json()) as FirestoreListResponse;
      const docs = Array.isArray(body.documents) ? body.documents : [];
      for (const doc of docs) {
        const parsed = parseFirestorePartnerDocument(doc);
        if (parsed) {
          collected.push(parsed);
        }
      }
      pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : '';
    } while (pageToken && pages < 10);
  } catch {
    // Return whatever was collected cleanly without crashing server startup or reads
  }

  return collected;
}
