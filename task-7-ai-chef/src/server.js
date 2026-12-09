import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import fs from "node:fs/promises";
import path from "node:path";
import { Recipe, ShoppingItem } from "./models.js";
import { suggestRecipes, detectIngredients, dishImage, readAloud, friendlyError, MEDIA_DIR } from "./ai.js";

const PORT = process.env.PORT || 3000;
const DIETS = ["any", "vegetarian", "vegan", "gluten-free", "dairy-free", "low-carb", "high-protein"];

const app = express();
app.use(express.json({ limit: "6mb" })); // photos come in as base64
app.use(express.static(path.join(import.meta.dirname, "..", "public")));
app.use("/media", express.static(MEDIA_DIR));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// wraps an openai call so errors turn into a friendly message
async function ai(fn) {
  try {
    return await fn();
  } catch (err) {
    console.error("openai error:", err.message);
    throw new HttpError(502, friendlyError(err));
  }
}

async function findRecipe(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Recipe not found");
  const recipe = await Recipe.findById(id);
  if (!recipe) throw new HttpError(404, "Recipe not found");
  return recipe;
}

// ---------- recipes ----------

app.post("/api/detect", async (req, res) => {
  const image = req.body?.image;
  if (typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) {
    throw new HttpError(400, "Please upload a JPG, PNG or WebP photo");
  }
  if (image.length > 5_500_000) throw new HttpError(413, "That photo is too big");

  const ingredients = await ai(() => detectIngredients(image));
  res.json({ ingredients });
});

app.post("/api/recipes", async (req, res) => {
  const { ingredients, diet = "any", maxTime = 45, servings = 2 } = req.body ?? {};

  if (!Array.isArray(ingredients) || !ingredients.length) throw new HttpError(400, "Add at least one ingredient");
  const clean = [...new Set(ingredients.map((i) => String(i).trim().toLowerCase()).filter(Boolean))];
  if (!clean.length) throw new HttpError(400, "Add at least one ingredient");
  if (clean.length > 30) throw new HttpError(400, "That's a lot of ingredients, please keep it to 30");
  if (clean.some((i) => i.length > 50)) throw new HttpError(400, "Ingredient names should be short");
  if (!DIETS.includes(diet)) throw new HttpError(400, "Unknown diet");

  const time = Number(maxTime);
  const people = Number(servings);
  if (!Number.isInteger(time) || time < 10 || time > 240) throw new HttpError(400, "Time should be between 10 and 240 minutes");
  if (!Number.isInteger(people) || people < 1 || people > 12) throw new HttpError(400, "Servings should be between 1 and 12");

  const suggestions = await ai(() => suggestRecipes({ ingredients: clean, diet, maxTime: time, servings: people }));
  const recipes = await Recipe.insertMany(suggestions);
  res.json({ recipes });
});

app.get("/api/recipes/:id", async (req, res) => {
  res.json(await findRecipe(req.params.id));
});

// images and audio are made once, then reused
app.post("/api/recipes/:id/image", async (req, res) => {
  const recipe = await findRecipe(req.params.id);
  if (!recipe.imageUrl) {
    recipe.imageUrl = await ai(() => dishImage(recipe));
    await recipe.save();
  }
  res.json({ imageUrl: recipe.imageUrl });
});

app.post("/api/recipes/:id/audio", async (req, res) => {
  const recipe = await findRecipe(req.params.id);
  if (!recipe.audioUrl) {
    recipe.audioUrl = await ai(() => readAloud(recipe));
    await recipe.save();
  }
  res.json({ audioUrl: recipe.audioUrl });
});

// ---------- favorites ----------

app.put("/api/recipes/:id/favorite", async (req, res) => {
  const recipe = await findRecipe(req.params.id);
  recipe.favorite = !!req.body?.favorite;
  await recipe.save();
  res.json({ favorite: recipe.favorite });
});

app.get("/api/favorites", async (req, res) => {
  res.json(await Recipe.find({ favorite: true }).sort({ updatedAt: -1 }).lean());
});

// ---------- shopping list ----------

app.get("/api/shopping", async (req, res) => {
  res.json(await ShoppingItem.find().sort({ checked: 1, createdAt: 1 }).lean());
});

app.post("/api/shopping", async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new HttpError(400, "No items to add");

  // skip things that are already on the list (and not bought yet)
  const existing = await ShoppingItem.find({ checked: false }).lean();
  const have = new Set(existing.map((i) => i.name.toLowerCase()));

  const toAdd = [];
  for (const item of items) {
    const name = String(item?.name ?? "").trim();
    if (!name || name.length > 80 || have.has(name.toLowerCase())) continue;
    have.add(name.toLowerCase());
    toAdd.push({ name, amount: String(item.amount ?? "").slice(0, 80), recipeTitle: item.recipeTitle });
  }

  const added = await ShoppingItem.insertMany(toAdd);
  res.json({ added: added.length, skipped: items.length - added.length });
});

app.patch("/api/shopping/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, "Item not found");
  const item = await ShoppingItem.findByIdAndUpdate(req.params.id, { checked: !!req.body?.checked }, { returnDocument: "after" });
  if (!item) throw new HttpError(404, "Item not found");
  res.json(item);
});

app.delete("/api/shopping/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, "Item not found");
  await ShoppingItem.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

app.delete("/api/shopping", async (req, res) => {
  const { deletedCount } = await ShoppingItem.deleteMany({ checked: true });
  res.json({ deleted: deletedCount });
});

// ---------- errors ----------

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "That photo is too big" });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

// ---------- start ----------

try {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/ai_chef", { serverSelectionTimeoutMS: 5000 });
} catch (err) {
  console.error(`Couldn't connect to MongoDB: ${err.message}`);
  console.error("Make sure MongoDB is running and MONGODB_URI in .env is right.");
  process.exit(1);
}

await fs.mkdir(MEDIA_DIR, { recursive: true });
app.listen(PORT, () => console.log(`AI Chef running on http://localhost:${PORT}`));
