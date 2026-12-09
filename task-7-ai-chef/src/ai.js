import OpenAI from "openai";
import fs from "node:fs/promises";
import path from "node:path";

const client = new OpenAI({ maxRetries: 2 });

const TEXT_MODEL = process.env.TEXT_MODEL || "gpt-4o-mini";
const IMAGE_MODEL = process.env.IMAGE_MODEL || "gpt-image-2";
const TTS_MODEL = "gpt-4o-mini-tts";

export const MEDIA_DIR = path.join(import.meta.dirname, "..", "media");

// strict json schemas so the answer always has the shape we expect
const RECIPES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["recipes"],
  properties: {
    recipes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "description", "cuisine", "timeMinutes", "difficulty", "caloriesPerServing", "servings", "ingredients", "steps", "tip"],
        properties: {
          title: { type: "string" },
          description: { type: "string", description: "one or two appetizing sentences" },
          cuisine: { type: "string" },
          timeMinutes: { type: "integer", description: "total prep + cooking time" },
          difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
          caloriesPerServing: { type: "integer" },
          servings: { type: "integer" },
          ingredients: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "amount", "have"],
              properties: {
                name: { type: "string" },
                amount: { type: "string", description: "like '200 g' or '2 tbsp'" },
                have: { type: "boolean", description: "true if the user has it or it's a basic pantry staple" },
              },
            },
          },
          steps: { type: "array", items: { type: "string" } },
          tip: { type: "string", description: "one useful chef tip" },
        },
      },
    },
  },
};

const INGREDIENTS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ingredients"],
  properties: { ingredients: { type: "array", items: { type: "string" } } },
};

function jsonFormat(name, schema) {
  return { type: "json_schema", json_schema: { name, strict: true, schema } };
}

export async function suggestRecipes({ ingredients, diet, maxTime, servings }) {
  const res = await client.chat.completions.create({
    model: TEXT_MODEL,
    response_format: jsonFormat("recipes", RECIPES_SCHEMA),
    messages: [
      {
        role: "system",
        content:
          "You are a friendly home cook helping someone use what they already have. " +
          "Suggest realistic, tasty recipes a normal person can make at home. Steps should be short and clear.",
      },
      {
        role: "user",
        content: [
          `Ingredients I have: ${ingredients.join(", ")}.`,
          diet !== "any" ? `Diet: ${diet}. Every recipe must fit this diet.` : "",
          `Total time: ${maxTime} minutes or less.`,
          `Servings: ${servings}.`,
          "Suggest 3 different recipes that mainly use my ingredients.",
          "Recipe 1 should only use what I have (plus pantry staples). Recipes 2 and 3 can add 1 to 3 extra common ingredients if it makes the dish clearly better.",
          "Assume I have basic pantry staples (salt, pepper, cooking oil, water, sugar) and mark them have: true. Mark everything else I didn't list as have: false.",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
  });

  return JSON.parse(res.choices[0].message.content).recipes.slice(0, 3);
}

// photo of a fridge / pantry -> list of ingredients
export async function detectIngredients(imageDataUrl) {
  const res = await client.chat.completions.create({
    model: TEXT_MODEL,
    response_format: jsonFormat("ingredients", INGREDIENTS_SCHEMA),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "List the food ingredients you can see in this photo (fridge, pantry, table...). Use short common names in lowercase like 'eggs', 'spinach', 'cheddar cheese'. Ignore anything that isn't food. If there's no food, return an empty list.",
          },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ],
      },
    ],
  });

  const { ingredients } = JSON.parse(res.choices[0].message.content);
  return [...new Set(ingredients.map((i) => i.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
}

export async function dishImage(recipe) {
  const res = await client.images.generate({
    model: IMAGE_MODEL,
    prompt: `Appetizing realistic food photo of "${recipe.title}": ${recipe.description} Nicely plated on a table, soft natural light, shot from a 45 degree angle, no text.`,
    size: "1024x1024",
    quality: "low",
  });

  const file = `images/${recipe._id}.png`;
  await fs.mkdir(path.join(MEDIA_DIR, "images"), { recursive: true });
  await fs.writeFile(path.join(MEDIA_DIR, file), Buffer.from(res.data[0].b64_json, "base64"));
  return `/media/${file}`;
}

// reads the whole recipe out loud, like a cooking show host
export async function readAloud(recipe) {
  const need = recipe.ingredients.map((i) => `${i.amount} ${i.name}`).join(", ");
  const steps = recipe.steps.map((s, i) => `Step ${i + 1}. ${s}`).join(" ");
  const text = `${recipe.title}. ${recipe.description} You'll need: ${need}. ${steps} Chef's tip: ${recipe.tip} Enjoy your meal!`;

  const res = await client.audio.speech.create({
    model: TTS_MODEL,
    voice: "coral",
    input: text.slice(0, 4000),
    instructions: "You are a warm, friendly cooking show host. Speak clearly at a relaxed pace and pause a little between steps so people can follow along while cooking.",
    response_format: "mp3",
  });

  const file = `audio/${recipe._id}.mp3`;
  await fs.mkdir(path.join(MEDIA_DIR, "audio"), { recursive: true });
  await fs.writeFile(path.join(MEDIA_DIR, file), Buffer.from(await res.arrayBuffer()));
  return `/media/${file}`;
}

export function friendlyError(err) {
  if (err.status === 401) return "The OpenAI API key is missing or invalid.";
  if (err.status === 429) return "The AI is busy (or out of credit). Please try again in a moment.";
  if (err.status === 400 && /image/i.test(err.message)) return "Couldn't read that photo. Try a different picture.";
  return "Something went wrong with the AI. Please try again.";
}
