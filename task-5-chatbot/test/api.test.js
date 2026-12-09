import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb } from "./helpers.js";
import { createApp } from "../src/server.js";
import { seedDatabase } from "../src/seed.js";
import { Joke } from "../src/models.js";

let server;
let base;

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

describe("http api", () => {
  before(async () => {
    await setupDb("api");
    await seedDatabase();
    server = createApp().listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await teardownDb();
  });

  test("health", async () => {
    const { status, data } = await call("GET", "/api/health");
    assert.equal(status, 200);
    assert.equal(data.db, true);
  });

  test("pagination endpoint", async () => {
    const { status, data } = await call("POST", "/api/query", { query: { collection: "movies" }, page: 2 });
    assert.equal(status, 200);
    assert.equal(data.page, 2);
    assert.equal(data.rows.length, 10);
  });

  test("bad query returns 400 with a message", async () => {
    const { status, data } = await call("POST", "/api/query", { query: { collection: "nope" } });
    assert.equal(status, 400);
    assert.match(data.error, /Unknown collection/);
  });

  test("invalid json returns 400", async () => {
    const { status, data } = await call("POST", "/api/query", "{not json");
    assert.equal(status, 400);
    assert.match(data.error, /Invalid JSON/);
  });

  test("rate a joke", async () => {
    const joke = await Joke.findOne();
    const { status, data } = await call("POST", `/api/jokes/${joke._id}/rate`, { vote: "up" });
    assert.equal(status, 200);
    assert.equal(data.up, 1);

    const bad = await call("POST", `/api/jokes/${joke._id}/rate`, { vote: "meh" });
    assert.equal(bad.status, 400);
  });

  test("chat validation", async () => {
    const { status, data } = await call("POST", "/api/chat", { sessionId: "test-session-1", message: "" });
    assert.equal(status, 400);
    assert.match(data.error, /type a message/);
  });

  test("history for a new session is empty, clearing works", async () => {
    const h = await call("GET", "/api/history/brand-new-session");
    assert.deepEqual(h.data.messages, []);
    const c = await call("DELETE", "/api/history/brand-new-session");
    assert.equal(c.data.deleted, 0);
  });

  test("unknown api route is a 404", async () => {
    const { status } = await call("GET", "/api/nothing-here");
    assert.equal(status, 404);
  });

  test("serves the frontend", async () => {
    const res = await fetch(base + "/");
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Movie & Jokes Chat/);
  });
});
