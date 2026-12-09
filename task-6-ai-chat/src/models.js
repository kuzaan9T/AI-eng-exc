import mongoose from "mongoose";

const { Schema, model } = mongoose;

export const DEFAULT_TITLE = "New Conversation";

const conversationSchema = new Schema(
  {
    title: { type: String, default: DEFAULT_TITLE, trim: true, maxlength: 100 },
  },
  { timestamps: true }
);
conversationSchema.index({ updatedAt: -1 });

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, default: "" },
    imageUrl: String, // set when the assistant generated an image
    imagePrompt: String,
  },
  { timestamps: true }
);
messageSchema.index({ conversationId: 1, createdAt: 1 });

export const Conversation = model("Conversation", conversationSchema);
export const Message = model("Message", messageSchema);
