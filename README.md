# ClawSight — AI Research Validation Pipeline

> **"Don't just find research. Verify it."**

ClawSight is a 3-agent AI pipeline that searches real academic databases, extracts key findings, cross-validates them against source abstracts to catch hallucinations, and synthesizes a structured, publication-quality research report — all in real time.

Built for the **Samsung Prism** program as a demonstration of multi-agent LLM orchestration with anti-hallucination safeguards.

---

## The Problem

Academic research is increasingly inaccessible. When you ask an AI about a research topic, you typically get one of two outcomes:

1. **Confident hallucinations** — the model invents paper titles, authors, and statistics that sound real but don't exist.
2. **Vague summaries** — no citations, no sources, no way to verify anything.

Existing tools either dump raw search results with no synthesis, or synthesize without any grounding in actual papers. There's no middle layer that does both — and verifies itself.

---

## The Solution

ClawSight chains three specialized AI agents, each with a single responsibility:

```
User Query
    │
    ▼
┌─────────────┐
│  RESEARCHER │  Searches arXiv + OpenAlex. Extracts 5–8 key findings
│   Agent 1   │  grounded in real paper abstracts.
└──────┬──────┘
       │
       ▼
┌─────────────┐
│  VALIDATOR  │  Cross-checks every finding against the actual source abstract.
│   Agent 2   │  Labels each as CONFIRMED / UNCERTAIN / HALLUCINATED.
└──────┬──────┘
       │
       ▼
┌─────────────┐
│ SYNTHESIZER │  Generates a structured Markdown report using ONLY
│   Agent 3   │  confirmed and high-confidence findings.
└─────────────┘
       │
       ▼
  Research Report (with confidence scores, citations & discredited findings)
```

The architecture was informed by open research into agentic pipeline design — including patterns explored in projects like [OpenClaw](https://github.com), where multi-stage LLM chaining with independent validation layers first demonstrated meaningful hallucination reduction over single-pass approaches.

---

## Key Features

- 🔍 **Dual-source search** — queries arXiv and OpenAlex concurrently for maximum coverage
- 🧠 **AI query optimization** — converts natural-language questions into precise academic search terms before hitting the databases
- ✅ **Per-finding validation** — each claim is independently verified against the actual abstract it cites
- 🚨 **Hallucination detection** — explicitly labels fabricated or unsupported findings as `HALLUCINATED`
- 📊 **Confidence scoring** — every finding gets a 0–100 confidence score
- ⚡ **Real-time streaming** — pipeline stages emit live SSE events to the frontend as they complete
- 🔁 **4-tier LLM fallback** — `llama-3.3-70b` → `llama-3.1-8b` → `gemini-2.0-flash` → `gemini-2.0-flash-lite` (never a hard failure from a single provider)
- 🛡️ **Rate-limit resilience** — automatically switches models on TPD/TPM exhaustion or quota errors

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Vanilla CSS |
| Backend | Node.js, Express |
| Primary LLM | Groq (`llama-3.3-70b-versatile`) |
| Fallback LLM | Google Gemini (`gemini-2.0-flash`) |
| Paper Source 1 | arXiv API (free, no key needed) |
| Paper Source 2 | OpenAlex API (free, no key needed) |
| Streaming | Server-Sent Events (SSE) |
| Security | Helmet, CORS, express-rate-limit |

---

## Prerequisites

- [Node.js](https://nodejs.org/) v18 or higher
- A free **Groq API key** → [console.groq.com](https://console.groq.com)
- A free **Google Gemini API key** → [aistudio.google.com](https://aistudio.google.com)

---

## Setup & Installation

### 1. Clone the repository

```bash
git clone https://github.com/takkritagya16/Samsung_Prism.git
cd Samsung_Prism
```

### 2. Install server dependencies

```bash
cd server
npm install
```

### 3. Install client dependencies

```bash
cd ../client
npm install
```

### 4. Configure environment variables

Create a `.env` file inside the `server/` directory:

```bash
# server/.env

PORT=3001
CLIENT_URL=http://localhost:5173

# Required — Primary LLM (Groq)
GROQ_API_KEY=your_groq_api_key_here

# Required — Fallback LLM (Google Gemini)
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note:** The `.env` file is listed in `.gitignore` and will never be committed. Never share your API keys publicly.

---

## Running the Application

You need **two terminals** — one for the backend, one for the frontend.

### Terminal 1 — Start the server

```bash
cd server
npm run dev
```

The API server starts at `http://localhost:3001`. You'll see:
```
[INFO] [Server] ClawSight API running on http://localhost:3001
```

### Terminal 2 — Start the frontend

```bash
cd client
npm run dev
```

The React app starts at `http://localhost:5173`. Open this URL in your browser.

---

## Usage

1. **Type your research question** into the search bar. You can use natural language — ClawSight will automatically optimize it into precise academic search terms before querying the databases.

   ```
   Example: "Tell me about transformer attention mechanisms"
   Example: "What are the effects of RLHF on model sycophancy?"
   Example: "GPT-4 sparse mixture of experts architecture"
   ```

2. **Watch the pipeline run in real time.** Three progress indicators show which agent is currently active — Researcher → Validator → Synthesizer.

3. **Review the results.** The report includes:
   - ✅ **Confirmed findings** — claims verified against the source abstract
   - ⚠️ **Uncertain findings** — claims that couldn't be fully verified
   - ❌ **Hallucinated findings** — claims the Researcher made that weren't supported by the actual paper content
   - 📋 **Full references** — every cited paper with its source URL

4. **Browse history.** Past queries are saved in-session and accessible from the top-right History panel.

---

## Project Structure

```
Samsung_Prism/
├── client/                    # React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── SearchBar.jsx
│   │   │   ├── PipelineProgress.jsx
│   │   │   ├── FindingsPanel.jsx
│   │   │   ├── ValidatorPanel.jsx
│   │   │   ├── ReportPanel.jsx
│   │   │   └── HistorySidebar.jsx
│   │   ├── hooks/
│   │   ├── App.jsx
│   │   └── index.css
│   ├── package.json
│   └── vite.config.js
│
└── server/                    # Node.js + Express backend
    ├── src/
    │   ├── agents/
    │   │   ├── researcher.js  # Agent 1 — extracts findings from papers
    │   │   ├── validator.js   # Agent 2 — verifies findings against abstracts
    │   │   └── synthesizer.js # Agent 3 — generates the final report
    │   ├── pipeline/
    │   │   └── orchestrator.js # Chains all 3 agents with SSE streaming
    │   ├── services/
    │   │   ├── llm/
    │   │   │   ├── provider.js  # Unified LLM client with 4-tier fallback
    │   │   │   ├── groq.js
    │   │   │   └── gemini.js
    │   │   └── sources/
    │   │       ├── arxiv.js     # arXiv API adapter
    │   │       └── openalex.js  # OpenAlex API adapter
    │   ├── config/index.js
    │   └── app.js
    └── package.json
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/pipeline/run` | Start the full 3-agent pipeline (streams SSE events) |
| `GET` | `/api/pipeline/session/:id` | Retrieve a past session by ID |
| `POST` | `/api/pipeline/search` | Search papers only (no LLM processing) |
| `GET` | `/api/health` | Health check |

---

## Rate Limits & Free Tier Notes

ClawSight is designed to run entirely on **free-tier API keys**:

| Provider | Free Limit | ClawSight Behavior on Limit |
|---|---|---|
| Groq `llama-3.3-70b` | 100k tokens/day | Auto-switches to `llama-3.1-8b` |
| Groq `llama-3.1-8b` | Separate quota | Auto-switches to Gemini |
| Gemini `gemini-2.0-flash` | Daily quota | Auto-switches to `gemini-2.0-flash-lite` |
| arXiv | ~1 req/3 sec | Built-in delay respected |
| OpenAlex | 10 req/sec (polite pool) | `mailto` header included |

---

## License

MIT — free to use, modify, and distribute.
