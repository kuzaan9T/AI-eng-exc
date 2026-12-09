// serper.dev tools: google shopping, google web search and page scraping

const SEARCH_URL = "https://google.serper.dev";
const SCRAPE_URL = "https://scrape.serper.dev";

async function call(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "X-API-KEY": process.env.SERPER_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Serper error ${res.status}`);
  return data;
}

// google shopping: products with price, store, rating, delivery
export async function searchShopping(q, { gl = "us" } = {}) {
  const data = await call(`${SEARCH_URL}/shopping`, { q, gl });
  return {
    credits: data.credits ?? 0,
    items: (data.shopping || []).map((s) => ({
      title: s.title,
      store: s.source,
      price: s.price,
      originalPrice: s.originalPrice ?? null,
      discount: s.discount ?? null,
      delivery: s.delivery ?? null,
      rating: s.rating ?? null,
      ratingCount: s.ratingCount ?? null,
      image: s.imageUrl ?? null,
      link: s.link,
      from: "shopping",
      query: q,
    })),
  };
}

// normal google search: used to find store pages worth scraping
export async function searchWeb(q, { gl = "us" } = {}) {
  const data = await call(`${SEARCH_URL}/search`, { q, gl });
  return {
    credits: data.credits ?? 0,
    results: (data.organic || []).map((r) => ({
      title: r.title,
      link: r.link,
      snippet: r.snippet ?? "",
      domain: safeDomain(r.link),
      query: q,
    })),
  };
}

// read a web page as text (costs more credits, so the scraper agent is capped)
export async function scrapePage(url) {
  const data = await call(SCRAPE_URL, { url });
  return { credits: data.credits ?? 0, text: data.text || "", title: data.metadata?.title || "" };
}

export function safeDomain(link) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
