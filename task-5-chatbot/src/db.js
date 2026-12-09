import mongoose from "mongoose";

// fail fast instead of queueing queries when the db is down
mongoose.set("bufferCommands", false);

export async function connectDb(uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/movie_chatbot") {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  // make sure all indexes from the schemas exist
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  return mongoose.connection;
}

export function disconnectDb() {
  return mongoose.disconnect();
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
