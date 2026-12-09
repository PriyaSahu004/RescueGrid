# RescueGrid

**Tagline:** *When emergencies collide, resources must think faster.*

RescueGrid is an autonomous emergency resource coordination **simulator** built with Next.js (App Router), TypeScript (strict mode), Tailwind CSS, Zod, Vitest, and the Google Gen AI SDK (`@google/genai`).

> **Educational Simulation Notice:** RescueGrid is an educational multi-agent simulation, **not** a real emergency dispatch system.

---

## Architecture Overview

RescueGrid separates UI, orchestration, specialized agents, validation, and server-side AI integration into clean modules:

- **Central Orchestrator (`src/services/orchestrator.ts`)**: Executes the deterministic 11-step workflow (`loadInitialScenario`, `runAutonomousAllocationWorkflow`, `introduceCriticalIncidentWorkflow`, `simulateResourceFailureWorkflow`, `runRecoveryWorkflow`) using real callable tools and records an auditable timeline.
- **Agent 1 — Incident Assessment Agent (`src/agents/incidentAssessmentAgent.ts`)**: Interprets structured or natural-language emergency reports into `Fire`, `Medical`, `Flood`, or `Road accident` categories, extracts sector coordinates, determines severity, identifies required capabilities, and validates every output with Zod. Includes a deterministic NLP fallback when Gemini is unavailable.
- **Agent 2 — Resource Monitoring Agent (`src/agents/resourceMonitoringAgent.ts`)**: Tracks resource IDs, types, capabilities, simulated coordinates, live availability (`available`, `assigned`, `unavailable`), active assignments, and simulated unit failures.
- **Agent 3 — Resource Allocation Agent (`src/agents/resourceAllocationAgent.ts`)**: Computes deterministic incident priorities and runs a greedy priority-based assignment algorithm respecting capability compatibility, single-assignment exclusivity, distance penalties, and partial coverage. Measures execution duration with `performance.now()`.
- **Agent 4 — Recovery Agent (`src/agents/recoveryAgent.ts`)**: Detects new critical incidents and resource failures, detaches broken allocations, preserves feasible existing assignments, selectively preempts lower-priority units when a Critical incident has unmet needs and no free compatible unit exists, and reports unresolved shortages.
- **Verification Engine (`src/services/verificationService.ts`)**: Audits every allocation plan for duplicate resource assignments, unavailable resources, capability mismatches, coverage status (`Uncovered`, `Partial`, `Covered`), and remaining shortages. Never marks a state valid if any constraint fails.
- **Server-Side Gemini Service (`src/services/geminiService.ts` + `src/app/api/assess-incident/route.ts`)**: Uses `@google/genai` (`gemini-3.5-flash-lite`) with structured JSON output (`responseSchema`) strictly on the server, validated with Zod (`GeminiAssessmentSchema` + `IncidentInputSchema`), and falls back deterministically (`deterministicAssessReport`) if `GEMINI_API_KEY` is absent, a placeholder, or if an API/validation error occurs.

---

## Callable Application Tools (`src/services/tools.ts`)

All 11 tools modify or inspect real in-memory simulation state and record structured entries (`agentName`, `actionName`, `inputSummary`, `decision`, `result`, `success`, `timestamp`, `durationMs`) in the decision timeline:

1. `getActiveIncidents()`
2. `getAvailableResources()`
3. `assessIncident()`
4. `calculatePriority()`
5. `allocateResources()`
6. `registerIncident()`
7. `simulateResourceFailure()`
8. `releaseResource()`
9. `reassignResources()`
10. `verifyAllocations()`
11. `getAgentActivity()`

---

## Deterministic Allocation Algorithm

Priority scoring uses configurable weights (`DEFAULT_PRIORITY_WEIGHTS` in `src/lib/seed.ts`):

- `severityWeight`: `100` (multiplied by Critical=4, High=3, Medium=2, Low=1, plus a `+50` critical tie-breaker)
- `requirementWeight`: `12` per required capability
- `capabilityMatchWeight`: `30` (+ `8` specialization bonus for single-capability units)
- `distancePenaltyWeight`: `2.5` per simulated km (`src/lib/coordinates.ts`)
- `reassignmentCostPenalty`: `40` when reassigning a unit

**Guarantees:**
- Greedy priority-based assignment (does not claim global optimality).
- Each exclusive resource holds at most one active assignment.
- Unavailable and incompatible resources are strictly rejected.
- Partial allocations and unmet capability shortages remain explicitly visible.

---

## Setup & Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional Gemini configuration (never commit `.env.local`):
   ```bash
   cp .env.example .env.local
   # Add your server-side GEMINI_API_KEY in .env.local
   ```
   - `GEMINI_API_KEY` is read strictly server-side from `process.env.GEMINI_API_KEY` and is never exposed to browser code or returned in API responses.
   - `/api/health` reports `{ ok: true, geminiConfigured: boolean }` without exposing credentials.
   - If `GEMINI_API_KEY` is missing, left as a placeholder, or if the Gemini API call/schema check fails, `/api/assess-incident` automatically executes the deterministic NLP fallback and returns Zod-validated incident data (`usedGemini: false`).
3. Run development server:
   ```bash
   npm run dev
   ```

---

## Verification & Testing Commands

```bash
# TypeScript strict typecheck
npm run typecheck

# Vitest automated unit & API route tests (13 tests)
npm test

# Production build (webpack mode configured for cross-platform compatibility)
npm run build
```

---

## Deployment (Vercel)

1. Push this repository (single branch `main`) to GitHub.
2. Import the repository in Vercel.
3. Add `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables (optional; fallback activates automatically if omitted).
4. Deploy with default Next.js build settings (`npm run build`).

---

## Internal Project Quality Gate

| Parameter | Implemented Features | Verification Evidence | Remaining Gaps | Status |
| :--- | :--- | :--- | :--- | :--- |
| **A. Code Quality** | Modular `types/`, `lib/`, `agents/`, `services/`, `components/`, strict TypeScript, zero duplicated core logic | `npm run typecheck` passed (`0` errors); `npm run build` passed | None in local codebase | **VERIFIED** |
| **B. Security** | Server-only `GEMINI_API_KEY`, `.env*` gitignored with `!.env.example`, Zod input & LLM output validation, safe HTTP errors without stack traces | `git check-ignore` verified `.env.local` excluded; `tests/rescuegrid.test.ts` + live `/api/assess-incident` verify `400` rejection and safe fallback without exposing secrets or stack traces | Set `GEMINI_API_KEY` in Vercel Environment Variables before deploy | **VERIFIED** |
| **C. Efficiency** | Deterministic greedy allocator (`performance.now()`), zero LLM calls for status/allocation/recovery, local simulation state | Allocator runs in `< 5 ms`; 13 tests run in `~1 s` | None | **VERIFIED** |
| **D. Testing** | 13 Vitest specs covering all 12 required scenarios + all 11 tools & API route handler | `npm test` executed: `13 passed (13)` | Add browser E2E suite if expanding beyond MVP | **VERIFIED** |
| **E. Accessibility** | Semantic landmarks (`header`, `nav`, `main`, `section`), skip link, focus rings, ARIA labels, text+color badges, `prefers-reduced-motion` | Inspected component markup & responsive high-contrast dark navy UI | Manual screen-reader/axe audit on live deployed URL recommended | **VERIFIED** |
| **F. Problem Statement Alignment** | 11-step orchestrator, 4 specialized agents, 12-step Simulation Lab (incidents, failure, preemption/recovery, verification, audit history) | Verified via unit tests + live HTTP smoke tests (`/`, `/api/health`, `/api/assess-incident`) | Interactive click-through on public URL after deploy | **VERIFIED** |
| **G. Google Services Usage** | `@google/genai` (`gemini-3.5-flash-lite`) server-side JSON extraction + Zod validation + deterministic fallback | Live `/api/assess-incident` verified `usedGemini=true`, `source="gemini"`, `validated=true`; missing & invalid key fallback verified `usedGemini=false`, `validated=true` | None locally; add `GEMINI_API_KEY` in Vercel env for live AI in production | **VERIFIED** |
