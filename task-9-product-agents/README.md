# Task 9 - Price Hunt (multi-agent product search)

Type a product (laptop, iPhone 15, AirPods...) and a team of agents searches the web, finds the listings from every store, and gives you all the prices sorted low to high, plus what each website offers.

## The agents

There's a supervisor that looks at the shared state and decides who works next, in a loop, until the report is done (same idea as the supervisor diagram from the lesson).

1. **Supervisor** - picks the next agent each step, or finishes
2. **Planner** - turns "laptop" into 6-7 different searches (brands, budget, premium, deals)
3. **Searcher** - runs Google Shopping + Google web searches with Serper (tool calling). If there aren't enough results the supervisor sends it again for more
4. **Scraper** - picks the best store pages from the web results and reads them with Serper scrape (max 3 pages)
5. **Extractor** - turns shopping results and scraped pages into product rows with prices
6. **Cleaner** - removes duplicates, converts currencies, names the model so the same product at different stores gets grouped
7. **Validator** - removes stuff that isn't the product (accessories, other phones, monthly payment prices, fake prices) and flags used / refurbished
8. **Store analyst** - works out what every store offers (how many, price range, cheapest, deals, rating) and writes a short note
9. **Reporter** - sorts low to high, writes the summary and picks (cheapest, best value, best rated, premium)

If the supervisor picks an agent that can't run yet, the code falls back to the right next step so it never gets stuck.

## The page

- search box + example searches
- live view of the agent team: what the supervisor decided and why, which agent is working, every search and page read
- results: summary + top picks, then every listing low to high
- sort (low/high/rating), filter by store, condition, price range, name
- a card for every store with what they offer, click to see only their prices
- list of what the validator removed and why

## Run it

```bash
npm install
```

Make a `.env`:

```
OPENAI_API_KEY=your-openai-key
SERPER_API_KEY=your-serper-key
PORT=3009
```

Get a Serper key at https://serper.dev. Then:

```bash
npm start
```

Open http://localhost:3009.

A search takes about 1-2 minutes and uses around 20 Serper credits. You can change the model with `MODEL=` in `.env` (default `gpt-4.1-mini`).

## Files

- `src/server.js` - express + the `/api/search` stream (server-sent events)
- `src/graph.js` - the supervisor loop and shared state
- `src/agents/` - one file per agent
- `src/tools/serper.js` - shopping, web search and scrape
- `src/llm.js` - openai helpers (json output + tool calling loop)
- `public/` - the frontend
