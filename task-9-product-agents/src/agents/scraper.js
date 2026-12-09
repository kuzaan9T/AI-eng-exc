import { runWithTools, tool } from "../llm.js";
import { scrapePage, safeDomain } from "../tools/serper.js";

const MAX_PAGES = 3; // scraping costs 10 credits a page

// agent 4: picks the best store pages from the web results and reads them
export async function scraper(state, { emit }) {
  state.scrapeRounds++;

  const candidates = state.webResults
    .filter((r) => !state.pages.some((p) => p.url === r.link))
    .slice(0, 20)
    .map((r, i) => `${i + 1}. [${r.domain}] ${r.title}\n   ${r.link}\n   ${r.snippet.slice(0, 140)}`)
    .join("\n");

  if (!candidates) return "No web pages to scrape";

  const summary = await runWithTools({
    system: `You are the scraper agent. From the search results, pick store pages that LIST products WITH prices
(retailer category/search pages or product pages on stores like Amazon, Best Buy, Walmart, Newegg...).
Skip reviews, blogs, news, forums and youtube. Scrape at most ${MAX_PAGES} pages, prefer different stores.
When done, reply with one short sentence.`,
    user: `Product: ${state.plan.product}\n\nSearch results:\n${candidates}`,
    tools: [tool("scrape_page", "Read a web page and keep its text for the extractor", { url: { type: "string" } })],
    handlers: {
      scrape_page: async ({ url }) => {
        if (state.pages.length >= MAX_PAGES * state.scrapeRounds) return { error: "page limit reached" };
        const { text, title, credits } = await scrapePage(url);
        state.credits += credits;

        const trimmed = keepPriceParts(text);
        const pricesSeen = (trimmed.match(/[$£€]\s?\d/g) || []).length;
        state.pages.push({ url, domain: safeDomain(url), title, text: trimmed, extracted: false });
        emit({ type: "scrape", url, domain: safeDomain(url), chars: text.length, pricesSeen });

        return { ok: true, pricesSeen, title };
      },
    },
    maxCalls: MAX_PAGES,
    onToolCall: (name, args) => emit({ type: "tool", agent: "scraper", tool: name, args }),
  });

  return summary || `Scraped ${state.pages.length} pages`;
}

// pages are huge, keep the lines around prices so the extractor gets the useful part
function keepPriceParts(text, max = 14000) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const keep = new Set();
  lines.forEach((line, i) => {
    if (/[$£€]\s?\d/.test(line)) for (let j = Math.max(0, i - 3); j <= Math.min(lines.length - 1, i + 1); j++) keep.add(j);
  });
  const out = [...keep].sort((a, b) => a - b).map((i) => lines[i]).join("\n");
  return out.slice(0, max);
}
