import mongoose from "mongoose";

const connectDB = async (): Promise<void> => {
  try {
    const mongoURI = process.env.MONGODB_URI;

    if (!mongoURI) {
      throw new Error("MONGODB_URI is missing in .env file");
    }

    const dbName = process.env.MONGODB_DB_NAME;

    // Keep the Mongoose connection on the same database Better Auth uses,
    // even when the connection string does not include a database path.
    await mongoose.connect(mongoURI, dbName ? { dbName } : undefined);

    console.log("MongoDB connected successfully!");
    console.log(`Database: ${mongoose.connection.name}`);
  } catch (error) {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  }
};

export default connectDB;
