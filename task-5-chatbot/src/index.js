import "dotenv/config";
import { connectDb } from "./db.js";
import { createApp } from "./server.js";

const PORT = process.env.PORT || 3000;

try {
  await connectDb();
} catch (err) {
  console.error(`Couldn't connect to MongoDB: ${err.message}`);
  console.error("Make sure MongoDB is running and MONGODB_URI in .env is right (see README troubleshooting).");
  process.exit(1);
}

if (!process.env.OPENAI_API_KEY) console.warn("Warning: OPENAI_API_KEY is not set, chat won't work.");
if (!process.env.OMDB_API_KEY) console.warn("Warning: OMDB_API_KEY is not set, movie lookups won't work.");

createApp().listen(PORT, () => {
  console.log(`Running on http://localhost:${PORT}`);
});
