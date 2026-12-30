import mongoose from "mongoose";

let connectPromise: Promise<void> | null = null;

const connectDB = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (connectPromise) {
    return connectPromise;
  }

  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise();
    return;
  }

  const mongoURI = process.env.MONGODB_URI;

  if (!mongoURI) {
    throw new Error("MONGODB_URI is missing in .env file");
  }

  const dbName = process.env.MONGODB_DB_NAME;

  // Keep the Mongoose connection on the same database Better Auth uses,
  // even when the connection string does not include a database path.
  connectPromise = mongoose
    .connect(mongoURI, dbName ? { dbName } : undefined)
    .then(() => {
      console.log("MongoDB connected successfully!");
      console.log(`Database: ${mongoose.connection.name}`);
    })
    .catch((error) => {
      console.error("MongoDB connection failed:", error);
      throw error;
    })
    .finally(() => {
      connectPromise = null;
    });

  return connectPromise;
};

export default connectDB;
