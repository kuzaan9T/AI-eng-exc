import { askJson } from "../llm.js";

// rough rates so mixed currencies can still be sorted together
const TO_USD = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, INR: 0.012, AED: 0.27, JPY: 0.0067 };

const BATCH = 40;

// agent 6: removes duplicates, same currency, and gives every listing a model name so the same
// product sold at different stores can be grouped
export async function cleaner(state, { emit }) {
  // exact duplicates (same store, same title, same price)
  const seen = new Set();
  const unique = [];
  for (const p of state.raw) {
    const key = `${p.store}|${p.title.toLowerCase().replace(/\s+/g, " ")}|${p.price}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(p);
  }

  const products = unique.map((p, i) => ({
    ...p,
    id: `p${i + 1}`,
    priceUsd: Math.round(p.price * (TO_USD[p.currency] ?? 1) * 100) / 100,
  }));

  // name the models in batches
  const batches = [];
  for (let i = 0; i < products.length; i += BATCH) batches.push(products.slice(i, i + BATCH));

  await Promise.all(
    batches.map(async (batch) => {
      try {
        const { items } = await askJson({
          name: "models",
          system: `For each listing give the brand and a short model name that is the same for the same product
at different stores (like "Lenovo IdeaPad Slim 3i 15.6 (i5, 8GB, 512GB)"). Keep specs that make it a different product.`,
          user: batch.map((p) => `${p.id}: ${p.title}`).join("\n"),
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
                  required: ["id", "brand", "model"],
                  properties: { id: { type: "string" }, brand: { type: "string" }, model: { type: "string" } },
                },
              },
            },
          },
        });
        for (const it of items) {
          const p = batch.find((b) => b.id === it.id);
          if (p) Object.assign(p, { brand: it.brand, model: it.model });
        }
      } catch (err) {
        emit({ type: "warn", agent: "cleaner", message: err.message });
      }
    })
  );

  for (const p of products) {
    p.brand ??= "Other";
    p.model ??= p.title;
  }

  // how many stores sell each model
  const byModel = new Map();
  for (const p of products) {
    const k = p.model.toLowerCase();
    byModel.set(k, (byModel.get(k) || new Set()).add(p.store));
  }
  for (const p of products) p.storesWithModel = byModel.get(p.model.toLowerCase()).size;

  state.products = products;
  state.cleaned = true;
  state.validated = false;
  const removed = state.raw.length - unique.length;
  return `${products.length} products, ${removed} duplicates removed, ${byModel.size} different models`;
}
