import { askJson } from "../llm.js";
import { parsePrice } from "../price.js";

const PAGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["storeName", "products"],
  properties: {
    storeName: { type: "string", description: "the store's name, like Best Buy" },
    products: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "price", "originalPrice", "inStock"],
        properties: {
          title: { type: "string" },
          price: { type: "number", description: "current price as a number" },
          originalPrice: { type: ["number", "null"], description: "price before discount if shown" },
          inStock: { type: ["boolean", "null"] },
        },
      },
    },
  },
};

// agent 5: turns shopping results + scraped pages into clean product rows
export async function extractor(state, { emit }) {
  // shopping results already have structure, just parse the prices
  let fromShopping = 0;
  for (const item of state.listings) {
    if (item.extracted) continue;
    item.extracted = true;
    const price = parsePrice(item.price);
    if (!price) continue;
    state.raw.push({
      title: item.title,
      ...splitStore(item.store),
      price: price.amount,
      currency: price.currency,
      originalPrice: parsePrice(item.originalPrice)?.amount ?? null,
      discount: item.discount,
      delivery: item.delivery,
      rating: item.rating,
      ratingCount: item.ratingCount,
      image: item.image,
      link: item.link,
      source: "Google Shopping",
    });
    fromShopping++;
  }

  // scraped pages need the model to read them
  const pages = state.pages.filter((p) => !p.extracted);
  const results = await Promise.all(
    pages.map(async (page) => {
      page.extracted = true;
      if (!page.text) return 0;
      try {
        const data = await askJson({
          name: "page_products",
          system: `Extract every product with a price from this store page text.
Only real products for sale with a clear price. Skip ads, shipping costs, monthly payment amounts and protection plans.
Prices are numbers without symbols.`,
          user: `Looking for: ${state.plan.product}\nPage: ${page.url}\n\n${page.text}`,
          schema: PAGE_SCHEMA,
        });
        for (const p of data.products) {
          if (!(p.price > 0)) continue;
          state.raw.push({
            title: p.title,
            ...splitStore(data.storeName || page.domain),
            price: p.price,
            currency: "USD",
            originalPrice: p.originalPrice,
            discount: p.originalPrice > p.price ? `${Math.round((1 - p.price / p.originalPrice) * 100)}% OFF` : null,
            delivery: null,
            rating: null,
            ratingCount: null,
            image: null,
            link: page.url,
            inStock: p.inStock,
            source: `Scraped from ${page.domain}`,
          });
        }
        emit({ type: "extracted", url: page.url, store: data.storeName, count: data.products.length });
        return data.products.length;
      } catch (err) {
        emit({ type: "warn", agent: "extractor", message: `couldn't read ${page.domain}: ${err.message}` });
        return 0;
      }
    })
  );

  const fromPages = results.reduce((a, b) => a + b, 0);
  state.extracted = true;
  state.cleaned = false;
  state.validated = false;
  return `${fromShopping} products from shopping, ${fromPages} from ${pages.length} scraped pages (${state.raw.length} total)`;
}

// "Walmart - Seller" / "eBay - swingcomputers" / "Newegg.com - X marketplace" -> store + seller
function splitStore(name = "") {
  const [main, ...rest] = name.split(" - ");
  const store = main.replace(/\.com$/i, "").trim() || name;
  const seller = rest.join(" - ").replace(/marketplace/i, "").trim();
  return { store, seller: seller && seller.toLowerCase() !== "seller" ? seller : rest.length ? "marketplace seller" : null };
}
