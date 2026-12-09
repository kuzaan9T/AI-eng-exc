import mongoose from "mongoose";
import { Joke, JOKE_CATEGORIES } from "../models.js";
import { withRetry, fetchJson, escapeRegex } from "../lib/http.js";
import { AppError, NotFoundError, ValidationError } from "../lib/errors.js";

const JOKE_API = "https://icanhazdadjoke.com/";
const HEADERS = { Accept: "application/json", "User-Agent": "movie-jokes-chatbot (learning project)" };

// the api only has dad jokes, so categories are done with search terms
// (only terms that actually return results, "code" or "software" give 0)
const SEARCH_TERMS = {
  programming: ["computer", "keyboard", "internet", "bug"],
  general: ["dog", "cat", "food", "school", "music", "car", "doctor"],
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);

function cleanCategory(category) {
  const c = (category ?? "dad").toString().trim().toLowerCase();
  if (!JOKE_CATEGORIES.includes(c)) {
    throw new ValidationError(`Unknown joke category "${category}". Try: ${JOKE_CATEGORIES.join(", ")}`);
  }
  return c;
}

function toJoke(doc, source = doc.source) {
  return { id: String(doc._id), text: doc.text, category: doc.category, up: doc.up, down: doc.down, source };
}

// keep every joke we see, so we have something to fall back on
function saveJoke(apiJoke, category) {
  return Joke.findOneAndUpdate(
    { jokeId: apiJoke.id },
    { $setOnInsert: { text: apiJoke.joke, category, source: "api" } },
    { upsert: true, returnDocument: "after", lean: true }
  );
}

async function fetchJokes(category) {
  if (category === "dad") {
    return [await withRetry(() => fetchJson(JOKE_API, { headers: HEADERS }))];
  }
  // try a few terms in case one comes back empty
  for (const term of shuffle(SEARCH_TERMS[category]).slice(0, 3)) {
    const url = `${JOKE_API}search?${new URLSearchParams({ term, limit: 30 })}`;
    const data = await withRetry(() => fetchJson(url, { headers: HEADERS }));
    if (data.results?.length) return data.results;
  }
  return [];
}

export async function getJoke({ category } = {}) {
  category = cleanCategory(category);

  try {
    const jokes = await fetchJokes(category);
    if (!jokes?.length) throw new Error("API returned no jokes");
    const doc = await saveJoke(pick(jokes), category);
    return { type: "joke", joke: toJoke(doc, "api") };
  } catch (err) {
    console.warn(`joke api failed, using saved jokes: ${err.message}`);
    // api is down -> random saved joke from the same category, or any saved joke
    let [doc] = await Joke.aggregate([{ $match: { category } }, { $sample: { size: 1 } }]);
    if (!doc) [doc] = await Joke.aggregate([{ $sample: { size: 1 } }]);
    if (!doc) throw new AppError("The joke service is down and there are no saved jokes yet. Try again later!", 503);
    return {
      type: "joke",
      joke: toJoke(doc, "database"),
      notice: "The joke API isn't responding, so here's one from our saved jokes.",
    };
  }
}

export async function searchJokes({ keyword } = {}) {
  if (typeof keyword !== "string" || !keyword.trim()) throw new ValidationError("What should the jokes be about?");
  keyword = keyword.trim();
  if (keyword.length > 50) throw new ValidationError("Keep the search under 50 characters");

  // api search (also saves the results) + our own saved jokes
  let apiDocs = null;
  try {
    const url = `${JOKE_API}search?${new URLSearchParams({ term: keyword, limit: 10 })}`;
    const data = await withRetry(() => fetchJson(url, { headers: HEADERS }));
    apiDocs = await Promise.all(data.results.map((j) => saveJoke(j, "dad")));
  } catch {
    apiDocs = null;
  }

  const dbDocs = await Joke.find({ text: { $regex: escapeRegex(keyword), $options: "i" } })
    .sort({ up: -1 })
    .limit(10)
    .lean();

  const byId = new Map();
  for (const d of [...(apiDocs ?? []), ...dbDocs]) byId.set(String(d._id), d);
  const jokes = [...byId.values()].slice(0, 10).map((d) => toJoke(d));

  return {
    type: "jokes",
    title: `Jokes about "${keyword}"`,
    jokes,
    ...(apiDocs === null && { notice: "The joke API isn't responding, so these are only from our saved jokes." }),
  };
}

export async function rateJoke(id, vote) {
  if (!mongoose.isValidObjectId(id)) throw new ValidationError("Invalid joke id");
  if (vote !== "up" && vote !== "down") throw new ValidationError('Vote must be "up" or "down"');

  const doc = await Joke.findByIdAndUpdate(id, { $inc: { [vote]: 1 } }, { returnDocument: "after", lean: true });
  if (!doc) throw new NotFoundError("Joke not found");
  return toJoke(doc);
}
