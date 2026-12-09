import { ApiCache, Movie, Preference } from "../models.js";
import { withRetry, fetchJson, escapeRegex } from "../lib/http.js";
import { AppError, NotFoundError, ValidationError } from "../lib/errors.js";

const OMDB_URL = "https://www.omdbapi.com/";

const na = (v) => (v && v !== "N/A" ? v : null);

function cleanTitle(title) {
  if (typeof title !== "string" || !title.trim()) throw new ValidationError("Please give me a movie title");
  if (title.length > 200) throw new ValidationError("That title is too long");
  return title.trim();
}

function cleanYear(year) {
  if (year === undefined || year === null || year === "") return undefined;
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1888 || y > 2100) throw new ValidationError(`"${year}" isn't a valid year`);
  return y;
}

// check the db cache first, otherwise fetch and save
async function cached(key, fetcher) {
  const hit = await ApiCache.findOne({ key }).lean().catch(() => null);
  if (hit) return { data: hit.data, cached: true };

  const data = await fetcher();
  await ApiCache.updateOne({ key }, { $set: { data, createdAt: new Date() } }, { upsert: true }).catch(() => {});
  return { data, cached: false };
}

async function omdbRequest(params) {
  const apiKey = process.env.OMDB_API_KEY;
  if (!apiKey) throw new AppError("The movie database isn't set up yet (OMDB_API_KEY is missing).", 503);

  const url = `${OMDB_URL}?${new URLSearchParams({ ...params, apikey: apiKey })}`;
  let data;
  try {
    data = await withRetry(() => fetchJson(url));
  } catch (err) {
    if (err.status === 401 && /limit/i.test(err.body)) {
      throw new AppError("We hit the daily OMDb request limit. Try again tomorrow.", 429);
    }
    if (err.status === 401) throw new AppError("The OMDb API key is invalid or not activated yet.", 503);
    throw new AppError("Couldn't reach the movie database right now. Please try again in a bit.", 502);
  }

  if (data.Response === "False") {
    if (/not found/i.test(data.Error)) throw new NotFoundError("Movie not found.");
    throw new AppError(`Movie database error: ${data.Error}`, 502);
  }
  return data;
}

function formatMovie(d) {
  return {
    title: d.Title,
    year: d.Year,
    rated: na(d.Rated),
    runtime: na(d.Runtime),
    genre: na(d.Genre),
    director: na(d.Director),
    cast: na(d.Actors),
    plot: na(d.Plot),
    poster: na(d.Poster),
    imdbRating: na(d.imdbRating),
    ratings: (d.Ratings || []).map((r) => ({ source: r.Source, value: r.Value })),
    imdbID: d.imdbID,
  };
}

export async function searchMovies({ query, year, page = 1 } = {}) {
  query = cleanTitle(query);
  year = cleanYear(year);
  page = Math.max(1, Math.min(100, parseInt(page, 10) || 1));

  const key = `omdb:search:${query.toLowerCase()}:${year ?? ""}:${page}`;
  try {
    const { data } = await cached(key, () =>
      omdbRequest({ s: query, type: "movie", page, ...(year && { y: year }) })
    );
    const movies = (data.Search || []).map((m) => ({
      title: m.Title,
      year: m.Year,
      poster: na(m.Poster),
      imdbID: m.imdbID,
    }));
    return { type: "movies", title: `Results for "${query}"`, movies, total: Number(data.totalResults) || movies.length, page };
  } catch (err) {
    if (err instanceof NotFoundError) {
      throw new NotFoundError(`No movies found matching "${query}"${year ? ` from ${year}` : ""}.`);
    }
    throw err;
  }
}

export async function getMovie({ title, year } = {}) {
  title = cleanTitle(title);
  year = cleanYear(year);

  const key = `omdb:title:${title.toLowerCase()}:${year ?? ""}`;
  try {
    const { data, cached: fromCache } = await cached(key, () =>
      omdbRequest({ t: title, plot: "short", ...(year && { y: year }) })
    );
    return { type: "movie", cached: fromCache, movie: formatMovie(data) };
  } catch (err) {
    if (!(err instanceof NotFoundError)) throw err;

    // no exact match, try a partial title search and use the first hit
    const results = await searchMovies({ query: title, year }).catch(() => null);
    const first = results?.movies[0];
    if (!first) throw new NotFoundError(`Couldn't find a movie called "${title}"${year ? ` from ${year}` : ""}.`);

    const { data, cached: fromCache } = await cached(`omdb:id:${first.imdbID}`, () =>
      omdbRequest({ i: first.imdbID, plot: "short" })
    );
    return { type: "movie", cached: fromCache, partialMatch: true, movie: formatMovie(data) };
  }
}

// recommendations come from our own movies table + movies we already cached from OMDb
export async function recommendMovies({ genre, year, sessionId } = {}) {
  let g = typeof genre === "string" ? genre.trim().toLowerCase() : undefined;
  const y = cleanYear(year);

  if (!g && sessionId) {
    const pref = await Preference.findOne({ sessionId }).lean();
    g = pref?.favorite_genre;
  }
  if (!g && !y) throw new ValidationError("Tell me a genre or a year and I'll recommend some movies.");

  const filter = {};
  if (g) filter.genre = g;
  if (y) filter.year = { $gte: y - 2, $lte: y + 2 };
  const local = await Movie.find(filter).sort({ rating: -1 }).limit(6).lean();

  const cacheFilter = { key: /^omdb:(title|id):/ };
  if (g) cacheFilter["data.Genre"] = new RegExp(escapeRegex(g), "i");
  if (y) cacheFilter["data.Year"] = { $in: [y - 2, y - 1, y, y + 1, y + 2].map(String) };
  const fromCache = await ApiCache.find(cacheFilter).limit(6).lean();

  const seen = new Set();
  const movies = [];
  for (const m of local) {
    const k = m.title.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    movies.push({ title: m.title, year: m.year, genre: m.genre, rating: m.rating, director: m.director, plot: m.description, poster: null });
  }
  for (const { data: d } of fromCache) {
    const k = d.Title.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    movies.push({ title: d.Title, year: d.Year, genre: d.Genre, rating: Number(d.imdbRating) || null, director: na(d.Director), plot: na(d.Plot), poster: na(d.Poster) });
  }

  if (!movies.length) {
    throw new NotFoundError(`I don't have any ${g ?? ""} movies${y ? ` from around ${y}` : ""} to recommend yet.`);
  }

  // try to add posters from OMDb (cached after the first time). if it fails we just skip the poster
  if (process.env.OMDB_API_KEY) {
    await Promise.allSettled(
      movies
        .filter((m) => !m.poster)
        .map(async (m) => {
          const { movie } = await getMovie({ title: m.title, year: m.year });
          m.poster = movie.poster;
        })
    );
  }

  return {
    type: "movies",
    title: `Recommended${g ? ` ${g}` : ""} movies${y ? ` around ${y}` : ""}`,
    movies: movies.slice(0, 10),
  };
}
