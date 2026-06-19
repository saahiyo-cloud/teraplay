/**
 * Fetch with retry, timeout, and exponential backoff.
 *
 * Retries on:
 *   - Network errors (fetch failed, offline, DNS, etc.)
 *   - 5xx server errors
 *
 * Does NOT retry on:
 *   - 4xx client errors (caller handles those)
 *   - AbortError (caller aborted, e.g. a newer fetch started)
 *
 * Returns the final HTTP Response object, even if it's a 4xx, so the caller
 * can decide whether to refresh auth tokens, surface rate limits, etc.
 *
 * Options:
 *   - maxRetries: number of retry attempts after the first try (default 3)
 *   - baseDelay: initial backoff delay in ms (default 800)
 *   - timeout: per-attempt timeout in ms (default 15000)
 *   - signal: optional AbortSignal from the caller
 */
export async function fetchWithRetry(requestFn, options = {}) {
  const { maxRetries = 3, baseDelay = 800, timeout = 15000, signal } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    let timeoutId;
    let onAbort;

    try {
      // Exponential backoff with jitter between retries.
      if (attempt > 0) {
        const jitter = 0.8 + Math.random() * 0.4; // 0.8 - 1.2
        const delay = baseDelay * Math.pow(2, attempt - 1) * jitter;
        await new Promise(resolve => setTimeout(resolve, delay));
      }

      // Link the caller's signal to the internal controller so that a user
      // cancel (e.g. starting a new fetch) aborts the in-flight request
      // without counting as a retryable failure.
      onAbort = () => controller.abort();
      signal?.addEventListener('abort', onAbort);

      const requestPromise = requestFn(controller.signal);
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new Error('Request timed out. Please check your connection and try again.'));
        }, timeout);
      });

      const response = await Promise.race([requestPromise, timeoutPromise]);
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onAbort);

      // 5xx: transient server error — retry if we still have attempts.
      if (response.status >= 500 && response.status < 600 && attempt < maxRetries) {
        lastError = new Error(`Server error ${response.status}: ${response.statusText || 'Service unavailable'}`);
        lastError.status = response.status;
        continue;
      }

      // Return the response for the caller to handle status codes.
      return response;
    } catch (err) {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onAbort);

      // If the caller aborted, propagate immediately without retrying.
      if (signal?.aborted || err.name === 'AbortError') {
        throw err;
      }

      if (isNetworkError(err) && attempt < maxRetries) {
        lastError = err;
        continue;
      }

      throw err;
    }
  }

  throw lastError || new Error('Request failed after multiple retries. Please try again.');
}

function isNetworkError(err) {
  const msg = (err.message || '').toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('internet') ||
    msg.includes('offline') ||
    msg.includes('dns')
  );
}
