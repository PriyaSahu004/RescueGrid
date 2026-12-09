"use client";

import React, { useState } from "react";
import { CAPABILITY_LABELS } from "@/lib/seed";
import type {
  Capability,
  IncidentCategory,
  IncidentInput,
  IncidentSeverity,
} from "@/types/rescuegrid";

interface CreateIncidentFormProps {
  geminiConfigured: boolean;
  onRegisterStructured: (
    input: IncidentInput,
    source: "gemini" | "deterministic",
    reasoning?: string
  ) => void;
}

const ALL_CAPABILITIES: Capability[] = [
  "fire_suppression",
  "medical_support",
  "water_rescue",
  "technical_rescue",
];

const SECTORS = ["Sector A", "Sector B", "Sector C", "Sector D", "Sector E", "Sector F"];

export function CreateIncidentForm({
  geminiConfigured,
  onRegisterStructured,
}: CreateIncidentFormProps) {
  const [mode, setMode] = useState<"nl" | "structured">("nl");
  const [reportText, setReportText] = useState(
    "Major fuel tanker collision at Sector D Highway 9 interchange with two trapped motorists and spreading smoke."
  );
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Structured state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<IncidentCategory>("Road accident");
  const [severity, setSeverity] = useState<IncidentSeverity>("High");
  const [location, setLocation] = useState("Sector D");
  const [capabilities, setCapabilities] = useState<Capability[]>([
    "medical_support",
    "technical_rescue",
  ]);

  async function handleNaturalLanguageSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (reportText.trim().length < 5) {
      setErrorMessage("Please enter an incident description of at least 5 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/assess-incident", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportText: reportText.trim() }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error ?? "Failed to assess incident report.");
        return;
      }

      const source = data.usedGemini ? "gemini" : "deterministic";
      onRegisterStructured(
        data.assessment.incidentInput,
        source,
        data.assessment.reasoning
      );
      setStatusMessage(
        data.usedGemini
          ? "Assessed via Google Gemini (Zod-validated) and registered."
          : `Assessed via deterministic fallback (${data.fallbackReason ?? "offline mode"}) and registered.`
      );
      setReportText("");
    } catch {
      setErrorMessage("Network error while contacting assessment endpoint.");
    } finally {
      setLoading(false);
    }
  }

  function toggleCapability(cap: Capability) {
    setCapabilities((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
    );
  }

  function handleStructuredSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (title.trim().length < 3 || description.trim().length < 3) {
      setErrorMessage("Title and description must each be at least 3 characters.");
      return;
    }
    if (capabilities.length === 0) {
      setErrorMessage("Select at least one required capability.");
      return;
    }

    onRegisterStructured(
      {
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        location,
        requiredCapabilities: capabilities,
      },
      "deterministic",
      "Operator-submitted structured incident validated with Zod."
    );
    setStatusMessage("Structured incident validated and registered.");
    setTitle("");
    setDescription("");
  }

  return (
    <section
      aria-labelledby="create-incident-heading"
      className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id="create-incident-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-100"
          >
            Create / Assess New Incident
          </h3>
          <p className="text-xs text-slate-400">
            {geminiConfigured
              ? "Gemini API configured server-side with Zod validation + deterministic fallback."
              : "Gemini API key absent — deterministic NLP fallback active."}
          </p>
        </div>

        <div className="inline-flex rounded-md border border-[#1e3358] bg-[#071022] p-0.5">
          <button
            type="button"
            onClick={() => setMode("nl")}
            aria-pressed={mode === "nl"}
            className={`rounded px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              mode === "nl"
                ? "bg-cyan-500/20 text-cyan-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            AI Natural-Language Report
          </button>
          <button
            type="button"
            onClick={() => setMode("structured")}
            aria-pressed={mode === "structured"}
            className={`rounded px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              mode === "structured"
                ? "bg-cyan-500/20 text-cyan-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Structured Form
          </button>
        </div>
      </div>

      {mode === "nl" ? (
        <form onSubmit={handleNaturalLanguageSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="nl-report-input"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Emergency Dispatch Narrative
            </label>
            <textarea
              id="nl-report-input"
              rows={3}
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              placeholder="Describe the emergency location, severity, and situation..."
              className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Output is validated by Zod before entering the orchestrator.
            </span>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {loading ? "Assessing..." : "Assess & Register Incident"}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleStructuredSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="struct-title"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Incident Title
              </label>
              <input
                id="struct-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sector E Transformer Fire"
                className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              />
            </div>
            <div>
              <label
                htmlFor="struct-location"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Sector Location
              </label>
              <select
                id="struct-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              >
                {SECTORS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="struct-category"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Category
              </label>
              <select
                id="struct-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              >
                <option value="Fire">Fire</option>
                <option value="Medical">Medical</option>
                <option value="Flood">Flood</option>
                <option value="Road accident">Road accident</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="struct-severity"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Severity
              </label>
              <select
                id="struct-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="struct-desc"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Description
            </label>
            <input
              id="struct-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Concise operational details..."
              className="w-full rounded-md border border-[#284270] bg-[#071022] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
            />
          </div>

          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-slate-300">
              Required Capabilities
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALL_CAPABILITIES.map((cap) => {
                const checked = capabilities.includes(cap);
                return (
                  <label
                    key={cap}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition ${
                      checked
                        ? "border-cyan-500/60 bg-cyan-950/70 text-cyan-200"
                        : "border-[#284270] bg-[#071022] text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCapability(cap)}
                      className="accent-cyan-400"
                    />
                    {CAPABILITY_LABELS[cap]}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-950 transition hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Register Incident
            </button>
          </div>
        </form>
      )}

      {errorMessage ? (
        <p role="alert" className="mt-3 rounded border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
          {errorMessage}
        </p>
      ) : null}
      {statusMessage ? (
        <p role="status" className="mt-3 rounded border border-emerald-500/50 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-200">
          {statusMessage}
        </p>
      ) : null}
    </section>
  );
}
