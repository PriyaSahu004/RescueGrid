"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CreateIncidentForm } from "@/components/CreateIncidentForm";
import { SectorGridMap } from "@/components/SectorGridMap";
import {
  coverageTone,
  resourceTone,
  severityTone,
  StatusBadge,
} from "@/components/StatusBadge";
import { CAPABILITY_LABELS } from "@/lib/seed";
import {
  buildAgentSnapshots,
  createInitialSimulationState,
  RescueGridEngine,
} from "@/services/orchestrator";
import type {
  AgentName,
  AllocationRecord,
  IncidentInput,
  SimulationState,
} from "@/types/rescuegrid";

type NavTab =
  | "overview"
  | "incidents"
  | "fleet"
  | "agents"
  | "lab"
  | "history";

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "incidents", label: "Live Incidents" },
  { id: "fleet", label: "Resource Fleet" },
  { id: "agents", label: "Autonomous Agents" },
  { id: "lab", label: "Simulation Lab" },
  { id: "history", label: "Decision History" },
];

const STORAGE_KEY = "rescuegrid_sim_state_v1";

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function RescueGridDashboard() {
  const engineRef = useRef<RescueGridEngine | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [simState, setSimState] = useState<SimulationState>(() =>
    createInitialSimulationState()
  );
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);
  const [selectedFailureResourceId, setSelectedFailureResourceId] =
    useState<string>("");
  const [historyAgentFilter, setHistoryAgentFilter] = useState<string>("ALL");
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  function getEngine(): RescueGridEngine {
    if (!engineRef.current) {
      engineRef.current = new RescueGridEngine(simState);
    }
    return engineRef.current;
  }

  // Hydrate from localStorage & check server Gemini status
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as SimulationState;
        if (parsed && Array.isArray(parsed.incidents) && Array.isArray(parsed.resources)) {
          const engine = new RescueGridEngine(parsed);
          engineRef.current = engine;
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setSimState(engine.getState());
        }
      }
    } catch {
      // Ignore malformed localStorage and keep initial state
    }

    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        setGeminiConfigured(Boolean(data?.geminiConfigured));
      })
      .catch(() => {
        setGeminiConfigured(false);
      });
  }, []);

  function syncState(notice?: string) {
    const next = getEngine().getState();
    setSimState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
    if (notice) {
      setBannerMessage(notice);
    }
  }

  function handleLoadInitial() {
    getEngine().loadInitialScenario();
    syncState("Loaded initial 3-incident, 6-resource demonstration scenario.");
  }

  function handleRunAllocation() {
    const engine = getEngine();
    engine.runAutonomousAllocationWorkflow();
    const latest = engine.getState();
    syncState(
      `Autonomous allocation executed (${latest.allocations.length} active assignments, ${latest.unmetRequirements.length} unmet requirement(s), ${latest.metrics.lastAlgorithmDurationMs} ms).`
    );
  }

  function handleIntroduceCriticalIncident() {
    getEngine().introduceCriticalIncidentWorkflow();
    syncState(
      "Introduced Critical Highway 9 Pileup (Sector D). Recovery trigger detected."
    );
  }

  function handleSimulateFailure(targetId?: string) {
    const idToFail = targetId || selectedFailureResourceId || undefined;
    getEngine().simulateResourceFailureWorkflow(idToFail);
    syncState(
      `Simulated resource failure${idToFail ? ` on ${idToFail}` : ""}. Verification flagged affected assignment(s).`
    );
  }

  function handleRunRecovery() {
    const engine = getEngine();
    engine.runRecoveryWorkflow();
    const latest = engine.getState();
    syncState(
      latest.verification.valid
        ? `Recovery Agent verified revised plan (${latest.allocations.length} active assignments, ${latest.unmetRequirements.length} unresolved shortage(s)).`
        : `Recovery halted: ${latest.verification.violations.join("; ")}`
    );
  }

  function handleReleaseResource(resourceId: string) {
    const engine = getEngine();
    engine.releaseResource(resourceId);
    engine.verifyAllocations();
    syncState(`Released ${resourceId} back to available pool.`);
  }

  function handleResetSimulation() {
    getEngine().resetSimulation();
    syncState("Simulation reset to clean initial state.");
  }

  function handleRegisterIncident(
    input: IncidentInput,
    source: "gemini" | "deterministic",
    reasoning?: string
  ) {
    const engine = getEngine();
    engine.assessIncident(input);
    const created = engine.registerIncident(input, source, reasoning);
    engine.verifyAllocations();
    syncState(
      `Registered ${created.id} (${created.severity} ${created.category} at ${created.location}). Run Allocation or Recovery to dispatch.`
    );
  }

  const coverageByIncident = useMemo(() => {
    const map = new Map(
      simState.verification.incidentCoverage.map((c) => [c.incidentId, c])
    );
    return map;
  }, [simState.verification.incidentCoverage]);

  const allocationsByIncident = useMemo(() => {
    const map = new Map<string, AllocationRecord[]>();
    for (const alloc of simState.allocations) {
      const list = map.get(alloc.incidentId) ?? [];
      list.push(alloc);
      map.set(alloc.incidentId, list);
    }
    return map;
  }, [simState.allocations]);

  const agentSnapshots = useMemo(
    () => buildAgentSnapshots(simState.activityLog),
    [simState.activityLog]
  );

  const metrics = useMemo(() => {
    const activeIncidents = simState.incidents.filter((i) => i.status === "active");
    const criticalIncidents = activeIncidents.filter(
      (i) => i.severity === "Critical"
    );
    const availableResources = simState.resources.filter(
      (r) => r.status === "available"
    );
    const assignedResources = simState.resources.filter(
      (r) => r.status === "assigned"
    );
    const unavailableResources = simState.resources.filter(
      (r) => r.status === "unavailable"
    );
    return {
      activeCount: activeIncidents.length,
      criticalCount: criticalIncidents.length,
      availableCount: availableResources.length,
      assignedCount: assignedResources.length,
      unavailableCount: unavailableResources.length,
      uncoveredCount: simState.unmetRequirements.length,
    };
  }, [simState]);

  const filteredHistory = useMemo(() => {
    if (historyAgentFilter === "ALL") return simState.activityLog;
    return simState.activityLog.filter((e) => e.agentName === historyAgentFilter);
  }, [simState.activityLog, historyAgentFilter]);

  return (
    <div className="min-h-screen bg-[#060d1f] text-slate-100">
      {/* Top Command Header */}
      <header className="border-b border-[#1e3358] bg-[#081228]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-cyan-500/50 bg-cyan-950/80 text-sm font-bold text-cyan-300">
                RG
              </span>
              <h1 className="text-xl font-bold tracking-tight text-white">
                RescueGrid
              </h1>
              <StatusBadge label="Educational Simulator" tone="info" />
              <StatusBadge
                label={
                  geminiConfigured
                    ? "Gemini API Ready"
                    : "Deterministic Fallback"
                }
                tone={geminiConfigured ? "success" : "neutral"}
              />
              <StatusBadge
                label={
                  simState.verification.valid
                    ? "Constraints Verified"
                    : "Constraint Violation"
                }
                tone={simState.verification.valid ? "success" : "critical"}
              />
            </div>
            <p className="mt-1 text-xs text-slate-300">
              When emergencies collide, resources must think faster. — Autonomous Multi-Agent Coordination Command
            </p>
          </div>

          {/* Quick Demo Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunAllocation}
              className="rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-950 transition hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Run Allocation
            </button>
            <button
              type="button"
              onClick={handleRunRecovery}
              className="rounded-md border border-amber-500/60 bg-amber-950/60 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-amber-200 transition hover:bg-amber-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              Run Recovery
            </button>
            <button
              type="button"
              onClick={handleResetSimulation}
              className="rounded-md border border-[#2a4574] bg-[#0d1c38] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:bg-[#14274b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Primary dashboard sections"
          className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isActive
                    ? "border-cyan-400 text-cyan-200"
                    : "border-transparent text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {bannerMessage ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-lg border border-cyan-500/40 bg-[#0b1b36] px-4 py-2.5 text-xs text-cyan-100"
          >
            <span>{bannerMessage}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              aria-label="Dismiss status notice"
              className="rounded px-2 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* KPI Grid */}
            <section aria-label="Operational summary metrics">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Active Incidents
                  </p>
                  <p className="mt-1 text-2xl font-bold text-white">
                    {metrics.activeCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Critical Incidents
                  </p>
                  <p className="mt-1 text-2xl font-bold text-rose-300">
                    {metrics.criticalCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Available Units
                  </p>
                  <p className="mt-1 text-2xl font-bold text-emerald-300">
                    {metrics.availableCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Assigned Units
                  </p>
                  <p className="mt-1 text-2xl font-bold text-cyan-300">
                    {metrics.assignedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Uncovered Needs
                  </p>
                  <p className="mt-1 text-2xl font-bold text-amber-300">
                    {metrics.uncoveredCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Allocator Runtime
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-100">
                    {simState.metrics.lastAlgorithmDurationMs} ms
                  </p>
                </div>
              </div>
            </section>

            {/* Grid Map + Shortages / Latest Events */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <SectorGridMap
                  incidents={simState.incidents}
                  resources={simState.resources}
                  allocations={simState.allocations}
                />
              </div>

              <div className="space-y-4 lg:col-span-5">
                <section
                  aria-labelledby="shortages-heading"
                  className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <h2
                      id="shortages-heading"
                      className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                    >
                      Uncovered Requirements & Violations
                    </h2>
                    <StatusBadge
                      label={simState.verification.valid ? "Valid" : "Invalid"}
                      tone={simState.verification.valid ? "success" : "critical"}
                    />
                  </div>

                  {simState.verification.violations.length > 0 && (
                    <ul className="mb-3 space-y-1.5">
                      {simState.verification.violations.map((v, idx) => (
                        <li
                          key={idx}
                          className="rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
                        >
                          VIOLATION: {v}
                        </li>
                      ))}
                    </ul>
                  )}

                  {simState.unmetRequirements.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      {simState.allocations.length === 0
                        ? "No allocations executed yet. Run Autonomous Allocation to dispatch resources."
                        : "All active incident requirements are currently covered."}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {simState.unmetRequirements.map((gap, idx) => (
                        <li
                          key={`${gap.incidentId}-${gap.capability}-${idx}`}
                          className="rounded border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-amber-200">
                              {gap.incidentId} — {CAPABILITY_LABELS[gap.capability]}
                            </span>
                            <StatusBadge
                              label={gap.severity}
                              tone={severityTone(gap.severity)}
                            />
                          </div>
                          <p className="mt-1 text-slate-300">{gap.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section
                  aria-labelledby="latest-events-heading"
                  className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
                >
                  <h2
                    id="latest-events-heading"
                    className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-100"
                  >
                    Latest System Events
                  </h2>
                  {simState.activityLog.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No tool executions logged yet. Use Simulation Lab or Run Allocation.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {simState.activityLog.slice(0, 5).map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded border border-[#1a2c4e] bg-[#071022] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-cyan-300">
                              {entry.agentName} · {entry.actionName}()
                            </span>
                            <span className="text-slate-400">
                              {formatTime(entry.timestamp)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-200">{entry.decision}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* LIVE INCIDENTS TAB */}
        {activeTab === "incidents" && (
          <div className="space-y-6">
            <CreateIncidentForm
              geminiConfigured={geminiConfigured}
              onRegisterStructured={handleRegisterIncident}
            />

            <section aria-labelledby="incidents-list-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2
                  id="incidents-list-heading"
                  className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                >
                  Active Incidents ({simState.incidents.length})
                </h2>
                <span className="text-xs text-slate-400">
                  Sorted by deterministic priority score
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {simState.incidents.map((inc) => {
                  const coverage = coverageByIncident.get(inc.id);
                  const assigned = allocationsByIncident.get(inc.id) ?? [];
                  return (
                    <article
                      key={inc.id}
                      className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-cyan-300">
                              {inc.id}
                            </span>
                            <StatusBadge
                              label={inc.severity}
                              tone={severityTone(inc.severity)}
                            />
                            <StatusBadge label={inc.category} tone="neutral" />
                          </div>
                          <h3 className="mt-1.5 text-base font-semibold text-white">
                            {inc.title}
                          </h3>
                        </div>
                        <StatusBadge
                          label={coverage?.status ?? "Uncovered"}
                          tone={coverageTone(coverage?.status ?? "Uncovered")}
                        />
                      </div>

                      <p className="mt-2 text-xs text-slate-300">{inc.description}</p>

                      <dl className="mt-3 grid grid-cols-2 gap-2 rounded border border-[#1a2c4e] bg-[#071022] p-2.5 text-xs">
                        <div>
                          <dt className="text-slate-400">Location</dt>
                          <dd className="font-medium text-slate-100">
                            {inc.location} ({inc.coordinates.x}, {inc.coordinates.y})
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Priority Score</dt>
                          <dd className="font-mono font-semibold text-cyan-300">
                            {inc.priorityScore}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Required Capabilities</dt>
                          <dd className="mt-0.5 flex flex-wrap gap-1">
                            {inc.requiredCapabilities.map((cap) => (
                              <span
                                key={cap}
                                className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200"
                              >
                                {CAPABILITY_LABELS[cap]}
                              </span>
                            ))}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Assessment Source</dt>
                          <dd className="font-medium capitalize text-slate-200">
                            {inc.assessmentSource}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Current Assignments ({assigned.length}/{inc.requiredCapabilities.length})
                        </h4>
                        {assigned.length === 0 ? (
                          <p className="mt-1 text-xs text-slate-400">
                            No units currently assigned.
                          </p>
                        ) : (
                          <ul className="mt-1.5 space-y-1">
                            {assigned.map((alloc) => (
                              <li
                                key={alloc.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-cyan-500/30 bg-cyan-950/30 px-2.5 py-1.5 text-xs"
                              >
                                <span className="font-medium text-cyan-200">
                                  {alloc.resourceId} →{" "}
                                  {CAPABILITY_LABELS[alloc.capabilityCovered]}
                                </span>
                                <span className="text-slate-300">
                                  {alloc.distanceKm} km · score {alloc.score}
                                  {alloc.reassignedFromIncidentId
                                    ? ` (reassigned from ${alloc.reassignedFromIncidentId})`
                                    : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* RESOURCE FLEET TAB */}
        {activeTab === "fleet" && (
          <section
            aria-labelledby="fleet-heading"
            className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="fleet-heading"
                  className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                >
                  Emergency Response Fleet ({simState.resources.length} Units)
                </h2>
                <p className="text-xs text-slate-400">
                  Real-time capabilities, sector positions, availability, and operational controls.
                </p>
              </div>
              <div className="flex gap-2 text-xs">
                <StatusBadge label={`${metrics.availableCount} Available`} tone="success" />
                <StatusBadge label={`${metrics.assignedCount} Assigned`} tone="info" />
                <StatusBadge label={`${metrics.unavailableCount} Unavailable`} tone="critical" />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1e3358] text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold uppercase">ID</th>
                    <th className="py-2.5 pr-4 font-semibold uppercase">Resource</th>
                    <th className="py-2.5 pr-4 font-semibold uppercase">Location</th>
                    <th className="py-2.5 pr-4 font-semibold uppercase">Capabilities</th>
                    <th className="py-2.5 pr-4 font-semibold uppercase">Availability</th>
                    <th className="py-2.5 pr-4 font-semibold uppercase">Assignment</th>
                    <th className="py-2.5 text-right font-semibold uppercase">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152647]">
                  {simState.resources.map((res) => (
                    <tr key={res.id} className="hover:bg-[#0f1e3a]/60">
                      <td className="py-3 pr-4 font-mono font-bold text-cyan-300">
                        {res.id}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-white">{res.name}</div>
                        <div className="text-slate-400">{res.type}</div>
                      </td>
                      <td className="py-3 pr-4 text-slate-200">
                        {res.location} ({res.coordinates.x}, {res.coordinates.y})
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {res.capabilities.map((cap) => (
                            <span
                              key={cap}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200"
                            >
                              {CAPABILITY_LABELS[cap]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge
                          label={res.status}
                          tone={resourceTone(res.status)}
                        />
                        {res.failureReason ? (
                          <div className="mt-1 text-[11px] text-rose-300">
                            {res.failureReason}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-200">
                        {res.assignedIncidentId ?? "Unassigned"}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex gap-2">
                          {res.status === "assigned" && (
                            <button
                              type="button"
                              onClick={() => handleReleaseResource(res.id)}
                              className="rounded border border-[#2a4574] bg-[#071022] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#132549] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                            >
                              Release
                            </button>
                          )}
                          {res.status !== "unavailable" && (
                            <button
                              type="button"
                              onClick={() => handleSimulateFailure(res.id)}
                              className="rounded border border-rose-500/50 bg-rose-950/60 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                            >
                              Simulate Failure
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* AUTONOMOUS AGENTS TAB */}
        {activeTab === "agents" && (
          <section aria-labelledby="agents-heading" className="space-y-4">
            <div>
              <h2
                id="agents-heading"
                className="text-sm font-semibold uppercase tracking-wider text-slate-100"
              >
                Specialized Multi-Agent Architecture
              </h2>
              <p className="text-xs text-slate-400">
                Modular agents coordinated deterministically by the central orchestrator via verified application tools.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {agentSnapshots.map((agent) => {
                const agentHistory = simState.activityLog
                  .filter((e) => e.agentName === agent.name)
                  .slice(0, 4);
                return (
                  <article
                    key={agent.name}
                    className="flex flex-col justify-between rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                            {agent.role}
                          </span>
                          <h3 className="text-sm font-bold text-white">
                            {agent.name}
                          </h3>
                        </div>
                        <StatusBadge
                          label={agent.status}
                          tone={
                            agent.status === "completed"
                              ? "success"
                              : agent.status === "alert"
                                ? "critical"
                                : "neutral"
                          }
                        />
                      </div>

                      <p className="mt-2 text-xs text-slate-300">
                        {agent.responsibility}
                      </p>

                      <div className="mt-3 rounded border border-[#1a2c4e] bg-[#071022] p-2.5 text-xs">
                        <div className="flex items-center justify-between text-slate-400">
                          <span>Last Action</span>
                          <span>{formatTime(agent.lastTimestamp)}</span>
                        </div>
                        <p className="mt-1 font-medium text-slate-100">
                          {agent.lastAction}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-[#1a2c4e] pt-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase text-slate-400">
                        <span>Recent Executions</span>
                        <span>Total: {agent.actionCount}</span>
                      </div>
                      {agentHistory.length === 0 ? (
                        <p className="text-xs text-slate-500">No invocations yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {agentHistory.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-[11px] text-slate-300"
                            >
                              <span className="truncate font-mono text-cyan-200">
                                {item.actionName}()
                              </span>
                              <span className="shrink-0 text-slate-400">
                                {item.success ? "OK" : "FAIL"} · {formatTime(item.timestamp)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SIMULATION LAB TAB */}
        {activeTab === "lab" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <section
              aria-labelledby="sim-controls-heading"
              className="space-y-4 rounded-lg border border-[#1e3358] bg-[#0b162c] p-5 lg:col-span-6"
            >
              <div>
                <h2
                  id="sim-controls-heading"
                  className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                >
                  Autonomous Demonstration Controls
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Execute the repeatable 12-step emergency coordination & recovery workflow step-by-step.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleLoadInitial}
                  className="rounded-md border border-[#2a4574] bg-[#071022] px-4 py-3 text-left transition hover:border-cyan-400/60 hover:bg-[#0f1f3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <div className="text-xs font-bold uppercase text-cyan-300">
                    1. Load Initial Scenario
                  </div>
                  <div className="mt-0.5 text-xs text-slate-300">
                    Seed Incidents A, B, C & 6 emergency units.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleRunAllocation}
                  className="rounded-md border border-cyan-500/50 bg-cyan-950/50 px-4 py-3 text-left transition hover:bg-cyan-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <div className="text-xs font-bold uppercase text-cyan-200">
                    2. Run Autonomous Allocation
                  </div>
                  <div className="mt-0.5 text-xs text-slate-200">
                    Assess, prioritize, assign, and verify initial plan.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleIntroduceCriticalIncident}
                  className="rounded-md border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-left transition hover:bg-rose-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <div className="text-xs font-bold uppercase text-rose-200">
                    3. Introduce Critical Incident
                  </div>
                  <div className="mt-0.5 text-xs text-slate-200">
                    Inject Sector D Highway Pileup (Critical).
                  </div>
                </button>

                <div className="rounded-md border border-amber-500/40 bg-amber-950/30 p-3">
                  <label
                    htmlFor="fail-resource-select"
                    className="block text-xs font-bold uppercase text-amber-200"
                  >
                    4. Simulate Resource Failure
                  </label>
                  <div className="mt-2 flex gap-2">
                    <select
                      id="fail-resource-select"
                      value={selectedFailureResourceId}
                      onChange={(e) => setSelectedFailureResourceId(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-[#284270] bg-[#071022] px-2 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    >
                      <option value="">Auto (assigned ambulance/unit)</option>
                      {simState.resources
                        .filter((r) => r.status !== "unavailable")
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} ({r.status})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleSimulateFailure()}
                      className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold uppercase text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      Fail
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunRecovery}
                  className="rounded-md border border-emerald-500/50 bg-emerald-950/40 px-4 py-3 text-left transition hover:bg-emerald-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <div className="text-xs font-bold uppercase text-emerald-200">
                    5. Run Recovery
                  </div>
                  <div className="mt-0.5 text-xs text-slate-200">
                    Reassign feasible units, preempt lower priority if needed, verify state.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleResetSimulation}
                  className="rounded-md border border-[#2a4574] bg-[#071022] px-4 py-3 text-left transition hover:bg-[#14274b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <div className="text-xs font-bold uppercase text-slate-200">
                    6. Reset Simulation
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    Restore initial state and clear history.
                  </div>
                </button>
              </div>
            </section>

            {/* Verification & Coverage Audit Panel */}
            <section
              aria-labelledby="verification-heading"
              className="space-y-4 rounded-lg border border-[#1e3358] bg-[#0b162c] p-5 lg:col-span-6"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="verification-heading"
                  className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                >
                  Verification & State Integrity
                </h2>
                <StatusBadge
                  label={simState.verification.valid ? "Passed" : "Violations Found"}
                  tone={simState.verification.valid ? "success" : "critical"}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded border border-[#1a2c4e] bg-[#071022] p-2.5">
                  <div className="text-slate-400">Duplicates</div>
                  <div className="mt-0.5 text-lg font-bold text-white">
                    {simState.verification.duplicateAssignments.length}
                  </div>
                </div>
                <div className="rounded border border-[#1a2c4e] bg-[#071022] p-2.5">
                  <div className="text-slate-400">Unavailable Used</div>
                  <div className="mt-0.5 text-lg font-bold text-white">
                    {simState.verification.unavailableAssignments.length}
                  </div>
                </div>
                <div className="rounded border border-[#1a2c4e] bg-[#071022] p-2.5">
                  <div className="text-slate-400">Incompatible</div>
                  <div className="mt-0.5 text-lg font-bold text-white">
                    {simState.verification.incompatibleAssignments.length}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Incident Coverage Breakdown
                </h3>
                <ul className="space-y-1.5">
                  {simState.verification.incidentCoverage.map((cov) => (
                    <li
                      key={cov.incidentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#1a2c4e] bg-[#071022] px-3 py-2 text-xs"
                    >
                      <span className="font-mono font-semibold text-cyan-300">
                        {cov.incidentId} ({cov.assignedCount}/{cov.requiredCount})
                      </span>
                      <div className="flex items-center gap-2">
                        {cov.missingCapabilities.length > 0 && (
                          <span className="text-amber-300">
                            Missing:{" "}
                            {cov.missingCapabilities
                              .map((c) => CAPABILITY_LABELS[c])
                              .join(", ")}
                          </span>
                        )}
                        <StatusBadge
                          label={cov.status}
                          tone={coverageTone(cov.status)}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        )}

        {/* DECISION HISTORY TAB */}
        {activeTab === "history" && (
          <section
            aria-labelledby="history-heading"
            className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="history-heading"
                  className="text-sm font-semibold uppercase tracking-wider text-slate-100"
                >
                  Decision & Tool Execution History ({filteredHistory.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Chronological audit trail of every actual application tool invocation.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="agent-filter" className="text-xs text-slate-300">
                  Filter Agent:
                </label>
                <select
                  id="agent-filter"
                  value={historyAgentFilter}
                  onChange={(e) => setHistoryAgentFilter(e.target.value)}
                  className="rounded border border-[#284270] bg-[#071022] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="ALL">All Agents</option>
                  {(
                    [
                      "Orchestrator",
                      "Incident Assessment Agent",
                      "Resource Monitoring Agent",
                      "Resource Allocation Agent",
                      "Recovery Agent",
                      "Verification Engine",
                    ] as AgentName[]
                  ).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No decision records yet. Execute an allocation or simulation step to record tool activity.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredHistory.map((entry) => (
                  <article
                    key={entry.id}
                    className="rounded-md border border-[#1a2c4e] bg-[#071022] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={entry.success ? "Success" : "Failed"}
                          tone={entry.success ? "success" : "critical"}
                        />
                        <span className="font-semibold text-cyan-300">
                          {entry.agentName}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                          {entry.actionName}()
                        </span>
                        {entry.durationMs !== undefined && (
                          <span className="text-slate-400">
                            {entry.durationMs} ms
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-slate-400">
                        {formatTime(entry.timestamp)}
                      </span>
                    </div>

                    <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
                      <div>
                        <span className="font-semibold text-slate-400">Input: </span>
                        <span className="text-slate-200">{entry.inputSummary}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-400">Decision: </span>
                        <span className="text-slate-100">{entry.decision}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-400">Result: </span>
                        <span className="text-slate-200">{entry.result}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
