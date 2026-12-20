import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import {
  buildFrontendRedirect,
  getMyPayments,
  handlePaymentFailure,
  handlePaymentSuccess,
} from "../services/payment.service.js";

export const postPaymentSuccess = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const redirectUrl = await handlePaymentSuccess(
      (req.body ?? {}) as Record<string, unknown>
    );
    res.redirect(302, redirectUrl);
  } catch (error) {
    console.error(
      "Payment success callback failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    res.redirect(
      302,
      buildFrontendRedirect("/payment/fail", {
        reason: "verification_error",
      })
    );
  }
};

export const postPaymentFail = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const redirectUrl = await handlePaymentFailure(
      (req.body ?? {}) as Record<string, unknown>,
      "FAILED"
    );
    res.redirect(302, redirectUrl);
  } catch (error) {
    console.error(
      "Payment fail callback failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    res.redirect(
      302,
      buildFrontendRedirect("/payment/fail", { reason: "callback_error" })
    );
  }
};

export const postPaymentCancel = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const redirectUrl = await handlePaymentFailure(
      (req.body ?? {}) as Record<string, unknown>,
      "CANCELLED"
    );
    res.redirect(302, redirectUrl);
  } catch (error) {
    console.error(
      "Payment cancel callback failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    res.redirect(
      302,
      buildFrontendRedirect("/payment/cancel", { reason: "callback_error" })
    );
  }
};

export const getMyPaymentsList = async (
  req: Request,
  res: Response
): Promise<void> => {
  const payments = await getMyPayments(req.user!.email);
  sendSuccess(res, { payments }, "Payments retrieved successfully");
};
