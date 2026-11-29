# ClawSight 🔭
### Multi-Agent Academic Citation Hallucination Detection & Research Pipeline

**ClawSight** (also known as DeepCite / Prism) is a multi-agent AI system designed to eliminate academic citation hallucinations and fabricate-free scientific research reports.

Unlike standard LLMs that hallucinate paper titles, author lists, and DOIs, ClawSight uses a **two-tier validation architecture**:
1. **Claim Validation (0–100)**: Evaluates whether a research claim is empirically supported by the source abstract.
2. **Citation Authenticity (0–100)**: Proves whether the cited paper genuinely exists, checks DOI registrations, matches title/author metadata against authoritative records, and flags fabricated papers or DOI mismatches.

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher recommended)
- **npm** (comes with Node.js)
- Modern web browser (Chrome, Edge, Firefox, Brave)

---

### 2. Environment Configuration

1. In the `server` directory, check or create your `.env` file (you can copy from `server/.env.example`):

```bash
# In server/.env:

# ===== LLM API Keys =====
# Groq (Primary LLM — ultra-fast Llama 3.3 70B)
# Get a free API key at: https://console.groq.com/
GROQ_API_KEY=your_groq_api_key_here

# Google Gemini (Fallback LLM — Gemini 1.5/2.0 Flash)
# Get a free API key at: https://aistudio.google.com/
GEMINI_API_KEY=your_gemini_api_key_here

# ===== Server Settings =====
PORT=3001
CLIENT_URL=http://localhost:5173
LOG_LEVEL=info

# ===== Academic Database Polite Pool =====
# Free polite pool contact email for higher rate limits on OpenAlex and Crossref
OPENALEX_EMAIL=your_email@example.com
CROSSREF_EMAIL=your_email@example.com

# Semantic Scholar API Key (Optional — increases rate limits)
# https://www.semanticscholar.org/product/api
SEMANTIC_SCHOLAR_API_KEY=
```

---

### 3. Installation

Open two terminal windows (one for the backend, one for the frontend):

#### Terminal 1 — Backend Server
```bash
cd server
npm install
```

#### Terminal 2 — Frontend Client
```bash
cd client
npm install
```

---

### 4. Run the Test Suite

Verify that all citation verification modules (DOI verifier, title matcher, author matcher, cross-database validator, scorer) are functioning correctly:

```bash
cd server
npm test
```
*Expected: 21 / 21 tests pass with 100% precision and 0.0% False Acceptance Rate.*

---

### 5. Running the Application

#### Step 1: Start the Backend (API Server)
```bash
cd server
npm run dev   # or npm start
```
*Backend runs on `http://localhost:3001`.*

#### Step 2: Start the Frontend (Vite + React)
```bash
cd client
npm run dev
```
*Frontend runs on `http://localhost:5173`.*

#### Step 3: Open in Browser
Navigate to:
- 👉 **[http://localhost:5173](http://localhost:5173)** or **[http://127.0.0.1:5173](http://127.0.0.1:5173)**

---

## 🧠 How ClawSight Works

```mermaid
flowchart TD
    User["User Query"] --> Discover["Paper Discovery\narXiv + OpenAlex API"]
    Discover --> Agent1["Agent 1: Researcher\n(Extracts 5-8 grounded claims)"]
    Agent1 --> Agent2["Agent 2: Validator & Citation Verifier\n(Crossref + Semantic Scholar + OpenAlex + arXiv)"]
    Agent2 --> Agent3["Agent 3: Synthesizer\n(Generates publication-quality report)"]
    Agent2 --> UI["Interactive Dashboard with Dual Scores & Audit Trail"]
```

### 1. Paper Discovery & Deduplication
Concurrently queries **arXiv** and **OpenAlex** for authentic research papers, deduplicating records by title similarity.

### 2. Agent 1: Researcher
Extracts 5–8 specific, falsifiable claims strictly grounded in the retrieved papers. Prohibited from extrapolating or inventing metadata.

### 3. Agent 2: Validator & Citation Verifier
Performs decoupled dual-evaluation on every finding:
- **Claim Support**: Jaccard keyword overlap, LLM semantic fidelity check (meaning alignment, scope, numerical accuracy), and literature contradiction search.
- **Citation Authenticity**:
  - **DOI Verification**: Resolves DOIs via `doi.org`, verifies Crossref registration metadata, and detects `DOI_MISMATCH` if the DOI points to a different paper.
  - **Title Matching**: Fuzzy Levenshtein + token Jaccard + Longest Common Subsequence (LCS).
  - **Author Matching**: Handles initials (`A. Vaswani` vs `Ashish Vaswani`), swapped name ordering, and team author lists.
  - **Cross-Database Corroboration**: Queries Crossref, Semantic Scholar, OpenAlex, and arXiv.
  - **Authenticity Scoring**: 0–100 composite score with hard-conflict override rules.

### 4. Agent 3: Synthesizer
Generates a publication-grade Markdown research report. Findings from unverified or fabricated papers are isolated, and conclusions are drawn **strictly from verified references**.

---

## 🏷 Citation Classifications

| Status | Meaning |
| :--- | :--- |
| 🟢 **`VERIFIED`** | Strong bibliographic agreement with official registration records. |
| 🟢 **`LIKELY_GENUINE`** | Verified publication exists; minor metadata fields incomplete. |
| 🟡 **`INCORRECT_METADATA`** | The paper exists, but title, author, year, or venue metadata contains errors. |
| 🔴 **`DOI_MISMATCH`** | Critical: The provided DOI resolves to a completely different paper. |
| 🟠 **`UNREGISTERED_DOI`** | The DOI is invalid or unregistered with Crossref/registration agencies. |
| ⚪ **`UNVERIFIED`** | Cannot be conclusively verified due to missing records or API timeouts. |
| 🔴 **`LIKELY_FABRICATED`** | No matching publication found across any academic database after exhaustive search. |

---

## 🛠 Project Structure

```
prism/
├── client/                               # Frontend (React 18 + Vite)
│   ├── src/
│   │   ├── components/
│   │   │   ├── ValidatorPanel.jsx        # Dual-score cards & inspection drawer
│   │   │   ├── ReportPanel.jsx           # Markdown report + citation stats sidebar
│   │   │   ├── PipelineProgress.jsx      # Live pipeline progress tracker
│   │   │   ├── FindingsPanel.jsx         # Extracted research findings
│   │   │   ├── SearchBar.jsx             # Query input & sample prompts
│   │   │   └── HistorySidebar.jsx        # Search history drawer
│   │   ├── hooks/usePipeline.js          # SSE streaming hook
│   │   ├── App.jsx                       # Main application shell
│   │   └── index.css                     # Dark academic design system
│   ├── vite.config.js                    # Vite configuration (IPv4/IPv6 host + API proxy)
│   └── package.json
│
├── server/                               # Backend (Node.js + Express)
│   ├── src/
│   │   ├── agents/
│   │   │   ├── researcher.js             # Agent 1: Claim extraction
│   │   │   ├── validator.js              # Agent 2: Claim validation & citation verification
│   │   │   └── synthesizer.js            # Agent 3: Report generation
│   │   ├── pipeline/
│   │   │   └── orchestrator.js           # 3-Agent pipeline & SSE streaming
│   │   ├── services/
│   │   │   ├── sources/
│   │   │   │   ├── arxiv.js              # arXiv Atom XML API client
│   │   │   │   ├── openalex.js           # OpenAlex API client
│   │   │   │   ├── crossref.js           # Crossref API client (DOI lookup & title search)
│   │   │   │   └── semanticScholar.js    # Semantic Scholar Graph API client
│   │   │   ├── verification/
│   │   │   │   ├── doiVerifier.js        # DOI syntax, resolution & metadata matching
│   │   │   │   ├── titleMatcher.js       # Fuzzy & tokenized title comparison
│   │   │   │   ├── authorMatcher.js      # Initials & author list matching
│   │   │   │   ├── crossValidator.js     # Multi-database query aggregator
│   │   │   │   └── citationScorer.js     # 0-100 Authenticity scoring & classifications
│   │   │   ├── llm/
│   │   │   │   ├── provider.js           # Unified LLM provider (Groq primary, Gemini fallback)
│   │   │   │   ├── groq.js               # Groq SDK client
│   │   │   │   └── gemini.js             # Google Generative AI client
│   │   │   └── validation.js             # Semantic similarity & contradiction detection
│   │   ├── routes/pipeline.js            # /api/research, /api/verify/citation, /api/session
│   │   └── app.js                        # Express server entry point
│   ├── tests/
│   │   └── verification.test.js          # Comprehensive test suite (21 tests)
│   ├── .env.example                      # Server environment template
│   └── package.json
│
├── .env.example                          # Root environment template
└── README.md                             # Documentation
```

---

## ❓ Troubleshooting

### The screen is blank or black
1. Press `Ctrl + Shift + R` (or `Cmd + Shift + R` on Mac) to do a hard refresh and clear your browser cache.
2. Open the Developer Console (`F12` $\rightarrow$ `Console`) to check for errors.

### "Unable to connect to the remote server" on `localhost:5173`
- Ensure Vite is running with `host: true` (already configured in `client/vite.config.js`).
- Try accessing via direct IPv4: **[http://127.0.0.1:5173](http://127.0.0.1:5173)**.

### Port already in use (3001 or 5173)
- Kill any existing node processes:
  - **Windows (PowerShell)**: `Get-Process node | Stop-Process -Force`
  - **Linux / macOS**: `killall node`
- Then restart `npm start` in `server` and `npm run dev` in `client`.

### API Key Warnings
- Ensure your `GROQ_API_KEY` or `GEMINI_API_KEY` is set in `server/.env`.
- If Groq is rate-limited or offline, ClawSight will automatically fail over to Gemini.
