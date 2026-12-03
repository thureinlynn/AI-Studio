import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTRIES,
  findCountryByName,
  filterCountries,
  getActiveCountrySegment,
  getPreloadedCountryOptions,
  insertCountryIntoRegionsText,
  parseCommaSeparatedCountries,
  removeCountryFromRegionsText,
} from '../data/countries';

test('COUNTRIES contains unique codes and names with flags', () => {
  assert.ok(COUNTRIES.length >= 190);
  const codes = new Set(COUNTRIES.map((c) => c.code));
  assert.equal(codes.size, COUNTRIES.length);
  for (const country of COUNTRIES) {
    assert.ok(country.code.length === 2);
    assert.ok(country.name.length > 0);
    assert.ok(country.flag.length > 0);
  }
});

test('findCountryByName finds Thailand and Myanmar case-insensitively', () => {
  const th = findCountryByName('  thailand ');
  assert.equal(th?.code, 'TH');
  assert.equal(th?.name, 'Thailand');
  assert.equal(th?.flag, '🇹🇭');

  const mm = findCountryByName('Myanmar');
  assert.equal(mm?.code, 'MM');
  assert.equal(mm?.flag, '🇲🇲');

  assert.equal(findCountryByName(''), undefined);
});

test('findCountryByName resolves aliases, emojis, parenthetical names, diacritics, and typos to exact flags', () => {
  assert.equal(findCountryByName('Burma')?.code, 'MM');
  assert.equal(findCountryByName('Myanmar (Burma)')?.code, 'MM');
  assert.equal(findCountryByName('🇹🇭 Thailand')?.code, 'TH');
  assert.equal(findCountryByName('Czech Republic')?.code, 'CZ');
  assert.equal(findCountryByName('Holland')?.code, 'NL');
  assert.equal(findCountryByName('Viet Nam')?.code, 'VN');
  assert.equal(findCountryByName('U.S.A.')?.code, 'US');
  assert.equal(findCountryByName('U.K.')?.code, 'GB');
  assert.equal(findCountryByName('S. Korea')?.code, 'KR');
  assert.equal(findCountryByName('Türkiye')?.code, 'TR');
  assert.equal(findCountryByName('Thailnd')?.code, 'TH');
  assert.equal(findCountryByName('Singpore')?.code, 'SG');
});

test('findCountryByName resolves city names and airport codes to country options', () => {
  const bangkok = findCountryByName('Bangkok');
  assert.equal(bangkok?.code, 'TH');

  const yangon = findCountryByName('Yangon');
  assert.equal(yangon?.code, 'MM');

  const dubai = findCountryByName('Dubai');
  assert.equal(dubai?.code, 'AE');

  const tokyo = findCountryByName('Tokyo');
  assert.equal(tokyo?.code, 'JP');
});

test('filterCountries ranks best matches first for codes, aliases, prefixes, and typos', () => {
  assert.equal(filterCountries('').length, COUNTRIES.length);
  const myanmarMatches = filterCountries('myan');
  assert.equal(myanmarMatches[0]?.name, 'Myanmar');

  const sgMatches = filterCountries('SG');
  assert.equal(sgMatches[0]?.name, 'Singapore');

  // Previously 'uk' matched Ukraine instead of United Kingdom, and 'us' put Australia before US
  assert.equal(filterCountries('uk')[0]?.code, 'GB');
  assert.equal(filterCountries('us')[0]?.code, 'US');
  assert.equal(filterCountries('korea')[0]?.code, 'KR');
  assert.equal(filterCountries('thailnd')[0]?.code, 'TH');
});

test('getPreloadedCountryOptions & comma-separated helpers support tap-to-choose editing without duplicates', () => {
  const popular = getPreloadedCountryOptions('', 6);
  assert.equal(popular.length, 6);
  assert.equal(popular[0]?.code, 'MM');
  assert.equal(popular[1]?.code, 'TH');

  const active = getActiveCountrySegment('Myanmar, uk', 11);
  assert.equal(active.query, 'uk');

  const inserted = insertCountryIntoRegionsText('Myanmar, uk', 'United Kingdom', 11);
  assert.equal(inserted.nextText, 'Myanmar, United Kingdom, ');

  // Selecting an already present country avoids duplicates
  const deduped = insertCountryIntoRegionsText('Myanmar, Thailand, myan', 'Myanmar', 23);
  assert.deepEqual(parseCommaSeparatedCountries(deduped.nextText), ['Myanmar', 'Thailand']);

  const removed = removeCountryFromRegionsText('Myanmar, Thailand, Singapore', 1);
  assert.equal(removed, 'Myanmar, Singapore');
});

