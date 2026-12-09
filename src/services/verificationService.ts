import type {
  AllocationRecord,
  Capability,
  Incident,
  IncidentCoverage,
  Resource,
  UnmetRequirement,
  VerificationReport,
} from "@/types/rescuegrid";

export function verifyAllocationState(
  incidents: Incident[],
  resources: Resource[],
  allocations: AllocationRecord[],
  unmetRequirements: UnmetRequirement[]
): VerificationReport {
  const violations: string[] = [];
  const duplicateAssignments: string[] = [];
  const unavailableAssignments: string[] = [];
  const incompatibleAssignments: string[] = [];

  const resourceMap = new Map(resources.map((r) => [r.id, r]));
  const incidentMap = new Map(incidents.map((i) => [i.id, i]));
  const seenResourceIds = new Set<string>();
  const coveredCapabilitiesByIncident = new Map<string, Set<Capability>>();

  for (const alloc of allocations) {
    const res = resourceMap.get(alloc.resourceId);
    const inc = incidentMap.get(alloc.incidentId);

    // 1. Duplicate check
    if (seenResourceIds.has(alloc.resourceId)) {
      duplicateAssignments.push(alloc.resourceId);
      violations.push(
        `Duplicate assignment detected for resource ${alloc.resourceId}.`
      );
    } else {
      seenResourceIds.add(alloc.resourceId);
    }

    // 2. Availability check
    if (!res) {
      unavailableAssignments.push(alloc.resourceId);
      violations.push(
        `Allocation ${alloc.id} references unknown resource ${alloc.resourceId}.`
      );
    } else if (res.status === "unavailable") {
      unavailableAssignments.push(alloc.resourceId);
      violations.push(
        `Unavailable resource ${res.id} is assigned to ${alloc.incidentId}.`
      );
    } else if (res.assignedIncidentId !== alloc.incidentId) {
      violations.push(
        `Resource ${res.id} assignment state mismatch (expected ${alloc.incidentId}, got ${res.assignedIncidentId ?? "none"}).`
      );
    }

    // 3. Compatibility check
    if (!inc) {
      incompatibleAssignments.push(alloc.id);
      violations.push(
        `Allocation ${alloc.id} targets unknown incident ${alloc.incidentId}.`
      );
    } else if (res) {
      if (!res.capabilities.includes(alloc.capabilityCovered)) {
        incompatibleAssignments.push(alloc.id);
        violations.push(
          `Incompatible assignment: ${res.id} lacks capability ${alloc.capabilityCovered}.`
        );
      }
      if (!inc.requiredCapabilities.includes(alloc.capabilityCovered)) {
        incompatibleAssignments.push(alloc.id);
        violations.push(
          `Unneeded capability ${alloc.capabilityCovered} assigned to ${inc.id}.`
        );
      }
      const set = coveredCapabilitiesByIncident.get(inc.id) ?? new Set<Capability>();
      set.add(alloc.capabilityCovered);
      coveredCapabilitiesByIncident.set(inc.id, set);
    }
  }

  // 4. Incident coverage & shortages check
  const incidentCoverage: IncidentCoverage[] = [];
  for (const inc of incidents) {
    if (inc.status !== "active") continue;
    const covered = coveredCapabilitiesByIncident.get(inc.id) ?? new Set<Capability>();
    const missing = inc.requiredCapabilities.filter((c) => !covered.has(c));
    const assignedCount = inc.requiredCapabilities.length - missing.length;
    const status =
      assignedCount === 0
        ? "Uncovered"
        : missing.length === 0
          ? "Covered"
          : "Partial";

    incidentCoverage.push({
      incidentId: inc.id,
      requiredCount: inc.requiredCapabilities.length,
      assignedCount,
      missingCapabilities: missing,
      status,
    });
  }

  return {
    valid: violations.length === 0,
    checkedAt: new Date().toISOString(),
    violations,
    incidentCoverage,
    shortages: unmetRequirements,
    duplicateAssignments,
    unavailableAssignments,
    incompatibleAssignments,
  };
}
