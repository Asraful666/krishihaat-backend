
import { ApiError } from "../../../utils/http.js";

interface GeminiRequest {
  systemInstruction: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}

interface GeminiResponse {
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string; status?: string };
}

export const callGemini = async ({
  systemInstruction,
  prompt,
  temperature = 0.6,
  maxOutputTokens = 800,
}: GeminiRequest): Promise<string> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new ApiError(
      503,
      "AI features are not configured yet. Please add GEMINI_API_KEY to the backend environment."
    );
  }

  const model =
    process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens,
        },
      }),
    });
  } catch (error) {
    console.error("Gemini Network Error:", error);

    throw new ApiError(
      502,
      "Could not reach the AI service. Please check your connection and try again."
    );
  }

  // Read the response body once
  const responseText = await response.text();

  let data: GeminiResponse | null = null;

  try {
    data = JSON.parse(responseText) as GeminiResponse;
  } catch {
    data = null;
  }

  // Detailed error logging for debugging
  if (!response.ok) {
    console.error("========== GEMINI API ERROR ==========");
    console.error("HTTP Status:", response.status);
    console.error("Model:", model);
    console.error(
      "Google Error:",
      data?.error?.message || responseText || "No error details returned"
    );
    console.error("Google Status:", data?.error?.status || "Unknown");
    console.error("======================================");

    if (response.status === 429) {
      throw new ApiError(
        429,
        "The AI assistant has reached its free-tier usage limit. Please try again in a little while."
      );
    }

    if (response.status === 400 || response.status === 403) {
      throw new ApiError(
        502,
        "The AI service rejected the request. Please check the Gemini API key and model configuration."
      );
    }

    throw new ApiError(
      502,
      "The AI service is temporarily unavailable. Please try again shortly."
    );
  }

  if (!data) {
    console.error("Gemini returned an unreadable response.");

    throw new ApiError(
      502,
      "The AI service returned an unreadable response."
    );
  }

  if (data.promptFeedback?.blockReason) {
    console.error(
      "Gemini blocked the prompt:",
      data.promptFeedback.blockReason
    );

    throw new ApiError(
      400,
      "The AI could not answer that request. Please rephrase your question."
    );
  }

  const text =
    data.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) {
    console.error(
      "Gemini returned an empty response.",
      data.candidates?.map((candidate) => ({
        finishReason: candidate.finishReason,
      }))
    );

    throw new ApiError(
      502,
      "The AI returned an empty response. Please try again."
    );
  }

  return text;
};
