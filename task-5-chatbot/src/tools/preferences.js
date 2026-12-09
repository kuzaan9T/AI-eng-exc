import { Preference, GENRES, JOKE_CATEGORIES } from "../models.js";
import { ValidationError } from "../lib/errors.js";

export async function savePreferences({ sessionId, favorite_genre, joke_category } = {}) {
  const update = {};

  if (favorite_genre) {
    const g = String(favorite_genre).trim().toLowerCase();
    if (!GENRES.includes(g)) throw new ValidationError(`Unknown genre "${favorite_genre}". Try: ${GENRES.join(", ")}`);
    update.favorite_genre = g;
  }
  if (joke_category) {
    const c = String(joke_category).trim().toLowerCase();
    if (!JOKE_CATEGORIES.includes(c)) throw new ValidationError(`Unknown joke category "${joke_category}"`);
    update.joke_category = c;
  }
  if (!Object.keys(update).length) throw new ValidationError("Nothing to save");

  const pref = await Preference.findOneAndUpdate(
    { sessionId },
    { $set: update },
    { upsert: true, returnDocument: "after", lean: true }
  );

  const parts = [];
  if (pref.favorite_genre) parts.push(`favorite genre: ${pref.favorite_genre}`);
  if (pref.joke_category) parts.push(`joke category: ${pref.joke_category}`);
  return { type: "notice", message: `Saved your preferences (${parts.join(", ")})` };
}

export async function getPreferences(sessionId) {
  return (await Preference.findOne({ sessionId }).lean()) ?? {};
}
