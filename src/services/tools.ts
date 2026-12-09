import { RescueGridEngine } from "@/services/orchestrator";
import type { IncidentInput, PriorityWeights } from "@/types/rescuegrid";

const defaultEngine = new RescueGridEngine();

export function getActiveIncidents(engine: RescueGridEngine = defaultEngine) {
  return engine.getActiveIncidents();
}

export function getAvailableResources(engine: RescueGridEngine = defaultEngine) {
  return engine.getAvailableResources();
}

export function assessIncident(
  input: string | IncidentInput,
  engine: RescueGridEngine = defaultEngine,
  preValidatedGemini?: { raw: unknown; description: string }
) {
  return engine.assessIncident(input, preValidatedGemini);
}

export function calculatePriority(
  incidentId?: string,
  weights?: PriorityWeights,
  engine: RescueGridEngine = defaultEngine
) {
  return engine.calculatePriority(incidentId, weights);
}

export function allocateResources(engine: RescueGridEngine = defaultEngine) {
  return engine.allocateResources();
}

export function registerIncident(
  input: IncidentInput,
  source: "gemini" | "deterministic" | "seeded" = "deterministic",
  reasoning?: string,
  engine: RescueGridEngine = defaultEngine
) {
  return engine.registerIncident(input, source, reasoning);
}

export function simulateResourceFailure(
  resourceId?: string,
  reason?: string,
  engine: RescueGridEngine = defaultEngine
) {
  return engine.simulateResourceFailure(resourceId, reason);
}

export function releaseResource(
  resourceId: string,
  engine: RescueGridEngine = defaultEngine
) {
  return engine.releaseResource(resourceId);
}

export function reassignResources(engine: RescueGridEngine = defaultEngine) {
  return engine.reassignResources();
}

export function verifyAllocations(engine: RescueGridEngine = defaultEngine) {
  return engine.verifyAllocations();
}

export function getAgentActivity(engine: RescueGridEngine = defaultEngine) {
  return engine.getAgentActivity();
}
