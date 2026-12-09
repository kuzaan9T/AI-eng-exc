const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// rate limits, server errors and network errors are worth retrying, bad requests are not
function canRetry(err) {
  return !err.status || err.status === 429 || err.status >= 500;
}

export async function withRetry(fn, retries = 2) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !canRetry(err)) throw err;
      const wait = 1000 * 2 ** attempt;
      console.log(`    retrying in ${wait / 1000}s (${err.message})`);
      await sleep(wait);
    }
  }
}

// tries each option in order until one works
// options: [{ model, run }], run() returns { result, cost }
export async function withFallback(options) {
  let lastErr;
  for (const [i, opt] of options.entries()) {
    try {
      const out = await withRetry(opt.run);
      return { ...out, model: opt.model, fallback: i > 0 };
    } catch (err) {
      lastErr = err;
      const next = options[i + 1];
      console.log(`    ${opt.model} failed: ${err.message}${next ? ` -> falling back to ${next.model}` : ""}`);
    }
  }
  throw lastErr;
}
