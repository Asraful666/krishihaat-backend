import PDFDocument from "pdfkit";
import type { OrderRecord } from "../models/order.model.js";
import type { PaymentRecord } from "../../payment/models/payment.model.js";
import { formatDate } from "../../../utils/date.js";

const FOREST = "#254D3B";
const ORANGE = "#E98A3A";
const CHARCOAL = "#292D2A";
const MUTED = "#6B7280";
const CREAM = "#FAF7F0";
const SAGE = "#91A98B";

const formatTaka = (amount: number): string =>
  `BDT ${Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const generateInvoicePdf = (
  order: OrderRecord,
  payment: PaymentRecord | null
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 100;

    // Header band
    doc.rect(0, 0, doc.page.width, 120).fill(FOREST);
    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(26)
      .text("KrishiHaat", 50, 38);
    doc
      .fillColor("#D9E5D6")
      .font("Helvetica")
      .fontSize(10)
      .text("Farm-to-Home Harvest Pre-Order Platform", 50, 72);
    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(20)
      .text("INVOICE", 50, 44, { width: pageWidth, align: "right" });
    doc
      .fillColor("#F3D3B5")
      .font("Helvetica")
      .fontSize(9)
      .text("Pre-order harvest receipt", 50, 72, {
        width: pageWidth,
        align: "right",
      });

    let y = 150;

    // Invoice meta
    doc.fillColor(CHARCOAL).font("Helvetica-Bold").fontSize(10);
    doc.text(`Invoice No: KH-INV-${order.tranId}`, 50, y);
    doc
      .font("Helvetica")
      .fillColor(MUTED)
      .text(
        `Issued: ${formatDate(payment?.createdAt ?? order.createdAt)}`,
        50,
        y,
        { width: pageWidth, align: "right" }
      );

    y += 28;
    doc
      .moveTo(50, y)
      .lineTo(50 + pageWidth, y)
      .strokeColor("#E5E7EB")
      .lineWidth(1)
      .stroke();
    y += 22;

    // Buyer + payment details
    const colWidth = pageWidth / 2 - 12;

    doc.fillColor(FOREST).font("Helvetica-Bold").fontSize(11);
    doc.text("BILLED TO", 50, y);
    doc.fillColor(CHARCOAL).font("Helvetica-Bold").fontSize(10);
    doc.text(order.buyerName, 50, y + 18);
    doc.font("Helvetica").fontSize(9.5).fillColor(MUTED);
    doc.text(order.buyerEmail, 50, y + 33);
    doc.text(order.buyerPhone, 50, y + 47);
    doc.text(
      `${order.deliveryAddress}, ${order.deliveryDistrict}`,
      50,
      y + 61,
      { width: colWidth }
    );

    const rightX = 50 + pageWidth / 2 + 10;
    doc.fillColor(FOREST).font("Helvetica-Bold").fontSize(11);
    doc.text("PAYMENT DETAILS", rightX, y);
    doc.font("Helvetica").fontSize(9.5).fillColor(MUTED);
    doc.text(`Transaction ID: ${order.tranId}`, rightX, y + 18, {
      width: colWidth,
    });
    doc.text(
      `Payment method: ${payment?.cardType || "SSLCommerz"}`,
      rightX,
      y + 33,
      { width: colWidth }
    );
    doc.text(
      `Payment date: ${formatDate(payment?.createdAt ?? order.createdAt)}`,
      rightX,
      y + 47,
      { width: colWidth }
    );
    doc
      .fillColor(FOREST)
      .font("Helvetica-Bold")
      .text(`Payment status: ${order.paymentStatus.toUpperCase()}`, rightX, y + 61, {
        width: colWidth,
      });

    y += 112;

    // Batch / harvest info card
    const cardHeight = 106;
    doc.roundedRect(50, y, pageWidth, cardHeight, 8).fill(CREAM);
    doc.fillColor(FOREST).font("Helvetica-Bold").fontSize(11);
    doc.text("HARVEST BATCH", 66, y + 16);
    doc.fillColor(CHARCOAL).font("Helvetica-Bold").fontSize(11.5);
    doc.text(order.batchTitle, 66, y + 34, { width: pageWidth - 32 });
    doc.font("Helvetica").fontSize(9.5).fillColor(MUTED);
    doc.text(`Crop: ${order.cropName}`, 66, y + 54);
    doc.text(`Farm: ${order.farmName}`, 66, y + 68);
    doc.text(
      `Harvest date: ${formatDate(order.harvestDate)}  |  Operator: ${order.operatorEmail}`,
      66,
      y + 82,
      { width: pageWidth - 32 }
    );

    y += cardHeight + 28;

    // Items table header
    doc.rect(50, y, pageWidth, 28).fill(FOREST);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(9);
    doc.text("DESCRIPTION", 62, y + 9);
    doc.text("QTY", 320, y + 9, { width: 50, align: "right" });
    doc.text("UNIT PRICE", 390, y + 9, { width: 70, align: "right" });
    doc.text("AMOUNT", 470, y + 9, { width: 68, align: "right" });

    y += 28;
    doc.fillColor(CHARCOAL).font("Helvetica").fontSize(10);
    const rowY = y + 12;
    doc.text(
      `${order.cropName} pre-order (${order.farmName})`,
      62,
      rowY,
      { width: 245 }
    );
    doc.text(`${order.quantityKg} kg`, 320, rowY, { width: 50, align: "right" });
    doc.text(formatTaka(order.pricePerKg), 390, rowY, {
      width: 70,
      align: "right",
    });
    doc.text(formatTaka(order.quantityKg * order.pricePerKg), 470, rowY, {
      width: 68,
      align: "right",
    });

    y = rowY + 28;
    doc
      .moveTo(50, y)
      .lineTo(50 + pageWidth, y)
      .strokeColor("#E5E7EB")
      .lineWidth(1)
      .stroke();

    y += 16;
    const labelX = 340;
    const valueWidth = 132;
    doc.font("Helvetica").fontSize(10).fillColor(MUTED);
    doc.text("Subtotal", labelX, y, { width: 60 });
    doc
      .fillColor(CHARCOAL)
      .text(formatTaka(order.quantityKg * order.pricePerKg), 430, y, {
        width: valueWidth,
        align: "right",
      });

    y += 20;
    doc.fillColor(MUTED).text("Delivery charge", labelX, y, { width: 90 });
    doc
      .fillColor(CHARCOAL)
      .text(formatTaka(order.deliveryCharge), 430, y, {
        width: valueWidth,
        align: "right",
      });

    y += 24;
    doc.roundedRect(330, y - 6, pageWidth - 280, 36, 6).fill(FOREST);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(10.5);
    doc.text("TOTAL PAID", labelX + 4, y + 5);
    doc.text(formatTaka(order.totalAmount), 430, y + 5, {
      width: valueWidth - 6,
      align: "right",
    });

    y += 70;
    doc.fillColor(ORANGE).font("Helvetica-Bold").fontSize(10);
    doc.text("Thank you for supporting verified farmers across Bangladesh.", 50, y, {
      width: pageWidth,
      align: "center",
    });

    // Footer
    const footerY = doc.page.height - 75;
    doc
      .moveTo(50, footerY)
      .lineTo(50 + pageWidth, footerY)
      .strokeColor(SAGE)
      .lineWidth(0.8)
      .stroke();
    doc.fillColor(MUTED).font("Helvetica").fontSize(8.5);
    doc.text(
      "KrishiHaat  •  support@krishihaat.example  •  +880 1XXX-XXXXXX  •  Dhaka, Bangladesh",
      50,
      footerY + 12,
      { width: pageWidth, align: "center" }
    );
    doc.text(
      "This is a computer-generated invoice for a paid pre-order. Keep it for your records.",
      50,
      footerY + 26,
      { width: pageWidth, align: "center" }
    );

    doc.end();
  });
