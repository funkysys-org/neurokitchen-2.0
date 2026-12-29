# Neurokitchen 2.0

A minimalist, production-ready web interface for [Grocy](https://grocy.info) — the open-source household management system. Pairs with a [Hermes](https://huggingface.co/NousResearch) AI assistant for natural-language interaction with your kitchen data.

---

## Features

- **Shopping Lists** — manage multiple lists, search products, check off items
- **Inventory** — track stock levels, expiry dates, and low-stock warnings
- **Recipes** — browse recipes with adjustable serving counts and ingredient availability
- **Meal Plan** — weekly calendar view with drag-assign recipes per meal slot
- **AI Assistant** — chat with a Hermes AI agent grounded in a read-only snapshot of your live Grocy data (stock, expiry, shopping list, recipes), with full conversation history and streaming responses

---

## Architecture

```
┌─────────────────────────────┐
│   Browser (React + Vite)    │
└────────────┬────────────────┘
             │ HTTP / SSE
┌────────────▼────────────────┐
│   Express Server (Node.js)  │
│   ┌─────────┐ ┌───────────┐ │
│   │  Grocy  │ │  Hermes   │ │
│   │  Proxy  │ │   Chat    │ │
│   └─────────┘ └───────────┘ │
│   ┌─────────────────────┐   │
│   │  SQLite (chat log)  │   │
│   └─────────────────────┘   │
└────────────┬────────────────┘
             │
   ┌─────────▼──────────┐    ┌───────────────────┐
   │   Grocy Instance   │    │   Hermes Agent    │
   │  (separate host)   │    │  (OpenAI-compat.) │
   └────────────────────┘    └───────────────────┘
```

The Express backend acts as the sole intermediary between the browser and both external services. This keeps all credentials server-side and resolves CORS for cross-domain deployments. Chat history is persisted in a local SQLite file mounted as a Docker volume.

---

## Requirements

- Docker and Docker Compose
- A running [Grocy](https://github.com/grocy/grocy) instance
- A running [Hermes](https://huggingface.co/NousResearch) agent with an OpenAI-compatible API

---

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/your-org/grocy-frontend.git
cd grocy-frontend
```

### 2. Configure environment variables

Copy the example and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
|---|---|
| `GROCY_BASE_URL` | Base URL of your Grocy instance, e.g. `http://grocy.local:80` |
| `GROCY_API_KEY` | Grocy API key (Settings → API keys in Grocy) |
| `HERMES_BASE_URL` | Base URL of the Hermes agent, e.g. `http://hermes.local:8080` |
| `HERMES_API_KEY` | Hermes API secret key |
| `JWT_SECRET` | Secret key used to sign login tokens — set a long random string in production |
| `PORT` | Port to expose the frontend server (default: `3000`) |
| `CHAT_CONTEXT_ENABLED` | Inject a read-only Grocy snapshot into chat (default: `true`; `false` restores the pre-context behavior) |
| `CHAT_CONTEXT_BUDGET_CHARS` | Snapshot size cap in characters (default: `12000`) |
| `CHAT_CONTEXT_TIMEOUT_MS` | Whole snapshot-build deadline (default: `4000`) |
| `CHAT_CONTEXT_DUE_SOON_DAYS` | Due-soon window passed to Grocy (default: `5`) |
| `GROCY_CATALOG_TTL_MS` | Products/units/recipes/lists cache TTL (default: `300000`) |

### 3. Build and run

```bash
docker compose up -d --build
```

The app will be available at `http://localhost:3000` (or the host/port you configured).

### 4. Update

```bash
docker compose pull
docker compose up -d --build
```

---

## Development

### Prerequisites

- Node.js 20+
- npm

### Run locally

**Install dependencies:**

```bash
# Client
npm install

# Server
cd server && npm install && cd ..
```

**Start the backend:**

```bash
cd server
npm run dev
```

**Start the frontend dev server** (in a separate terminal):

```bash
npm run dev
```

The Vite dev server proxies `/api/*` requests to the Express backend. Open `http://localhost:5173`.

### Build for production

```bash
# Build React client
npm run build

# Compile server TypeScript
cd server && npm run build
```

---

## Project Structure

```
grocy-frontend/
├── src/                        # React client (Vite + TypeScript)
│   ├── api/
│   │   ├── client.ts           # Fetch helpers for backend API
│   │   └── types.ts            # Grocy data model types
│   ├── components/
│   │   ├── Sidebar.tsx
│   │   ├── Skeleton.tsx
│   │   ├── EmptyState.tsx
│   │   └── ErrorMessage.tsx
│   └── sections/
│       ├── ShoppingLists.tsx
│       ├── Inventory.tsx
│       ├── Recipes.tsx
│       ├── MealPlan.tsx
│       ├── Chat.tsx
│       └── Settings.tsx
├── server/                     # Express backend (Node.js + TypeScript)
│   └── src/
│       ├── index.ts            # Entry point
│       ├── db.ts               # SQLite setup and schema
│       └── routes/
│           ├── grocy.ts        # Grocy API proxy
│           └── chat.ts         # Hermes chat + SSE streaming
├── Dockerfile                  # Multi-stage build
├── docker-compose.yml
└── .env                        # Environment variables (not committed)
```

---

## Docker Details

The image is built in three stages:

1. **client-builder** — installs npm dependencies, runs `vite build`, produces static assets
2. **server-builder** — compiles the Express TypeScript server with `tsc`
3. **runtime** — copies only production server code and the static assets into a minimal Node 20 Alpine image (~120 MB)

Chat data is stored at `/app/data/app.db` inside the container, mounted via a named Docker volume (`grocy-data`) so it persists across container restarts and image updates.

```yaml
volumes:
  grocy-data:
    driver: local
```

---

## Environment Variables Reference

```bash
# .env
GROCY_BASE_URL=http://your-grocy-instance:80
GROCY_API_KEY=your_grocy_api_key_here
HERMES_BASE_URL=http://your-hermes-agent:8080
HERMES_API_KEY=your_hermes_api_key_here
JWT_SECRET=change-me-to-a-long-random-string
PORT=3000
CHAT_CONTEXT_ENABLED=true
# Optional tuning (defaults shown):
# CHAT_CONTEXT_BUDGET_CHARS=12000
# CHAT_CONTEXT_TIMEOUT_MS=4000
# CHAT_CONTEXT_DUE_SOON_DAYS=5
# GROCY_CATALOG_TTL_MS=300000
```

Never commit `.env` to version control. The `.gitignore` and `.dockerignore` both exclude it by default.

---

## User Management

Login credentials are stored locally in the SQLite database (`/app/data/app.db` inside the container). There is no sign-up flow — users are added manually via the SQLite CLI.

### Creating the first user

The image ships a bootstrap CLI (it uses the app's own database and
bcrypt — no sqlite3 needed):

```bash
docker exec -it grocy-frontend node dist/scripts/add-user.js admin 'your-password' 'Admin'
```

Rules: username 1-32 chars (letters, digits, `_`, `-`), password at
least 8 characters. Duplicate usernames are refused.

### Changing a password / deleting a user

Password reset and user deletion run through the same database the app
owns — use sqlite3 from OUTSIDE the container against the mounted
volume (the runtime image intentionally ships no sqlite3 binary), or
the quickest supported path: delete and re-create the user.

```bash
# from the HOST, with the volume's app.db (stop the app first for a
# clean copy — WAL keeps -wal/-shm side files)
docker compose stop
sqlite3 /var/lib/docker/volumes/grocy-data/_data/app.db "UPDATE users SET password_hash='<new-bcrypt-hash>' WHERE username='admin';"
docker compose start
```

---

## Grocy proxy trust model

`/api/grocy/*` is a FULL-TRUST pass-through: every authenticated user
can reach ANY endpoint of the configured Grocy instance with the API
key attached (not just the `/api` prefix — path traversal is not
filtered, by design). The security boundary is the fleet's own JWT
auth, not per-endpoint filtering. If you need per-surface restrictions,
constrain the proxy in code.

## Hermes AI Integration

The AI assistant uses the [Nous Research Hermes](https://huggingface.co/NousResearch) model via its OpenAI-compatible chat completions API. Requests are streamed over Server-Sent Events (SSE) for a real-time typing experience.

The system prompt defines the assistant persona. On every user turn the server also builds a **read-only snapshot** from Grocy (current stock, due/expired products, products below minimum stock, shopping list, recipe fulfillment) and sends it as a separate system message. The snapshot is bounded (12k characters by default), never persisted to chat history, and never contains the Grocy URL or API key. If Grocy is slow or unreachable, Hermes is told the kitchen data is unavailable and instructed not to invent it.

Conversation history is saved to SQLite and replayed as context on each new message, so the assistant retains memory within a session. If Hermes runs outside your LAN/VPN, the kitchen snapshot leaves your network with the chat request — prefer a local Hermes for this feature.

Hermes API compatibility requirements:
- `POST /v1/chat/completions` with `stream: true`
- `Authorization: Bearer <key>` header
- Standard OpenAI delta streaming format (`data: {"choices":[{"delta":{"content":"..."}}]}`)

---

## License

MIT
