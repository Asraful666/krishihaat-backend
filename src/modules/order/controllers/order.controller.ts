import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import {
  createOrderAndStartPayment,
  getInvoiceOrderAndPayment,
  getMyOrders,
  getMyOrderStats,
  getOrderForUser,
} from "../services/order.service.js";
import { generateInvoicePdf } from "../services/invoice.service.js";
import type { CreateOrderInput } from "../validations/order.validation.js";

export const postOrder = async (req: Request, res: Response): Promise<void> => {
  const result = await createOrderAndStartPayment(
    req.user!,
    req.body as CreateOrderInput
  );
  sendSuccess(
    res,
    result,
    "Order created. Redirecting to the payment gateway.",
    201
  );
};

export const getMyOrdersList = async (
  req: Request,
  res: Response
): Promise<void> => {
  const orders = await getMyOrders(req.user!, req.query);
  sendSuccess(res, { orders }, "Orders retrieved successfully");
};

export const getMyOrderStatsController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const stats = await getMyOrderStats(req.user!);
  sendSuccess(res, stats, "Order statistics retrieved successfully");
};

export const getOrder = async (req: Request, res: Response): Promise<void> => {
  const order = await getOrderForUser(req.user!, String(req.params.id));
  sendSuccess(res, { order }, "Order retrieved successfully");
};

export const downloadInvoice = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { order, payment } = await getInvoiceOrderAndPayment(
    req.user!,
    String(req.params.id)
  );

  const pdf = await generateInvoicePdf(order, payment);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="krishihaat-invoice-${order.tranId}.pdf"`
  );
  res.setHeader("Content-Length", String(pdf.length));
  res.status(200).send(pdf);
};
