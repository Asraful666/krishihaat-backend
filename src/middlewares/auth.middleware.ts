import "dotenv/config";
import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";

import { database } from "../lib/auth.js";
import type { AuthenticatedUser } from "../types/auth.js";

const authURL = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");

if (!authURL) {
  throw new Error("BETTER_AUTH_URL is missing");
}

const JWKS = createRemoteJWKSet(new URL(`${authURL}/api/auth/jwks`));

type StoredUser = Omit<AuthenticatedUser, "id"> & {
  _id?: unknown;
  id?: string;
};

const unauthorized = (res: Response, message: string): void => {
  res.status(401).json({ success: false, message });
};

// 1. Verify JWT Token
export const verifyToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith("Bearer ")) {
      unauthorized(res, "Unauthorized: Token is required");
      return;
    }

    const token = authorization.split(" ")[1]?.trim();

    if (!token) {
      unauthorized(res, "Unauthorized: Invalid token");
      return;
    }

    const { payload } = await jwtVerify(token, JWKS, {
      issuer: authURL,
      audience: authURL,
    });

    const email =
      typeof payload.email === "string" ? payload.email.toLowerCase() : null;

    if (!email) {
      unauthorized(res, "Unauthorized: Invalid token payload");
      return;
    }

    // Always read the latest user/role from MongoDB.
    // Do not trust a role sent by the client or token alone.
    const user = (await database
      .collection("user")
      .findOne({ email })) as StoredUser | null;

    if (!user) {
      unauthorized(res, "Unauthorized: User not found");
      return;
    }

    if (!["user", "operator", "admin"].includes(user.role)) {
      res.status(403).json({
        success: false,
        message: "Forbidden: Invalid account role",
      });
      return;
    }

    req.user = {
      id: String(user.id ?? user._id ?? ""),
      name: user.name,
      email: user.email,
      image: user.image ?? null,
      role: user.role,
      phone: user.phone,
      district: user.district,
      address: user.address,
      farmName: user.farmName,
      isVerified: user.isVerified ?? false,
    };

    next();
  } catch {
    unauthorized(res, "Unauthorized: Invalid or expired token");
  }
};

// Optional token verification for endpoints that behave differently for admins
// but still work for anonymous visitors.
export const optionalVerifyToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.headers.authorization) {
    next();
    return;
  }
  await verifyToken(req, res, next);
};

// 2. Verify User Role
export const verifyUser = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== "user") {
    res.status(403).json({
      success: false,
      message: "Forbidden: User access only",
    });
    return;
  }

  next();
};

// 3. Verify Operator Role
export const verifyOperator = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== "operator") {
    res.status(403).json({
      success: false,
      message: "Forbidden: Operator access only",
    });
    return;
  }

  next();
};

// 4. Verify Admin Role
export const verifyAdmin = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== "admin") {
    res.status(403).json({
      success: false,
      message: "Forbidden: Admin access only",
    });
    return;
  }

  next();
};

// 5. Verify Operator + Admin Verification
export const verifyVerifiedOperator = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== "operator") {
    res.status(403).json({
      success: false,
      message: "Forbidden: Operator access only",
    });
    return;
  }

  if (!req.user.isVerified) {
    res.status(403).json({
      success: false,
      message: "Your operator account is waiting for admin verification",
    });
    return;
  }

  next();
};
