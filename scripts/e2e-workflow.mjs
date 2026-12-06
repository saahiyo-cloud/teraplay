/**
 * Full local workflow test:
 * register → logout → login → paste link → resolve → stream
 * Records resolve latency + first stream start latency.
 *
 * Usage: node scripts/e2e-workflow.mjs
 * Requires: npm run dev (vite :3000 + api :4010)
 */
import { chromium } from 'playwright';

const BASE = process.env.TERAPLAY_URL || 'http://localhost:3000';
const LINK =
  process.env.TERAPLAY_TEST_LINK ||
  'https://1024terabox.com/s/1yIaP41KzscoWzX2VEtbsVQ';
const stamp = Date.now();
const email = `e2e_${stamp}@teraplay.test`;
const password = 'TestPass123!';
const nickname = `e2e_${stamp}`;

function ms(n) {
  return `${Math.round(n)} ms`;
}

async function waitAuthHome(page, timeout = 30000) {
  await page.waitForFunction(
    () => {
      const hash = location.hash || '';
      const hasWelcome = !!document.body.innerText.match(/Welcome back/i);
      const hasInput = !!document.querySelector(
        'input[aria-label="TeraBox video link"], input[placeholder*="TeraBox"]'
      );
      return (hash.includes('#/') || hash === '' || hash === '#/') && hasWelcome && hasInput;
    },
    { timeout }
  );
}

async function main() {
  const result = {
    ok: false,
    email,
    link: LINK,
    steps: {},
    errors: [],
  };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  try {
    // --- REGISTER ---
    const tReg0 = Date.now();
    await page.goto(`${BASE}/#/auth`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Welcome home|Get Started/i }).waitFor();
    // Start on login by default — switch to Sign Up
    if (await page.getByRole('heading', { name: /Welcome home/i }).isVisible()) {
      await page.locator('button', { hasText: 'Sign Up' }).click();
    }
    await page.getByPlaceholder('e.g. Shakir').waitFor({ state: 'visible' });
    await page.getByPlaceholder('e.g. Shakir').fill(nickname);
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.locator('input[type="password"]').first().fill(password);

    const registerRespPromise = page.waitForResponse(
      (r) => r.url().includes('/auth/register') && r.request().method() === 'POST',
      { timeout: 20000 }
    );
    await page.getByRole('button', { name: /Create new account/i }).click();
    const registerResp = await registerRespPromise;
    result.steps.register = {
      status: registerResp.status(),
      latencyMs: Date.now() - tReg0,
      bodyOk: registerResp.ok(),
    };
    if (!registerResp.ok()) {
      const errBody = await registerResp.text().catch(() => '');
      throw new Error(`Register failed: HTTP ${registerResp.status()} ${errBody}`);
    }
    await waitAuthHome(page);
    result.steps.register.landedHome = true;

    // --- LOGOUT + LOGIN ---
    const signOut = page.getByText(/Sign Out/i).first();
    if (await signOut.isVisible().catch(() => false)) {
      await signOut.click();
    } else {
      await page.evaluate(() => localStorage.removeItem('teraplay_token'));
    }
    await page.goto(`${BASE}/#/auth`, { waitUntil: 'networkidle' });
    // Hard reload so AuthContext re-reads empty token
    await page.evaluate(() => localStorage.removeItem('teraplay_token'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.goto(`${BASE}/#/auth`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Welcome home|Get Started/i }).waitFor();
    if (await page.getByPlaceholder('e.g. Shakir').isVisible().catch(() => false)) {
      await page.locator('button', { hasText: /^Login$/ }).click();
    }
    await page.getByRole('heading', { name: /Welcome home/i }).waitFor();
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.locator('input[type="password"]').first().fill(password);

    const tLogin0 = Date.now();
    const loginRespPromise = page.waitForResponse(
      (r) => r.url().includes('/auth/login') && r.request().method() === 'POST',
      { timeout: 20000 }
    );
    await page.getByRole('button', { name: /^Login$/ }).click();
    const loginResp = await loginRespPromise;
    result.steps.login = {
      status: loginResp.status(),
      latencyMs: Date.now() - tLogin0,
      bodyOk: loginResp.ok(),
    };
    if (!loginResp.ok()) {
      throw new Error(`Login failed: HTTP ${loginResp.status()}`);
    }
    await waitAuthHome(page);
    result.steps.login.landedHome = true;

    // --- RESOLVE + STREAM ---
    const linkInput = page
      .locator('input[aria-label="TeraBox video link"], input[placeholder*="TeraBox"]')
      .first();
    await linkInput.waitFor({ state: 'visible' });

    // Disable autofetch race: submit explicitly after fill
    const resolvePromise = page.waitForResponse(
      (r) =>
        r.url().includes('/api/resolve') &&
        r.url().includes('mode=stream') &&
        r.request().method() === 'GET',
      { timeout: 60000 }
    );

    const tResolveStart = Date.now();
    await linkInput.fill(LINK);
    // Autofetch (600ms debounce) usually starts resolve; Enter is a backup
    await linkInput.press('Enter');

    const resolveResp = await resolvePromise;
    const tResolveEnd = Date.now();
    let resolveJson = null;
    try {
      resolveJson = await resolveResp.json();
    } catch {
      resolveJson = null;
    }
    const fileCount = Array.isArray(resolveJson?.files) ? resolveJson.files.length : 0;
    result.steps.resolve = {
      status: resolveResp.status(),
      latencyMs: tResolveEnd - tResolveStart,
      timingHeaderMs: (() => {
        const t = resolveResp.request().timing?.();
        // Playwright Response doesn't expose serverTiming easily; use request timing via performance later
        return null;
      })(),
      files: fileCount,
      ok: resolveResp.ok(),
    };
    if (!resolveResp.ok()) {
      throw new Error(`Resolve failed: HTTP ${resolveResp.status()}`);
    }
    if (fileCount === 0) {
      throw new Error('Resolve returned 0 files');
    }

    // Wait for player route
    await page.waitForURL(/#\/player\//, { timeout: 45000 });
    result.steps.navigatePlayer = { ok: true, atMs: Date.now() - tResolveStart };

    // Instrument video element for first play / first frame
    const streamMetrics = await page.evaluate(async () => {
      const startedAt = performance.now();
      const video = await new Promise((resolve, reject) => {
        const deadline = Date.now() + 45000;
        const tick = () => {
          const v = document.querySelector('video');
          if (v) return resolve(v);
          if (Date.now() > deadline) return reject(new Error('No <video> element within 45s'));
          requestAnimationFrame(tick);
        };
        tick();
      });

      const mark = (name) => ({ name, t: performance.now() - startedAt });
      const events = [];

      const waitEvent = (type, timeoutMs = 60000) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`Timeout waiting for video '${type}' (${timeoutMs}ms)`)),
            timeoutMs
          );
          const onEvt = () => {
            clearTimeout(timer);
            video.removeEventListener(type, onEvt);
            const m = mark(type);
            events.push(m);
            resolve(m);
          };
          video.addEventListener(type, onEvt);
          // already past?
          if (type === 'playing' && !video.paused && video.readyState >= 2) {
            clearTimeout(timer);
            video.removeEventListener(type, onEvt);
            const m = mark('playing');
            events.push(m);
            resolve(m);
          }
        });

      // Kick play if autoplay blocked
      const playAttempt = video.play().then(
        () => ({ playOk: true }),
        (err) => ({ playOk: false, playError: String(err) })
      );

      const loadeddata = await waitEvent('loadeddata', 60000).catch((e) => ({
        name: 'loadeddata',
        error: String(e.message || e),
      }));
      const playing = await waitEvent('playing', 60000).catch((e) => ({
        name: 'playing',
        error: String(e.message || e),
      }));
      const playResult = await playAttempt;

      // Sample a short stretch of playback
      await new Promise((r) => setTimeout(r, 1500));
      const currentTime = video.currentTime;
      const readyState = video.readyState;
      const paused = video.paused;
      const videoWidth = video.videoWidth;
      const videoHeight = video.videoHeight;
      const networkState = video.networkState;

      return {
        playResult,
        loadeddata,
        playing,
        events,
        afterSample: {
          currentTime,
          readyState,
          paused,
          videoWidth,
          videoHeight,
          networkState,
          src: (video.currentSrc || video.src || '').slice(0, 180),
        },
        wallFromResolveNavMs: performance.now() - startedAt,
      };
    });

    result.steps.stream = {
      firstLoadedDataMs: streamMetrics.loadeddata?.t ?? null,
      firstPlayingMs: streamMetrics.playing?.t ?? null,
      loadeddataError: streamMetrics.loadeddata?.error || null,
      playingError: streamMetrics.playing?.error || null,
      playAttempt: streamMetrics.playResult,
      afterSample: streamMetrics.afterSample,
    };

    // Total: paste → first playing (approx: resolve start → player mount + playing)
    result.steps.latency = {
      resolveMs: result.steps.resolve.latencyMs,
      firstStreamStartMs: streamMetrics.playing?.t ?? null,
      pasteToPlayerRouteMs: result.steps.navigatePlayer.atMs,
      pasteToFirstPlayingApproxMs:
        streamMetrics.playing?.t != null
          ? result.steps.navigatePlayer.atMs + streamMetrics.playing.t
          : null,
    };

    const streamed =
      streamMetrics.playing?.t != null &&
      !streamMetrics.playing?.error &&
      streamMetrics.afterSample?.readyState >= 2 &&
      (streamMetrics.afterSample?.currentTime > 0 || !streamMetrics.afterSample?.paused);

    result.ok =
      result.steps.register.bodyOk &&
      result.steps.login.bodyOk &&
      result.steps.resolve.ok &&
      streamed;

    if (!streamed) {
      result.errors.push('Stream did not reach a healthy playing state');
    }
    if (consoleErrors.length) {
      result.consoleErrors = consoleErrors.slice(0, 20);
    }
  } catch (err) {
    result.ok = false;
    result.errors.push(String(err?.message || err));
    try {
      await page.screenshot({
        path: 'scripts/e2e-failure.png',
        fullPage: true,
      });
      result.screenshot = 'scripts/e2e-failure.png';
    } catch {}
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

main();
