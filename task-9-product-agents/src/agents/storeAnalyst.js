import { askJson } from "../llm.js";

// agent 8: what does every website offer? numbers are calculated, the model writes the summary
export async function storeAnalyst(state) {
  const groups = new Map();
  for (const p of state.products) {
    if (!groups.has(p.store)) groups.set(p.store, []);
    groups.get(p.store).push(p);
  }

  const stores = [...groups.entries()].map(([name, items]) => {
    const sorted = [...items].sort((a, b) => a.priceUsd - b.priceUsd);
    const rated = items.filter((i) => i.rating);
    return {
      name,
      count: items.length,
      min: sorted[0].priceUsd,
      max: sorted.at(-1).priceUsd,
      avg: Math.round(items.reduce((s, i) => s + i.priceUsd, 0) / items.length),
      cheapest: { id: sorted[0].id, title: sorted[0].title, price: sorted[0].priceUsd },
      onSale: items.filter((i) => i.discount).length,
      brands: [...new Set(items.map((i) => i.brand))].slice(0, 6),
      delivery: [...new Set(items.map((i) => i.delivery).filter(Boolean))].slice(0, 2),
      avgRating: rated.length ? Math.round((rated.reduce((s, i) => s + i.rating, 0) / rated.length) * 10) / 10 : null,
      conditions: [...new Set(items.map((i) => i.condition).filter((c) => c !== "unknown"))],
      summary: "",
      bestFor: "",
    };
  });
  stores.sort((a, b) => b.count - a.count || a.min - b.min);

  // the model writes about the top stores, small ones get a simple line
  const top = stores.slice(0, 15);
  try {
    const { stores: written } = await askJson({
      name: "store_summaries",
      system: `You write short shopping notes about each store for "${state.plan.product}".
For each store: summary = 1-2 sentences on what they offer (range, brands, prices, deals, delivery, condition).
bestFor = a few words like "cheapest options", "gaming laptops", "refurbished deals". Use only the data given.`,
      user: JSON.stringify(top.map(({ name, count, min, max, avg, cheapest, onSale, brands, delivery, avgRating, conditions }) => ({ name, count, min, max, avg, cheapest: cheapest.title, onSale, brands, delivery, avgRating, conditions }))),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["stores"],
        properties: {
          stores: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "summary", "bestFor"],
              properties: { name: { type: "string" }, summary: { type: "string" }, bestFor: { type: "string" } },
            },
          },
        },
      },
    });
    for (const w of written) {
      const s = stores.find((x) => x.name === w.name);
      if (s) Object.assign(s, { summary: w.summary, bestFor: w.bestFor });
    }
  } catch {}

  for (const s of stores) {
    if (!s.summary) s.summary = `${s.count} listing${s.count > 1 ? "s" : ""} from $${s.min} to $${s.max}.`;
  }

  state.stores = stores;
  return `Wrote up ${stores.length} stores`;
}
