import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countryOf, isWrittenAsPlace, placeName, regionsOf, stateOf } from './places.ts';

test('a country is known by its codes, its names in several languages and what people call it', () => {
  for (const [code, ...names] of [
    ['DE', 'DE', 'de', 'DEU', 'Germany', 'Deutschland', 'Allemagne', 'Niemcy', 'Germania'],
    ['GB', 'UK', 'U.K.', 'Great Britain', 'England', 'United Kingdom', 'GB-ENG'],
    ['US', 'USA', 'U.S.A.', 'United States', 'United States of America', 'The United States', 'US-CA'],
    ['CI', "Côte d'Ivoire", 'Cote d’Ivoire', 'Ivory Coast'], ['TR', 'Turkey', 'Türkiye'], ['CZ', 'Czech Republic', 'Czechia'],
    ['LC', 'St. Lucia', 'Saint Lucia'], ['BA', 'Bosnia and Herzegovina', 'Bosnia & Herzegovina'], ['NL', 'Holland', 'The Netherlands'],
    ['KR', 'South Korea', 'Korea, South', 'Republic of Korea'], ['CD', 'DR Congo', 'Democratic Republic of the Congo'], ['XK', 'Kosovo'],
  ]) for (const name of names) assert.equal(countryOf(name), code, name);
  for (const none of ['Atlantis', 'EMEA', 'APAC', 'Europe', '', null, undefined, 12, 'EU']) assert.equal(countryOf(none), null, String(none));
});

test('a state is known by its code and its name', () => {
  assert.deepEqual(['TX', 'texas', 'New York', 'N.Y.', 'US-CA', 'Washington, DC', 'Ontario', null].map(stateOf), ['TX', 'TX', 'NY', 'NY', 'CA', 'DC', null, null]);
});

test('what the values are places of: CA, DE and IN are both', () => {
  assert.deepEqual(regionsOf(['CA', 'NY', 'TX']), ['us_states']);
  assert.deepEqual(regionsOf(['CA', 'DE', 'IN']), ['world_countries', 'us_states']);
  assert.deepEqual(regionsOf(['Georgia', 'Texas', 'Ohio']), ['us_states']);
  assert.deepEqual(regionsOf(['Nordics', 'EMEA', 'APAC']), []);
  assert.deepEqual(regionsOf([null, '']), []);
});

test('a word with the letters of a code is no place, and a place has its English name', () => {
  assert.deepEqual(['DE', 'Germany', 'de', 'it', 'no'].map((v) => isWrittenAsPlace('world_countries', v)), [true, true, false, false, false]);
  assert.deepEqual([placeName('world_countries', 'GB'), placeName('us_states', 'NY')], ['United Kingdom', 'New York']);
});
