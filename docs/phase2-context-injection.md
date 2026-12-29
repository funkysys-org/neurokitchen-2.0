# Phase 2-C — Read-only Grocy context injection

**Status:** Implemented on `feat/phase2-context-injection` · **Date:** 2026-12-29 · **Author:** @orchestrator
**Base:** `main` @ `618586c` (security gate closed, 20/20 tests green)
**Scope:** the *chat* path only. No frontend changes, no Grocy writes, no
tool-calling loop, no MCP. Options A (server-side tools) and B (Grocy MCP)
are explicitly out of scope and get their own designs if/when chosen.

---

## 1. Problem

The README promises an assistant that "knows your kitchen data". Today
`server/src/routes/chat.ts` sends Hermes a static system prompt: it knows
the *URL* of the Grocy instance and nothing else. Every answer about
stock, expiry, shopping lists or recipes is a guess.

Verified at `618586c`:

```
browser ──JWT──▶ Express :3000
                   ├── /api/grocy/* ──▶ Grocy API  (API key server-side)
                   └── /api/chat/* ──▶ HERMES_BASE_URL/v1/chat/completions
                                       └─ buildSystemPrompt(): URL + date only
```

The server is the key-holder; Hermes is a guest. Phase 2-C gives the
guest **eyes, not hands**: on every user message the server builds a
compact, read-only snapshot from Grocy and injects it into the prompt.
Hermes can then answer from real data; it cannot change anything.

## 2. Goals / non-goals

### Goals

1. Chat answers grounded in live Grocy data: stock, expiry/due, missing
   (below min stock), shopping list, recipe fulfillment.
2. **Read-only by construction.** The context builder has no code path
   that issues a non-GET request.
3. **Honest degradation.** If Grocy is slow, down, or partially failing,
   chat still works and Hermes is told the data is unavailable — never
   invented, never stale.
4. **Bounded prompt.** Hard character budget with explicit truncation;
   large households cannot blow up context/cost.
5. **No new secret surface.** Grocy API key never leaves the server, is
   never included in the prompt, and no new credential is created.
6. **No persistence of snapshots.** A snapshot lives for one request;
   chat history stays user/assistant text only.

### Non-goals

- Function calling / tool-calls / write actions (option A).
- Hermes direct Grocy access via MCP (option B).
- Meal plan, chores, tasks, batteries (later, same mechanism).
- RAG/embeddings/vector store. A household's kitchen data is small and
  already structured; a snapshot beats a retrieval pipeline here.
- Per-user data scoping. Chat sessions are household-global **by an
  existing explicit decision**; the snapshot is the household's kitchen.
  Revisit only if that decision changes.
- Frontend changes. The UI is untouched.

## 3. Data sources (read-only)

API shapes verified 2026-12-29 against `grocy/grocy` `master`
`grocy.openapi.json`. **Before implementation, confirm the live
instance's version via `GET /system/info`** — master uses the query
parameter `due_soon_days` on `/stock/volatile`; older releases used
`expiring_days`. The client must use the parameter the target version
supports (documented fallback: retry without the parameter on HTTP 400,
which yields the server default).

| Purpose | Request | Fields used |
|---|---|---|
| Current stock | `GET /stock` | `product.name`, `amount`, `amount_aggregated`, `best_before_date`, `product.qu_id_stock` |
| Due / overdue / expired / missing | `GET /stock/volatile?due_soon_days=5` | `due_products[]`, `overdue_products[]`, `expired_products[]`, `missing_products[]` (`name`, `amount_missing`, `is_partly_in_stock`) |
| Shopping list items | `GET /objects/shopping_list` | `shopping_list_id`, `product_id`, `amount`, `note` |
| Product names for list items | `GET /objects/products` | `id`, `name`, `qu_id_stock` |
| Units | `GET /objects/quantity_units` | `id`, `name`, `name_plural` |
| Recipe names | `GET /objects/recipes` | `id`, `name` |
| Shopping-list names | `GET /objects/shopping_lists` | `id`, `name` |
| Recipe fulfillment | `GET /recipes/fulfillment` | `recipe_id`, `need_fulfilled`, `missing_products_count` |

All requests carry the existing `GROCY-API-KEY` header and go through
the existing `grocyFetch` (`server/src/grocy-client.ts`), which already
provides TLS handling and a 15s timeout. The builder adds a stricter
per-request context timeout (below).

**Call plan per user message** (parallel, `Promise.allSettled`):

```
stock, volatile, shopping_list             (always, per request)
catalog: products, quantity_units,
         recipes, shopping_lists        (in-memory cache, TTL 5 min)
recipes/fulfillment                        (always, per request)
```

Worst case 7 GETs on a cold cache, 4 warm. On a LAN this is a few hundred
milliseconds; the context timeout keeps the chat honest when it is not.

## 4. Where it plugs in

New module `server/src/lib/kitchen-context.ts`:

```ts
export interface KitchenSnapshot {
  generatedAt: string;          // ISO
  partial: boolean;             // some sources failed
  unavailable: string[];        // source names that failed
  text: string;                 // the exact block for the prompt
  stats: {                      // for the one-line log
    stock: number; due: number; overdue: number; expired: number;
    missing: number; shoppingList: number; recipesReady: number;
    recipesAlmost: number; chars: number;
  };
}

export async function buildKitchenContext(
  deps: { fetch: typeof grocyFetch; now: Date; config: ContextConfig }
): Promise<KitchenSnapshot>;
```

`buildKitchenContext` is the only new I/O surface. Serialization is a
pure function `renderSnapshot(data, budget)` so it can be tested exactly.

`server/src/routes/chat.ts` changes, in order:

1. Persist the user message (unchanged).
2. Load the history window (unchanged, last 50).
3. `const ctx = await buildKitchenContext(...)` — never throws.
4. `messages = [baseSystem, contextSystemMessage(ctx), ...history]`.
5. Stream Hermes (unchanged), with one extra log line.

```
                 ┌──────────────────────────────┐
user message ───▶│ persist + history window     │
                 └──────────────┬───────────────┘
                                ▼
                 ┌──────────────────────────────┐
                 │ buildKitchenContext()        │──▶ Grocy (GET only,
                 │  timeout 4s, budget 12k chars│    parallel, key stays
                 └──────────────┬───────────────┘    on the server)
                                ▼
                 [base system] [context block?] [last 50 msgs]
                                ▼
                        Hermes /v1/chat/completions (stream)
```

## 5. The prompt block

Two system messages, not one concatenated string, so the identity prompt
and the volatile data stay separately inspectable:

**Base system (existing, plus one line):**

> You are the household's kitchen assistant... (existing persona)
> A read-only kitchen snapshot may be provided as a separate system
> message. Treat it as the only source of truth about the kitchen. If it
> is absent or marked unavailable, say you cannot see the kitchen right
> now; never guess quantities, dates or products. You cannot modify
> Grocy: if asked to add/consume/transfer something, say you cannot do
> it yet and suggest the app's own screen.

**Context message (exact format):**

```
[KITCHEN SNAPSHOT — generated 2026-12-29T10:15:00Z — READ ONLY]
TODAY: 2026-12-29

EXPIRING / DUE
- Yogurt (Greek): 2 vasetti, best before 2026-12-30 (1 day)
- Milk: 1.5 L, best before 2026-12-31 (2 days)
MISSING (below minimum stock)
- Eggs: missing 6
SHOPPING LIST "Spesa" (id 1)
- Bread ×2 — note: integrale
- Tomatoes ×1
RECIPES
- Ready now: Pancakes, Pasta al pomodoro (2)
- Missing 1–2 products: Omelette (1), Minestrone (2)
STOCK (12 products, showing 12)
- Flour (00): 1 kg
- Olive oil: 750 ml
[/KITCHEN SNAPSHOT]
```

Rules:

- Product names are copied from Grocy (Italian names stay Italian);
  control characters and delimiter brackets are neutralized
  (`[`→`(`, `]`→`)`) so data cannot forge the snapshot delimiters or
  inject extra prompt lines. The assistant answers in the user's language.
- Dates are `YYYY-MM-DD`; relative hints (`1 day`, `overdue 2 days`) are
  computed against `TODAY` server-side, not by the model. Malformed or
  non-ISO dates are dropped, never rendered.
- Empty sections are omitted; if *all* sections are empty the block says
  `The kitchen currently has no stock, no shopping-list items and no
  recipe data.` — an explicit empty is still an answer, not a blank.
- Units use `quantity_units.name`/`name_plural` when the amount is not 1
  and the unit is known; otherwise the raw number with no invented unit.
- Quantities are the raw Grocy numbers; no unit conversion, no price
  totals beyond what Grocy returns.
- Truncation is explicit: `…and N more`, `…[truncated]`, and
  `…[N sections omitted to fit budget]`. A section is never dropped
  silently, and the closing tag is always present.

### Budget and priority

Default hard budget **12,000 chars (~3k tokens)**.
`CHAT_CONTEXT_BUDGET_CHARS` overrides it. Size is measured in chars with
a documented `chars/4` token estimate — no tokenizer dependency in the
server image.

Sections are added in value order; when the budget is tight, later
sections shrink first and then drop:

1. EXPIRED / OVERDUE
2. EXPIRING / DUE
3. MISSING
4. SHOPPING LIST
5. RECIPES
6. STOCK (trimmed first, dropped last-resort)

Caps per section (defaults): 25 expiring, 15 expired/overdue, 20 missing,
25 list items, 10 recipe names, 40 stock rows. A final `…and N more` line
is emitted whenever a cap or the budget cuts a section.

## 6. Freshness, timeout, failure semantics

- **Per request, no snapshot cache.** Catalog (products/units/recipes)
  is cached in memory for 5 minutes (`GROCY_CATALOG_TTL_MS`, default
  300000) because it changes rarely; a failed catalog refresh keeps the
  previous cache and marks `partial`.
- **Context timeout:** `CHAT_CONTEXT_TIMEOUT_MS`, default **4000 ms**,
  applied to the whole build (not per call). Individual calls still use
  `grocyFetch`'s 15s ceiling; the context deadline wins.
- **Never throws.** `buildKitchenContext` resolves in all cases.

| Situation | Result |
|---|---|
| All sources OK | Full block, `partial=false` |
| One source fails | Available sections only; header says `PARTIAL — unavailable: recipes`; `partial=true` |
| All fail / timeout / missing `GROCY_*` config | No snapshot block; a short system message: `KITCHEN DATA UNAVAILABLE (reason: timeout). Do not invent kitchen data.` |
| HTTP 401/403 from Grocy | Same as unavailable; log `[kitchen-context] Grocy auth failed (401)`; never echo the key/URL/body |
| Empty kitchen | Explicit empty block (see §5) |
| Oversized data | Truncated to budget with `…and N more`; never over budget |

The user still gets a streamed answer in every row. A dead Grocy must
never take down chat, and the model must never be the component that
"handles" a connection error by improvising.

## 7. Security & privacy

- The builder issues **GET only**; there is no write code to review.
- The API key and `GROCY_BASE_URL` are never interpolated into the
  prompt (the current base prompt does include the URL — that line is
  removed as part of this change; an internal hostname is not something
  a household model needs).
- Snapshot content is **not** written to `chat_messages` and **not**
  logged. The one-line log contains counts and timings only.
- Data leaves the server only toward the already-configured Hermes
  endpoint, exactly as chat text does today. If Hermes is remote, the
  household's kitchen data is now remote too — **deployment note for the
  README**: prefer a LAN/VPN Hermes for this feature.
- No new env secret. `GROCY_API_KEY` remains in `.env`, server-side.

## 8. Observability

One line per chat turn, no payload:

```
[chat] context built in 287ms: stock=12 due=2 overdue=0 expired=1 \
  missing=3 list=4 recipesReady=2 recipesAlmost=2 chars=4180 \
  partial=false truncated=false
```

On failure:

```
[kitchen-context] source failed: volatile status=500 (120ms)
[chat] context unavailable in 4001ms: timeout
```

Counts must match what was serialized; the log is produced from the same
`stats` object that tests assert on.

## 9. Configuration (`.env.example` additions)

```
# ── OPTIONAL: Phase 2-C kitchen context ─────────────────────────────
# Inject a read-only Grocy snapshot into each chat turn.
CHAT_CONTEXT_ENABLED=true
# Hard cap for the snapshot (~chars/4 tokens). Default 12000.
CHAT_CONTEXT_BUDGET_CHARS=12000
# Whole-build deadline; chat degrades to "kitchen unavailable" after it.
CHAT_CONTEXT_TIMEOUT_MS=4000
# "Due soon" window passed to Grocy /stock/volatile.
CHAT_CONTEXT_DUE_SOON_DAYS=5
# Product/unit/recipe-name cache TTL (not the stock data).
GROCY_CATALOG_TTL_MS=300000
```

`CHAT_CONTEXT_ENABLED=false` restores the exact pre-2-C behavior (no
Grocy calls at chat time), which is the rollback switch.

## 10. Testing (TDD)

New `tests/kitchen-context.test.ts` — pure unit tests with fixture JSON
(no network):

1. Exact rendering of a small kitchen (the §5 block).
2. Empty kitchen → explicit empty block.
3. Budget enforcement: oversized fixtures never exceed the cap; `…and
   N more` present; priority order respected (stock cut before due).
4. Relative-date rendering: due today, overdue N days, missing date.
5. Units: singular/plural, unknown unit → no invented unit.
6. No `GROCY_BASE_URL` / `GROCY_API_KEY` string appears in `text`.
7. Partial source failure → `partial=true`, unavailable list correct.

New `tests/chat-context.integration.test.ts` — real Express app, temp
SQLite, **fake Grocy** and **fake Hermes** HTTP servers on localhost:

8. Fake Grocy records methods: every request is GET, zero writes.
9. Fake Hermes captures the request body: the context system message
   contains the fixture products; base persona still present.
10. Snapshot is **not** in `chat_messages` after the turn (DB read-back).
11. Fake Grocy 500 on one source → partial block; 500 on all → chat
    still streams and Hermes receives the `KITCHEN DATA UNAVAILABLE`
    marker.
12. Fake Grocy hangs past the deadline → same degradation, turn ends
    within the configured budget (no hung request, no crash).
13. `CHAT_CONTEXT_ENABLED=false` → zero requests to fake Grocy.
14. Existing 20-test suite stays green (run under Node 20: the repo's
    `better-sqlite3` is ABI-bound).

## 11. Acceptance criteria (live, after merge)

1. Asking "cosa scade questa settimana?" returns the actual products
   from the live Grocy, with correct dates.
2. Asking "cosa mi manca per <recipe>?" answers from fulfillment data or
   admits the recipe is unknown — no invented ingredients.
3. Asking "aggiungi il latte alla lista" → the assistant says it cannot
   do that yet and points to the app screen; **no Grocy write occurs**
   (verify in Grocy's stock/shopping-list log).
4. Stop the Grocy container, ask again → answer arrives, says the
   kitchen is unreachable; restart Grocy, next turn is fresh again.
5. `docker logs` shows the one-line context stats and no product data.

## 12. Rollout

1. Land behind `CHAT_CONTEXT_ENABLED=true` (default). It is additive;
   rollback is the env flag, no migration.
2. Verify on the live stack with the read-only checks above.
3. Update README: the "knows your kitchen data" claim becomes true for
   the read path; document the LAN/VPN Hermes recommendation and the
   `CHAT_CONTEXT_*` env vars.
4. Only then design option A (tools): this module's per-source fetchers
   become the read tools, and the snapshot becomes the fallback context
   for tool-less turns.

## 13. Risks / open questions

| Risk / question | Position |
|---|---|
| Grocy version drift (`due_soon_days` vs `expiring_days`) | Check `/system/info` at implementation; retry without param on 400 |
| Snapshot can be wrong if Grocy data is wrong (units, min stock) | The model reports, never repairs; user corrects in Grocy |
| 12k chars may be too much/too little | Start at 12k, tune from the log's `chars` and answer quality |
| Latency of 4–7 GETs per turn | Parallel + 4s deadline; if it hurts, cache stock 10–15s (trade freshness) |
| Household-global data + AI | Matches the existing global-chat decision; revisit per-user scoping before option A adds writes |
| Non-English product names | Keep verbatim; assistant answers in the user's language |

## 14. Alternatives considered

- **A — server-side tool loop.** More capable (actions, on-demand
  lookups) but requires a real tool-execution loop in `chat.ts`, a
  write-permission model, and an audit trail. Worth doing **after** C
  proves the data layer; C's fetchers become A's read tools.
- **B — Grocy MCP.** Hermes would hold Grocy credentials and write
  directly; the app would stop being the guard. Best only if the goal
  is an autonomous agent outside neurokitchen, not a smarter chat
  inside it.
- **C — this document.** Smallest change that makes the product promise
  true, read-only, no new secrets, no new infrastructure.

## 15. Implementation notes (2026-12-29)

- `server/src/lib/kitchen-context.ts`: config, deterministic renderer,
  per-request GET-only builder, catalog TTL cache, `contextMessage`.
- `server/src/routes/chat.ts`: injects the snapshot as a second system
  message; logs counts/timings only; no snapshot is persisted.
- `.env.example` / README: `CHAT_CONTEXT_*` and `GROCY_CATALOG_TTL_MS`
  documented; README now states the read-only grounding and the
  remote-Hermes data-sharing implication.
- Verification: `npm test` **42/42** (5 files), server `tsc` clean,
  Vite build clean, ESLint **0 errors** (9 pre-existing warnings).
  Integration tests use loopback fake Grocy/Hermes servers and assert
  GET-only traffic, no secret/URL in the model request, no snapshot in
  persisted messages, kill-switch behavior, and honest degradation.
  Review regressions covered: explicit budget-drop marker, note-only
  shopping items, `due_soon_days` 400-fallback, delimiter/control-char
  sanitization, strict date validation, and the exact legacy persona
  on kill switch.
- Note: the Grocy instance version was not available in the sandbox;
  the `due_soon_days` parameter was verified against the upstream
  `master` OpenAPI spec. Confirm it against the live instance before
  deploying (the client can fall back to the server default).
