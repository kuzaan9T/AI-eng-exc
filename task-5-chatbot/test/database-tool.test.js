import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb } from "./helpers.js";
import { validateQuery, runQuery } from "../src/tools/database.js";
import { seedDatabase } from "../src/seed.js";
import { User, Review } from "../src/models.js";
import { ValidationError } from "../src/lib/errors.js";

describe("validateQuery (no db needed)", () => {
  test("builds a filter for the example questions", () => {
    const scifi = validateQuery({ collection: "movies", filters: [{ field: "genre", op: "eq", value: "Sci-Fi" }] });
    assert.deepEqual(scifi.filter, { genre: { $eq: "sci-fi" } });

    const over25 = validateQuery({ collection: "users", filters: [{ field: "age", op: "gt", value: "25" }] });
    assert.deepEqual(over25.filter, { age: { $gt: 25 } });

    const byGenre = validateQuery({ collection: "movies", group_by: "genre" });
    assert.equal(byGenre.groupBy, "genre");
  });

  test("accepts symbols like > and >= as operators", () => {
    const q = validateQuery({ collection: "users", filters: [{ field: "age", op: ">", value: 25 }, { field: "age", op: "<=", value: 40 }] });
    assert.deepEqual(q.filter, { age: { $gt: 25, $lte: 40 } });
  });

  test("combines two conditions on the same field", () => {
    const q = validateQuery({
      collection: "movies",
      filters: [
        { field: "year", op: "gte", value: 2000 },
        { field: "year", op: "lt", value: 2010 },
      ],
    });
    assert.deepEqual(q.filter, { year: { $gte: 2000, $lt: 2010 } });
  });

  test("rejects unknown collections, fields and operators", () => {
    assert.throws(() => validateQuery({ collection: "passwords" }), ValidationError);
    assert.throws(() => validateQuery({ collection: "movies", filters: [{ field: "budget", op: "eq", value: 1 }] }), /Unknown field/);
    assert.throws(() => validateQuery({ collection: "movies", filters: [{ field: "year", op: "where", value: 1 }] }), /Unknown operator/);
    assert.throws(() => validateQuery({ collection: "movies", sort: { field: "secret" } }), /sort/);
    assert.throws(() => validateQuery({ collection: "movies", group_by: "nope" }), /group/);
  });

  test("blocks mongo operator injection", () => {
    assert.throws(() => validateQuery({ collection: "users", filters: [{ field: "$where", op: "eq", value: "1" }] }), ValidationError);
    // values are cast, so an object can't sneak in as an operator
    const q = validateQuery({ collection: "users", filters: [{ field: "name", op: "eq", value: { $ne: null } }] });
    assert.equal(typeof q.filter.name.$regex, "string");
  });

  test("checks value types", () => {
    assert.throws(() => validateQuery({ collection: "movies", filters: [{ field: "rating", op: "gt", value: "high" }] }), /number/);
    assert.throws(() => validateQuery({ collection: "reviews", filters: [{ field: "movie_id", op: "eq", value: "123" }] }), /valid id/);
    assert.throws(() => validateQuery({ collection: "movies", filters: [{ field: "rating", op: "contains", value: "8" }] }), /text fields/);
    assert.throws(() => validateQuery({ collection: "movies", limit: 1000 }), /limit/);
  });

  test("escapes regex in contains searches", () => {
    const q = validateQuery({ collection: "movies", filters: [{ field: "title", op: "contains", value: "star.*" }] });
    assert.equal(q.filter.title.$regex, "star\\.\\*");
  });
});

describe("runQuery against mongodb", () => {
  before(async () => {
    await setupDb("database");
    await seedDatabase();
  });
  after(teardownDb);

  test("Show me all sci-fi movies", async () => {
    const res = await runQuery({ collection: "movies", filters: [{ field: "genre", op: "eq", value: "sci-fi" }] });
    assert.equal(res.type, "table");
    assert.equal(res.total, 6);
    assert.ok(res.rows.every((r) => r.genre === "sci-fi"));
    assert.ok(res.columns.includes("title"));
  });

  test("Find users over 25", async () => {
    const res = await runQuery({ collection: "users", filters: [{ field: "age", op: "gt", value: 25 }] });
    assert.ok(res.total > 0);
    assert.ok(res.rows.every((r) => r.age > 25));
  });

  test("Get movies with rating above 8.5", async () => {
    const res = await runQuery({
      collection: "movies",
      filters: [{ field: "rating", op: "gt", value: 8.5 }],
      sort: { field: "rating", order: "desc" },
    });
    assert.ok(res.rows.every((r) => r.rating > 8.5));
    assert.equal(res.rows[0].title, "The Shawshank Redemption");
  });

  test("Count total movies by genre", async () => {
    const res = await runQuery({ collection: "movies", group_by: "genre" });
    assert.deepEqual(res.columns, ["genre", "count"]);
    const scifi = res.rows.find((r) => r.genre === "sci-fi");
    assert.equal(scifi.count, 6);
    const sum = res.rows.reduce((s, r) => s + r.count, 0);
    assert.equal(sum, 32);
  });

  test("count only", async () => {
    const res = await runQuery({ collection: "users", count: true });
    assert.deepEqual(res.rows, [{ count: 12 }]);
  });

  test("paginates large results", async () => {
    const page1 = await runQuery({ collection: "movies" });
    assert.equal(page1.total, 32);
    assert.equal(page1.totalPages, 4);
    assert.equal(page1.rows.length, 10);

    const page4 = await runQuery({ collection: "movies" }, 4);
    assert.equal(page4.page, 4);
    assert.equal(page4.rows.length, 2);

    // asking past the end clamps to the last page
    const tooFar = await runQuery({ collection: "movies" }, 99);
    assert.equal(tooFar.page, 4);
  });

  test("respects limit", async () => {
    const res = await runQuery({ collection: "movies", limit: 3, sort: { field: "rating", order: "desc" } });
    assert.equal(res.total, 3);
    assert.equal(res.rows.length, 3);
  });

  test("reviews show movie title and user name", async () => {
    const res = await runQuery({ collection: "reviews", filters: [{ field: "rating", op: "eq", value: 10 }] });
    assert.ok(res.total > 0);
    assert.ok(res.rows.every((r) => typeof r.movie === "string" && typeof r.user === "string"));
    assert.ok(!res.rows[0].movie.match(/^[0-9a-f]{24}$/));
  });

  test("case insensitive title match", async () => {
    const res = await runQuery({ collection: "movies", filters: [{ field: "title", op: "eq", value: "the matrix" }] });
    assert.equal(res.total, 1);
  });
});

describe("schema validation", () => {
  before(async () => {
    await setupDb("schema");
  });
  after(teardownDb);

  test("rejects a user with a bad email", async () => {
    await assert.rejects(User.create({ name: "X", email: "not-an-email", age: 20 }), /Invalid email/);
  });

  test("rejects duplicate emails", async () => {
    await User.create({ name: "A", email: "same@example.com" });
    await assert.rejects(User.create({ name: "B", email: "same@example.com" }), /duplicate key/);
  });

  test("rejects a review with a rating out of range", async () => {
    const r = new Review({ movie_id: "64b000000000000000000001", user_id: "64b000000000000000000002", rating: 11 });
    await assert.rejects(r.validate(), /rating/);
  });
});
