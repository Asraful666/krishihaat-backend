import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";

dotenv.config();

const mongoURI = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB_NAME;

const authSecret = process.env.BETTER_AUTH_SECRET;
const rawAuthURL = process.env.BETTER_AUTH_URL;
const authURL = rawAuthURL?.replace(/\/+$/, "");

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

export const database = mongoClient.db(databaseName);

let authConnectPromise: Promise<void> | null = null;

export const connectAuthDB = async (): Promise<void> => {
  if (!authConnectPromise) {
    authConnectPromise = mongoClient
      .connect()
      .then(() => {
        console.log("Better Auth MongoDB connected!");
      })
      .catch((error) => {
        authConnectPromise = null;
        throw error;
      });
  }

  await authConnectPromise;
};

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/;

export const auth = betterAuth({
  appName: "KrishiHaat",

  baseURL: authURL,

  secret: authSecret,

  trustedOrigins: [
    ...new Set(
      [
        process.env.FRONTEND_URL || "http://localhost:3000",
        ...(process.env.EXTRA_TRUSTED_ORIGINS || "")
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      ]
    ),
  ],

  database: mongodbAdapter(database, {
    client: mongoClient,
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
  },

  ...(googleClientId && googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        },
      }
    : {}),

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: true,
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

  // Profile fields are updated through PATCH /api/account/me so the server can
  // validate them and guarantee that role/isVerified can never be changed.
  disabledPaths: ["/update-user"],

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const record = user as Record<string, unknown>;
          const requestedRole = record.role;
          const safeRole = requestedRole === "operator" ? "operator" : "user";

          return {
            data: {
              ...user,
              role: safeRole,
              // New operators must always wait for admin verification.
              isVerified: false,
              email:
                typeof user.email === "string"
                  ? user.email.trim().toLowerCase()
                  : user.email,
            },
          };
        },
      },
      update: {
        before: async (user) => {
          const data: Record<string, unknown> = { ...user };
          delete data.role;
          delete data.isVerified;
          return { data: data as typeof user };
        },
      },
    },
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email") {
        const body = ctx.body as { password?: unknown } | undefined;
        const password = typeof body?.password === "string" ? body.password : "";
        if (!passwordPattern.test(password)) {
          throw new APIError("BAD_REQUEST", {
            message:
              "Password must be at least 6 characters and include at least one uppercase and one lowercase letter.",
          });
        }
      }
    }),
  },

  ...(process.env.NODE_ENV === "production"
    ? {
        advanced: {
          defaultCookieAttributes: {
            sameSite: "none" as const,
            secure: true,
          },
        },
      }
    : {}),

  telemetry: {
    enabled: false,
  },

  plugins: [
    jwt({
      jwt: {
        expirationTime: "1h",
      },
    }),
  ],
});
