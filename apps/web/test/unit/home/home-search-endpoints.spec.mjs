import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHomeSearchQuery, deriveHomeSearchState } from '../../../src/features/home/services/home-search-state.ts';

test('URL restoration retains station precedence and location IDs with their labels', () => {
  const state = deriveHomeSearchState(new URLSearchParams('origin=Bến+A&destination=Tỉnh+B&fromStationId=11&fromLocationId=22&toLocationId=33'), false, '2099-01-01');
  assert.deepEqual(state.originEndpoint, { label: 'Bến A', stationId: 11 });
  assert.deepEqual(state.destinationEndpoint, { label: 'Tỉnh B', locationId: 33 });
});

test('URL restoration rejects invalid IDs and resets identities on a clean URL', () => {
  for (const invalid of ['-1', '0', '1.5', 'Infinity', 'NaN', '1e2', '9007199254740992']) {
    const state = deriveHomeSearchState(new URLSearchParams(`from=A&to=B&fromStationId=${invalid}&toLocationId=${invalid}`), false, '2099-01-01');
    assert.deepEqual(state.originEndpoint, { label: 'A' });
    assert.deepEqual(state.destinationEndpoint, { label: 'B' });
  }
  assert.deepEqual(deriveHomeSearchState(new URLSearchParams(), false, '2099-01-01').originEndpoint, { label: '' });
});

test('query building rejects invalid IDs and retains valid location fallback', () => {
  const query = new URLSearchParams(buildHomeSearchQuery({ tripType: 'one-way', origin: 'A', destination: 'B', departureDate: '2099-01-01', returnDate: '', fromStationId: -1, fromLocationId: 22, toLocationId: Infinity }));
  assert.equal(query.get('fromStationId'), null);
  assert.equal(query.get('fromLocationId'), '22');
  assert.equal(query.get('toLocationId'), null);
});
