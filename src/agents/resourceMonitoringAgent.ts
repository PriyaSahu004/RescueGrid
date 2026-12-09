import type { Capability, Resource } from "@/types/rescuegrid";

export interface InventorySnapshot {
  total: number;
  available: Resource[];
  assigned: Resource[];
  unavailable: Resource[];
}

export function inspectResourceInventory(resources: Resource[]): InventorySnapshot {
  return {
    total: resources.length,
    available: resources.filter((r) => r.status === "available"),
    assigned: resources.filter((r) => r.status === "assigned"),
    unavailable: resources.filter((r) => r.status === "unavailable"),
  };
}

export function getAvailableResourcesByCapability(
  resources: Resource[],
  capability: Capability
): Resource[] {
  return resources.filter(
    (r) => r.status === "available" && r.capabilities.includes(capability)
  );
}

export function markResourceUnavailable(
  resources: Resource[],
  resourceId: string,
  reason = "Mechanical/communication failure simulated"
): { updatedResources: Resource[]; target: Resource | null; previousIncidentId: string | null } {
  let target: Resource | null = null;
  let previousIncidentId: string | null = null;

  const updatedResources = resources.map((res) => {
    if (res.id !== resourceId) return res;
    previousIncidentId = res.assignedIncidentId;
    target = {
      ...res,
      status: "unavailable",
      assignedIncidentId: null,
      failureReason: reason,
    };
    return target;
  });

  return { updatedResources, target, previousIncidentId };
}

export function releaseResourceAssignment(
  resources: Resource[],
  resourceId: string
): { updatedResources: Resource[]; target: Resource | null; releasedFromIncidentId: string | null } {
  let target: Resource | null = null;
  let releasedFromIncidentId: string | null = null;

  const updatedResources = resources.map((res) => {
    if (res.id !== resourceId) return res;
    if (res.status === "unavailable") {
      target = res;
      return res;
    }
    releasedFromIncidentId = res.assignedIncidentId;
    target = {
      ...res,
      status: "available",
      assignedIncidentId: null,
    };
    return target;
  });

  return { updatedResources, target, releasedFromIncidentId };
}
