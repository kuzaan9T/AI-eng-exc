import { askJson } from "../llm.js";

const BATCH = 40;

// agent 7: throws out things that aren't the product (bags, chargers, parts...) and flags used/refurbished
export async function validator(state, { emit }) {
  const products = state.products;
  const prices = products.map((p) => p.priceUsd).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)] || 0;

  const batches = [];
  for (let i = 0; i < products.length; i += BATCH) batches.push(products.slice(i, i + BATCH));

  const verdicts = new Map();
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const { items } = await askJson({
          name: "checks",
          system: `You check listings for a price comparison of "${state.plan.product}".
keep=false if the listing is NOT that product: accessories, parts, cases, bags, chargers, subscriptions,
bundles where the main item is something else, or a totally different product.
Things that usually aren't the product: ${state.plan.notTheProduct.join(", ")}.
Cheap budget versions ARE the product, never remove something just because it's cheap or low-spec.
Only a price that's impossible for the real thing (like $12 or $37 for a laptop when the median is ${median}) means
it's a deposit, rental, monthly payment or fake, remove those.
condition: new / used / refurbished / unknown from the title or store (Back Market, "Renewed", "Refurbished" = refurbished,
"Pre-owned" = used, normal retailers = new). reason: a few words.`,
          user: batch.map((p) => `${p.id} | $${p.priceUsd} | ${p.store} | ${p.title}`).join("\n"),
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["items"],
            properties: {
              items: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id", "keep", "condition", "reason"],
                  properties: {
                    id: { type: "string" },
                    keep: { type: "boolean" },
                    condition: { type: "string", enum: ["new", "used", "refurbished", "unknown"] },
                    reason: { type: "string" },
                  },
                },
              },
            },
          },
        });
        for (const it of items) verdicts.set(it.id, it);
      } catch (err) {
        emit({ type: "warn", agent: "validator", message: err.message });
      }
    })
  );

  const kept = [];
  const rejected = [];
  for (const p of products) {
    const v = verdicts.get(p.id);
    p.condition = v?.condition ?? "unknown";
    if (v && !v.keep) rejected.push({ ...p, reason: v.reason });
    else kept.push(p);
  }

  state.products = kept;
  state.rejected = rejected;
  state.validated = true;
  return `Kept ${kept.length}, removed ${rejected.length} that weren't the product`;
}
