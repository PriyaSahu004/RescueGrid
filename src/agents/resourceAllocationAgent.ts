import { calculateDistanceKm } from "@/lib/coordinates";
import { DEFAULT_PRIORITY_WEIGHTS } from "@/lib/seed";
import type {
  AllocationRecord,
  Capability,
  Incident,
  IncidentSeverity,
  PriorityWeights,
  Resource,
  UnmetRequirement,
} from "@/types/rescuegrid";

const SEVERITY_RANK: Record<IncidentSeverity, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function calculateIncidentPriority(
  incident: Incident,
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS
): number {
  const severityScore = SEVERITY_RANK[incident.severity] * weights.severityWeight;
  const requirementScore =
    incident.requiredCapabilities.length * weights.requirementWeight;
  // Critical incidents get an extra tie-breaker boost so they always outrank High
  const criticalBoost = incident.severity === "Critical" ? 50 : 0;
  return Math.round((severityScore + requirementScore + criticalBoost) * 10) / 10;
}

export function scoreResourceCandidate(
  incident: Incident,
  resource: Resource,
  capability: Capability,
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  isReassignment = false
): { score: number; distanceKm: number } {
  const distanceKm = calculateDistanceKm(incident.coordinates, resource.coordinates);
  // Slight specificity bonus so single-capability resources are favored over multi-role units when equidistant
  const specializationBonus = resource.capabilities.length === 1 ? 8 : 0;
  const capabilityScore = resource.capabilities.includes(capability)
    ? weights.capabilityMatchWeight + specializationBonus
    : -1000;
  const distancePenalty = distanceKm * weights.distancePenaltyWeight;
  const reassignmentPenalty = isReassignment ? weights.reassignmentCostPenalty : 0;

  const score =
    Math.round((capabilityScore - distancePenalty - reassignmentPenalty) * 10) / 10;
  return { score, distanceKm };
}

export interface AllocationPlanResult {
  updatedIncidents: Incident[];
  updatedResources: Resource[];
  allocations: AllocationRecord[];
  unmetRequirements: UnmetRequirement[];
  newlyAssignedCount: number;
  durationMs: number;
}

/**
 * Deterministic greedy priority-based allocation.
 * Preserves existing valid assignments when feasible, enforces single assignment per resource,
 * rejects unavailable or incompatible resources, and records unmet capability shortages.
 */
export function runGreedyAllocation(
  incidents: Incident[],
  resources: Resource[],
  existingAllocations: AllocationRecord[],
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  reassignedResourceOrigin: Record<string, string | null> = {}
): AllocationPlanResult {
  const start = performance.now();

  const updatedIncidents = incidents
    .map((inc) => ({
      ...inc,
      priorityScore: calculateIncidentPriority(inc, weights),
    }))
    .sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const resourceMap = new Map<string, Resource>(
    resources.map((r) => [r.id, { ...r }])
  );
  const incidentMap = new Map<string, Incident>(
    updatedIncidents.map((i) => [i.id, i])
  );

  // Keep only valid existing allocations (active incident, non-unavailable resource, compatible, non-duplicate)
  const usedResourceIds = new Set<string>();
  const keptAllocations: AllocationRecord[] = [];
  const coveredByIncident = new Map<string, Set<Capability>>();

  for (const alloc of existingAllocations) {
    const inc = incidentMap.get(alloc.incidentId);
    const res = resourceMap.get(alloc.resourceId);
    if (
      !inc ||
      inc.status !== "active" ||
      !res ||
      res.status === "unavailable" ||
      usedResourceIds.has(res.id) ||
      !res.capabilities.includes(alloc.capabilityCovered) ||
      !inc.requiredCapabilities.includes(alloc.capabilityCovered)
    ) {
      continue;
    }
    const coveredSet = coveredByIncident.get(inc.id) ?? new Set<Capability>();
    if (coveredSet.has(alloc.capabilityCovered)) {
      continue;
    }
    coveredSet.add(alloc.capabilityCovered);
    coveredByIncident.set(inc.id, coveredSet);
    usedResourceIds.add(res.id);
    res.status = "assigned";
    res.assignedIncidentId = inc.id;
    keptAllocations.push(alloc);
  }

  // Ensure any resource not in keptAllocations (and not unavailable) is marked available
  for (const res of resourceMap.values()) {
    if (res.status !== "unavailable" && !usedResourceIds.has(res.id)) {
      res.status = "available";
      res.assignedIncidentId = null;
    }
  }

  const newAllocations: AllocationRecord[] = [];
  const unmetRequirements: UnmetRequirement[] = [];
  const nowIso = new Date().toISOString();

  for (const incident of updatedIncidents) {
    if (incident.status !== "active") continue;
    const covered = coveredByIncident.get(incident.id) ?? new Set<Capability>();

    for (const reqCap of incident.requiredCapabilities) {
      if (covered.has(reqCap)) continue;

      const candidates = Array.from(resourceMap.values()).filter(
        (res) =>
          res.status === "available" &&
          !usedResourceIds.has(res.id) &&
          res.capabilities.includes(reqCap)
      );

      if (candidates.length === 0) {
        const anyCompatibleUnavailable = Array.from(resourceMap.values()).some(
          (res) => res.capabilities.includes(reqCap) && res.status === "unavailable"
        );
        unmetRequirements.push({
          incidentId: incident.id,
          incidentTitle: incident.title,
          severity: incident.severity,
          capability: reqCap,
          reason: anyCompatibleUnavailable
            ? `No available resource with ${reqCap}; compatible unit(s) currently unavailable or committed to higher-priority incidents.`
            : `All compatible resources for ${reqCap} are already assigned to active incidents.`,
        });
        continue;
      }

      let bestCandidate: Resource | null = null;
      let bestScore = -Infinity;
      let bestDistance = 0;

      for (const candidate of candidates) {
        const originIncident = reassignedResourceOrigin[candidate.id] ?? null;
        const { score, distanceKm } = scoreResourceCandidate(
          incident,
          candidate,
          reqCap,
          weights,
          originIncident !== null && originIncident !== incident.id
        );
        if (score > bestScore) {
          bestScore = score;
          bestDistance = distanceKm;
          bestCandidate = candidate;
        }
      }

      if (bestCandidate) {
        usedResourceIds.add(bestCandidate.id);
        bestCandidate.status = "assigned";
        bestCandidate.assignedIncidentId = incident.id;
        covered.add(reqCap);
        coveredByIncident.set(incident.id, covered);

        newAllocations.push({
          id: `ALLOC-${incident.id}-${bestCandidate.id}-${reqCap}`,
          incidentId: incident.id,
          resourceId: bestCandidate.id,
          capabilityCovered: reqCap,
          score: bestScore,
          distanceKm: bestDistance,
          assignedAt: nowIso,
          reassignedFromIncidentId: reassignedResourceOrigin[bestCandidate.id] ?? null,
        });
      }
    }
  }

  const durationMs = Math.round((performance.now() - start) * 100) / 100;
  return {
    updatedIncidents,
    updatedResources: Array.from(resourceMap.values()),
    allocations: [...keptAllocations, ...newAllocations],
    unmetRequirements,
    newlyAssignedCount: newAllocations.length,
    durationMs,
  };
}
