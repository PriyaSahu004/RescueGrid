import { afterEach, describe, expect, it } from "vitest";
import { deterministicAssessReport } from "@/agents/incidentAssessmentAgent";
import { calculateIncidentPriority } from "@/agents/resourceAllocationAgent";
import { assessNaturalLanguageIncidentServer } from "@/services/geminiService";
import { RescueGridEngine } from "@/services/orchestrator";
import { verifyAllocationState } from "@/services/verificationService";
import type { IncidentInput } from "@/types/rescuegrid";

describe("RescueGrid Autonomous Systems Test Suite", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it("1. supports valid incident creation and registration", () => {
    const engine = new RescueGridEngine();
    const input: IncidentInput = {
      title: "Sector E Substation Blaze",
      description: "Electrical fire near civic transit hub with minor smoke exposure.",
      category: "Fire",
      severity: "High",
      location: "Sector E",
      requiredCapabilities: ["fire_suppression"],
    };

    const assessed = engine.assessIncident(input);
    expect(assessed.validated).toBe(true);

    const created = engine.registerIncident(assessed.incidentInput, "deterministic");
    expect(created.id).toBeTruthy();
    expect(created.category).toBe("Fire");
    expect(created.priorityScore).toBeGreaterThan(0);

    const active = engine.getActiveIncidents();
    expect(active.some((i) => i.id === created.id)).toBe(true);
  });

  it("2. rejects invalid incident inputs via Zod validation", () => {
    const engine = new RescueGridEngine();

    expect(() => engine.assessIncident("abc")).toThrow();
    expect(() =>
      engine.registerIncident({
        title: "X",
        description: "Too short",
        category: "Fire",
        severity: "Critical",
        location: "Sector A",
        requiredCapabilities: [],
      })
    ).toThrow();

    const failedEntries = engine
      .getAgentActivity()
      .filter((a) => a.success === false);
    expect(failedEntries.length).toBeGreaterThanOrEqual(2);
  });

  it("3. calculates deterministic incident priorities with Critical > High > Medium > Low", () => {
    const engine = new RescueGridEngine();
    const incidents = engine.getActiveIncidents();
    const crit = incidents.find((i) => i.severity === "Critical")!;
    const high = incidents.find((i) => i.severity === "High")!;
    const med = incidents.find((i) => i.severity === "Medium")!;

    const critScore = calculateIncidentPriority(crit);
    const highScore = calculateIncidentPriority(high);
    const medScore = calculateIncidentPriority(med);

    expect(critScore).toBeGreaterThan(highScore);
    expect(highScore).toBeGreaterThan(medScore);
  });

  it("4. enforces strict resource capability compatibility", () => {
    const engine = new RescueGridEngine();
    engine.allocateResources();
    const state = engine.getState();

    const resourceMap = new Map(state.resources.map((r) => [r.id, r]));
    for (const alloc of state.allocations) {
      const resource = resourceMap.get(alloc.resourceId)!;
      expect(resource.capabilities).toContain(alloc.capabilityCovered);
    }

    // RescueBoat BOT-01 only has water_rescue, so it must only cover Flood water_rescue
    const boatAlloc = state.allocations.find((a) => a.resourceId === "BOT-01");
    expect(boatAlloc?.capabilityCovered).toBe("water_rescue");
    expect(boatAlloc?.incidentId).toBe("INC-C");
  });

  it("5. successfully allocates initial incidents across seeded fleet", () => {
    const engine = new RescueGridEngine();
    engine.runAutonomousAllocationWorkflow();
    const state = engine.getState();

    expect(state.allocations.length).toBe(5);
    expect(state.unmetRequirements.length).toBe(0);
    expect(state.verification.valid).toBe(true);
    expect(
      state.verification.incidentCoverage.every((c) => c.status === "Covered")
    ).toBe(true);
  });

  it("6. prevents duplicate assignments of the same resource", () => {
    const engine = new RescueGridEngine();
    engine.allocateResources();
    const state = engine.getState();

    const assignedIds = state.allocations.map((a) => a.resourceId);
    const uniqueIds = new Set(assignedIds);
    expect(assignedIds.length).toBe(uniqueIds.size);

    // Explicitly verify detector catches synthetic duplicate if injected
    const brokenReport = verifyAllocationState(
      state.incidents,
      state.resources,
      [...state.allocations, state.allocations[0]!],
      state.unmetRequirements
    );
    expect(brokenReport.valid).toBe(false);
    expect(brokenReport.duplicateAssignments.length).toBeGreaterThan(0);
  });

  it("7. rejects unavailable resources from allocation", () => {
    const engine = new RescueGridEngine();
    engine.simulateResourceFailure("ENG-01", "Pump failure");
    engine.allocateResources();
    const state = engine.getState();

    const engAlloc = state.allocations.find((a) => a.resourceId === "ENG-01");
    expect(engAlloc).toBeUndefined();

    // INC-A fire_suppression must be reported as an unmet requirement
    expect(
      state.unmetRequirements.some(
        (u) => u.incidentId === "INC-A" && u.capability === "fire_suppression"
      )
    ).toBe(true);
  });

  it("8. supports partial coverage and records remaining shortages", () => {
    const engine = new RescueGridEngine();
    engine.simulateResourceFailure("ENG-01", "Engine offline");
    engine.allocateResources();
    const verification = engine.verifyAllocations();

    const incACov = verification.incidentCoverage.find(
      (c) => c.incidentId === "INC-A"
    );
    expect(incACov?.status).toBe("Partial");
    expect(incACov?.missingCapabilities).toContain("fire_suppression");
    expect(verification.shortages.length).toBeGreaterThan(0);
  });

  it("9. detects disrupted assignment when an assigned resource fails", () => {
    const engine = new RescueGridEngine();
    engine.runAutonomousAllocationWorkflow();

    const ambAlloc = engine
      .getState()
      .allocations.find((a) => a.resourceId === "AMB-01");
    expect(ambAlloc).toBeDefined();

    engine.simulateResourceFailureWorkflow("AMB-01");
    const postFailure = engine.getState();

    expect(
      postFailure.resources.find((r) => r.id === "AMB-01")?.status
    ).toBe("unavailable");
    expect(postFailure.verification.valid).toBe(false);
    expect(postFailure.verification.unavailableAssignments).toContain("AMB-01");
  });

  it("10. automatically reassigns resources and preempts lower-priority units for critical incidents", () => {
    const engine = new RescueGridEngine();
    engine.runAutonomousAllocationWorkflow();

    // Inject new Critical incident (INC-D) needing medical_support, technical_rescue, fire_suppression
    engine.introduceCriticalIncidentWorkflow();
    // Fail AMB-01 which was serving a critical/high incident
    engine.simulateResourceFailureWorkflow("AMB-01");

    // Run Recovery Agent
    engine.runRecoveryWorkflow();
    const recoveredState = engine.getState();

    expect(recoveredState.verification.valid).toBe(true);
    // AMB-01 must no longer appear in allocations
    expect(
      recoveredState.allocations.some((a) => a.resourceId === "AMB-01")
    ).toBe(false);
    // Remaining ambulance AMB-02 must be assigned to a Critical incident
    const amb2Alloc = recoveredState.allocations.find(
      (a) => a.resourceId === "AMB-02"
    );
    expect(amb2Alloc).toBeDefined();
    const amb2Incident = recoveredState.incidents.find(
      (i) => i.id === amb2Alloc?.incidentId
    );
    expect(amb2Incident?.severity).toBe("Critical");
    // Unresolved shortages remain visible
    expect(recoveredState.unmetRequirements.length).toBeGreaterThan(0);
  });

  it("11. enforces strict recovery verification and never reports valid on broken invariants", () => {
    const engine = new RescueGridEngine();
    engine.runAutonomousAllocationWorkflow();

    const state = engine.getState();
    const tamperedResources = state.resources.map((r) =>
      r.id === "ENG-01" ? { ...r, status: "unavailable" as const } : r
    );
    const report = verifyAllocationState(
      state.incidents,
      tamperedResources,
      state.allocations,
      state.unmetRequirements
    );

    expect(report.valid).toBe(false);
    expect(report.unavailableAssignments).toContain("ENG-01");
  });

  it("12. executes deterministic Gemini fallback cleanly when GEMINI_API_KEY is absent", async () => {
    delete process.env.GEMINI_API_KEY;

    const result = await assessNaturalLanguageIncidentServer(
      "Urgent multi-vehicle crash at Sector D Highway 9 with trapped victims and fuel fire."
    );

    expect(result.geminiConfigured).toBe(false);
    expect(result.usedGemini).toBe(false);
    expect(result.assessment.validated).toBe(true);
    expect(result.assessment.source).toBe("deterministic");
    expect(result.assessment.incidentInput.location).toBe("Sector D");
    expect(result.assessment.incidentInput.severity).toBe("Critical");
    expect(result.assessment.incidentInput.requiredCapabilities).toContain(
      "fire_suppression"
    );

    // Direct deterministic parser check for flood scenario
    const floodParsed = deterministicAssessReport(
      "Flash flood at Sector C riverfront trapping families, need boat rescue."
    );
    expect(floodParsed.incidentInput.category).toBe("Flood");
    expect(floodParsed.incidentInput.location).toBe("Sector C");
    expect(floodParsed.incidentInput.requiredCapabilities).toContain(
      "water_rescue"
    );
  });

  it("13. exposes all 11 callable application tools and validates /api/assess-incident HTTP requests", async () => {
    const tools = await import("@/services/tools");
    const engine = new RescueGridEngine();

    expect(tools.getActiveIncidents(engine).length).toBe(3);
    expect(tools.getAvailableResources(engine).length).toBe(6);
    expect(tools.calculatePriority(undefined, undefined, engine).length).toBe(3);

    const alloc = tools.allocateResources(engine);
    expect(alloc.allocations.length).toBe(5);

    const released = tools.releaseResource("RES-01", engine);
    expect(released.releasedResource?.id).toBe("RES-01");

    const reassigned = tools.reassignResources(engine);
    expect(reassigned.recovered).toBe(true);
    expect(tools.verifyAllocations(engine).valid).toBe(true);
    expect(tools.getAgentActivity(engine).length).toBeGreaterThanOrEqual(7);

    // Verify API route handler
    const { POST } = await import("@/app/api/assess-incident/route");
    const badReq = new Request("http://localhost/api/assess-incident", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportText: "hi" }),
    });
    const badRes = await POST(badReq);
    expect(badRes.status).toBe(400);

    delete process.env.GEMINI_API_KEY;
    const okReq = new Request("http://localhost/api/assess-incident", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reportText: "Critical refinery fire in Sector A with smoke casualties",
      }),
    });
    const okRes = await POST(okReq);
    expect(okRes.status).toBe(200);
    const payload = await okRes.json();
    expect(payload.assessment.validated).toBe(true);
    expect(payload.assessment.incidentInput.category).toBe("Fire");
  });
});
