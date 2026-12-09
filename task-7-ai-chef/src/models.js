import mongoose from "mongoose";

const { Schema, model } = mongoose;

const recipeSchema = new Schema(
  {
    title: { type: String, required: true },
    description: String,
    cuisine: String,
    timeMinutes: Number,
    difficulty: { type: String, enum: ["easy", "medium", "hard"] },
    caloriesPerServing: Number,
    servings: Number,
    ingredients: [{ _id: false, name: String, amount: String, have: Boolean }],
    steps: [String],
    tip: String,
    imageUrl: String,
    audioUrl: String,
    favorite: { type: Boolean, default: false },
  },
  { timestamps: true }
);
recipeSchema.index({ favorite: 1, updatedAt: -1 });

const shoppingItemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    amount: { type: String, trim: true, maxlength: 80 },
    recipeTitle: String,
    checked: { type: Boolean, default: false },
  },
  { timestamps: true }
);
shoppingItemSchema.index({ checked: 1, createdAt: 1 });

export const Recipe = model("Recipe", recipeSchema);
export const ShoppingItem = model("ShoppingItem", shoppingItemSchema);
