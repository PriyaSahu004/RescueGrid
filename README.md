# RescueGrid 🚨
### When emergencies collide, resources must think faster.

**RescueGrid is an AI-assisted emergency resource coordination simulator that assesses incidents, prioritizes emergencies, allocates compatible resources, and adapts when unexpected failures occur.**

It demonstrates how a multi-agent system can coordinate emergency response through structured decisions, callable tools, resource allocation, failure simulation, and recovery workflows.

> **Important:** RescueGrid is an educational simulation, not a real emergency dispatch system.

**Live Demo:** https://rescuegrid-pi.vercel.app/  
**GitHub Repository:** https://github.com/PriyaSahu004/RescueGrid

---

## 🎯 Problem

During emergencies, multiple incidents can compete for limited resources. A response system must consider:

- Which incident needs attention first?
- Which available resources have the required capabilities?
- How should resources be assigned without duplicate allocation?
- What happens when an assigned resource becomes unavailable?
- How can the system recover while keeping critical incidents prioritized?

RescueGrid explores these problems through an autonomous, multi-step coordination workflow.

## 💡 Solution

RescueGrid combines Gemini-powered incident interpretation with deterministic resource-management algorithms.

Its workflow can:

1. Interpret an emergency report.
2. Identify the incident category, location, severity, and required capabilities.
3. Prioritize active incidents.
4. Allocate compatible resources.
5. Detect resource failures and newly registered critical incidents.
6. Reassign resources and recover from disruptions.
7. Verify allocations and record decisions in an activity timeline.

The application uses a hybrid approach: Gemini assists with incident interpretation, while deterministic algorithms handle prioritization, allocation, and recovery.

## 🏗️ Multi-Agent Architecture

| Component | Responsibility |
|---|---|
| Incident Assessment Agent | Interprets natural-language or structured reports and identifies incident details. |
| Resource Monitoring Agent | Tracks resource availability, capabilities, assignments, and simulated failures. |
| Resource Allocation Agent | Prioritizes incidents and assigns compatible resources. |
| Recovery Agent | Responds to new critical incidents and resource failures by adapting existing assignments. |
| Verification Engine | Checks allocation validity, compatibility, duplicate assignments, coverage, and shortages. |
| Central Orchestrator | Coordinates the multi-step workflow and records agent activity. |

### Architecture Highlights

- **Central Orchestrator:** `src/services/orchestrator.ts`
- **Incident Assessment:** `src/agents/incidentAssessmentAgent.ts`
- **Resource Monitoring:** `src/agents/resourceMonitoringAgent.ts`
- **Resource Allocation:** `src/agents/resourceAllocationAgent.ts`
- **Recovery:** `src/agents/recoveryAgent.ts`
- **Verification:** `src/services/verificationService.ts`
- **Gemini Integration:** `src/services/geminiService.ts`

## 🔄 Autonomous Workflow

The orchestrator coordinates the simulation through these stages:

1. Load the initial emergency scenario.
2. Assess active incidents.
3. Monitor available resources.
4. Calculate incident priorities.
5. Allocate compatible resources.
6. Verify allocation constraints.
7. Register a new critical incident.
8. Re-evaluate allocation priorities.
9. Simulate a resource failure.
10. Detect broken assignments and recover.
11. Verify the updated allocation plan.

The workflow demonstrates how the system responds to changing conditions rather than simply generating a static recommendation.

## 🧠 Resource Allocation Logic

RescueGrid uses a deterministic greedy priority-based allocation algorithm.

Its decisions consider:

- Incident severity and priority.
- Required resource capabilities.
- Resource compatibility.
- Simulated distance.
- Reassignment cost.
- Resource availability.

### Allocation Constraints

- An exclusive resource can have at most one active assignment.
- Unavailable resources are rejected.
- Incompatible resources are rejected.
- Partial allocations are represented explicitly.
- Unmet resource requirements remain visible.

**Note:** The greedy algorithm is designed for this simulation and does not claim to produce a globally optimal assignment.

## 🛠️ Callable Application Tools

RescueGrid provides 11 callable application tools:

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

These tools inspect or modify simulation state and contribute structured activity records to the decision timeline.

## 🤖 Google AI Integration

RescueGrid uses the Google Gen AI SDK (`@google/genai`) for AI-assisted incident assessment.

- Gemini model: `gemini-3.5-flash-lite`
- Structured JSON response generation.
- Server-side API integration.
- Zod validation of AI-generated incident data.
- Deterministic fallback when Gemini is unavailable or returns an invalid response.

Gemini is used for incident interpretation, while allocation and recovery use deterministic decision logic.

## 🧰 Technology Stack

| Area | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Validation | Zod |
| AI Integration | Google Gen AI SDK, Gemini |
| Testing | Vitest |
| Deployment | Vercel |
| Development Tool | Google Antigravity |

## 🔐 Security

Security considerations implemented in the application include:

- Gemini API credentials are read server-side.
- Environment files are excluded from Git, with `.env.example` retained as a template.
- Incident input is validated using Zod.
- Gemini-generated output is validated before use.
- API errors avoid exposing internal stack traces.
- API responses do not intentionally expose API credentials.

Never commit `.env.local` or publish API keys.

## 🧪 Testing

The project includes a Vitest test suite covering allocation, resource constraints, recovery behaviour, incident assessment, and API handling.

Run the checks locally:

```bash
npm install
npm run typecheck
npm test
npm run build
```

Record the actual results after running these commands. Do not treat a successful build or test run as verified until it has been executed.

## 🚀 Run Locally

### 1. Clone the repository

```bash
git clone https://github.com/PriyaSahu004/RescueGrid.git
cd RescueGrid
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure Gemini (optional)

Create a `.env.local` file using `.env.example` as a reference.

```env
GEMINI_API_KEY=your_gemini_api_key
```

Keep this key private. Never commit `.env.local`.

Without a valid Gemini key, the application can use its deterministic fallback for incident assessment.

### 4. Start the development server

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

## ☁️ Deployment

RescueGrid is deployed on Vercel.

**Live Application:** https://rescuegrid-pi.vercel.app/

Configure `GEMINI_API_KEY` in the Vercel project environment variables if Gemini-powered assessment is enabled in production.

## 🏆 PromptWars Challenge Alignment

**Selected Challenge: Challenge 1 — Autonomous Systems**

PromptWars asks participants to build an AI-powered system that can execute multi-step tasks, make decisions, interact with tools, and adapt to changing circumstances.

RescueGrid addresses these requirements through:

- Multi-agent coordination.
- Callable application tools.
- Multi-step emergency response workflows.
- Priority-based resource allocation.
- Resource failure simulation.
- Adaptive recovery and reassignment.
- Allocation verification and decision history.

The project demonstrates a hybrid AI-assisted autonomous workflow for emergency resource coordination.

---

**Built for PromptWars × Rungta University 2026**

**Developed using Google Antigravity and the Google Gen AI SDK.**
