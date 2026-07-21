# LeadForge V3 Architecture & Implementation Guide

This document provides a comprehensive overview of the LeadForge project. It is designed to give AI assistants (and developers) a complete understanding of the project's structure, files, pipelines, and underlying logic.

## 1. Project Overview
LeadForge is an automated local business discovery and lead prioritization tool, primarily targeting sales teams to find businesses (e.g., in Ahmedabad, Gujarat) and prioritize them based on their digital presence (e.g., higher score if they don't have a website).

The project consists of two main ecosystems:
- **Backend**: Python 3.12+ (FastAPI + Playwright Scraper + SQLite)
- **Frontend**: React + Vite (Web Dashboard UI)

---

## 2. Directory & File Structure
```plaintext
v:\jatin\lead_generator\leadforge\
├── frontend/                        # React/Vite Frontend Application
│   ├── src/
│   │   ├── App.jsx                  # Main React component & dashboard UI
│   │   ├── index.css                # Global styles (Vanilla CSS / Tailwind)
│   │   └── main.jsx                 # React DOM entry point
│   ├── package.json                 # Node dependencies
│   └── vite.config.js               # Vite build configuration
├── leadforge/                       # Python Backend / Scraper Core
│   ├── main.py                      # CLI Entry point & Pipeline Execution logic
│   ├── server.py                    # FastAPI Web Server & Endpoints
│   ├── control_plane.py             # Orchestrator & Execution Loop (The Core)
│   ├── search.py                    # Google Maps link discovery (Producer)
│   ├── collector.py                 # Playwright data extraction (Consumer)
│   ├── validator.py                 # Business validation & filtering rules
│   ├── confidence_engine.py         # Assigns confidence scores to leads
│   ├── opportunity_engine.py        # Opportunity Intelligence (scoring leads based on signals)
│   ├── merge.py                     # Deduplication and merging of existing business data
│   ├── normalizer.py                # Data cleaning (phones, domains, categories)
│   ├── database.py                  # SQLite Connection & Initialization
│   ├── exporter.py                  # Pandas Excel export utility
│   ├── config.py                    # Global configuration constants
│   ├── utils.py                     # Helper functions (logging, ID extraction)
│   ├── repositories/                # Data access layers (leads, settings, business, opportunities, search)
│   └── sil/                         # Search Intelligence Layer (Search Plan Generation)
├── schema.sql                       # SQLite Database Schema definitions
├── leadforge.db                     # Local SQLite Database (Generated at runtime)
├── output/                          # Excel exports directory
├── requirements.txt                 # Python dependencies
└── start.ps1                        # Powershell startup script
```

---

## 3. Core Pipelines & Execution Flow

### 3.1. Web Dashboard (FastAPI + React)
- **Startup**: `server.py` initializes the SQLite DB and starts a `FastAPI` instance on port `8000`. The React frontend connects to these `/api/*` endpoints.
- **Scrape Initiation**: A POST request to `/api/scrape` triggers `run_scraper_task` in a background thread. This sets up an isolated asyncio loop and calls `run_pipeline` (from `main.py`).

### 3.2. Lead Generation Pipeline (`main.py` -> `control_plane.py`)
When a scrape is triggered (via CLI or API), the `SearchOrchestrator` inside `control_plane.py` executes the core loop using a producer-consumer model:

1. **Search Planning (SIL)**: `SearchPlanGenerator` breaks down the user's query (e.g., `Category in City`) into deterministic execution plans.
2. **Discovery Phase (`search.py`)**: A Playwright Chromium browser is launched. `discover_business_links_stream` acts as a **Producer**, navigating Google Maps and yielding raw Maps listing URLs.
3. **Queueing & Deduplication**: The URLs are fed into an asyncio queue. Before queuing, the orchestrator extracts the Google Place ID and checks against the DB via `SQLiteLeadRepository` to prevent processing known duplicates at the URL level.
4. **Data Collection (`collector.py`)**: `collect_business_details_stream` acts as a **Consumer**, taking URLs from the queue, navigating to the business pages, and extracting detailed data (name, phone, website, reviews, address).
5. **Normalization (`normalizer.py`)**: Raw strings (phone, category, status) are standardized.
6. **Validation (`validator.py`)**: The lead is evaluated against rules (e.g., correct city, must have a phone number, must not be permanently closed). Rejected leads are logged but not saved as qualified.
7. **Opportunity Evaluation (`opportunity_engine.py`)**: Leads are scored based on digital maturity signals (e.g., +60 points for no website).
8. **Persistence (`repositories/`)**: Qualified leads are saved to `leadforge.db`. If an updated lead matches an existing one in the DB, `BusinessMerger` intelligently combines the records.
9. **Export (`exporter.py`)**: At the end of the campaign, the orchestrator stops the browser and generates a `.xlsx` file in the `output/` directory containing all newly qualified leads.

---

## 4. Key Architectural Patterns for AIs
If you are an AI assistant tasked with modifying this project, here is how the system components interact to ensure stability:

- **State Management**: `ScraperExecutionState` (in `execution_state.py`) tracks campaign metrics like budget, qualified count, duplicates, and extraction rates across the entire lifecycle.
- **Async Streaming**: The pipeline heavily relies on asynchronous generators (`async for` loops). This connects the producer (`search.py`) and consumer (`collector.py`) via `asyncio.Queue` to maximize performance and handle backpressure.
- **Playwright Threading Constraints**: Running Playwright on Windows requires `asyncio.WindowsProactorEventLoopPolicy()`, which is explicitly enforced in `main.py` and `server.py`. Scraping endpoints run on isolated background threads to prevent blocking the main FastAPI loop.
- **Database Architecture**: The system uses raw `sqlite3` without a heavy ORM. The `repositories/` directory abstracts database interactions, returning pure Python dictionaries.
- **Lead Priority Matrix**: A business is aggressively prioritized ("HIGH" priority) if it lacks a digital presence (e.g., no website). This scoring logic resides in `opportunity_engine.py` and drives the value proposition of the tool.

## 5. Development Tips
- **Always run the API and Frontend independently during development**: The backend is on `8000` via Uvicorn, and the frontend is on `5173` via Vite.
- **Database Changes**: Modifying tables requires updating `schema.sql` and the respective repository classes. If a complete wipe is needed, the `/api/factory-reset` endpoint resets the database safely.
