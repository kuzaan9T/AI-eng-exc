import { askJson } from "../llm.js";

// agent 2: turns "laptop" into a handful of different searches so we don't miss stuff
export async function planner(state, { emit }) {
  const plan = await askJson({
    name: "search_plan",
    system: `You plan product searches for a price comparison tool.
Given what the user wants to buy, write different search queries that together cover the whole market:
different brands, budget vs premium, popular models, deals. Keep each query short like a real shopper would type.
- 4 or 5 "shopping" queries (google shopping, gives products with prices)
- 2 "web" queries (normal google, used to find store pages like "buy X price" or "X deals")
Also list words that mean a result is NOT the product itself (accessories, parts, cases...).`,
    user: `The user searched for: "${state.query}"`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["product", "category", "searches", "notTheProduct"],
      properties: {
        product: { type: "string", description: "what the user wants, cleaned up" },
        category: { type: "string" },
        searches: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["q", "type"],
            properties: { q: { type: "string" }, type: { type: "string", enum: ["shopping", "web"] } },
          },
        },
        notTheProduct: { type: "array", items: { type: "string" } },
      },
    },
  });

  state.plan = plan;
  emit({ type: "plan", plan });
  return `Planned ${plan.searches.length} searches for "${plan.product}"`;
}
