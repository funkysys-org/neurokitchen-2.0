# Neurokitchen 2.0

A minimalist, production-ready web interface for [Grocy](https://grocy.info) — the open-source household management system. Pairs with a [Hermes](https://huggingface.co/NousResearch) AI assistant for natural-language interaction with your kitchen data.

---

## Features

- **Shopping Lists** — manage multiple lists, search products, check off items
- **Inventory** — track stock levels, expiry dates, and low-stock warnings
- **Recipes** — browse recipes with adjustable serving counts and ingredient availability
- **Meal Plan** — weekly calendar view with drag-assign recipes per meal slot
- **AI Assistant** — chat with a Hermes AI agent that knows your Grocy data, with full conversation history and streaming responses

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
```

Never commit `.env` to version control. The `.gitignore` and `.dockerignore` both exclude it by default.

---

## User Management

Login credentials are stored locally in the SQLite database (`/app/data/app.db` inside the container). There is no sign-up flow — users are added manually via the SQLite CLI.

### Adding a user

**1. Start the container** (if not already running):

```bash
docker compose up -d --build
```

**2. Open a shell inside the container:**

```bash
docker exec -it grocy-frontend sh
```

**3. Generate a bcrypt password hash** (Node.js is available inside the container):

```sh
node -e "require('bcryptjs').hash('yourpassword', 12).then(h => console.log(h))"
```

Copy the printed hash (it starts with `$2b$12$...`).

**4. Open the database:**

```sh
sqlite3 /app/data/app.db
```

**5. Insert the user:**

```sql
INSERT INTO users (username, password_hash, display_name)
VALUES ('admin', '$2b$12$<paste-hash-here>', 'Admin');
```

**6. Verify and exit:**

```sql
SELECT id, username, display_name, created_at FROM users;
.quit
```

### Changing a password

```sh
# Inside the container — generate new hash first
node -e "require('bcryptjs').hash('newpassword', 12).then(h => console.log(h))"

sqlite3 /app/data/app.db
```

```sql
UPDATE users SET password_hash = '$2b$12$<new-hash>' WHERE username = 'admin';
.quit
```

### Deleting a user

```sql
DELETE FROM users WHERE username = 'admin';
```

---

## Hermes AI Integration

The AI assistant uses the [Nous Research Hermes](https://huggingface.co/NousResearch) model via its OpenAI-compatible chat completions API. Requests are streamed over Server-Sent Events (SSE) for a real-time typing experience.

The system prompt instructs Hermes to act as a household management assistant with awareness of your Grocy instance URL. Conversation history is saved to SQLite and replayed as context on each new message, so the assistant retains memory within a session.

Hermes API compatibility requirements:
- `POST /v1/chat/completions` with `stream: true`
- `Authorization: Bearer <key>` header
- Standard OpenAI delta streaming format (`data: {"choices":[{"delta":{"content":"..."}}]}`)

---

## License

MIT
