# ClawSight: A Multi-Agent Framework for AI-Driven Research Verification

> **"Moving beyond discovery to rigorous academic validation."**

ClawSight is a sophisticated three-agent AI system designed to navigate academic databases, distill key findings, and cross-reference them with source abstracts. This real-time pipeline is engineered to eliminate hallucinations, providing users with synthesized, publication-ready research reports that are grounded in verified evidence.

Developed as part of the **Samsung Prism** initiative, ClawSight serves as a powerful demonstration of multi-agent LLM orchestration enhanced by robust anti-hallucination protocols.

---

## The Challenge

Navigating the landscape of academic research has become increasingly difficult. Standard AI responses to research-based inquiries often suffer from two critical flaws:

1.  **Hallucinated Data**: Models frequently generate fictional paper titles, non-existent authors, and fabricated statistics that appear deceptively authentic.
2.  **Surface-Level Summaries**: Information often lacks citations or verifiable sources, leaving users with no means of confirming the data's accuracy.

Current solutions either provide raw, unsynthesized data or generate summaries without any direct connection to actual literature. ClawSight bridges this gap by acting as a verification layer between search and synthesis.

---

## The Approach

ClawSight utilizes a chain of three specialized AI agents, each focused on a distinct stage of the research process:

```
User Inquiry
    │
    ▼
┌─────────────┐
│  RESEARCHER │  Scours arXiv and OpenAlex to identify 5–8 pivotal findings
│   Agent 1   │  extracted directly from legitimate paper abstracts.
└──────┬──────┘
       │
       ▼
┌─────────────┐
│  VALIDATOR  │  Systematically cross-references every finding against its 
│   Agent 2   │  original abstract, categorizing them as CONFIRMED, UNCERTAIN, or HALLUCINATED.
└──────┬──────┘
       │
       ▼
┌─────────────┐
│ SYNTHESIZER │  Compiles a structured Markdown report exclusively using 
│   Agent 3   │  data verified as high-confidence.
└─────────────┘
       │
       ▼
   Final Report (Complete with confidence ratings, citations, and flagged inaccuracies)
```

The system's architecture draws inspiration from advanced agentic design patterns—such as those seen in [OpenClaw](https://github.com)—which prove that multi-stage LLM pipelines with independent validation significantly outperform single-pass generation in terms of accuracy.

---

## Core Capabilities

- 🔍 **Multi-Source Discovery**: Simultaneously queries arXiv and OpenAlex for comprehensive academic coverage.
- 🧠 **Intelligent Query Refinement**: Transforms natural language input into optimized academic search queries.
- ✅ **Granular Validation**: Independently verifies every claim against the specific abstract it references.
- 🚨 **Hallucination Safeguards**: Explicitly identifies and flags unsupported or fabricated claims as `HALLUCINATED`.
- 📊 **Confidence Metrics**: Assigns a reliability score (0–100) to every research finding.
- ⚡ **Live Progress Streaming**: Utilizes Server-Sent Events (SSE) to provide real-time updates from each pipeline stage.
- 🔁 **Resilient 4-Tier Fallback**: Employs a robust model hierarchy: `llama-3.3-70b` → `llama-3.1-8b` → `gemini-2.0-flash` → `gemini-2.0-flash-lite`.
- 🛡️ **Adaptive Rate Management**: Dynamically rotates providers and models to handle token limits and quota restrictions.

---

## Technology Overview

| Layer | Stack Component |
|---|---|
| Frontend | React 18, Vite, Vanilla CSS |
| Backend | Node.js, Express |
| Primary LLM | Groq (`llama-3.3-70b-versatile`) |
| Secondary LLM | Google Gemini (`gemini-2.0-flash`) |
| Data Source 1 | arXiv API (Public access) |
| Data Source 2 | OpenAlex API (Public access) |
| Event Streaming | Server-Sent Events (SSE) |
| Security & Middleware | Helmet, CORS, express-rate-limit |

---

## System Requirements

- [Node.js](https://nodejs.org/) (Version 18 or above)
- **Groq API Key**: Obtain a free key at [console.groq.com](https://console.groq.com)
- **Google Gemini API Key**: Obtain a free key at [aistudio.google.com](https://aistudio.google.com)

---

## Installation Guide

### 1. Repository Setup

```bash
git clone https://github.com/takkritagya16/Samsung_Prism.git
cd Samsung_Prism
```

### 2. Backend Dependencies

```bash
cd server
npm install
```

### 3. Frontend Dependencies

```bash
cd ../client
npm install
```

### 4. Environment Configuration

Create a `.env` file in the `server/` directory:

```bash
# server/.env

PORT=3001
CLIENT_URL=http://localhost:5173

# Primary LLM Configuration (Groq)
GROQ_API_KEY=your_groq_api_key_here

# Fallback LLM Configuration (Google Gemini)
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note**: Your `.env` file is ignored by Git to keep your API keys secure. Never expose these keys in public repositories.

---

## Launching the Platform

Running ClawSight requires two active terminal sessions for the backend and frontend respectively.

### Terminal 1: Backend Server

```bash
cd server
npm run dev
```

The server will initialize at `http://localhost:3001`. A success message will appear:
```
[INFO] [Server] ClawSight API running on http://localhost:3001
```

### Terminal 2: Frontend Client

```bash
cd client
npm run dev
```

The application will be accessible at `http://localhost:5173`. Open this address in your web browser.

---

## How to Use

1. **Submit a Research Inquiry**: Enter your question in the search bar. ClawSight handles natural language and translates it into technical search terms.

   ```
   Examples:
   - "Explain transformer attention mechanisms"
   - "How does RLHF impact model sycophancy?"
   - "Architecture details of GPT-4's sparse mixture of experts"
   ```

2. **Monitor the Pipeline**: Track the progress through the live Researcher → Validator → Synthesizer status indicators.

3. **Analyze the Report**: The final output categorizes data into:
   - ✅ **Confirmed**: Findings validated against the literature.
   - ⚠️ **Uncertain**: Findings that require further verification.
   - ❌ **Hallucinated**: Claims made by the AI that were not found in the source material.
   - 📋 **Source References**: Direct links to every cited academic paper.

4. **History Access**: Quickly revisit previous queries via the History sidebar in the top-right corner.

---

## Repository Map

```
Samsung_Prism/
├── client/                    # React + Vite Application
│   ├── src/
│   │   ├── components/        # UI Components (Search, Progress, Panels)
│   │   ├── hooks/             # Custom React Hooks
│   │   ├── App.jsx            # Application Entry Point
│   │   └── index.css          # Global Styling
│   ├── package.json
│   └── vite.config.js
│
└── server/                    # Node.js Backend Service
    ├── src/
    │   ├── agents/            # Core Agent Logic (Research, Validation, Synthesis)
    │   ├── pipeline/          # Orchestration and SSE Logic
    │   ├── services/
    │   │   ├── llm/           # Provider Adapters and Fallback Logic
    │   │   └── sources/       # Academic API Integration (arXiv, OpenAlex)
    │   ├── config/            # System Configuration
    │   └── app.js             # Express Application Setup
    └── package.json
```

---

## Available API Endpoints

| Method | Route | Functionality |
|---|---|---|
| `POST` | `/api/pipeline/run` | Triggers the full agentic pipeline with SSE streaming |
| `GET` | `/api/pipeline/session/:id` | Fetches details of a specific past session |
| `POST` | `/api/pipeline/search` | Performs a direct paper search without LLM synthesis |
| `GET` | `/api/health` | Verifies the server status |

---

## Quota Management & Service Limits

ClawSight is optimized to operate within **free-tier constraints**:

| Service | Limit Type | Logic on Depletion |
|---|---|---|
| Groq `llama-3.3-70b` | 100k tokens/day | Switches to `llama-3.1-8b` |
| Groq `llama-3.1-8b` | Shared/Specific | Transitions to Google Gemini |
| Gemini `gemini-2.0-flash` | Daily Cap | Switches to `gemini-2.0-flash-lite` |
| arXiv | ~1 req/3 sec | Automatic rate-limiting applied |
| OpenAlex | 10 req/sec | Respects "Polite Pool" requirements |

---

## License

This project is licensed under the **MIT License** — you are free to use, modify, and redistribute the code as needed.