import { formatDate, isHarvestDatePassed } from "../../../utils/date.js";
import Batch from "../../batch/models/batch.model.js";
import Crop from "../../crop/models/crop.model.js";
import { callGemini } from "./gemini.service.js";
import type {
  BatchDescriptionInput,
  HarvestAssistantInput,
} from "../validations/ai.validation.js";

export const askHarvestAssistant = async (
  input: HarvestAssistantInput
): Promise<{ reply: string }> => {
  const [openBatches, crops] = await Promise.all([
    Batch.find({
      status: "open",
      availableKg: { $gt: 0 },
    })
      .sort({ harvestDate: 1 })
      .limit(40)
      .lean(),
    Crop.find({}).select({ name: 1, category: 1, season: 1 }).lean(),
  ]);

  const availableBatches = openBatches.filter(
    (batch) => !isHarvestDatePassed(batch.harvestDate)
  );

  const batchLines = availableBatches
    .map(
      (batch) =>
        `- ID: ${String(batch._id)} | ${batch.title} | Crop: ${batch.cropName} (${batch.category}) | District: ${batch.district} | Farm: ${batch.farmName} | Harvest date: ${formatDate(batch.harvestDate)} | Price: BDT ${batch.pricePerKg}/kg | Available: ${batch.availableKg} kg of ${batch.totalKg} kg | Min order: ${batch.minOrderKg} kg | Delivery: BDT ${batch.deliveryCharge} | Rating: ${
          batch.ratingCount > 0 ? `${batch.rating} / 5` : "no reviews yet"
        }`
    )
    .join("\n");

  const cropLines = crops
    .map((crop) => `- ${crop.name} (${crop.category}, season: ${crop.season})`)
    .join("\n");

  const systemInstruction = `You are KrishiHaat Harvest Assistant, a friendly and knowledgeable produce pre-order assistant for KrishiHaat, a farm-to-home harvest pre-order marketplace in Bangladesh.

Rules:
- Only help with topics related to KrishiHaat, fresh produce, harvests, pre-ordering, delivery, and simple storage or cooking tips for produce.
- Recommend only open harvest batches from the REAL OPEN BATCHES list below. Never invent batches, farms, prices, or availability.
- Each batch must be pre-ordered in whole kilograms, at least the minimum order, and only while it is open with stock remaining.
- Payments are completed securely through SSLCommerz in BDT, and orders close on the harvest date.
- When you recommend a batch, include its 24-character batch ID in parentheses so the user can open /batches/<ID>.
- If no batch matches the request, say so honestly and suggest a nearby district, another crop, or a smaller quantity.
- Keep answers concise (under 180 words), warm, practical, and easy to read. Do not use markdown tables or headings.

REAL OPEN BATCHES:
${batchLines || "No open batches are available right now."}

CROPS KNOWN TO KRISHIHAAT:
${cropLines || "No crops listed yet."}`;

  const reply = await callGemini({
    systemInstruction,
    prompt: `Buyer question: ${input.message}`,
    temperature: 0.5,
    maxOutputTokens: 600,
  });

  return { reply };
};

export const writeBatchDescription = async (
  input: BatchDescriptionInput
): Promise<{ description: string }> => {
  const systemInstruction = `You are KrishiHaat's copywriter for verified farmer groups in Bangladesh. Write attractive but honest descriptions for harvest pre-order batches.

Rules:
- Write 2 to 3 sentences, about 50 to 90 words, in plain text (no markdown, no emojis, no bullet points).
- Mention the crop, district, harvest quality, freshness from the farm, and careful packing or delivery.
- Keep a warm, trustworthy, premium tone that makes city buyers want to pre-order.
- Never invent certifications, awards, prices, quantities, or delivery promises.`;

  const prompt = `Write a harvest batch description.
Crop: ${input.crop}
District: ${input.district}
Quality: ${input.quality}${input.title ? `\nSuggested batch title: ${input.title}` : ""}${
    input.keywords ? `\nKeywords to include naturally: ${input.keywords}` : ""
  }`;

  const description = await callGemini({
    systemInstruction,
    prompt,
    temperature: 0.7,
    maxOutputTokens: 300,
  });

  return { description };
};
