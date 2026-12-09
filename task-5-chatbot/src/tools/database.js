import mongoose from "mongoose";
import { Movie, User, Review } from "../models.js";
import { ValidationError } from "../lib/errors.js";
import { escapeRegex } from "../lib/http.js";

// the model never writes raw mongo queries. It fills in a small spec
// ({ collection, filters, sort, ... }) and we only allow known fields + operators

const COLLECTIONS = {
  movies: {
    model: Movie,
    fields: { title: "string", year: "number", genre: "lower", rating: "number", director: "string", description: "string" },
    columns: ["title", "year", "genre", "rating", "director", "description"],
  },
  users: {
    model: User,
    fields: { name: "string", email: "lower", age: "number", favorite_genre: "lower" },
    columns: ["name", "email", "age", "favorite_genre"],
  },
  reviews: {
    model: Review,
    fields: { movie_id: "id", user_id: "id", rating: "number", comment: "string", date: "date" },
    columns: ["movie", "user", "rating", "comment", "date"],
  },
};

export const OPERATORS = ["eq", "ne", "gt", "gte", "lt", "lte", "contains", "in"];

// the model sometimes sends symbols instead of names
const OPERATOR_ALIASES = { "=": "eq", "==": "eq", "!=": "ne", ">": "gt", ">=": "gte", "<": "lt", "<=": "lte" };
export const PAGE_SIZE = 10;
const MAX_LIMIT = 100;
const MAX_TIME_MS = 5000;

export const SCHEMA_DESCRIPTION = Object.entries(COLLECTIONS)
  .map(([name, c]) => `${name}(${Object.keys(c.fields).join(", ")})`)
  .join("; ");

function castValue(type, value, field) {
  if (value === null || value === undefined || value === "") {
    throw new ValidationError(`"${field}" needs a value`);
  }
  switch (type) {
    case "number": {
      const n = Number(value);
      if (Number.isNaN(n)) throw new ValidationError(`"${field}" needs a number, got "${value}"`);
      return n;
    }
    case "date": {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) throw new ValidationError(`"${field}" needs a date, got "${value}"`);
      return d;
    }
    case "id":
      if (!mongoose.isValidObjectId(value)) throw new ValidationError(`"${value}" is not a valid id`);
      return new mongoose.Types.ObjectId(String(value));
    case "lower":
      return String(value).trim().toLowerCase();
    default:
      return String(value).trim();
  }
}

function buildCondition(type, op, value, field) {
  if (op === "contains") {
    if (type !== "string" && type !== "lower") {
      throw new ValidationError(`"contains" only works on text fields, not "${field}"`);
    }
    return { $regex: escapeRegex(String(value).trim()), $options: "i" };
  }

  if (op === "in") {
    const list = Array.isArray(value) ? value : String(value).split(",");
    if (!list.length || list.length > 50) throw new ValidationError(`"in" needs between 1 and 50 values`);
    return { $in: list.map((v) => castValue(type, typeof v === "string" ? v.trim() : v, field)) };
  }

  const v = castValue(type, value, field);
  // case insensitive exact match for free text like titles and names
  if (type === "string" && (op === "eq" || op === "ne")) {
    const regex = { $regex: `^${escapeRegex(v)}$`, $options: "i" };
    return op === "eq" ? regex : { $not: new RegExp(`^${escapeRegex(v)}$`, "i") };
  }
  return { [`$${op}`]: v };
}

export function validateQuery(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw new ValidationError("The query must be an object");
  }

  const config = COLLECTIONS[spec.collection];
  if (!config) {
    throw new ValidationError(`Unknown collection "${spec.collection}". Use one of: ${Object.keys(COLLECTIONS).join(", ")}`);
  }

  const filters = spec.filters ?? [];
  if (!Array.isArray(filters)) throw new ValidationError("filters must be a list");
  if (filters.length > 10) throw new ValidationError("Too many filters (max 10)");

  const filter = {};
  for (const f of filters) {
    const type = config.fields[f?.field];
    if (!type) {
      throw new ValidationError(`Unknown field "${f?.field}" on ${spec.collection}. Fields: ${Object.keys(config.fields).join(", ")}`);
    }
    const op = OPERATOR_ALIASES[f.op] ?? f.op;
    if (!OPERATORS.includes(op)) {
      throw new ValidationError(`Unknown operator "${f.op}". Use one of: ${OPERATORS.join(", ")}`);
    }
    filter[f.field] = { ...filter[f.field], ...buildCondition(type, op, f.value, f.field) };
  }

  let sort;
  if (spec.sort?.field) {
    if (!config.fields[spec.sort.field]) throw new ValidationError(`Can't sort by unknown field "${spec.sort.field}"`);
    sort = { [spec.sort.field]: spec.sort.order === "asc" ? 1 : -1 };
  }

  let limit;
  if (spec.limit !== undefined && spec.limit !== null) {
    limit = Number(spec.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new ValidationError(`limit must be a whole number between 1 and ${MAX_LIMIT}`);
    }
  }

  if (spec.group_by && !config.fields[spec.group_by]) {
    throw new ValidationError(`Can't group by unknown field "${spec.group_by}"`);
  }

  return { collection: spec.collection, filter, sort, limit, groupBy: spec.group_by, count: !!spec.count };
}

function formatValue(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v;
}

function toRow(collection, doc) {
  if (collection === "reviews") {
    return {
      id: String(doc._id),
      movie: doc.movie_id?.title ?? String(doc.movie_id),
      user: doc.user_id?.name ?? String(doc.user_id),
      rating: doc.rating,
      comment: doc.comment,
      date: formatValue(doc.date),
    };
  }
  const row = { id: String(doc._id) };
  for (const col of COLLECTIONS[collection].columns) row[col] = formatValue(doc[col]);
  return row;
}

export async function runQuery(spec, page = 1) {
  const q = validateQuery(spec);
  const { model, columns } = COLLECTIONS[q.collection];
  page = Math.max(1, parseInt(page, 10) || 1);

  const base = { type: "table", collection: q.collection, query: spec };

  if (q.groupBy) {
    const groups = await model
      .aggregate([
        { $match: q.filter },
        { $group: { _id: `$${q.groupBy}`, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ])
      .option({ maxTimeMS: MAX_TIME_MS });
    const rows = groups.map((g) => ({ [q.groupBy]: formatValue(g._id), count: g.count }));
    return { ...base, columns: [q.groupBy, "count"], rows, total: rows.length, page: 1, totalPages: 1 };
  }

  const matching = await model.countDocuments(q.filter).maxTimeMS(MAX_TIME_MS);

  if (q.count) {
    return { ...base, columns: ["count"], rows: [{ count: matching }], total: 1, page: 1, totalPages: 1 };
  }

  const total = q.limit ? Math.min(q.limit, matching) : matching;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  page = Math.min(page, totalPages);
  const skip = (page - 1) * PAGE_SIZE;
  const take = Math.min(PAGE_SIZE, total - skip);

  let docs = [];
  if (take > 0) {
    let query = model
      .find(q.filter)
      .sort(q.sort ?? { _id: 1 })
      .skip(skip)
      .limit(take)
      .lean()
      .maxTimeMS(MAX_TIME_MS);
    if (q.collection === "reviews") {
      query = query.populate("movie_id", "title").populate("user_id", "name");
    }
    docs = await query;
  }

  return { ...base, columns, rows: docs.map((d) => toRow(q.collection, d)), total, page, totalPages };
}
