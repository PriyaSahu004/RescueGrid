import { GoogleGenAI, Type } from "@google/genai";
import {
  deterministicAssessReport,
  validateStructuredAssessment,
  type AssessmentOutput,
} from "@/agents/incidentAssessmentAgent";
import { NaturalLanguageReportSchema } from "@/types/rescuegrid";

export interface ServerAssessmentResult {
  assessment: AssessmentOutput;
  geminiConfigured: boolean;
  usedGemini: boolean;
  fallbackReason?: string;
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";

export async function assessNaturalLanguageIncidentServer(
  rawReportText: string
): Promise<ServerAssessmentResult> {
  const { reportText } = NaturalLanguageReportSchema.parse({
    reportText: rawReportText,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const isPlaceholder =
    !apiKey ||
    apiKey === "your_gemini_api_key_here" ||
    apiKey.startsWith("your_");

  if (isPlaceholder) {
    return {
      assessment: deterministicAssessReport(reportText),
      geminiConfigured: false,
      usedGemini: false,
      fallbackReason:
        "GEMINI_API_KEY is not configured; executed deterministic NLP fallback.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        `You are the RescueGrid Incident Assessment Agent. Extract structured emergency metadata from this report.
Supported categories: "Fire", "Medical", "Flood", "Road accident".
Supported severities: "Critical", "High", "Medium", "Low".
Known sectors: "Sector A" (Industrial Refinery & North Depot), "Sector B" (Central Metro & General Hospital), "Sector C" (Riverfront Basin & Lowlands), "Sector D" (Highway 9 Interchange), "Sector E" (Civic Plaza & Transit Hub), "Sector F" (South Logistics Terminal).
Supported capabilities: "fire_suppression", "medical_support", "water_rescue", "technical_rescue".

Report: """${reportText}"""`,
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: {
              type: Type.STRING,
              enum: ["Fire", "Medical", "Flood", "Road accident"],
            },
            severity: {
              type: Type.STRING,
              enum: ["Critical", "High", "Medium", "Low"],
            },
            location: { type: Type.STRING },
            requiredCapabilities: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
                enum: [
                  "fire_suppression",
                  "medical_support",
                  "water_rescue",
                  "technical_rescue",
                ],
              },
            },
            reasoning: { type: Type.STRING },
          },
          required: [
            "title",
            "category",
            "severity",
            "location",
            "requiredCapabilities",
            "reasoning",
          ],
        },
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error("Empty response returned by Gemini API");
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const validated = validateStructuredAssessment(parsedJson, reportText);

    return {
      assessment: validated,
      geminiConfigured: true,
      usedGemini: true,
    };
  } catch (error) {
    const safeReason =
      error instanceof Error
        ? `Gemini call or schema validation fell back (${error.name}).`
        : "Gemini unavailable; executed deterministic fallback.";
    return {
      assessment: deterministicAssessReport(reportText),
      geminiConfigured: true,
      usedGemini: false,
      fallbackReason: safeReason,
    };
  }
}
