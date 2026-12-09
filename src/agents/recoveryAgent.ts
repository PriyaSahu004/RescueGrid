import {
  calculateIncidentPriority,
  runGreedyAllocation,
  type AllocationPlanResult,
} from "@/agents/resourceAllocationAgent";
import { DEFAULT_PRIORITY_WEIGHTS } from "@/lib/seed";
import type {
  AllocationRecord,
  Incident,
  PriorityWeights,
  Resource,
  UnmetRequirement,
} from "@/types/rescuegrid";

export interface RecoveryDetection {
  needsRecovery: boolean;
  reasons: string[];
  brokenAllocationIds: string[];
  criticalIncidentsWithGaps: Incident[];
}

export interface RecoveryExecutionResult {
  detection: RecoveryDetection;
  plan: AllocationPlanResult;
  preemptedAllocations: Array<{
    resourceId: string;
    fromIncidentId: string;
    capability: string;
  }>;
  preservedAssignmentsCount: number;
  unresolvedRequirements: UnmetRequirement[];
}

export function detectRecoveryTriggers(
  incidents: Incident[],
  resources: Resource[],
  allocations: AllocationRecord[]
): RecoveryDetection {
  const reasons: string[] = [];
  const brokenAllocationIds: string[] = [];
  const resourceMap = new Map(resources.map((r) => [r.id, r]));

  for (const alloc of allocations) {
    const res = resourceMap.get(alloc.resourceId);
    if (!res || res.status === "unavailable") {
      brokenAllocationIds.push(alloc.id);
      reasons.push(
        `Allocation ${alloc.id} affected: resource ${alloc.resourceId} is unavailable.`
      );
    }
  }

  const coveredByIncident = new Map<string, Set<string>>();
  for (const alloc of allocations) {
    if (brokenAllocationIds.includes(alloc.id)) continue;
    const set = coveredByIncident.get(alloc.incidentId) ?? new Set<string>();
    set.add(alloc.capabilityCovered);
    coveredByIncident.set(alloc.incidentId, set);
  }

  const criticalIncidentsWithGaps: Incident[] = [];
  for (const inc of incidents) {
    if (inc.status !== "active") continue;
    const covered = coveredByIncident.get(inc.id) ?? new Set<string>();
    const missing = inc.requiredCapabilities.filter((c) => !covered.has(c));
    if (inc.severity === "Critical" && missing.length > 0) {
      criticalIncidentsWithGaps.push(inc);
      reasons.push(
        `Critical incident ${inc.id} has unmet capability requirement(s): ${missing.join(", ")}.`
      );
    } else if (missing.length > 0) {
      // Check if an available compatible resource exists for any uncovered incident
      const hasFreeMatch = resources.some(
        (r) =>
          r.status === "available" &&
          missing.some((cap) => r.capabilities.includes(cap))
      );
      if (hasFreeMatch) {
        reasons.push(
          `Incident ${inc.id} has unmet requirement(s) (${missing.join(", ")}) with available resources in fleet.`
        );
      }
    }
  }

  return {
    needsRecovery: reasons.length > 0,
    reasons,
    brokenAllocationIds,
    criticalIncidentsWithGaps,
  };
}

/**
 * Recovery Agent:
 * 1. Removes broken allocations tied to unavailable resources.
 * 2. Preserves valid assignments where feasible.
 * 3. For Critical incidents with unmet needs when no free resource exists,
 *    selectively preempts compatible resources from strictly lower-priority incidents.
 * 4. Re-runs deterministic greedy allocation to fill remaining feasible gaps.
 */
export function executeRecoveryPlan(
  incidents: Incident[],
  resources: Resource[],
  allocations: AllocationRecord[],
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS
): RecoveryExecutionResult {
  const detection = detectRecoveryTriggers(incidents, resources, allocations);

  // Step 1: Drop broken allocations
  const workingResources: Resource[] = resources.map((r) => ({ ...r }));
  const resourceMap = new Map(workingResources.map((r) => [r.id, r]));

  let workingAllocations = allocations.filter((alloc) => {
    const res = resourceMap.get(alloc.resourceId);
    return res && res.status !== "unavailable";
  });

  // Sync resource statuses with surviving allocations
  const activeAssignedRes = new Set(workingAllocations.map((a) => a.resourceId));
  for (const res of workingResources) {
    if (res.status !== "unavailable") {
      if (activeAssignedRes.has(res.id)) {
        const alloc = workingAllocations.find((a) => a.resourceId === res.id);
        res.status = "assigned";
        res.assignedIncidentId = alloc?.incidentId ?? null;
      } else {
        res.status = "available";
        res.assignedIncidentId = null;
      }
    }
  }

  const incidentPriority = new Map<string, number>();
  for (const inc of incidents) {
    incidentPriority.set(inc.id, calculateIncidentPriority(inc, weights));
  }

  const preemptedAllocations: Array<{
    resourceId: string;
    fromIncidentId: string;
    capability: string;
  }> = [];
  const reassignedOrigin: Record<string, string | null> = {};

  // Step 2: Check Critical incidents needing capabilities that are held by lower-priority incidents
  const criticalIncidents = incidents
    .filter((i) => i.status === "active" && i.severity === "Critical")
    .sort(
      (a, b) =>
        (incidentPriority.get(b.id) ?? 0) - (incidentPriority.get(a.id) ?? 0)
    );

  for (const crit of criticalIncidents) {
    const critPriority = incidentPriority.get(crit.id) ?? 0;
    const alreadyCovered = new Set(
      workingAllocations
        .filter((a) => a.incidentId === crit.id)
        .map((a) => a.capabilityCovered)
    );

    for (const neededCap of crit.requiredCapabilities) {
      if (alreadyCovered.has(neededCap)) continue;

      // Is there already a free available compatible resource?
      const freeExists = workingResources.some(
        (r) => r.status === "available" && r.capabilities.includes(neededCap)
      );
      if (freeExists) continue;

      // Look for an allocation held by a strictly lower-priority incident whose resource has neededCap
      const candidateAllocs = workingAllocations
        .filter((alloc) => {
          const holderPriority = incidentPriority.get(alloc.incidentId) ?? 0;
          const res = resourceMap.get(alloc.resourceId);
          return (
            holderPriority < critPriority &&
            res !== undefined &&
            res.status === "assigned" &&
            res.capabilities.includes(neededCap)
          );
        })
        .sort(
          (a, b) =>
            (incidentPriority.get(a.incidentId) ?? 0) -
            (incidentPriority.get(b.incidentId) ?? 0)
        );

      const victim = candidateAllocs[0];
      if (victim) {
        workingAllocations = workingAllocations.filter((a) => a.id !== victim.id);
        const res = resourceMap.get(victim.resourceId);
        if (res && res.status !== "unavailable") {
          res.status = "available";
          res.assignedIncidentId = null;
        }
        reassignedOrigin[victim.resourceId] = victim.incidentId;
        preemptedAllocations.push({
          resourceId: victim.resourceId,
          fromIncidentId: victim.incidentId,
          capability: victim.capabilityCovered,
        });
        alreadyCovered.add(neededCap);
      }
    }
  }

  const preservedAssignmentsCount = workingAllocations.length;

  // Step 3: Run deterministic greedy allocation with preserved allocations + freed/preempted units
  const plan = runGreedyAllocation(
    incidents,
    workingResources,
    workingAllocations,
    weights,
    reassignedOrigin
  );

  return {
    detection,
    plan,
    preemptedAllocations,
    preservedAssignmentsCount,
    unresolvedRequirements: plan.unmetRequirements,
  };
}
