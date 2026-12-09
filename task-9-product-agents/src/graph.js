import { supervisor } from "./agents/supervisor.js";
import { planner } from "./agents/planner.js";
import { searcher } from "./agents/searcher.js";
import { scraper } from "./agents/scraper.js";
import { extractor } from "./agents/extractor.js";
import { cleaner } from "./agents/cleaner.js";
import { validator } from "./agents/validator.js";
import { storeAnalyst } from "./agents/storeAnalyst.js";
import { reporter } from "./agents/reporter.js";

const AGENTS = { planner, searcher, scraper, extractor, cleaner, validator, storeAnalyst, reporter };
const ORDER = ["planner", "searcher", "scraper", "extractor", "cleaner", "validator", "storeAnalyst", "reporter"];
const MAX_STEPS = 16;

// when an agent runs, everything after it has to run again
function markDone(state, name) {
  const i = ORDER.indexOf(name);
  for (const later of ORDER.slice(i + 1)) state.done[later] = false;
  state.done[name] = true;
}

// can this agent run right now?
function ready(state, name) {
  switch (name) {
    case "planner": return !state.plan;
    case "searcher": return !!state.plan && state.searchRounds < 2;
    case "scraper": return state.webResults.length > 0 && state.scrapeRounds < 1;
    case "extractor": return state.listings.length > 0 || state.pages.length > 0;
    case "cleaner": return state.done.extractor && state.raw.length > 0;
    case "validator": return state.done.cleaner;
    case "storeAnalyst": return state.done.validator && state.products.length > 0;
    case "reporter": return state.done.storeAnalyst;
    case "FINISH": return state.done.reporter;
  }
  return false;
}

// what should run if the supervisor picks something that can't run
function fallback(state) {
  if (!state.plan) return "planner";
  if (state.searchRounds === 0) return "searcher";
  if (ready(state, "scraper") && !state.done.scraper) return "scraper";
  for (const name of ["extractor", "cleaner", "validator", "storeAnalyst", "reporter"]) {
    if (!state.done[name]) return ready(state, name) ? name : "FINISH";
  }
  return "FINISH";
}

export async function runSearch(query, { emit, signal, gl = "us" }) {
  const state = {
    query,
    gl,
    plan: null,
    searchesDone: [],
    searchRounds: 0,
    scrapeRounds: 0,
    listings: [],
    seen: new Set(),
    webResults: [],
    pages: [],
    raw: [],
    products: [],
    rejected: [],
    stores: [],
    report: null,
    credits: 0,
    extracted: false,
    cleaned: false,
    validated: false,
    done: Object.fromEntries(ORDER.map((n) => [n, false])),
  };
  const history = [];

  for (let step = 1; step <= MAX_STEPS; step++) {
    if (signal?.aborted) return;

    let decision;
    try {
      decision = await supervisor(state, history);
    } catch (err) {
      decision = { next: fallback(state), reason: `(supervisor error, going with the default) ${err.message}` };
    }

    let next = decision.next;
    if (!ready(state, next) || (next !== "searcher" && state.done[next] && next !== "FINISH")) {
      const fixed = fallback(state);
      emit({ type: "supervisor", step, next: fixed, reason: decision.reason, overridden: next });
      next = fixed;
    } else {
      emit({ type: "supervisor", step, next, reason: decision.reason });
    }

    if (next === "FINISH") break;

    emit({ type: "agent-start", agent: next });
    const started = Date.now();
    try {
      const summary = await AGENTS[next](state, { emit });
      markDone(state, next);
      history.push(next);
      emit({ type: "agent-done", agent: next, summary, ms: Date.now() - started, credits: state.credits });
    } catch (err) {
      history.push(`${next} (failed)`);
      emit({ type: "agent-error", agent: next, message: err.message });
      // planner or searcher failing means we have nothing to work with
      if (next === "planner" || (next === "searcher" && state.listings.length === 0)) throw err;
      state.done[next] = true;
    }
  }

  if (!state.report && state.products.length) {
    state.products.sort((a, b) => a.priceUsd - b.priceUsd);
  }

  return {
    query,
    product: state.plan?.product ?? query,
    products: state.products,
    rejected: state.rejected,
    stores: state.stores,
    report: state.report,
    searches: state.searchesDone,
    pages: state.pages.map((p) => ({ url: p.url, domain: p.domain })),
    credits: state.credits,
    steps: history,
  };
}
