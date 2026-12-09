import { HttpError } from "./errors.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// network errors, timeouts, rate limits and 5xx are worth another try. 4xx are not
export function shouldRetry(err) {
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  if (!err.status) return true;
  return err.status === 429 || err.status >= 500;
}

export async function withRetry(fn, { retries = 2 } = {}) {
  const baseDelay = Number(process.env.RETRY_BASE_MS ?? 500);
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;
      await sleep(baseDelay * 2 ** attempt);
    }
  }
}

export async function fetchJson(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new HttpError(res.status, body);
  }
  return res.json();
}

export function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
