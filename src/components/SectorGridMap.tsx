"use client";

import React from "react";
import { CITY_SECTORS } from "@/lib/coordinates";
import type { AllocationRecord, Incident, Resource } from "@/types/rescuegrid";

interface SectorGridMapProps {
  incidents: Incident[];
  resources: Resource[];
  allocations: AllocationRecord[];
}

export function SectorGridMap({
  incidents,
  resources,
  allocations,
}: SectorGridMapProps) {
  const incidentMap = new Map(incidents.map((i) => [i.id, i]));
  const resourceMap = new Map(resources.map((r) => [r.id, r]));

  return (
    <div className="rounded-lg border border-[#1e3358] bg-[#0b162c] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Simulated City Operations Grid (25 × 25 km)
          </h3>
          <p className="text-xs text-slate-400">
            Live sector coordinates, active incidents, fleet units, and assignment links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" aria-hidden="true" />
            Incident
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" aria-hidden="true" />
            Available Unit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" aria-hidden="true" />
            Assigned Unit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" aria-hidden="true" />
            Unavailable
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-[#1a2c4e] bg-[#071022]">
        <svg
          viewBox="0 0 100 100"
          className="h-64 w-full select-none"
          role="img"
          aria-label="Simulated city coordinate grid showing emergency incidents and assigned response resources"
        >
          {/* Grid lines */}
          {[20, 40, 60, 80].map((pos) => (
            <g key={pos}>
              <line
                x1={pos}
                y1={0}
                x2={pos}
                y2={100}
                stroke="#152647"
                strokeWidth="0.35"
              />
              <line
                x1={0}
                y1={pos}
                x2={100}
                y2={pos}
                stroke="#152647"
                strokeWidth="0.35"
              />
            </g>
          ))}

          {/* Sector labels */}
          {Object.values(CITY_SECTORS).map((sector) => (
            <g key={sector.name}>
              <circle
                cx={sector.coordinates.x}
                cy={sector.coordinates.y}
                r={5}
                fill="none"
                stroke="#1e3a6d"
                strokeDasharray="1 1"
                strokeWidth="0.4"
              />
              <text
                x={sector.coordinates.x}
                y={sector.coordinates.y - 6.2}
                textAnchor="middle"
                fill="#64748b"
                fontSize="2.7"
                fontWeight="600"
              >
                {sector.name}
              </text>
            </g>
          ))}

          {/* Assignment vectors */}
          {allocations.map((alloc) => {
            const inc = incidentMap.get(alloc.incidentId);
            const res = resourceMap.get(alloc.resourceId);
            if (!inc || !res) return null;
            return (
              <line
                key={alloc.id}
                x1={res.coordinates.x}
                y1={res.coordinates.y}
                x2={inc.coordinates.x}
                y2={inc.coordinates.y}
                stroke="#22d3ee"
                strokeWidth="0.65"
                strokeDasharray="1.5 1"
                opacity="0.85"
              />
            );
          })}

          {/* Incident markers */}
          {incidents.map((inc) => {
            const fill =
              inc.severity === "Critical"
                ? "#fb7185"
                : inc.severity === "High"
                  ? "#fbbf24"
                  : "#38bdf8";
            return (
              <g key={inc.id}>
                <circle
                  cx={inc.coordinates.x}
                  cy={inc.coordinates.y}
                  r={2.5}
                  fill={fill}
                  stroke="#060d1f"
                  strokeWidth="0.5"
                />
                <text
                  x={inc.coordinates.x + 3.2}
                  y={inc.coordinates.y + 1}
                  fill="#f8fafc"
                  fontSize="2.9"
                  fontWeight="700"
                >
                  {inc.id}
                </text>
              </g>
            );
          })}

          {/* Resource markers */}
          {resources.map((res) => {
            const fill =
              res.status === "available"
                ? "#34d399"
                : res.status === "assigned"
                  ? "#22d3ee"
                  : "#64748b";
            return (
              <g key={res.id}>
                <rect
                  x={res.coordinates.x - 1.6}
                  y={res.coordinates.y - 1.6}
                  width={3.2}
                  height={3.2}
                  rx={0.5}
                  fill={fill}
                  stroke="#060d1f"
                  strokeWidth="0.45"
                />
                <text
                  x={res.coordinates.x}
                  y={res.coordinates.y + 4.4}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="2.4"
                >
                  {res.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
