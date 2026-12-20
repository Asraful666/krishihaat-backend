import type { Request, Response } from "express";
import { database } from "../../../lib/auth.js";
import { ApiError } from "../../../utils/http.js";
import type { UpdateProfileInput } from "../validations/auth.validation.js";

export const getCurrentUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  res.status(200).json({
    success: true,
    message: "User profile retrieved successfully",
    data: req.user,
  });
};

export const updateCurrentUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  const input = req.body as UpdateProfileInput;
  const user = req.user!;

  const updates: Record<string, unknown> = {};

  if (input.name !== undefined) updates.name = input.name;
  if (input.image !== undefined) updates.image = input.image || null;
  if (input.phone !== undefined) updates.phone = input.phone;
  if (input.district !== undefined) updates.district = input.district;
  if (input.address !== undefined) updates.address = input.address;
  if (input.farmName !== undefined && user.role === "operator") {
    updates.farmName = input.farmName;
  }

  if (Object.keys(updates).length === 0) {
    res.status(200).json({
      success: true,
      message: "Profile retrieved successfully",
      data: user,
    });
    return;
  }

  updates.updatedAt = new Date();

  const updated = await database
    .collection("user")
    .findOneAndUpdate(
      { email: user.email.toLowerCase() },
      { $set: updates },
      { returnDocument: "after" }
    );

  if (!updated) {
    throw new ApiError(404, "User not found");
  }

  const profile = {
    id: String(updated.id ?? updated._id),
    name: updated.name ?? user.name,
    email: updated.email ?? user.email,
    image: updated.image ?? null,
    role: updated.role ?? user.role,
    phone: updated.phone ?? "",
    district: updated.district ?? "",
    address: updated.address ?? "",
    farmName: updated.farmName ?? "",
    isVerified: Boolean(updated.isVerified),
  };

  res.status(200).json({
    success: true,
    message: "Profile updated successfully",
    data: profile,
  });
};
