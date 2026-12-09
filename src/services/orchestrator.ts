import {
  buildIncidentFromInput,
  deterministicAssessReport,
  validateStructuredAssessment,
  type AssessmentOutput,
} from "@/agents/incidentAssessmentAgent";
import {
  detectRecoveryTriggers,
  executeRecoveryPlan,
} from "@/agents/recoveryAgent";
import {
  calculateIncidentPriority,
  runGreedyAllocation,
} from "@/agents/resourceAllocationAgent";
import {
  inspectResourceInventory,
  markResourceUnavailable,
  releaseResourceAssignment,
} from "@/agents/resourceMonitoringAgent";
import {
  createDemoCriticalIncidentInput,
  createSeedIncidents,
  createSeedResources,
  DEFAULT_PRIORITY_WEIGHTS,
} from "@/lib/seed";
import { verifyAllocationState } from "@/services/verificationService";
import {
  IncidentInputSchema,
  type AgentActivityEntry,
  type AgentName,
  type AgentSnapshot,
  type AllocationRecord,
  type Incident,
  type IncidentInput,
  type PriorityWeights,
  type Resource,
  type SimulationState,
  type VerificationReport,
} from "@/types/rescuegrid";

export function createInitialSimulationState(): SimulationState {
  const incidents = createSeedIncidents();
  const resources = createSeedResources();
  const scoredIncidents = incidents.map((inc) => ({
    ...inc,
    priorityScore: calculateIncidentPriority(inc, DEFAULT_PRIORITY_WEIGHTS),
  }));
  const verification = verifyAllocationState(scoredIncidents, resources, [], []);

  return {
    scenarioStep: 0,
    incidents: scoredIncidents,
    resources,
    allocations: [],
    unmetRequirements: [],
    verification,
    activityLog: [],
    weights: { ...DEFAULT_PRIORITY_WEIGHTS },
    metrics: {
      lastAlgorithmDurationMs: 0,
      totalToolCalls: 0,
      totalReassignments: 0,
      geminiCallsCount: 0,
      fallbackAssessmentsCount: 0,
    },
  };
}

export class RescueGridEngine {
  private state: SimulationState;
  private seq = 0;

  constructor(initialState?: SimulationState) {
    this.state = initialState
      ? structuredClone(initialState)
      : createInitialSimulationState();
  }

  public getState(): SimulationState {
    return structuredClone(this.state);
  }

  public loadState(nextState: SimulationState): void {
    this.state = structuredClone(nextState);
  }

  private recordActivity(
    agentName: AgentName,
    actionName: string,
    inputSummary: string,
    decision: string,
    result: string,
    success: boolean,
    durationMs?: number
  ): AgentActivityEntry {
    this.seq += 1;
    const entry: AgentActivityEntry = {
      id: `ACT-${Date.now()}-${this.seq}`,
      agentName,
      actionName,
      inputSummary,
      decision,
      result,
      success,
      timestamp: new Date().toISOString(),
      durationMs,
    };
    this.state.activityLog = [entry, ...this.state.activityLog].slice(0, 200);
    this.state.metrics.totalToolCalls += 1;
    return entry;
  }

  // =========================================================================
  // 11 REQUIRED CALLABLE APPLICATION TOOLS
  // =========================================================================

  public getActiveIncidents(): Incident[] {
    const active = this.state.incidents.filter((i) => i.status === "active");
    this.recordActivity(
      "Orchestrator",
      "getActiveIncidents",
      `Query active incidents (${this.state.incidents.length} total)`,
      `Returned ${active.length} active incident(s) sorted by current priority`,
      `Active IDs: ${active.map((i) => i.id).join(", ") || "none"}`,
      true
    );
    return structuredClone(active);
  }

  public getAvailableResources(): Resource[] {
    const snapshot = inspectResourceInventory(this.state.resources);
    this.recordActivity(
      "Resource Monitoring Agent",
      "getAvailableResources",
      `Inspect ${snapshot.total} fleet units`,
      `Identified ${snapshot.available.length} available, ${snapshot.assigned.length} assigned, ${snapshot.unavailable.length} unavailable`,
      `Available IDs: ${snapshot.available.map((r) => r.id).join(", ") || "none"}`,
      true
    );
    return structuredClone(snapshot.available);
  }

  public assessIncident(
    input: string | IncidentInput,
    preValidatedGemini?: { raw: unknown; description: string }
  ): AssessmentOutput {
    try {
      let output: AssessmentOutput;
      if (preValidatedGemini) {
        output = validateStructuredAssessment(
          preValidatedGemini.raw,
          preValidatedGemini.description
        );
        this.state.metrics.geminiCallsCount += 1;
      } else if (typeof input === "string") {
        output = deterministicAssessReport(input);
        this.state.metrics.fallbackAssessmentsCount += 1;
      } else {
        const parsed = IncidentInputSchema.parse(input);
        output = {
          incidentInput: parsed,
          source: "deterministic",
          reasoning: `Structured incident validated via Zod schema (${parsed.category}, ${parsed.severity}).`,
          validated: true,
        };
      }

      this.recordActivity(
        "Incident Assessment Agent",
        "assessIncident",
        typeof input === "string"
          ? `Natural-language report (${input.length} chars)`
          : `Structured input: ${input.title}`,
        `Classified as ${output.incidentInput.category} (${output.incidentInput.severity}) at ${output.incidentInput.location} via ${output.source}`,
        `Required capabilities: ${output.incidentInput.requiredCapabilities.join(", ")}`,
        true
      );
      return output;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Invalid incident payload";
      this.recordActivity(
        "Incident Assessment Agent",
        "assessIncident",
        "Unvalidated incident input",
        "Rejected invalid input before execution",
        `Validation error: ${message}`,
        false
      );
      throw error;
    }
  }

  public calculatePriority(
    incidentId?: string,
    customWeights?: PriorityWeights
  ): Array<{ id: string; severity: string; priorityScore: number }> {
    const weights = customWeights ?? this.state.weights;
    const targets = incidentId
      ? this.state.incidents.filter((i) => i.id === incidentId)
      : this.state.incidents.filter((i) => i.status === "active");

    const scores = targets.map((inc) => {
      const score = calculateIncidentPriority(inc, weights);
      inc.priorityScore = score;
      return { id: inc.id, severity: inc.severity, priorityScore: score };
    });

    this.recordActivity(
      "Resource Allocation Agent",
      "calculatePriority",
      incidentId ? `Incident ${incidentId}` : `${targets.length} active incidents`,
      `Computed deterministic priority scores using configured weights`,
      scores.map((s) => `${s.id}=${s.priorityScore}`).join(", "),
      true
    );
    return scores;
  }

  public allocateResources(): {
    allocations: AllocationRecord[];
    unmetCount: number;
    durationMs: number;
  } {
    const plan = runGreedyAllocation(
      this.state.incidents,
      this.state.resources,
      this.state.allocations,
      this.state.weights
    );

    this.state.incidents = plan.updatedIncidents;
    this.state.resources = plan.updatedResources;
    this.state.allocations = plan.allocations;
    this.state.unmetRequirements = plan.unmetRequirements;
    this.state.metrics.lastAlgorithmDurationMs = plan.durationMs;

    this.recordActivity(
      "Resource Allocation Agent",
      "allocateResources",
      `${this.state.incidents.length} incidents vs ${this.state.resources.length} resources`,
      `Assigned ${plan.newlyAssignedCount} new resource(s); preserved valid existing assignments`,
      `Active allocations: ${plan.allocations.length}; unmet requirements: ${plan.unmetRequirements.length}`,
      true,
      plan.durationMs
    );

    return {
      allocations: structuredClone(plan.allocations),
      unmetCount: plan.unmetRequirements.length,
      durationMs: plan.durationMs,
    };
  }

  public registerIncident(
    rawInput: IncidentInput,
    source: Incident["assessmentSource"] = "deterministic",
    reasoning?: string
  ): Incident {
    try {
      const parsed = IncidentInputSchema.parse(rawInput);
      const nextId =
        parsed.id ??
        `INC-${String.fromCharCode(65 + (this.state.incidents.length % 26))}${
          this.state.incidents.length >= 26 ? this.state.incidents.length : ""
        }`;

      const uniqueId = this.state.incidents.some((i) => i.id === nextId)
        ? `INC-${Date.now().toString().slice(-4)}`
        : nextId;

      const incident = buildIncidentFromInput(parsed, uniqueId, source, reasoning);
      incident.priorityScore = calculateIncidentPriority(
        incident,
        this.state.weights
      );

      this.state.incidents = [...this.state.incidents, incident];

      this.recordActivity(
        "Orchestrator",
        "registerIncident",
        `${incident.title} (${incident.severity}, ${incident.location})`,
        `Registered incident ${incident.id} with priority ${incident.priorityScore}`,
        `Needs: ${incident.requiredCapabilities.join(", ")}`,
        true
      );
      return structuredClone(incident);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Validation failed";
      this.recordActivity(
        "Orchestrator",
        "registerIncident",
        "Candidate incident registration",
        "Rejected invalid incident registration",
        message,
        false
      );
      throw error;
    }
  }

  public simulateResourceFailure(
    resourceId?: string,
    reason = "Unit mechanical breakdown / comms loss"
  ): { failedResource: Resource | null; affectedIncidentId: string | null } {
    let targetId = resourceId;
    if (!targetId) {
      // Pick an assigned resource (prefer Ambulance or RescueTeam for dramatic recovery demo)
      const assigned =
        this.state.resources.find(
          (r) => r.status === "assigned" && r.type === "Ambulance"
        ) ?? this.state.resources.find((r) => r.status === "assigned");
      targetId = assigned?.id ?? this.state.resources[0]?.id;
    }

    if (!targetId) {
      this.recordActivity(
        "Resource Monitoring Agent",
        "simulateResourceFailure",
        "No resource available to fail",
        "Aborted failure simulation",
        "Fleet is empty",
        false
      );
      return { failedResource: null, affectedIncidentId: null };
    }

    const { updatedResources, target, previousIncidentId } =
      markResourceUnavailable(this.state.resources, targetId, reason);

    if (!target) {
      this.recordActivity(
        "Resource Monitoring Agent",
        "simulateResourceFailure",
        `Resource ${targetId}`,
        "Target resource not found",
        `Unknown ID: ${targetId}`,
        false
      );
      return { failedResource: null, affectedIncidentId: null };
    }

    this.state.resources = updatedResources;

    this.recordActivity(
      "Resource Monitoring Agent",
      "simulateResourceFailure",
      `Resource ${target.id} (${target.type})`,
      `Marked ${target.id} unavailable (${reason})`,
      previousIncidentId
        ? `Affected assignment on incident ${previousIncidentId}`
        : "No active assignment disrupted",
      true
    );

    return {
      failedResource: structuredClone(target),
      affectedIncidentId: previousIncidentId,
    };
  }

  public releaseResource(resourceId: string): {
    releasedResource: Resource | null;
    releasedFromIncidentId: string | null;
  } {
    const { updatedResources, target, releasedFromIncidentId } =
      releaseResourceAssignment(this.state.resources, resourceId);

    if (!target || target.status === "unavailable") {
      this.recordActivity(
        "Resource Monitoring Agent",
        "releaseResource",
        `Resource ${resourceId}`,
        "Cannot release missing or unavailable resource",
        target ? `${resourceId} is unavailable` : `${resourceId} not found`,
        false
      );
      return { releasedResource: null, releasedFromIncidentId: null };
    }

    this.state.resources = updatedResources;
    this.state.allocations = this.state.allocations.filter(
      (a) => a.resourceId !== resourceId
    );

    this.recordActivity(
      "Resource Monitoring Agent",
      "releaseResource",
      `Resource ${resourceId}`,
      `Released ${resourceId} back to available pool`,
      releasedFromIncidentId
        ? `Freed from ${releasedFromIncidentId}`
        : "Resource was already unassigned",
      true
    );

    return {
      releasedResource: structuredClone(target),
      releasedFromIncidentId,
    };
  }

  public reassignResources(): {
    recovered: boolean;
    preemptedCount: number;
    unresolvedCount: number;
    verification: VerificationReport;
  } {
    const recovery = executeRecoveryPlan(
      this.state.incidents,
      this.state.resources,
      this.state.allocations,
      this.state.weights
    );

    this.state.incidents = recovery.plan.updatedIncidents;
    this.state.resources = recovery.plan.updatedResources;
    this.state.allocations = recovery.plan.allocations;
    this.state.unmetRequirements = recovery.unresolvedRequirements;
    this.state.metrics.lastAlgorithmDurationMs = recovery.plan.durationMs;
    this.state.metrics.totalReassignments += recovery.preemptedAllocations.length;

    const verification = verifyAllocationState(
      this.state.incidents,
      this.state.resources,
      this.state.allocations,
      this.state.unmetRequirements
    );
    this.state.verification = verification;

    const recovered = verification.valid;
    this.recordActivity(
      "Recovery Agent",
      "reassignResources",
      `Triggers: ${recovery.detection.reasons.length}; broken: ${recovery.detection.brokenAllocationIds.length}`,
      `Preserved ${recovery.preservedAssignmentsCount} valid assignment(s); preempted ${recovery.preemptedAllocations.length}; allocated ${recovery.plan.newlyAssignedCount} replacement(s)`,
      recovered
        ? `Constraints satisfied. Unresolved shortages: ${recovery.unresolvedRequirements.length}`
        : `Recovery verification failed: ${verification.violations.join("; ")}`,
      recovered,
      recovery.plan.durationMs
    );

    return {
      recovered,
      preemptedCount: recovery.preemptedAllocations.length,
      unresolvedCount: recovery.unresolvedRequirements.length,
      verification: structuredClone(verification),
    };
  }

  public verifyAllocations(): VerificationReport {
    const report = verifyAllocationState(
      this.state.incidents,
      this.state.resources,
      this.state.allocations,
      this.state.unmetRequirements
    );
    this.state.verification = report;

    this.recordActivity(
      "Verification Engine",
      "verifyAllocations",
      `Checking ${this.state.allocations.length} allocation(s) across ${this.state.incidents.length} incident(s)`,
      report.valid
        ? "All allocation invariants verified (no duplicates, no unavailable units, all compatible)"
        : `Constraint violations detected (${report.violations.length})`,
      `Shortages: ${report.shortages.length}; Violations: ${report.violations.length}`,
      report.valid
    );

    return structuredClone(report);
  }

  public getAgentActivity(): AgentActivityEntry[] {
    return structuredClone(this.state.activityLog);
  }

  // =========================================================================
  // ORCHESTRATED MULTI-STEP WORKFLOWS (SECTION 4 & SECTION 7)
  // =========================================================================

  public loadInitialScenario(): SimulationState {
    this.state = createInitialSimulationState();
    this.state.scenarioStep = 1;
    this.recordActivity(
      "Orchestrator",
      "loadInitialScenario",
      "Seeded emergency simulation",
      "Loaded 3 simultaneous incidents (Critical Fire, High Medical, Medium Flood) and 6 fleet units",
      "Ready for autonomous allocation",
      true
    );
    return this.getState();
  }

  public runAutonomousAllocationWorkflow(): SimulationState {
    this.getActiveIncidents();
    this.getAvailableResources();
    this.calculatePriority();
    this.allocateResources();
    this.verifyAllocations();
    this.state.scenarioStep = Math.max(this.state.scenarioStep, 6);
    this.recordActivity(
      "Orchestrator",
      "runAutonomousAllocationWorkflow",
      "Steps 1-6 autonomous execution",
      "Completed assessment, resource inspection, priority calculation, allocation, and verification",
      `Verification valid=${this.state.verification.valid}, shortages=${this.state.unmetRequirements.length}`,
      this.state.verification.valid
    );
    return this.getState();
  }

  public introduceCriticalIncidentWorkflow(customInput?: IncidentInput): SimulationState {
    const payload = customInput ?? createDemoCriticalIncidentInput();
    const assessment = this.assessIncident(payload);
    this.registerIncident(
      assessment.incidentInput,
      assessment.source,
      assessment.reasoning
    );
    this.state.scenarioStep = Math.max(this.state.scenarioStep, 7);

    const triggers = detectRecoveryTriggers(
      this.state.incidents,
      this.state.resources,
      this.state.allocations
    );
    this.recordActivity(
      "Recovery Agent",
      "detectChanges",
      "Post-incident state scan",
      triggers.needsRecovery
        ? `Detected ${triggers.reasons.length} recovery trigger(s)`
        : "No recovery required",
      triggers.reasons.join(" | ") || "System balanced",
      true
    );
    return this.getState();
  }

  public simulateResourceFailureWorkflow(resourceId?: string): SimulationState {
    const { failedResource, affectedIncidentId } =
      this.simulateResourceFailure(resourceId);
    this.state.scenarioStep = Math.max(this.state.scenarioStep, 8);

    // Run verification immediately so UI accurately reflects broken state until recovery runs
    const report = this.verifyAllocations();
    this.recordActivity(
      "Orchestrator",
      "monitorResourceFailure",
      failedResource ? `Failed unit: ${failedResource.id}` : "No unit failed",
      affectedIncidentId
        ? `Detected disrupted assignment on ${affectedIncidentId}; verification valid=${report.valid}`
        : "Updated fleet availability snapshot",
      "Awaiting or ready for Recovery Agent execution",
      true
    );
    return this.getState();
  }

  public runRecoveryWorkflow(): SimulationState {
    const triggers = detectRecoveryTriggers(
      this.state.incidents,
      this.state.resources,
      this.state.allocations
    );
    this.recordActivity(
      "Recovery Agent",
      "detectRecoveryTriggers",
      "Scan active incidents, fleet availability, and existing allocations",
      triggers.needsRecovery
        ? `Triggered recovery: ${triggers.reasons.join(" | ")}`
        : "No broken or critical-unmet allocations detected",
      `Affected allocations: ${triggers.brokenAllocationIds.length}`,
      true
    );

    const outcome = this.reassignResources();
    const verification = this.verifyAllocations();
    this.state.scenarioStep = Math.max(this.state.scenarioStep, 12);

    this.recordActivity(
      "Orchestrator",
      "completeRecoveryWorkflow",
      "Steps 9-12 recovery & verification",
      verification.valid
        ? `Recovery verified with ${outcome.preemptedCount} preemption(s) and ${outcome.unresolvedCount} unresolved requirement(s)`
        : `Recovery blocked: constraint verification failed`,
      `Valid=${verification.valid}, Active allocations=${this.state.allocations.length}`,
      verification.valid
    );
    return this.getState();
  }

  public resetSimulation(): SimulationState {
    return this.loadInitialScenario();
  }

  public getAgentSnapshots(): AgentSnapshot[] {
    return buildAgentSnapshots(this.state.activityLog);
  }
}

export function buildAgentSnapshots(
  activityLog: AgentActivityEntry[]
): AgentSnapshot[] {
  const definitions: Array<{
    name: AgentName;
    role: string;
    responsibility: string;
  }> = [
    {
      name: "Incident Assessment Agent",
      role: "Triage & Extraction",
      responsibility:
        "Interprets natural-language or structured incident reports via Gemini + Zod validation with deterministic fallback.",
    },
    {
      name: "Resource Monitoring Agent",
      role: "Fleet Telemetry",
      responsibility:
        "Tracks resource inventory, capabilities, locations, live availability, active assignments, and failures.",
    },
    {
      name: "Resource Allocation Agent",
      role: "Deterministic Planner",
      responsibility:
        "Scores incident priority, matches capabilities and distances, prevents duplicates, and reports shortages.",
    },
    {
      name: "Recovery Agent",
      role: "Dynamic Reallocator",
      responsibility:
        "Detects critical incidents and unit failures, preserves feasible assignments, preempts lower-priority units when needed, and reports unresolved gaps.",
    },
    {
      name: "Verification Engine",
      role: "Constraint Guard",
      responsibility:
        "Audits every plan for duplicate assignments, unavailable resources, capability mismatches, and coverage status.",
    },
    {
      name: "Orchestrator",
      role: "Workflow Coordinator",
      responsibility:
        "Executes the 11-step deterministic pipeline using real application tools and records full audit history.",
    },
  ];

  return definitions.map((def) => {
    const entries = activityLog.filter((e) => e.agentName === def.name);
    const latest = entries[0];
    const status = !latest
      ? "idle"
      : !latest.success
        ? "alert"
        : "completed";
    return {
      ...def,
      status,
      lastAction: latest
        ? `${latest.actionName}: ${latest.decision}`
        : "Awaiting invocation",
      lastTimestamp: latest?.timestamp ?? null,
      actionCount: entries.length,
    };
  });
}
