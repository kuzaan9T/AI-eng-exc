import { askJson } from "../llm.js";

export const AGENT_INFO = {
  planner: "plans the searches (needs nothing)",
  searcher: "runs google shopping + web searches with serper (needs a plan). Can be sent again for more results",
  scraper: "reads up to 3 store pages from the web results (needs web results)",
  extractor: "turns shopping results and scraped pages into product rows (needs listings or pages)",
  cleaner: "removes duplicates and names the models (needs extracted products)",
  validator: "removes accessories / wrong products, flags used & refurbished (needs cleaned products)",
  storeAnalyst: "summarizes what every store offers (needs validated products)",
  reporter: "sorts low to high and writes the final summary + picks (needs store analysis)",
};

// agent 1: looks at the shared state and decides who works next
export async function supervisor(state, history) {
  const view = {
    query: state.query,
    plan: state.plan ? `${state.plan.searches.length} searches planned` : "none",
    searchesDone: state.searchesDone.length,
    searchRounds: state.searchRounds,
    shoppingListings: state.listings.length,
    webResults: state.webResults.length,
    scrapedPages: state.pages.length,
    scrapeRounds: state.scrapeRounds,
    rawProducts: state.raw.length,
    fresh: state.done,
    keptProducts: state.validated ? state.products.length : "not validated yet",
    rejected: state.rejected.length,
    stores: state.stores.length,
    report: state.report ? "written" : "none",
  };

  return askJson({
    name: "decision",
    system: `You are the supervisor of a team of agents that finds every listing of a product online and compares prices.
Each turn you pick ONE agent to work next, or FINISH when the report is written and up to date.

Agents:
${Object.entries(AGENT_INFO).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

Rules:
- Follow the "needs" of each agent. "fresh" shows which steps are up to date with the latest data.
- Use the scraper once if there are web results, before extracting.
- If after validation there are fewer than 15 kept products and searchRounds < 2, send the searcher again
  (then extractor, cleaner, validator... run again).
- FINISH only when the reporter is fresh.
reason: one short sentence, talk like a team lead.`,
    user: `State:\n${JSON.stringify(view, null, 2)}\n\nSteps so far: ${history.join(" -> ") || "none"}`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["next", "reason"],
      properties: {
        next: { type: "string", enum: [...Object.keys(AGENT_INFO), "FINISH"] },
        reason: { type: "string" },
      },
    },
  });
}
