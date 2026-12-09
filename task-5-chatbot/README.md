# Movie & Jokes Chatbot

Exercise #5. A chatbot with three tools:

- **Database chat** - ask questions in plain English about movies, users and reviews ("Find users over 25", "Count total movies by genre")
- **Movie database** - movie details from the OMDb API (plot, cast, ratings, poster, runtime), search, and recommendations
- **Dad jokes** - jokes from icanhazdadjoke.com with categories, thumbs up/down and keyword search

Built with Node.js, Express, MongoDB (Mongoose) and OpenAI function calling. The frontend is plain HTML/CSS/JS.

## Setup

You need Node.js 20+ and MongoDB running locally (or a MongoDB Atlas connection string).

```bash
cd task-5-chatbot
npm install
cp .env.example .env     # then fill in the keys
npm run seed             # loads sample movies, users, reviews and jokes
npm start
```

Open http://localhost:3000

`.env`:

| Variable | What it is |
|---|---|
| `OPENAI_API_KEY` | OpenAI key, needed for the chat |
| `OMDB_API_KEY` | free key from https://www.omdbapi.com/apikey.aspx (1,000 requests/day). You have to click the activation link in the email |
| `MONGODB_URI` | defaults to `mongodb://127.0.0.1:27017/movie_chatbot` |
| `PORT` | defaults to 3000 |

## How it works

The user's message goes to OpenAI along with the tool definitions. The model picks a tool, the server runs it and sends the result back, then the model writes a short reply. The frontend renders each tool result by its type (table, movie card, movie grid, joke card, error).

```
public/            frontend (index.html, styles.css, app.js)
src/
  index.js         starts the server
  server.js        express routes + error handler
  chat.js          openai loop, tool definitions, history, tool usage logging
  db.js            mongo connection
  models.js        mongoose schemas + indexes
  seed.js          sample data (npm run seed)
  tools/
    database.js    natural language -> validated mongo query
    omdb.js        OMDb lookups, search, recommendations, caching
    jokes.js       jokes api, categories, fallback, ratings, search
    preferences.js saved favorite genre / joke category
  lib/
    http.js        fetch with timeout + retry
    errors.js      error classes with user friendly messages
test/              tests (node:test)
```

### Database chat tool

The model never writes raw MongoDB queries. It fills in a small query spec:

```json
{ "collection": "users", "filters": [{ "field": "age", "op": "gt", "value": 25 }], "sort": { "field": "age", "order": "desc" } }
```

`validateQuery` only allows known collections, known fields and the operators `eq ne gt gte lt lte contains in`, casts every value to the field's type (so `{ "$ne": null }` can't sneak in), escapes regex, and caps the limit. `group_by` handles "count movies by genre" and `count` handles "how many...". Results come back as `{ columns, rows, total, page, totalPages }`.

Collections: `movies` (title, year, genre, rating, director, description), `users` (name, email, age, favorite_genre), `reviews` (movie_id, user_id, rating, comment, date). Reviews show the movie title and user name instead of ids.

### Movie database tool

- `get_movie_details` uses `?t={title}&y={year}`. If there's no exact match it searches (`?s=`) and uses the closest match, so partial titles like "incep" work
- `search_movies` lists matching titles
- `recommend_movies` recommends by genre and/or year from our own movies + movies already cached from OMDb, and adds posters. With no genre it uses the user's saved favorite genre
- every OMDb response is cached in the `apicaches` collection for 7 days (TTL index)
- "Movie not found", a bad or missing key, the daily limit, and network errors all give a clear message

### Dad jokes tool

- random joke from `https://icanhazdadjoke.com/` with `Accept: application/json`
- categories: `dad` (random), `programming` and `general` (picked with search terms, since the API only has dad jokes)
- every joke is saved in the `jokes` collection. If the API is down you get a saved joke from the same category instead
- thumbs up/down are saved per joke, and keyword search combines API results with saved jokes

### Database

Collections: `movies`, `users`, `reviews`, `jokes`, `messages` (conversation history), `apicaches` (cached API responses), `preferences` (favorite genre / joke category per session), `toolusages` (which tool ran, args, success, time taken).

Schemas have validation (required fields, min/max, enums, email format, unique email) and indexes on the fields we filter and sort on (genre+rating, rating, year, age, review movie/user, session+date, cache key).

### Errors and validation

- input is checked on the server (message length, session id, query spec, years, vote values)
- OMDb and joke API calls have an 8s timeout and retry twice with backoff on network errors, 429 and 5xx (not on 4xx). The OpenAI SDK also retries
- tool errors are sent back to the model as a friendly message and shown in the chat as an error card, so the chat keeps working
- the express error handler turns everything into `{ error: "friendly message" }` with the right status code

### Performance

- indexes on everything we query, `.lean()` reads, and a 5s `maxTimeMS` on database queries
- OMDb responses cached in MongoDB, so repeated lookups don't hit the API
- table results are paginated (10 per page) with Prev/Next, using `POST /api/query`
- posters use `loading="lazy"`
- only the last 20 messages are sent to the model, and big results are trimmed before going to the model

## API

| Method | Route | |
|---|---|---|
| POST | `/api/chat` | `{ sessionId, message }` -> `{ reply, results }` |
| GET | `/api/history/:sessionId` | conversation history |
| DELETE | `/api/history/:sessionId` | clear the chat |
| POST | `/api/query` | `{ query, page }` -> a page of a table result |
| POST | `/api/jokes/:id/rate` | `{ vote: "up" \| "down" }` |
| GET | `/api/health` | server + db status |

## Tests

```bash
npm test
```

The tests use the built-in `node:test` runner and need MongoDB running. Each test file creates its own `chatbot_test_*` database and drops it at the end. External APIs are mocked, so no keys are needed.

- `database-tool.test.js` - query validation, injection attempts, the 4 example questions against real data, pagination, schema validation
- `omdb.test.js` - response mapping, caching, partial matches, not found, retries, bad/missing key, recommendations
- `jokes.test.js` - api calls + headers, saving, fallback when the api is down, ratings, search
- `chat.test.js` - the tool calling loop with a fake OpenAI client, history, tool usage logging, error handling
- `api.test.js` - the express routes and error responses
- `http.test.js` - retry logic

## Troubleshooting

**`Couldn't connect to MongoDB` on start**
MongoDB isn't running or `MONGODB_URI` is wrong. On Windows check the "MongoDB" service is running (`Get-Service MongoDB`), on Mac `brew services start mongodb-community`. Using Atlas? Make sure your IP is allowed.

**"The movie database isn't set up yet"**
`OMDB_API_KEY` is missing from `.env`. Restart the server after adding it.

**"The OMDb API key is invalid or not activated yet"**
OMDb emails you an activation link, the key doesn't work until you click it.

**Chat says "The AI service isn't responding"**
Check `OPENAI_API_KEY` and that your account has credit. The server log shows the real error.

**Jokes always show the "saved jokes" notice**
icanhazdadjoke.com can't be reached from your network. The app keeps working with the saved jokes. Run `npm run seed` if there are none.

**The tables are empty**
Run `npm run seed` to load the sample data.

**Tests fail with a connection error**
The tests need MongoDB on `127.0.0.1:27017`. Set `TEST_MONGODB_URI` to use a different server.
