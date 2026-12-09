import { runWithTools, tool } from "../llm.js";
import { searchShopping, searchWeb } from "../tools/serper.js";

const MAX_SEARCHES = 7;

// agent 3: runs the searches with serper (it can also come up with extra ones if results are thin)
export async function searcher(state, { emit }) {
  const done = new Set(state.searchesDone.map((s) => `${s.type}:${s.q.toLowerCase()}`));
  const before = state.listings.length;

  const handlers = {
    search_shopping: async ({ query }) => {
      const key = `shopping:${query.toLowerCase()}`;
      if (done.has(key)) return { note: "already searched this" };
      done.add(key);

      const { items, credits } = await searchShopping(query, { gl: state.gl });
      state.credits += credits;

      let added = 0;
      for (const item of items) {
        const id = `${item.store}|${item.title}|${item.price}`.toLowerCase();
        if (state.seen.has(id)) continue;
        state.seen.add(id);
        state.listings.push(item);
        added++;
      }
      state.searchesDone.push({ q: query, type: "shopping", count: items.length });
      emit({ type: "search", kind: "shopping", q: query, found: items.length, added });

      const stores = [...new Set(items.map((i) => i.store))];
      return { found: items.length, newListings: added, stores: stores.slice(0, 15) };
    },

    search_web: async ({ query }) => {
      const key = `web:${query.toLowerCase()}`;
      if (done.has(key)) return { note: "already searched this" };
      done.add(key);

      const { results, credits } = await searchWeb(query, { gl: state.gl });
      state.credits += credits;
      for (const r of results) {
        if (!state.webResults.some((w) => w.link === r.link)) state.webResults.push(r);
      }
      state.searchesDone.push({ q: query, type: "web", count: results.length });
      emit({ type: "search", kind: "web", q: query, found: results.length });

      return { found: results.length, sites: results.map((r) => r.domain) };
    },
  };

  const planned = state.plan.searches.map((s) => `- ${s.type}: ${s.q}`).join("\n");
  const already = state.searchesDone.map((s) => `- ${s.type}: ${s.q} (${s.count} results)`).join("\n") || "none";

  const summary = await runWithTools({
    system: `You are the search agent of a price comparison team. Use the tools to search.
Run the planned searches. If this is a second round (some searches already done), come up with NEW queries
that find products or stores we're missing (other brands, other price ranges). Don't repeat searches.
When done, reply with one short sentence about what you found.`,
    user: `Product: ${state.plan.product}
Planned searches:
${planned}

Already done:
${already}

Listings collected so far: ${state.listings.length}`,
    tools: [
      tool("search_shopping", "Google Shopping search, returns products with price and store", { query: { type: "string" } }),
      tool("search_web", "Normal Google search, returns web pages (use to find store pages)", { query: { type: "string" } }),
    ],
    handlers,
    maxCalls: MAX_SEARCHES,
    onToolCall: (name, args) => emit({ type: "tool", agent: "searcher", tool: name, args }),
  });

  state.searchRounds++;
  return summary || `Found ${state.listings.length - before} new listings`;
}
