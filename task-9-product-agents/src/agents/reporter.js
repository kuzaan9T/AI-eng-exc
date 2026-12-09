import { askJson } from "../llm.js";

// agent 9: sorts low to high, picks the standouts and writes the final summary
export async function reporter(state) {
  state.products.sort((a, b) => a.priceUsd - b.priceUsd);
  const list = state.products;

  // send a spread of the list (cheap, middle, expensive) so the model sees the whole market
  const sample = list.length <= 60 ? list : [...list.slice(0, 25), ...list.filter((_, i) => i % 5 === 0).slice(0, 20), ...list.slice(-15)];
  const unique = [...new Map(sample.map((p) => [p.id, p])).values()];

  const report = await askJson({
    name: "report",
    system: `You write the final result of a price comparison for "${state.plan.product}".
summary: 2-4 sentences, how many products and stores, the price range, and what you get at each price level.
picks: 3-5 standout products from the list, labels like "Cheapest", "Best value", "Best rated", "Premium pick".
Only use ids from the list.`,
    user: `${list.length} products from ${state.stores.length} stores, $${list[0]?.priceUsd} to $${list.at(-1)?.priceUsd}.\n\n` +
      unique.map((p) => `${p.id} | $${p.priceUsd} | ${p.store} | ${p.model} | rating ${p.rating ?? "-"} (${p.ratingCount ?? 0}) | ${p.condition}${p.discount ? " | " + p.discount : ""}`).join("\n"),
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["summary", "picks"],
      properties: {
        summary: { type: "string" },
        picks: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["label", "id", "why"],
            properties: { label: { type: "string" }, id: { type: "string" }, why: { type: "string" } },
          },
        },
      },
    },
  });

  report.picks = report.picks.filter((p) => list.some((x) => x.id === p.id));
  state.report = report;
  return `Sorted ${list.length} products low to high, ${report.picks.length} picks`;
}
