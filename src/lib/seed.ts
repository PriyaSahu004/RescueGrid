import type {
  Capability,
  Incident,
  IncidentInput,
  PriorityWeights,
  Resource,
} from "@/types/rescuegrid";
import { CITY_SECTORS } from "./coordinates";

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  severityWeight: 100,
  requirementWeight: 12,
  capabilityMatchWeight: 30,
  distancePenaltyWeight: 2.5,
  reassignmentCostPenalty: 40,
};

export const CAPABILITY_LABELS: Record<Capability, string> = {
  fire_suppression: "Fire Suppression",
  medical_support: "Medical Support",
  water_rescue: "Water Rescue",
  technical_rescue: "Technical Rescue",
};

export function createSeedIncidents(now = "2026-12-09T09:00:00.000Z"): Incident[] {
  return [
    {
      id: "INC-A",
      title: "Sector A Chemical Warehouse Fire",
      description:
        "High-intensity structural fire at North Depot with smoke inhalation casualties requiring fire suppression and medical support.",
      category: "Fire",
      severity: "Critical",
      location: "Sector A",
      coordinates: { ...CITY_SECTORS["Sector A"]!.coordinates },
      requiredCapabilities: ["fire_suppression", "medical_support"],
      priorityScore: 0,
      status: "active",
      createdAt: now,
      assessmentSource: "seeded",
      assessmentReasoning: "Critical fire emergency requiring fire engine and medical unit.",
    },
    {
      id: "INC-B",
      title: "Sector B Multi-Patient Cardiac Emergency",
      description:
        "Transit hub medical emergency with acute trauma patients requiring immediate ambulance dispatch.",
      category: "Medical",
      severity: "High",
      location: "Sector B",
      coordinates: { ...CITY_SECTORS["Sector B"]!.coordinates },
      requiredCapabilities: ["medical_support"],
      priorityScore: 0,
      status: "active",
      createdAt: now,
      assessmentSource: "seeded",
      assessmentReasoning: "High-severity medical emergency requiring ambulance support.",
    },
    {
      id: "INC-C",
      title: "Sector C Riverfront Flash Flood",
      description:
        "Rising floodwaters trapping residents along Riverfront Basin; requires rescue team and rescue boat.",
      category: "Flood",
      severity: "Medium",
      location: "Sector C",
      coordinates: { ...CITY_SECTORS["Sector C"]!.coordinates },
      requiredCapabilities: ["technical_rescue", "water_rescue"],
      priorityScore: 0,
      status: "active",
      createdAt: now,
      assessmentSource: "seeded",
      assessmentReasoning: "Medium-severity flood requiring rescue team and boat.",
    },
  ];
}

export function createSeedResources(): Resource[] {
  return [
    {
      id: "ENG-01",
      name: "Fire Engine 01",
      type: "FireEngine",
      capabilities: ["fire_suppression", "technical_rescue"],
      location: "Sector A",
      coordinates: { x: 18, y: 24 },
      status: "available",
      assignedIncidentId: null,
    },
    {
      id: "AMB-01",
      name: "Ambulance Unit 01",
      type: "Ambulance",
      capabilities: ["medical_support"],
      location: "Sector B",
      coordinates: { x: 48, y: 28 },
      status: "available",
      assignedIncidentId: null,
    },
    {
      id: "AMB-02",
      name: "Ambulance Unit 02",
      type: "Ambulance",
      capabilities: ["medical_support"],
      location: "Sector E",
      coordinates: { x: 60, y: 46 },
      status: "available",
      assignedIncidentId: null,
    },
    {
      id: "BOT-01",
      name: "Rescue Boat 01",
      type: "RescueBoat",
      capabilities: ["water_rescue"],
      location: "Sector C",
      coordinates: { x: 76, y: 74 },
      status: "available",
      assignedIncidentId: null,
    },
    {
      id: "RES-01",
      name: "Rescue Team Alpha",
      type: "RescueTeam",
      capabilities: ["technical_rescue"],
      location: "Sector D",
      coordinates: { x: 38, y: 65 },
      status: "available",
      assignedIncidentId: null,
    },
    {
      id: "RES-02",
      name: "Rescue Team Bravo",
      type: "RescueTeam",
      capabilities: ["technical_rescue", "water_rescue"],
      location: "Sector F",
      coordinates: { x: 24, y: 79 },
      status: "available",
      assignedIncidentId: null,
    },
  ];
}

export function createDemoCriticalIncidentInput(): IncidentInput {
  return {
    id: "INC-D",
    title: "Highway 9 Multi-Vehicle Pileup & Fuel Leak",
    description:
      "Critical multi-vehicle collision at Sector D interchange with trapped passengers and active fuel ignition risk.",
    category: "Road accident",
    severity: "Critical",
    location: "Sector D",
    coordinates: { ...CITY_SECTORS["Sector D"]!.coordinates },
    requiredCapabilities: ["medical_support", "technical_rescue", "fire_suppression"],
  };
}
