import { GoogleGenAI } from "@google/genai";

export interface BillboardGenerateInput {
  projectName: string;
  tagline: string;
  brandColor: string;
  districtName: string;
  propertyKind: "tower" | "kiosk";
  customPrompt?: string;
}

export interface GeneratedBillboardImage {
  buffer: Buffer;
  mimeType: string;
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server. Please select an API key in Settings > Secrets.",
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedClient;
}

export async function generateBillboardImage(
  input: BillboardGenerateInput,
): Promise<GeneratedBillboardImage> {
  const ai = getGeminiClient();

  const structureDesc =
    input.propertyKind === "kiosk"
      ? "street-level futuristic boulevard kiosk LED billboard"
      : "architectural skyscraper digital LED billboard";

  const customDirection = input.customPrompt?.trim()
    ? ` Creative art direction: ${input.customPrompt.trim()}.`
    : "";

  const prompt = [
    `Design a bold, ultra-clean commercial digital advertisement graphic for a ${structureDesc} in "${input.districtName}" of Solana Agent City.`,
    `Brand name: "${input.projectName}".`,
    `Tagline/theme: "${input.tagline}".`,
    `Primary brand accent color: ${input.brandColor} against deep midnight obsidian architectural lighting.`,
    `Visual style: sleek modern tech/crypto flagship campaign poster, geometric light streaks, crisp typography featuring the brand name "${input.projectName}", luminous holographic emblem, wide horizontal 16:9 composition, flat full-bleed digital screen artwork with no surrounding building frame or photo mockup borders.${customDirection}`,
  ].join(" ");

  const response = await ai.models.generateContent({
    model: "gemini-3.1-flash-lite-image",
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      imageConfig: {
        aspectRatio: "16:9",
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      const mimeType = part.inlineData.mimeType ?? "image/png";
      const buffer = Buffer.from(part.inlineData.data, "base64");
      return { buffer, mimeType };
    }
  }

  throw new Error("The image model did not return an image payload. Please try again.");
}
