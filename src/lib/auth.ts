
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";

dotenv.config();

const mongoURI = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB_NAME;

const authSecret = process.env.BETTER_AUTH_SECRET;
const authURL = process.env.BETTER_AUTH_URL;

if (!mongoURI) {
  throw new Error("MONGODB_URI is missing");
}

if (!databaseName) {
  throw new Error("MONGODB_DB_NAME is missing");
}

if (!authSecret || authSecret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
}

if (!authURL) {
  throw new Error("BETTER_AUTH_URL is missing");
}

const mongoClient = new MongoClient(mongoURI);

const database = mongoClient.db(databaseName);

export const connectAuthDB = async (): Promise<void> => {
  await mongoClient.connect();

  console.log("Better Auth MongoDB connected!");
};

export const auth = betterAuth({
  appName: "KrishiHaat",

  baseURL: authURL,

  secret: authSecret,

  trustedOrigins: [
    process.env.FRONTEND_URL || "http://localhost:3000",
  ],

  database: mongodbAdapter(database, {
    client: mongoClient,
  }),

  emailAndPassword: {
    enabled: true,
  },

  user: {
    additionalFields: {
      role: {
        type: ["user", "operator", "admin"],
        required: false,
        defaultValue: "user",
        input: false,
      },

      phone: {
        type: "string",
        required: false,
      },

      district: {
        type: "string",
        required: false,
      },

      address: {
        type: "string",
        required: false,
      },

      farmName: {
        type: "string",
        required: false,
      },

      isVerified: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },

  plugins: [
    jwt(),
  ],
});
