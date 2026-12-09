import { z } from "zod";

export const IncidentCategorySchema = z.enum([
  "Fire",
  "Medical",
  "Flood",
  "Road accident",
]);
export type IncidentCategory = z.infer<typeof IncidentCategorySchema>;

export const IncidentSeveritySchema = z.enum([
  "Critical",
  "High",
  "Medium",
  "Low",
]);
export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;

export const ResourceTypeSchema = z.enum([
  "FireEngine",
  "Ambulance",
  "RescueBoat",
  "RescueTeam",
]);
export type ResourceType = z.infer<typeof ResourceTypeSchema>;

export const CapabilitySchema = z.enum([
  "fire_suppression",
  "medical_support",
  "water_rescue",
  "technical_rescue",
]);
export type Capability = z.infer<typeof CapabilitySchema>;

export const ResourceStatusSchema = z.enum([
  "available",
  "assigned",
  "unavailable",
]);
export type ResourceStatus = z.infer<typeof ResourceStatusSchema>;

export const CoordinatesSchema = z.object({
  x: z.number().finite().min(0).max(100),
  y: z.number().finite().min(0).max(100),
});
export type Coordinates = z.infer<typeof CoordinatesSchema>;

export const RequirementSpecSchema = z.object({
  capability: CapabilitySchema,
  preferredTypes: z.array(ResourceTypeSchema).min(1),
  quantity: z.number().int().min(1).max(10).default(1),
  label: z.string().min(1),
});
export type RequirementSpec = z.infer<typeof RequirementSpecSchema>;

export const IncidentInputSchema = z.object({
  id: z.string().min(1).max(32).optional(),
  title: z.string().min(3).max(120),
  description: z.string().min(3).max(1000),
  category: IncidentCategorySchema,
  severity: IncidentSeveritySchema,
  location: z.string().min(2).max(80),
  coordinates: CoordinatesSchema.optional(),
  requiredCapabilities: z.array(CapabilitySchema).min(1).max(6),
});
export type IncidentInput = z.infer<typeof IncidentInputSchema>;

export const NaturalLanguageReportSchema = z.object({
  reportText: z.string().trim().min(5, "Incident report must be at least 5 characters").max(1500),
});
export type NaturalLanguageReport = z.infer<typeof NaturalLanguageReportSchema>;

export const GeminiAssessmentSchema = z.object({
  title: z.string().min(3).max(120),
  category: IncidentCategorySchema,
  severity: IncidentSeveritySchema,
  location: z.string().min(2).max(80),
  requiredCapabilities: z.array(CapabilitySchema).min(1).max(4),
  reasoning: z.string().min(3).max(400),
});
export type GeminiAssessment = z.infer<typeof GeminiAssessmentSchema>;

export type CoverageStatus = "Uncovered" | "Partial" | "Covered";

export interface Incident {
  id: string;
  title: string;
  description: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  location: string;
  coordinates: Coordinates;
  requiredCapabilities: Capability[];
  priorityScore: number;
  status: "active" | "resolved";
  createdAt: string;
  assessmentSource: "gemini" | "deterministic" | "seeded";
  assessmentReasoning?: string;
}

export interface Resource {
  id: string;
  name: string;
  type: ResourceType;
  capabilities: Capability[];
  location: string;
  coordinates: Coordinates;
  status: ResourceStatus;
  assignedIncidentId: string | null;
  failureReason?: string;
}

export interface AllocationRecord {
  id: string;
  incidentId: string;
  resourceId: string;
  capabilityCovered: Capability;
  score: number;
  distanceKm: number;
  assignedAt: string;
  reassignedFromIncidentId?: string | null;
}

export interface UnmetRequirement {
  incidentId: string;
  incidentTitle: string;
  severity: IncidentSeverity;
  capability: Capability;
  reason: string;
}

export interface IncidentCoverage {
  incidentId: string;
  requiredCount: number;
  assignedCount: number;
  missingCapabilities: Capability[];
  status: CoverageStatus;
}

export interface VerificationReport {
  valid: boolean;
  checkedAt: string;
  violations: string[];
  incidentCoverage: IncidentCoverage[];
  shortages: UnmetRequirement[];
  duplicateAssignments: string[];
  unavailableAssignments: string[];
  incompatibleAssignments: string[];
}

export type AgentName =
  | "Orchestrator"
  | "Incident Assessment Agent"
  | "Resource Monitoring Agent"
  | "Resource Allocation Agent"
  | "Recovery Agent"
  | "Verification Engine";

export interface AgentActivityEntry {
  id: string;
  agentName: AgentName;
  actionName: string;
  inputSummary: string;
  decision: string;
  result: string;
  success: boolean;
  timestamp: string;
  durationMs?: number;
}

export type AgentHealthState = "idle" | "active" | "completed" | "alert";

export interface AgentSnapshot {
  name: AgentName;
  role: string;
  responsibility: string;
  status: AgentHealthState;
  lastAction: string;
  lastTimestamp: string | null;
  actionCount: number;
}

export interface PriorityWeights {
  severityWeight: number;
  requirementWeight: number;
  capabilityMatchWeight: number;
  distancePenaltyWeight: number;
  reassignmentCostPenalty: number;
}

export interface SimulationMetrics {
  lastAlgorithmDurationMs: number;
  totalToolCalls: number;
  totalReassignments: number;
  geminiCallsCount: number;
  fallbackAssessmentsCount: number;
}

export interface SimulationState {
  scenarioStep: number;
  incidents: Incident[];
  resources: Resource[];
  allocations: AllocationRecord[];
  unmetRequirements: UnmetRequirement[];
  verification: VerificationReport;
  activityLog: AgentActivityEntry[];
  weights: PriorityWeights;
  metrics: SimulationMetrics;
}
