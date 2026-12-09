import { describe, test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, mockFetch } from "./helpers.js";
import { getJoke, searchJokes, rateJoke } from "../src/tools/jokes.js";
import { Joke } from "../src/models.js";
import { AppError, ValidationError, NotFoundError } from "../src/lib/errors.js";

let fetchMock;

describe("jokes tool", () => {
  before(() => setupDb("jokes"));
  after(teardownDb);
  beforeEach(() => Joke.deleteMany({}));
  afterEach(() => fetchMock?.restore());

  test("gets a random dad joke with the json header and saves it", async () => {
    fetchMock = mockFetch(() => ({ body: { id: "abc", joke: "I'm reading a book about anti-gravity. It's impossible to put down.", status: 200 } }));

    const res = await getJoke({ category: "dad" });
    assert.equal(res.type, "joke");
    assert.equal(res.joke.source, "api");
    assert.equal(fetchMock.calls[0].url, "https://icanhazdadjoke.com/");
    assert.equal(fetchMock.calls[0].options.headers.Accept, "application/json");

    const saved = await Joke.findOne({ jokeId: "abc" });
    assert.equal(saved.category, "dad");
  });

  test("the same joke is not saved twice", async () => {
    fetchMock = mockFetch(() => ({ body: { id: "same", joke: "Same joke" } }));
    await getJoke();
    await getJoke();
    assert.equal(await Joke.countDocuments({ jokeId: "same" }), 1);
  });

  test("programming jokes use the search endpoint", async () => {
    fetchMock = mockFetch(() => ({ body: { results: [{ id: "p1", joke: "A programmer joke" }] } }));
    const res = await getJoke({ category: "programming" });
    assert.match(fetchMock.calls[0].url, /\/search\?term=/);
    assert.equal(res.joke.category, "programming");
  });

  test("falls back to saved jokes when the api fails", async () => {
    await Joke.create({ text: "Saved programming joke", category: "programming", source: "seed" });
    fetchMock = mockFetch(() => ({ status: 500, body: "error" }));

    const res = await getJoke({ category: "programming" });
    assert.equal(res.joke.text, "Saved programming joke");
    assert.equal(res.joke.source, "database");
    assert.ok(res.notice);
    assert.equal(fetchMock.calls.length, 3); // retried before falling back
  });

  test("falls back to any saved joke if the category has none", async () => {
    await Joke.create({ text: "Only a dad joke", category: "dad", source: "seed" });
    fetchMock = mockFetch(() => new TypeError("fetch failed"));
    const res = await getJoke({ category: "general" });
    assert.equal(res.joke.text, "Only a dad joke");
  });

  test("friendly error when the api fails and nothing is saved", async () => {
    fetchMock = mockFetch(() => new TypeError("fetch failed"));
    await assert.rejects(getJoke(), (err) => err instanceof AppError && /joke service is down/.test(err.message));
  });

  test("rejects unknown categories", async () => {
    await assert.rejects(getJoke({ category: "knock-knock" }), ValidationError);
  });

  test("thumbs up and down", async () => {
    const joke = await Joke.create({ text: "Rate me", category: "dad", source: "seed" });
    await rateJoke(String(joke._id), "up");
    await rateJoke(String(joke._id), "up");
    const res = await rateJoke(String(joke._id), "down");
    assert.equal(res.up, 2);
    assert.equal(res.down, 1);
  });

  test("rating validation", async () => {
    await assert.rejects(rateJoke("not-an-id", "up"), ValidationError);
    await assert.rejects(rateJoke("64b000000000000000000001", "sideways"), ValidationError);
    await assert.rejects(rateJoke("64b000000000000000000001", "up"), NotFoundError);
  });

  test("keyword search merges api and saved jokes", async () => {
    await Joke.create({ text: "My cat is a great listener", category: "general", source: "seed" });
    fetchMock = mockFetch(() => ({ body: { results: [{ id: "c1", joke: "What do you call a pile of cats? A meowntain." }] } }));

    const res = await searchJokes({ keyword: "cat" });
    assert.equal(res.type, "jokes");
    assert.equal(res.jokes.length, 2);
    assert.ok(!res.notice);
  });

  test("keyword search still works when the api is down", async () => {
    await Joke.create({ text: "My cat is a great listener", category: "general", source: "seed" });
    fetchMock = mockFetch(() => ({ status: 503, body: "" }));

    const res = await searchJokes({ keyword: "CAT" });
    assert.equal(res.jokes.length, 1);
    assert.ok(res.notice);
  });

  test("search validation", async () => {
    await assert.rejects(searchJokes({ keyword: "  " }), ValidationError);
    await assert.rejects(searchJokes({ keyword: "x".repeat(51) }), ValidationError);
  });
});
