import { CITY_SECTORS, resolveSectorCoordinates } from "@/lib/coordinates";
import {
  GeminiAssessmentSchema,
  IncidentInputSchema,
  NaturalLanguageReportSchema,
  type Capability,
  type GeminiAssessment,
  type Incident,
  type IncidentCategory,
  type IncidentInput,
  type IncidentSeverity,
} from "@/types/rescuegrid";

export interface AssessmentOutput {
  incidentInput: IncidentInput;
  source: "gemini" | "deterministic";
  reasoning: string;
  validated: boolean;
}

function detectCategory(text: string): IncidentCategory {
  const lower = text.toLowerCase();
  if (/(flood|water|river|submerged|drowning|overflow|dam|flash flood)/.test(lower)) {
    return "Flood";
  }
  if (/(crash|collision|accident|pileup|highway|vehicle|car|truck|traffic)/.test(lower)) {
    return "Road accident";
  }
  if (/(fire|smoke|blaze|burn|flame|explosion|chemical|gas leak|ignition)/.test(lower)) {
    return "Fire";
  }
  if (/(medical|cardiac|heart|injured|trauma|unconscious|bleeding|ambulance|patient)/.test(lower)) {
    return "Medical";
  }
  return "Medical";
}

function detectSeverity(text: string): IncidentSeverity {
  const lower = text.toLowerCase();
  if (
    /(critical|catastrophic|mass|trapped|fatal|explosion|severe trauma|cardiac arrest|life-threatening|urgent|multiple)/.test(
      lower
    )
  ) {
    return "Critical";
  }
  if (/(high|serious|major|heavy|spreading|rapidly|emergency)/.test(lower)) {
    return "High";
  }
  if (/(low|minor|contained|precaution)/.test(lower)) {
    return "Low";
  }
  return "Medium";
}

function detectLocation(text: string): string {
  const lower = text.toLowerCase();
  for (const sector of Object.values(CITY_SECTORS)) {
    if (
      lower.includes(sector.name.toLowerCase()) ||
      lower.includes(sector.zoneLabel.toLowerCase())
    ) {
      return sector.name;
    }
  }
  const sectorMatch = text.match(/\bsector\s+([a-f])\b/i);
  if (sectorMatch?.[1]) {
    return `Sector ${sectorMatch[1].toUpperCase()}`;
  }
  if (lower.includes("refinery") || lower.includes("depot")) return "Sector A";
  if (lower.includes("hospital") || lower.includes("metro")) return "Sector B";
  if (lower.includes("river") || lower.includes("lowland")) return "Sector C";
  if (lower.includes("highway") || lower.includes("interchange")) return "Sector D";
  if (lower.includes("plaza") || lower.includes("transit")) return "Sector E";
  if (lower.includes("terminal") || lower.includes("south")) return "Sector F";
  return "Sector E";
}

function detectCapabilities(text: string, category: IncidentCategory): Capability[] {
  const lower = text.toLowerCase();
  const caps = new Set<Capability>();

  if (category === "Fire") caps.add("fire_suppression");
  if (category === "Medical") caps.add("medical_support");
  if (category === "Flood") caps.add("water_rescue");
  if (category === "Road accident") caps.add("technical_rescue");

  if (/(fire|flame|fuel|ignition|blaze|smoke)/.test(lower)) {
    caps.add("fire_suppression");
  }
  if (/(medical|ambulance|casualt|injur|patient|cardiac|trauma|burn|paramedic)/.test(lower)) {
    caps.add("medical_support");
  }
  if (/(boat|water|flood|river|submerged|drown)/.test(lower)) {
    caps.add("water_rescue");
  }
  if (/(rescue team|trapped|extricat|collapse|wreck|debris|evacuat)/.test(lower)) {
    caps.add("technical_rescue");
  }

  return Array.from(caps);
}

export function deterministicAssessReport(reportText: string): AssessmentOutput {
  const parsedReport = NaturalLanguageReportSchema.parse({ reportText });
  const text = parsedReport.reportText;
  const category = detectCategory(text);
  const severity = detectSeverity(text);
  const location = detectLocation(text);
  const requiredCapabilities = detectCapabilities(text, category);

  const shortTitle =
    text.length > 64 ? `${text.slice(0, 61).trim()}...` : text.trim();

  const candidate: IncidentInput = {
    title: `${location} ${category}: ${shortTitle}`,
    description: text,
    category,
    severity,
    location,
    coordinates: resolveSectorCoordinates(location),
    requiredCapabilities,
  };

  const validated = IncidentInputSchema.parse(candidate);
  return {
    incidentInput: validated,
    source: "deterministic",
    reasoning: `Deterministic NLP parser classified ${category} (${severity}) at ${location} requiring ${requiredCapabilities.join(", ")}.`,
    validated: true,
  };
}

export function validateStructuredAssessment(
  rawAssessment: unknown,
  originalDescription: string
): AssessmentOutput {
  const parsed: GeminiAssessment = GeminiAssessmentSchema.parse(rawAssessment);
  const incidentInput = IncidentInputSchema.parse({
    title: parsed.title,
    description: originalDescription,
    category: parsed.category,
    severity: parsed.severity,
    location: parsed.location,
    coordinates: resolveSectorCoordinates(parsed.location),
    requiredCapabilities: parsed.requiredCapabilities,
  });

  return {
    incidentInput,
    source: "gemini",
    reasoning: parsed.reasoning,
    validated: true,
  };
}

export function buildIncidentFromInput(
  rawInput: unknown,
  id: string,
  source: Incident["assessmentSource"],
  reasoning?: string
): Incident {
  const parsed = IncidentInputSchema.parse(rawInput);
  return {
    id,
    title: parsed.title,
    description: parsed.description,
    category: parsed.category,
    severity: parsed.severity,
    location: parsed.location,
    coordinates: parsed.coordinates ?? resolveSectorCoordinates(parsed.location),
    requiredCapabilities: Array.from(new Set(parsed.requiredCapabilities)),
    priorityScore: 0,
    status: "active",
    createdAt: new Date().toISOString(),
    assessmentSource: source,
    assessmentReasoning: reasoning,
  };
}
