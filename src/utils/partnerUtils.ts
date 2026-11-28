import type { CargoPartner } from '../types/partner';

function parseUpdatedTime(partner?: CargoPartner | null): number {
  if (!partner) return 0;
  const raw = partner.updatedAt || partner.createdAt || '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Resolves a unique lowercase partner slug ID that does not collide with
 * any existing non-deleted Cargo Partner.
 */
export function ensureUniquePartnerId(
  preferredIdOrName: string,
  existingPartners: readonly CargoPartner[]
): string {
  const existingIds = new Set(
    (existingPartners || [])
      .filter((p) => p && !p.isDeleted)
      .map((p) => p.id.trim().toLowerCase())
  );

  const cleanBase = preferredIdOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  const base = cleanBase.length >= 3 ? cleanBase : `partner-${Date.now().toString(36)}`;
  if (!existingIds.has(base)) {
    return base;
  }

  let suffix = 2;
  while (existingIds.has(`${base.slice(0, 54)}-${suffix}`)) {
    suffix += 1;
  }
  return `${base.slice(0, 54)}-${suffix}`;
}

export interface MergeCargoPartnersOptions {
  defaults?: readonly CargoPartner[];
  localPartners?: readonly CargoPartner[];
  serverPartners?: readonly CargoPartner[];
  firestorePartners?: readonly CargoPartner[];
  deletedIds?: readonly string[];
}

/**
 * Safely merges Cargo Partners from static defaults (e.g. Khint Power),
 * browser cache, server API, and Firestore without ever letting a partial
 * collection (such as Firestore containing only newly added partners) wipe
 * out previous or default Cargo Partners.
 */
export function mergeCargoPartnerLists({
  defaults = [],
  localPartners = [],
  serverPartners = [],
  firestorePartners = [],
  deletedIds = [],
}: MergeCargoPartnersOptions): CargoPartner[] {
  const tombstones = new Set<string>(
    (deletedIds || []).map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const byId = new Map<string, CargoPartner>();
  const defaultOrder = new Map<string, number>();

  defaults.forEach((partner, idx) => {
    if (!partner?.id) return;
    const key = partner.id.trim().toLowerCase();
    defaultOrder.set(key, idx);
    byId.set(key, { ...partner, isActive: partner.isActive !== false });
  });

  const applyLayer = (list: readonly CargoPartner[], preferLayerOnTie: boolean) => {
    for (const raw of list || []) {
      if (!raw || !raw.id) continue;
      const key = raw.id.trim().toLowerCase();
      if (raw.isDeleted) {
        tombstones.add(key);
        byId.delete(key);
        continue;
      }
      if (tombstones.has(key)) {
        continue;
      }

      const normalized: CargoPartner = {
        ...raw,
        id: raw.id.trim().toLowerCase(),
        isActive: raw.isActive !== false,
      };

      const existing = byId.get(key);
      if (!existing) {
        byId.set(key, normalized);
        continue;
      }

      const existingTime = parseUpdatedTime(existing);
      const incomingTime = parseUpdatedTime(normalized);

      if (incomingTime > existingTime || (incomingTime === existingTime && preferLayerOnTie)) {
        byId.set(key, normalized);
      }
    }
  };

  applyLayer(localPartners, false);
  applyLayer(serverPartners, true);
  applyLayer(firestorePartners, true);

  for (const deadId of tombstones) {
    byId.delete(deadId);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const keyA = a.id.toLowerCase();
    const keyB = b.id.toLowerCase();
    const defA = defaultOrder.has(keyA) ? defaultOrder.get(keyA)! : Number.MAX_SAFE_INTEGER;
    const defB = defaultOrder.has(keyB) ? defaultOrder.get(keyB)! : Number.MAX_SAFE_INTEGER;
    if (defA !== defB) return defA - defB;

    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    return a.name.localeCompare(b.name);
  });
}

export function arePartnerListsEquivalent(
  a: readonly CargoPartner[],
  b: readonly CargoPartner[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id || a[i].updatedAt !== b[i].updatedAt || a[i].name !== b[i].name || a[i].isActive !== b[i].isActive) {
      return false;
    }
  }
  return true;
}
