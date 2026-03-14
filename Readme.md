# ShopAgent — Price Comparison + Pine Labs Checkout

Search a product → compare prices across Amazon, Flipkart, Myntra & Meesho → pay via Pine Labs.

```
User types product name
        ↓
SerpAPI Google Shopping (live prices, all 4 stores)
        ↓
Results sorted cheapest first
        ↓
User clicks Buy → Checkout form
        ↓
Pine Labs payment (sandbox or live)
        ↓
Payment success page
```

---

## Prerequisites

| Tool | Version |
|---|---|
| Python | 3.10+ |
| Node.js | 18+ |

---

## Step 1 — Get API keys

### SerpAPI (for product search)
1. Go to https://serpapi.com
2. Sign up for a free account (100 searches/month free)
3. Copy your API key from the dashboard

### Pine Labs (for payment)
1. Go to https://developer.pinelabs.com
2. Create a sandbox account
3. Copy Merchant ID, Access Code, and Working Key

---

## Step 2 — Backend setup

```bash
cd backend

# Copy and fill env file
cp .env.example .env
```

Edit `.env`:
```
SERPAPI_KEY=your_key_from_serpapi
PINE_LABS_MERCHANT_ID=your_merchant_id
PINE_LABS_ACCESS_CODE=your_access_code
PINE_LABS_WORKING_KEY=your_working_key
PINE_LABS_BASE_URL=https://uat.pinelabs.com
PINE_LABS_MODE=auto
PINE_LABS_PROVIDER=plural
PINE_LABS_API_BASE=https://pluraluat.v2.pinepg.in
PINE_LABS_CLIENT_ID=your_plural_client_id
PINE_LABS_CLIENT_SECRET=your_plural_client_secret
PINE_LABS_ACCESS_TOKEN=
FRONTEND_URL=http://localhost:5174
OPENAI_API_KEY=your_openai_key
INTENT_LLM_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
```

```bash
# Run backend (creates venv automatically)
chmod +x start.sh
./start.sh
```

Backend runs on http://localhost:8001
Interactive API docs: http://localhost:8001/docs

If port `8001` is already in use, run:
```bash
BACKEND_PORT=8002 ./start.sh
```

---

## Step 3 — Frontend setup

Open a new terminal:

```bash
cd frontend
chmod +x start.sh
./start.sh
```

Frontend runs on http://localhost:5174

If port `5174` is already in use, run:
```bash
FRONTEND_PORT=5175 ./start.sh
```

Note: in dev, Vite proxies `/api/*` to the backend at `http://localhost:8001`, so the frontend can call the API without CORS issues. For production deployments, set `VITE_API_BASE_URL` (see `frontend/src/lib/api.js`) to your backend URL.

If your backend is on a different port, you can point the dev proxy at it:
```bash
VITE_DEV_PROXY_TARGET=http://localhost:8001 ./start.sh
```

---

## How it works

### Search (`POST /api/search`)
Calls SerpAPI's `google_shopping` engine with `gl=in` (India locale). Filters results to only Amazon India, Flipkart, Myntra, and Meesho. Deduplicates by title+source. Sorts by price ascending. Returns up to 20 results.

### Intent extract (`POST /api/intents/extract`)
Extracts structured intent from free text or a product URL using an LLM.

### Intent memory
- `POST /api/intents/save` — save a new intent
- `GET /api/intents/list` — list all saved intents
- `DELETE /api/intents/{id}` — remove an intent
- `POST /api/intents/search` — semantic search over intents

### Deal check (`POST /api/deal-check`)
Runs a search for a saved intent and flags deal_found when price ≤ budget.

### Payment optimizer (`POST /api/optimize-payment`)
Ranks payment methods by effective price using LLM (fallbacks to rule-based).

### Agent recommend (`POST /api/agent/recommend`)
Runs a search and then (optionally) uses Gemini to recommend the best offer. Configure `GEMINI_API_KEY` in `backend/.env` to enable.

### Checkout (`POST /api/checkout`)
Supports two providers:
- `PINE_LABS_PROVIDER=plural` (Pine Labs Online / Plural): uses token auth and hosted checkout (`/api/checkout/v1/orders`) and returns `redirect_url`.
- `PINE_LABS_PROVIDER=legacy`: uses HMAC-SHA256 signature with legacy Pine Labs UAT endpoint and returns `redirect_url`.

### Webhook (`POST /api/payment/webhook`)
Pine Labs calls this after payment. Verifies HMAC signature. In production: update your order status in DB here.

### Orders (`GET /api/orders`)
Returns the latest 100 orders stored locally in `shopagent.db` (SQLite) for dev visibility.

### Order confirm (`POST /api/orders/confirm`)
Used by the frontend success page to sync order status using redirect query params (best-effort).

---

## Without Pine Labs creds (test mode)
If `PINE_LABS_MERCHANT_ID` is empty in `.env`, checkout works in test mode — it skips the Pine Labs API call and redirects directly to the success page. Useful for testing the full UI flow without credentials.

You can also force test mode regardless of creds:
```
PINE_LABS_MODE=test
```

---

## MCP server (optional)
This repo includes an MCP stdio server that exposes backend tools (`search_products`, `agent_recommend`, `create_checkout`).

```bash
cd mcp-server
npm install
BACKEND_URL=http://localhost:8001 npm start
```

---

## n8n orchestration (optional)
See `n8n/README.md` for a simple webhook → backend agent workflow.

---

## Project structure

```
./
├── backend/
│   ├── main.py          ← FastAPI: /api/search, /api/agent/recommend, /api/checkout, /api/payment/webhook
│   ├── requirements.txt
│   ├── .env.example
│   └── start.sh
├── mcp-server/
│   ├── index.js         ← MCP tools/resources (stdio)
│   └── package.json
├── n8n/
│   ├── docker-compose.yml
│   └── README.md
└── frontend/
    ├── src/
    │   ├── App.jsx      ← All pages: Search, Results, Checkout, Success
    │   ├── lib/api.js   ← Axios calls to backend
    │   └── main.jsx
    ├── index.html
    ├── vite.config.js
    ├── package.json
    └── start.sh
```
