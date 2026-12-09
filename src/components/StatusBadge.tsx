"use client";

import React from "react";

type Tone =
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "success"
  | "warning"
  | "info"
  | "neutral";

const TONE_STYLES: Record<Tone, string> = {
  critical: "border-rose-500/60 bg-rose-950/70 text-rose-200",
  high: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  medium: "border-sky-500/60 bg-sky-950/70 text-sky-200",
  low: "border-slate-500/60 bg-slate-800/80 text-slate-200",
  success: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  warning: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  info: "border-cyan-500/60 bg-cyan-950/70 text-cyan-200",
  neutral: "border-slate-600/60 bg-slate-900/90 text-slate-300",
};

interface StatusBadgeProps {
  label: string;
  tone: Tone;
  prefix?: string;
}

export function StatusBadge({ label, tone, prefix }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold tracking-wide uppercase ${TONE_STYLES[tone]}`}
    >
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      <span>{label}</span>
    </span>
  );
}

export function severityTone(severity: string): Tone {
  switch (severity) {
    case "Critical":
      return "critical";
    case "High":
      return "high";
    case "Medium":
      return "medium";
    default:
      return "low";
  }
}

export function coverageTone(status: string): Tone {
  switch (status) {
    case "Covered":
      return "success";
    case "Partial":
      return "warning";
    default:
      return "critical";
  }
}

export function resourceTone(status: string): Tone {
  switch (status) {
    case "available":
      return "success";
    case "assigned":
      return "info";
    default:
      return "critical";
  }
}
