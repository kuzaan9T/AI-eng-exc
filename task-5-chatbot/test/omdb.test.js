import { describe, test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, mockFetch } from "./helpers.js";
import { getMovie, searchMovies, recommendMovies } from "../src/tools/omdb.js";
import { seedDatabase } from "../src/seed.js";
import { ApiCache, Preference } from "../src/models.js";
import { AppError, NotFoundError, ValidationError } from "../src/lib/errors.js";

const inception = {
  Response: "True",
  Title: "Inception",
  Year: "2010",
  Rated: "PG-13",
  Runtime: "148 min",
  Genre: "Action, Adventure, Sci-Fi",
  Director: "Christopher Nolan",
  Actors: "Leonardo DiCaprio, Joseph Gordon-Levitt",
  Plot: "A thief who steals corporate secrets...",
  Poster: "https://example.com/inception.jpg",
  imdbRating: "8.8",
  Ratings: [{ Source: "Internet Movie Database", Value: "8.8/10" }],
  imdbID: "tt1375666",
};

let fetchMock;

describe("omdb tool", () => {
  before(async () => {
    await setupDb("omdb");
    await seedDatabase();
  });
  after(teardownDb);

  beforeEach(async () => {
    process.env.OMDB_API_KEY = "test-key";
    await ApiCache.deleteMany({});
  });
  afterEach(() => fetchMock?.restore());

  test("returns plot, cast, ratings, poster and runtime", async () => {
    fetchMock = mockFetch(() => ({ body: inception }));
    const res = await getMovie({ title: "Inception", year: 2010 });

    assert.equal(res.type, "movie");
    assert.equal(res.movie.plot, inception.Plot);
    assert.equal(res.movie.cast, inception.Actors);
    assert.equal(res.movie.runtime, "148 min");
    assert.equal(res.movie.poster, inception.Poster);
    assert.deepEqual(res.movie.ratings, [{ source: "Internet Movie Database", value: "8.8/10" }]);

    const url = new URL(fetchMock.calls[0].url);
    assert.equal(url.searchParams.get("t"), "Inception");
    assert.equal(url.searchParams.get("y"), "2010");
    assert.equal(url.searchParams.get("apikey"), "test-key");
  });

  test("caches results in the database", async () => {
    fetchMock = mockFetch(() => ({ body: inception }));
    const first = await getMovie({ title: "Inception" });
    const second = await getMovie({ title: "inception" });

    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.equal(fetchMock.calls.length, 1);
    assert.equal(await ApiCache.countDocuments(), 1);
  });

  test("falls back to a partial title match", async () => {
    fetchMock = mockFetch((url) => {
      const params = new URL(url).searchParams;
      if (params.get("t")) return { body: { Response: "False", Error: "Movie not found!" } };
      if (params.get("s")) return { body: { Response: "True", Search: [{ Title: "Inception", Year: "2010", imdbID: "tt1375666", Poster: "N/A" }], totalResults: "1" } };
      if (params.get("i")) return { body: inception };
    });

    const res = await getMovie({ title: "incep" });
    assert.equal(res.partialMatch, true);
    assert.equal(res.movie.title, "Inception");
  });

  test('handles "Movie not found"', async () => {
    fetchMock = mockFetch(() => ({ body: { Response: "False", Error: "Movie not found!" } }));
    await assert.rejects(getMovie({ title: "asdfghjkl" }), (err) => err instanceof NotFoundError && /asdfghjkl/.test(err.message));
  });

  test("retries API failures and then shows a friendly error", async () => {
    fetchMock = mockFetch(() => ({ status: 503, body: "down" }));
    await assert.rejects(getMovie({ title: "Inception" }), (err) => err instanceof AppError && /Couldn't reach/.test(err.message));
    assert.equal(fetchMock.calls.length, 3);
  });

  test("network errors are handled too", async () => {
    fetchMock = mockFetch(() => new TypeError("fetch failed"));
    await assert.rejects(getMovie({ title: "Inception" }), /Couldn't reach/);
  });

  test("invalid api key", async () => {
    fetchMock = mockFetch(() => ({ status: 401, body: { Response: "False", Error: "Invalid API key!" } }));
    await assert.rejects(getMovie({ title: "Inception" }), /key is invalid/);
    assert.equal(fetchMock.calls.length, 1); // 401 is not retried
  });

  test("missing api key", async () => {
    delete process.env.OMDB_API_KEY;
    await assert.rejects(getMovie({ title: "Inception" }), /OMDB_API_KEY/);
  });

  test("validates input", async () => {
    await assert.rejects(getMovie({ title: "" }), ValidationError);
    await assert.rejects(getMovie({ title: "Inception", year: "abc" }), ValidationError);
  });

  test("search returns a list of movies", async () => {
    fetchMock = mockFetch(() => ({
      body: { Response: "True", Search: [{ Title: "Star Wars", Year: "1977", imdbID: "tt0076759", Poster: "N/A" }, { Title: "Star Trek", Year: "2009", imdbID: "tt0796366", Poster: "https://x/p.jpg" }], totalResults: "2" },
    }));
    const res = await searchMovies({ query: "star" });
    assert.equal(res.type, "movies");
    assert.equal(res.movies.length, 2);
    assert.equal(res.movies[0].poster, null);
  });

  test("recommends by genre from the db and adds posters", async () => {
    fetchMock = mockFetch(() => ({ body: { ...inception, Poster: "https://example.com/p.jpg" } }));
    const res = await recommendMovies({ genre: "sci-fi" });
    assert.equal(res.type, "movies");
    assert.ok(res.movies.length >= 6);
    assert.equal(res.movies[0].title, "Inception"); // highest rated sci-fi
    assert.ok(res.movies.some((m) => m.poster));
  });

  test("recommends by year without an api key", async () => {
    delete process.env.OMDB_API_KEY;
    const res = await recommendMovies({ year: 1994 });
    assert.ok(res.movies.every((m) => Number(m.year) >= 1992 && Number(m.year) <= 1996));
  });

  test("uses the saved favorite genre", async () => {
    delete process.env.OMDB_API_KEY;
    await Preference.create({ sessionId: "session-123", favorite_genre: "horror" });
    const res = await recommendMovies({ sessionId: "session-123" });
    assert.match(res.title, /horror/);
    assert.ok(res.movies.every((m) => m.genre === "horror"));
  });
});
