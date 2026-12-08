import test from 'node:test';
import assert from 'node:assert/strict';
import { matchResolvedFile } from '../server/src/matchResolvedFile.js';

const files = ['A', 'B'].map(fs_id => ({ fs_id, filename: 'episode.mp4' }));
test('refresh selects the requested file across duplicate names and rejects missing IDs', () => {
  assert.equal(matchResolvedFile({ id: 'B', title: 'episode.mp4' }, files), files[1]);
  assert.equal(matchResolvedFile({ id: 'C', title: 'episode.mp4' }, files), null);
});
test('legacy imports require exactly one matching non-directory filename', () => {
  const legacy = { id: '1700000000000_0', title: 'episode.mp4' };
  assert.equal(matchResolvedFile(legacy, files), null);
  assert.equal(matchResolvedFile(legacy, [files[1], { ...files[0], is_directory: true }]), files[1]);
});
