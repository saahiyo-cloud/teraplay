import test from 'node:test';
import assert from 'node:assert/strict';
import { categorizeVideo } from '../src/utils/categorizeVideo.js';
import { detectResolution } from '../src/utils/detectResolution.js';
import { formatDuration } from '../src/utils/formatDuration.js';
import { calculateTopCreators } from '../src/utils/calculateTopCreators.js';
import { fetchWithRetry } from '../src/lib/fetchWithRetry.js';
import { getShareUrl } from '../src/utils/getShareUrl.js';

test('categorizeVideo classifies known keywords and falls back to General', () => {
  assert.equal(categorizeVideo('Inception_Movie_1080p.mp4'), 'Cinema');
  assert.equal(categorizeVideo('chill_lofi_beats.mp4'), 'Lo-Fi');
  assert.equal(categorizeVideo('Sintel_Blender_CGI.mkv'), 'Animation');
  assert.equal(categorizeVideo('Norway_Fjord_Drone_4K.mp4'), 'Nature');
  assert.equal(categorizeVideo('NASA_Space_Tech.mp4'), 'Tech');
  assert.equal(categorizeVideo('React_Tutorial_Course.mp4'), 'Tutorials');
  assert.equal(categorizeVideo('random_clip_01.mp4'), 'General');
  assert.equal(categorizeVideo(''), 'General');
});

test('detectResolution prefers streams metadata then filename', () => {
  assert.equal(detectResolution('video.mp4', { M3U8_AUTO_1080: 'url' }), '1080P Full HD');
  assert.equal(detectResolution('video.mp4', { M3U8_AUTO_720: 'url' }), '720P HD');
  assert.equal(detectResolution('clip_2160p_uhd.mp4', null), '4K Ultra HD');
  assert.equal(detectResolution('clip_1080p.mp4'), '1080P Full HD');
  assert.equal(detectResolution('clip_480p.mp4'), '480P');
  assert.equal(detectResolution('clip.mp4'), 'Auto');
});

test('formatDuration formats seconds into mm:ss or h:mm:ss', () => {
  assert.equal(formatDuration(0), '02:00');
  assert.equal(formatDuration(NaN), '02:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3661), '1:01:01');
});

test('calculateTopCreators aggregates counts and views and sorts descending', () => {
  const creators = calculateTopCreators([
    { uploader: { uid: 'u1', username: 'Alice' }, views: 10 },
    { uploader: { uid: 'u1', username: 'Alice' }, views: 25 },
    { uploader: { uid: 'u2', username: 'Bob' }, views: 50 },
    { uploader: null, views: 999 },
  ]);
  assert.equal(creators.length, 2);
  assert.equal(creators[0].uid, 'u2');
  assert.equal(creators[0].totalViews, 50);
  assert.equal(creators[1].uid, 'u1');
  assert.equal(creators[1].videoCount, 2);
  assert.equal(creators[1].totalViews, 35);
});

test('getShareUrl builds a stable share deep-link', () => {
  assert.equal(getShareUrl('abc123', 'https://teraplay.example'), 'https://teraplay.example/?id=abc123');
  assert.equal(getShareUrl('a/b', 'https://teraplay.example/'), 'https://teraplay.example/?id=a%2Fb');
  assert.equal(getShareUrl('', 'https://teraplay.example'), '');
});

test('fetchWithRetry does not retry 4xx responses and retries 5xx responses', async () => {
  let calls = 0;
  const res400 = await fetchWithRetry(async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: 'bad' }), { status: 400 });
  }, { maxRetries: 2, baseDelay: 5 });
  assert.equal(res400.status, 400);
  assert.equal(calls, 1);

  let serverCalls = 0;
  const res200 = await fetchWithRetry(async () => {
    serverCalls += 1;
    if (serverCalls < 2) {
      return new Response('err', { status: 503 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }, { maxRetries: 2, baseDelay: 5 });
  assert.equal(res200.status, 200);
  assert.equal(serverCalls, 2);
});
