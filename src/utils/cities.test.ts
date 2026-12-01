import test from 'node:test';
import assert from 'node:assert/strict';
import { POPULAR_CITIES, filterCities, getCustomCityCandidate } from '../data/cities';

test('POPULAR_CITIES contains major global, US, and European hub cities without duplicates', () => {
  assert.ok(POPULAR_CITIES.length >= 90);
  const seen = new Set<string>();
  for (const city of POPULAR_CITIES) {
    assert.ok(city.city.length > 0);
    assert.ok(city.country.length > 0);
    const key = `${city.city.toLowerCase()}|${city.country.toLowerCase()}`;
    assert.equal(seen.has(key), false, `Duplicate city entry: ${key}`);
    seen.add(key);
  }

  // Verify key major US cities
  for (const usCity of ['New York', 'Chicago', 'Los Angeles', 'Dallas', 'Houston', 'Miami', 'Seattle', 'Boston', 'Atlanta', 'Washington, D.C.']) {
    assert.ok(
      POPULAR_CITIES.some((c) => c.city === usCity && c.country === 'United States'),
      `Missing US city: ${usCity}`
    );
  }

  // Verify key major European cities
  for (const euCity of ['London', 'Paris', 'Berlin', 'Munich', 'Rome', 'Milan', 'Madrid', 'Barcelona', 'Zurich', 'Vienna', 'Brussels', 'Dublin', 'Lisbon', 'Stockholm', 'Prague', 'Warsaw', 'Athens']) {
    assert.ok(
      POPULAR_CITIES.some((c) => c.city === euCity),
      `Missing European city: ${euCity}`
    );
  }
});

test('filterCities and getCustomCityCandidate handle preloaded matches and custom city names cleanly', () => {
  assert.equal(filterCities('').length, POPULAR_CITIES.length);
  const bangkokMatches = filterCities('bkk');
  assert.ok(bangkokMatches.some((c) => c.city === 'Bangkok'));

  const yangonMatches = filterCities('yangon');
  assert.ok(yangonMatches.some((c) => c.city === 'Yangon' && c.country === 'Myanmar'));

  const zurichMatches = filterCities('zrh');
  assert.ok(zurichMatches.some((c) => c.city === 'Zurich' && c.country === 'Switzerland'));

  // Fuzzy typo tolerance in city dropdown
  const typoBangkok = filterCities('Bangok');
  assert.ok(typoBangkok.some((c) => c.city === 'Bangkok'));
  const typoSingapore = filterCities('Singapor');
  assert.ok(typoSingapore.some((c) => c.city === 'Singapore'));

  assert.equal(getCustomCityCandidate(''), '');
  assert.equal(getCustomCityCandidate('Chicago'), '');
  assert.equal(getCustomCityCandidate('ord'), '');
  assert.equal(getCustomCityCandidate('  Boise  '), 'Boise');
});

