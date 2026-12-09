import { test } from "node:test";
import assert from "node:assert/strict";
import { withRetry, shouldRetry, escapeRegex } from "../src/lib/http.js";
import { HttpError } from "../src/lib/errors.js";

process.env.RETRY_BASE_MS = "1";

test("retries server errors and then succeeds", async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts++;
    if (attempts < 3) throw new HttpError(503);
    return "ok";
  });
  assert.equal(result, "ok");
  assert.equal(attempts, 3);
});

test("gives up after the retry limit", async () => {
  let attempts = 0;
  await assert.rejects(
    withRetry(async () => {
      attempts++;
      throw new HttpError(500);
    }),
    /500/
  );
  assert.equal(attempts, 3); // 1 try + 2 retries
});

test("does not retry client errors", async () => {
  let attempts = 0;
  await assert.rejects(
    withRetry(async () => {
      attempts++;
      throw new HttpError(404);
    })
  );
  assert.equal(attempts, 1);
});

test("shouldRetry handles network errors, timeouts and rate limits", () => {
  assert.equal(shouldRetry(new TypeError("fetch failed")), true);
  assert.equal(shouldRetry(Object.assign(new Error("t"), { name: "TimeoutError" })), true);
  assert.equal(shouldRetry(new HttpError(429)), true);
  assert.equal(shouldRetry(new HttpError(400)), false);
});

test("escapeRegex escapes special characters", () => {
  assert.equal(escapeRegex("a.b*c"), "a\\.b\\*c");
  assert.ok(new RegExp(escapeRegex("(evil)+")).test("(evil)+"));
});
