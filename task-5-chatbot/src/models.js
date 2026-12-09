import mongoose from "mongoose";

const { Schema, model } = mongoose;

export const GENRES = ["action", "adventure", "animation", "comedy", "crime", "drama", "fantasy", "horror", "romance", "sci-fi", "thriller"];
export const JOKE_CATEGORIES = ["dad", "programming", "general"];

// ---- movies / users / reviews ----

const movieSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    year: { type: Number, required: true, min: 1888, max: 2100 },
    genre: { type: String, required: true, lowercase: true, trim: true, enum: GENRES },
    rating: { type: Number, min: 0, max: 10 },
    director: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);
movieSchema.index({ genre: 1, rating: -1 });
movieSchema.index({ rating: -1 });
movieSchema.index({ year: 1 });
movieSchema.index({ title: 1 });

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"],
    },
    age: { type: Number, min: 0, max: 120 },
    favorite_genre: { type: String, lowercase: true, trim: true, enum: GENRES },
  },
  { timestamps: true }
);
userSchema.index({ age: 1 });
userSchema.index({ favorite_genre: 1 });

const reviewSchema = new Schema(
  {
    movie_id: { type: Schema.Types.ObjectId, ref: "Movie", required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 10 },
    comment: { type: String, trim: true, maxlength: 1000 },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
reviewSchema.index({ rating: -1 });

// ---- jokes ----

const jokeSchema = new Schema(
  {
    jokeId: { type: String, unique: true, sparse: true }, // id from icanhazdadjoke
    text: { type: String, required: true, trim: true },
    category: { type: String, enum: JOKE_CATEGORIES, default: "dad", index: true },
    source: { type: String, enum: ["api", "seed"], default: "api" },
    up: { type: Number, default: 0, min: 0 },
    down: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);
jokeSchema.index({ up: -1 });

// ---- app data: chat history, api cache, preferences, tool usage ----

const messageSchema = new Schema(
  {
    sessionId: { type: String, required: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, default: "" },
    results: { type: Schema.Types.Mixed, default: [] }, // tool results so the ui can re-render them
  },
  { timestamps: true }
);
messageSchema.index({ sessionId: 1, createdAt: -1 });

const apiCacheSchema = new Schema({
  key: { type: String, required: true, unique: true },
  data: { type: Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 }, // auto delete after 7 days
});

const preferenceSchema = new Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    favorite_genre: { type: String, lowercase: true, enum: GENRES },
    joke_category: { type: String, enum: JOKE_CATEGORIES },
  },
  { timestamps: true }
);

const toolUsageSchema = new Schema(
  {
    sessionId: String,
    tool: { type: String, required: true, index: true },
    args: Schema.Types.Mixed,
    success: Boolean,
    ms: Number,
    error: String,
  },
  { timestamps: true }
);

export const Movie = model("Movie", movieSchema);
export const User = model("User", userSchema);
export const Review = model("Review", reviewSchema);
export const Joke = model("Joke", jokeSchema);
export const Message = model("Message", messageSchema);
export const ApiCache = model("ApiCache", apiCacheSchema);
export const Preference = model("Preference", preferenceSchema);
export const ToolUsage = model("ToolUsage", toolUsageSchema);
