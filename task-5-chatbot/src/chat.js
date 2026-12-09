import OpenAI from "openai";
import { Message, ToolUsage, Movie, GENRES, JOKE_CATEGORIES } from "./models.js";
import { runQuery, OPERATORS, SCHEMA_DESCRIPTION } from "./tools/database.js";
import { getMovie, searchMovies, recommendMovies } from "./tools/omdb.js";
import { getJoke, searchJokes } from "./tools/jokes.js";
import { savePreferences, getPreferences } from "./tools/preferences.js";
import { AppError, ValidationError } from "./lib/errors.js";

const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const MAX_TOOL_ROUNDS = 5;
const HISTORY_LIMIT = 20;

let client;
// tests swap this out for a fake client
export function setClient(c) {
  client = c;
}
function getClient() {
  // the sdk already retries rate limits / 5xx a couple of times
  return (client ??= new OpenAI({ maxRetries: 2, timeout: 60_000 }));
}

const SYSTEM_PROMPT = `You are a friendly assistant in a movie app. You have tools for:
- the local movie database (movies, users, reviews) -> query_database
- the OMDb movie API -> get_movie_details, search_movies, recommend_movies
- dad jokes -> get_joke, search_jokes
- saving the user's preferences -> save_preferences

Rules:
- Call a tool for EVERY question about data, jokes or movies, even if something similar came up earlier in the chat. Never answer from memory and never make data up.
- The app already shows tool results to the user as tables, movie cards and joke cards. So never write tables, lists or the joke text in your reply. Just reply with 1-2 short sentences of plain text (no markdown).
- If a tool returns an error, explain it in a friendly way and suggest what to try. Don't fill in the missing info yourself.`;

async function toolDefinitions() {
  const genres = await Movie.distinct("genre").catch(() => GENRES);
  const fn = (name, description, properties, required = []) => ({
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required } },
  });

  return [
    fn(
      "query_database",
      `Query the local database. Collections and fields: ${SCHEMA_DESCRIPTION}. Movie genres in the db: ${genres.join(", ")}. ` +
        `Use group_by to count rows per value (e.g. movies per genre), count to only count rows.`,
      {
        collection: { type: "string", enum: ["movies", "users", "reviews"] },
        filters: {
          type: "array",
          items: {
            type: "object",
            properties: {
              field: { type: "string" },
              op: { type: "string", enum: OPERATORS },
              value: { type: ["string", "number"] },
            },
            required: ["field", "op", "value"],
          },
        },
        sort: {
          type: "object",
          properties: { field: { type: "string" }, order: { type: "string", enum: ["asc", "desc"] } },
        },
        limit: { type: "integer", description: "max rows, only when the user asks for a specific amount" },
        group_by: { type: "string" },
        count: { type: "boolean" },
      },
      ["collection"]
    ),
    fn("get_movie_details", "Get plot, cast, ratings, poster and runtime of a movie from OMDb. Partial titles are ok.", {
      title: { type: "string" },
      year: { type: "integer" },
    }, ["title"]),
    fn("search_movies", "Search OMDb for movies whose title matches a word or phrase", {
      query: { type: "string" },
      year: { type: "integer" },
    }, ["query"]),
    fn("recommend_movies", "Recommend movies by genre and/or year. Leave genre out to use the user's saved favorite genre.", {
      genre: { type: "string", enum: GENRES },
      year: { type: "integer" },
    }),
    fn("get_joke", "Get a random joke", { category: { type: "string", enum: JOKE_CATEGORIES } }),
    fn("search_jokes", "Find jokes containing a keyword", { keyword: { type: "string" } }, ["keyword"]),
    fn("save_preferences", "Save the user's favorite movie genre and/or joke category", {
      favorite_genre: { type: "string", enum: GENRES },
      joke_category: { type: "string", enum: JOKE_CATEGORIES },
    }),
  ];
}

const TOOLS = {
  query_database: (args) => runQuery(args),
  get_movie_details: (args) => getMovie(args),
  search_movies: (args) => searchMovies(args),
  recommend_movies: (args, sessionId) => recommendMovies({ ...args, sessionId }),
  get_joke: async (args, sessionId) => {
    const category = args.category ?? (await getPreferences(sessionId)).joke_category;
    return getJoke({ category });
  },
  search_jokes: (args) => searchJokes(args),
  save_preferences: (args, sessionId) => savePreferences({ ...args, sessionId }),
};

function friendlyMessage(err) {
  if (err instanceof AppError) return err.message;
  console.error("tool error:", err);
  return "Something went wrong while running that. Please try again.";
}

// runs a tool and logs the usage. errors are turned into a result instead of thrown
export async function runTool(name, args, sessionId) {
  const start = Date.now();
  let result;
  let error;

  try {
    const tool = TOOLS[name];
    if (!tool) throw new ValidationError(`Unknown tool "${name}"`);
    result = await tool(args ?? {}, sessionId);
  } catch (err) {
    error = friendlyMessage(err);
    result = { type: "error", message: error };
  }

  await ToolUsage.create({ sessionId, tool: name, args, success: !error, ms: Date.now() - start, error }).catch(() => {});
  return { tool: name, ...result };
}

// the model doesn't need everything (like 10 poster urls), keep it small
function forModel(result) {
  let slim = result;
  if (result.type === "table") {
    slim = { collection: result.collection, total: result.total, page: result.page, totalPages: result.totalPages, rows: result.rows };
  } else if (result.type === "movies") {
    slim = { title: result.title, movies: result.movies.map((m) => `${m.title} (${m.year})`) };
  }
  const note = result.type === "error" ? "" : "\n(The user already sees this on screen. Don't list or repeat it, just reply in 1-2 sentences.)";
  return JSON.stringify(slim).slice(0, 6000) + note;
}

export function validateSessionId(sessionId) {
  if (typeof sessionId !== "string" || !/^[a-zA-Z0-9-]{8,64}$/.test(sessionId)) {
    throw new ValidationError("Invalid session id");
  }
  return sessionId;
}

function validateMessage(message) {
  if (typeof message !== "string" || !message.trim()) throw new ValidationError("Please type a message");
  if (message.length > 1000) throw new ValidationError("Message is too long (max 1000 characters)");
  return message.trim();
}

export async function handleChat(sessionId, message) {
  validateSessionId(sessionId);
  message = validateMessage(message);

  const history = await Message.find({ sessionId }).sort({ createdAt: -1, _id: -1 }).limit(HISTORY_LIMIT).lean();
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.reverse().map((m) => ({ role: m.role, content: m.content || "(showed results)" })),
    { role: "user", content: message },
  ];

  const tools = await toolDefinitions();
  const results = [];
  let reply = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let completion;
    try {
      completion = await getClient().chat.completions.create({ model: MODEL, messages, tools });
    } catch (err) {
      console.error("openai error:", err.message);
      throw new AppError("The AI service isn't responding right now. Please try again in a moment.", 502);
    }

    const msg = completion.choices[0].message;
    if (!msg.tool_calls?.length) {
      reply = msg.content ?? "";
      break;
    }

    messages.push(msg);
    for (const call of msg.tool_calls) {
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        // bad json from the model, the tool validation will complain
      }
      const result = await runTool(call.function.name, args, sessionId);
      results.push(result);
      messages.push({ role: "tool", tool_call_id: call.id, content: forModel(result) });
    }
  }

  if (!reply) reply = results.length ? "Here's what I found." : "Sorry, I couldn't come up with an answer.";

  await Message.insertMany([
    { sessionId, role: "user", content: message },
    { sessionId, role: "assistant", content: reply, results },
  ]);

  return { reply, results };
}

export async function getHistory(sessionId) {
  validateSessionId(sessionId);
  const docs = await Message.find({ sessionId }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
  return docs.reverse().map((m) => ({ role: m.role, content: m.content, results: m.results ?? [] }));
}

export async function clearHistory(sessionId) {
  validateSessionId(sessionId);
  const { deletedCount } = await Message.deleteMany({ sessionId });
  return { deleted: deletedCount };
}
