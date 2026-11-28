import test from 'node:test';
import assert from 'node:assert/strict';
import { CARGO_PARTNERS } from '../data/cargoPartners';
import {
  arePartnerListsEquivalent,
  ensureUniquePartnerId,
  mergeCargoPartnerLists,
} from './partnerUtils';

test('mergeCargoPartnerLists preserves built-in Khint Power with all original data when Firestore only contains a newly created partner', () => {
  const newPartner = {
    ...CARGO_PARTNERS[0],
    id: 'test-cargo',
    name: 'Test cargo',
    shortName: 'Test cargo',
    tagline: 'Express Cargo',
    feedText: 'Express Cargo',
    description: 'New test partner description.',
    createdAt: '2026-11-28T18:47:39.352Z',
    updatedAt: '2026-11-28T18:47:39.352Z',
  };

  // Simulate Firestore returning ONLY the newly created partner
  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [],
    serverPartners: [],
    firestorePartners: [newPartner],
    deletedIds: [],
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'khint-power');
  assert.equal(merged[0].name, 'Khint Power International Trading Co.,Ltd.');
  assert.ok(merged[0].contacts.phones.length >= 2);
  assert.ok(merged[0].addresses.length >= 1);
  assert.ok(merged[0].announcements.length >= 2);
  assert.equal(merged[1].id, 'test-cargo');
  assert.equal(merged[1].name, 'Test cargo');
});

test('mergeCargoPartnerLists applies newer edits and respects explicit deletions', () => {
  const editedKhint = {
    ...CARGO_PARTNERS[0],
    tagline: 'Updated Tagline 2026',
    updatedAt: '2026-11-28T19:00:00.000Z',
  };
  const olderStaleLocal = {
    ...CARGO_PARTNERS[0],
    tagline: 'Stale Local Tagline',
    updatedAt: '2026-11-28T18:00:00.000Z',
  };
  const deletedSecond = {
    ...CARGO_PARTNERS[0],
    id: 'removed-cargo',
    name: 'Removed Cargo',
    isDeleted: true,
    updatedAt: '2026-11-28T19:05:00.000Z',
  };

  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [olderStaleLocal],
    serverPartners: [editedKhint],
    firestorePartners: [deletedSecond],
    deletedIds: [],
  });

  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'khint-power');
  assert.equal(merged[0].tagline, 'Updated Tagline 2026');

  // If built-in khint-power itself is tombstoned in Firestore, it stays deleted
  const withDeletedDefault = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    firestorePartners: [{ ...CARGO_PARTNERS[0], isDeleted: true }],
  });
  assert.equal(withDeletedDefault.length, 0);
});

test('ensureUniquePartnerId generates non-colliding slug IDs for duplicate names', () => {
  const existing = [
    CARGO_PARTNERS[0],
    { ...CARGO_PARTNERS[0], id: 'test-cargo', name: 'Test cargo' },
    { ...CARGO_PARTNERS[0], id: 'test-cargo-2', name: 'Test cargo' },
  ];

  assert.equal(ensureUniquePartnerId('Test cargo', existing), 'test-cargo-3');
  assert.equal(ensureUniquePartnerId('Brand New Cargo', existing), 'brand-new-cargo');
  assert.equal(
    arePartnerListsEquivalent([CARGO_PARTNERS[0]], [CARGO_PARTNERS[0]]),
    true
  );
  assert.equal(
    arePartnerListsEquivalent([CARGO_PARTNERS[0]], [{ ...CARGO_PARTNERS[0], name: 'Changed' }]),
    false
  );
});
