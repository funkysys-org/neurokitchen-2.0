/* eslint-disable @typescript-eslint/no-explicit-any -- Grocy JSON is
   an external, version-varying shape; the mapping helpers intentionally
   narrow it from `any` at the boundary. */
// Phase 2-C — read-only Grocy context for the chat bridge.
//
// The kitchen snapshot is built per request, serialized to a bounded
// text block, and injected as a system message. It is never persisted
// and never contains the Grocy URL or API key.

import { grocyFetch } from '../grocy-client';

export interface KitchenStockItem {
  productId: number;
  name: string;
  amount: number;
  unit?: string;
  bestBefore?: string | null;
}

export interface KitchenMissingItem {
  name: string;
  amountMissing: number;
}

export interface KitchenShoppingItem {
  listId: number;
  listName?: string;
  name: string;
  amount: number;
  note?: string | null;
}

export interface KitchenRecipe {
  id: number;
  name: string;
  needFulfilled: boolean;
  missingCount: number;
}

export interface KitchenData {
  stock: KitchenStockItem[];
  due: KitchenStockItem[];
  overdue: KitchenStockItem[];
  expired: KitchenStockItem[];
  missing: KitchenMissingItem[];
  shopping: KitchenShoppingItem[];
  recipes: KitchenRecipe[];
}

export interface KitchenSnapshot {
  generatedAt: string;
  partial: boolean;
  unavailable: string[];
  text: string;
  stats: {
    stock: number;
    due: number;
    overdue: number;
    expired: number;
    missing: number;
    shoppingList: number;
    recipesReady: number;
    recipesAlmost: number;
    chars: number;
    truncated: boolean;
  };
}

export interface ContextConfig {
  enabled: boolean;
  budgetChars: number;
  timeoutMs: number;
  dueSoonDays: number;
  catalogTtlMs: number;
}

export type KitchenContextResult =
  | { kind: 'disabled' }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'snapshot'; snapshot: KitchenSnapshot };

const DEFAULT_BUDGET_CHARS = 12000;
const DEFAULT_TIMEOUT_MS = 4000;
const DEFAULT_DUE_SOON_DAYS = 5;
const DEFAULT_CATALOG_TTL_MS = 300000;

export function contextConfigFromEnv(env: NodeJS.ProcessEnv): ContextConfig {
  const flag = (env.CHAT_CONTEXT_ENABLED ?? 'true').toLowerCase();
  const num = (raw: string | undefined, fallback: number, min: number) => {
    const n = Number(raw);
    return Number.isFinite(n) && n >= min ? n : fallback;
  };
  return {
    enabled: !['false', '0', 'no', 'off'].includes(flag),
    budgetChars: num(env.CHAT_CONTEXT_BUDGET_CHARS, DEFAULT_BUDGET_CHARS, 200),
    timeoutMs: num(env.CHAT_CONTEXT_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 50),
    dueSoonDays: num(env.CHAT_CONTEXT_DUE_SOON_DAYS, DEFAULT_DUE_SOON_DAYS, 1),
    catalogTtlMs: num(env.GROCY_CATALOG_TTL_MS, DEFAULT_CATALOG_TTL_MS, 0),
  };
}

function cleanText(value: string): string {
  let printable = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const isControl =
      code < 32 ||
      (code >= 127 && code <= 159) ||
      code === 0x2028 ||
      code === 0x2029;
    printable += isControl ? ' ' : ch;
  }
  return printable
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatQuantity(amount: number, unit?: string): string {
  return unit ? `${amount} ${cleanText(unit)}` : `${amount}`;
}

function relativeDay(date: string, today: string): string {
  const dayMs = 86400000;
  const diff = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      dayMs
  );
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return '1 day ago';
  if (diff > 1) return `in ${diff} days`;
  return `${Math.abs(diff)} days ago`;
}

function byDateThenName(
  a: KitchenStockItem,
  b: KitchenStockItem
): number {
  const ad = safeDate(a.bestBefore) ?? '9999-12-31';
  const bd = safeDate(b.bestBefore) ?? '9999-12-31';
  return ad === bd ? a.name.localeCompare(b.name) : ad.localeCompare(bd);
}

function stockLine(item: KitchenStockItem, today: string): string {
  const base = `- ${cleanText(item.name)}: ${formatQuantity(item.amount, item.unit)}`;
  const date = safeDate(item.bestBefore);
  if (!date) return base;
  return `${base}, best before ${date} (${relativeDay(date, today)})`;
}

const CAPS = {
  expired: 15,
  due: 25,
  missing: 20,
  shoppingPerList: 25,
  recipes: 10,
  stock: 40,
};

const EMPTY_KITCHEN =
  'The kitchen currently has no stock, no shopping-list items and no recipe data.';

export function renderSnapshot(
  data: KitchenData,
  opts: {
    now: Date;
    budgetChars: number;
    generatedAt?: string;
    partial?: boolean;
    unavailable?: string[];
  }
): KitchenSnapshot {
  const generatedAt = opts.generatedAt ?? opts.now.toISOString();
  const today = opts.now.toISOString().slice(0, 10);
  const partial = opts.partial ?? false;
  const unavailable = opts.unavailable ?? [];
  const partialSuffix = partial
    ? ` — PARTIAL: unavailable=${unavailable.join(',') || 'unknown'}`
    : '';
  const header = `[KITCHEN SNAPSHOT — generated ${generatedAt} — READ ONLY${partialSuffix}]`;
  const todayLine = `TODAY: ${today}`;
  const footer = '[/KITCHEN SNAPSHOT]';
  const sections: string[] = [];
  let truncated = false;

  const assemble = (secs: string[]): string => {
    const parts = [header, todayLine];
    if (secs.length > 0) parts.push('', secs.join('\n\n'));
    parts.push(footer);
    return parts.join('\n');
  };

  // 1. Expired / overdue (highest-value section first).
  const expiredAll = [...data.overdue, ...data.expired].sort(byDateThenName);
  if (expiredAll.length > 0) {
    const shown = expiredAll.slice(0, CAPS.expired);
    const lines = [
      'EXPIRED / OVERDUE',
      ...shown.map((i) => stockLine(i, today)),
    ];
    if (expiredAll.length > shown.length) {
      lines.push(`…and ${expiredAll.length - shown.length} more`);
      truncated = true;
    }
    sections.push(lines.join('\n'));
  }

  // 2. Due soon.
  const due = [...data.due].sort(byDateThenName);
  if (due.length > 0) {
    const shown = due.slice(0, CAPS.due);
    const lines = [
      'EXPIRING / DUE',
      ...shown.map((i) => stockLine(i, today)),
    ];
    if (due.length > shown.length) {
      lines.push(`…and ${due.length - shown.length} more`);
      truncated = true;
    }
    sections.push(lines.join('\n'));
  }

  // 3. Below minimum stock.
  if (data.missing.length > 0) {
    const shown = data.missing.slice(0, CAPS.missing);
    const lines = [
      'MISSING (below minimum stock)',
      ...shown.map(
        (i) => `- ${cleanText(i.name)}: missing ${i.amountMissing}`
      ),
    ];
    if (data.missing.length > shown.length) {
      lines.push(`…and ${data.missing.length - shown.length} more`);
      truncated = true;
    }
    sections.push(lines.join('\n'));
  }

  // 4. Shopping lists (grouped, order preserved).
  if (data.shopping.length > 0) {
    const groups = new Map<
      number,
      { name?: string; items: KitchenShoppingItem[] }
    >();
    for (const item of data.shopping) {
      const group = groups.get(item.listId) ?? {
        name: item.listName,
        items: [],
      };
      group.items.push(item);
      groups.set(item.listId, group);
    }
    for (const [listId, group] of Array.from(groups.entries())) {
      const title = group.name
        ? `SHOPPING LIST "${cleanText(group.name)}" (id ${listId})`
        : `SHOPPING LIST (id ${listId})`;
      const shown = group.items.slice(0, CAPS.shoppingPerList);
      const lines = [
        title,
        ...shown.map((i) => {
          if (!i.name) {
            return `- ${cleanText(i.note ?? '')}`;
          }
          const amount = i.amount > 0 ? ` ×${i.amount}` : '';
          const note = i.note ? ` — note: ${cleanText(i.note)}` : '';
          return `- ${cleanText(i.name)}${amount}${note}`;
        }),
      ];
      if (group.items.length > shown.length) {
        lines.push(`…and ${group.items.length - shown.length} more`);
        truncated = true;
      }
      sections.push(lines.join('\n'));
    }
  }

  // 5. Recipe fulfillment.
  const ready = data.recipes
    .filter((r) => r.needFulfilled)
    .sort((a, b) => a.name.localeCompare(b.name));
  const almost = data.recipes
    .filter(
      (r) => !r.needFulfilled && r.missingCount >= 1 && r.missingCount <= 2
    )
    .sort(
      (a, b) =>
        a.missingCount - b.missingCount || a.name.localeCompare(b.name)
    );
  if (ready.length + almost.length > 0) {
    const lines = ['RECIPES'];
    const shownReady = ready.slice(0, CAPS.recipes);
    const shownAlmost = almost.slice(0, CAPS.recipes);
    if (shownReady.length > 0) {
      lines.push(
        `- Ready now: ${shownReady
          .map((r) => cleanText(r.name))
          .join(', ')} (${ready.length})`
      );
    }
    if (shownAlmost.length > 0) {
      lines.push(
        `- Missing 1–2 products: ${shownAlmost
          .map((r) => `${cleanText(r.name)} (${r.missingCount})`)
          .join(', ')}`
      );
    }
    if (
      ready.length > shownReady.length ||
      almost.length > shownAlmost.length
    ) {
      lines.push('…more recipes not shown');
      truncated = true;
    }
    sections.push(lines.join('\n'));
  }

  // 6. Stock (trimmed/dropped first when the budget is tight).
  if (data.stock.length > 0) {
    const shown = data.stock.slice(0, CAPS.stock);
    const noun = data.stock.length === 1 ? 'product' : 'products';
    const lines = [
      `STOCK (${data.stock.length} ${noun}, showing ${shown.length})`,
      ...shown.map(
        (i) => `- ${cleanText(i.name)}: ${formatQuantity(i.amount, i.unit)}`
      ),
    ];
    if (data.stock.length > shown.length) {
      lines.push(`…and ${data.stock.length - shown.length} more products`);
      truncated = true;
    }
    sections.push(lines.join('\n'));
  }

  if (sections.length === 0) {
    sections.push(EMPTY_KITCHEN);
  }

  // Budget enforcement: drop lowest-value sections first, then trim
  // lines, then (pathological) hard-trim. The closing tag is preserved
  // and every omission is explicit in the prompt.
  let finalSections = [...sections];
  let text = assemble(finalSections);
  if (text.length > opts.budgetChars) {
    truncated = true;
    let dropped = 0;
    const markerFor = (n: number) =>
      `…[${n} section${n === 1 ? '' : 's'} omitted to fit budget]`;

    while (
      finalSections.length > 1 &&
      assemble(finalSections).length > opts.budgetChars
    ) {
      finalSections.pop();
      dropped++;
    }

    if (
      finalSections.length === 1 &&
      assemble(finalSections).length > opts.budgetChars
    ) {
      const lines = finalSections[0].split('\n');
      const title = lines.shift() as string;
      const kept = [title];
      for (const line of lines) {
        const candidate = assemble([[...kept, line].join('\n')]);
        if (candidate.length + '\n…[truncated]'.length > opts.budgetChars) {
          break;
        }
        kept.push(line);
      }
      kept.push('…[truncated]');
      finalSections = [kept.join('\n')];
    }

    if (assemble(finalSections).length > opts.budgetChars) {
      finalSections = [];
      dropped++;
    }

    if (dropped > 0) {
      let marker = markerFor(dropped);
      while (
        finalSections.length > 0 &&
        assemble([...finalSections, marker]).length > opts.budgetChars
      ) {
        finalSections.pop();
        dropped++;
        marker = markerFor(dropped);
      }
      finalSections.push(marker);
    }

    text = assemble(finalSections);
    if (text.length > opts.budgetChars) {
      const room = Math.max(
        0,
        opts.budgetChars - footer.length - '\n…[truncated]\n'.length
      );
      text = `${text.slice(0, room)}\n…[truncated]\n${footer}`;
    }
  }

  return {
    generatedAt,
    partial: opts.partial ?? false,
    unavailable: opts.unavailable ?? [],
    text,
    stats: {
      stock: data.stock.length,
      due: data.due.length,
      overdue: data.overdue.length,
      expired: data.expired.length,
      missing: data.missing.length,
      shoppingList: data.shopping.length,
      recipesReady: ready.length,
      recipesAlmost: almost.length,
      chars: text.length,
      truncated,
    },
  };
}


// ── Fetch layer ──────────────────────────────────────────────────────

export interface HttpFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}

export interface HttpFetchInit {
  method?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export type HttpFetch = (
  url: string,
  init?: HttpFetchInit
) => Promise<HttpFetchResponse>;

interface Catalog {
  products: Map<number, { name: string; quId: number }>;
  units: Map<number, { name: string; plural?: string }>;
  recipes: Map<number, string>;
  shoppingLists: Map<number, string>;
}

const catalogCache = new Map<string, { at: number; data: Catalog }>();

export function clearKitchenCatalogCache(): void {
  catalogCache.clear();
}

function emptyCatalog(): Catalog {
  return {
    products: new Map(),
    units: new Map(),
    recipes: new Map(),
    shoppingLists: new Map(),
  };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function truthy(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

function safeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // Grocy uses 2999-12-31 for "no expiry".
  if (date.startsWith('2999-')) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    return null;
  }
  return date;
}

function normalizeDate(raw: unknown): string | null {
  return safeDate(raw);
}

function mapStock(raw: unknown, units: Catalog['units']): KitchenStockItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row: any) => {
    const product = row?.product ?? {};
    const productId = num(row?.product_id ?? product?.id);
    const name =
      typeof product?.name === 'string'
        ? product.name
        : `Product #${productId}`;
    const amount =
      truthy(row?.is_aggregated_amount) && row?.amount_aggregated != null
        ? num(row.amount_aggregated)
        : num(row?.amount);
    const quId = num(product?.qu_id_stock);
    const unit = units.get(quId);
    const unitName = unit
      ? amount === 1
        ? unit.name
        : unit.plural || unit.name
      : undefined;
    return {
      productId,
      name,
      amount,
      unit: unitName,
      bestBefore: normalizeDate(row?.best_before_date),
    };
  });
}

function mapMissing(raw: unknown): KitchenMissingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row: any) => ({
      name: typeof row?.name === 'string' ? row.name : '',
      amountMissing: num(row?.amount_missing),
    }))
    .filter((row) => row.name.length > 0);
}

function mapShopping(raw: unknown, catalog: Catalog): KitchenShoppingItem[] {
  if (!Array.isArray(raw)) return [];
  const out: KitchenShoppingItem[] = [];
  for (const row of raw as any[]) {
    const listId = num(row?.shopping_list_id);
    const note = typeof row?.note === 'string' ? row.note : null;
    const rawProductId = row?.product_id;
    const productId = rawProductId == null ? 0 : num(rawProductId);
    if (productId === 0) {
      // Grocy note-only items carry no product: render the note, not
      // a fake "Product #0".
      if (!note || note.trim().length === 0) continue;
      out.push({
        listId,
        listName: catalog.shoppingLists.get(listId),
        name: '',
        amount: 0,
        note,
      });
      continue;
    }
    const product = catalog.products.get(productId);
    out.push({
      listId,
      listName: catalog.shoppingLists.get(listId),
      name: product?.name ?? `Product #${productId}`,
      amount: num(row?.amount),
      note,
    });
  }
  return out;
}

function mapRecipes(
  raw: unknown,
  recipeNames: Catalog['recipes']
): KitchenRecipe[] {
  if (!Array.isArray(raw)) return [];
  const out: KitchenRecipe[] = [];
  for (const row of raw as any[]) {
    const id = num(row?.recipe_id);
    const name = recipeNames.get(id);
    if (!name) continue;
    out.push({
      id,
      name,
      needFulfilled: truthy(row?.need_fulfilled),
      missingCount: num(row?.missing_products_count),
    });
  }
  return out;
}

async function loadCatalog(
  getJson: (path: string) => Promise<any>,
  baseUrl: string,
  ttlMs: number,
  nowMs: number
): Promise<{ data: Catalog; stale: boolean }> {
  const cached = catalogCache.get(baseUrl);
  if (cached && ttlMs > 0 && nowMs - cached.at < ttlMs) {
    return { data: cached.data, stale: false };
  }

  const [productsR, unitsR, recipesR, listsR] = await Promise.allSettled([
    getJson('/objects/products'),
    getJson('/objects/quantity_units'),
    getJson('/objects/recipes'),
    getJson('/objects/shopping_lists'),
  ]);

  if (
    productsR.status === 'rejected' ||
    unitsR.status === 'rejected' ||
    recipesR.status === 'rejected' ||
    listsR.status === 'rejected'
  ) {
    if (cached) return { data: cached.data, stale: true };
    throw new Error('catalog unavailable');
  }

  const data = emptyCatalog();
  for (const row of (productsR.value as any[]) ?? []) {
    const id = num(row?.id);
    if (id > 0 && typeof row?.name === 'string') {
      data.products.set(id, { name: row.name, quId: num(row?.qu_id_stock) });
    }
  }
  for (const row of (unitsR.value as any[]) ?? []) {
    const id = num(row?.id);
    if (id > 0 && typeof row?.name === 'string') {
      data.units.set(id, {
        name: row.name,
        plural:
          typeof row?.name_plural === 'string' ? row.name_plural : undefined,
      });
    }
  }
  for (const row of (recipesR.value as any[]) ?? []) {
    const id = num(row?.id);
    if (id > 0 && typeof row?.name === 'string') {
      data.recipes.set(id, row.name);
    }
  }
  for (const row of (listsR.value as any[]) ?? []) {
    const id = num(row?.id);
    if (id > 0 && typeof row?.name === 'string') {
      data.shoppingLists.set(id, row.name);
    }
  }

  catalogCache.set(baseUrl, { at: nowMs, data });
  return { data, stale: false };
}

export interface BuildKitchenContextOptions {
  env?: NodeJS.ProcessEnv;
  now?: Date;
  baseUrl?: string;
  apiKey?: string;
  fetchImpl?: HttpFetch;
}

export async function buildKitchenContext(
  opts: BuildKitchenContextOptions = {}
): Promise<KitchenContextResult> {
  const env = opts.env ?? process.env;
  const config = contextConfigFromEnv(env);
  if (!config.enabled) return { kind: 'disabled' };

  const baseUrl = (opts.baseUrl ?? env.GROCY_BASE_URL ?? '').replace(
    /\/+$/,
    ''
  );
  const apiKey = opts.apiKey ?? env.GROCY_API_KEY ?? '';
  if (!baseUrl || !apiKey) {
    return { kind: 'unavailable', reason: 'not configured' };
  }

  const now = opts.now ?? new Date();
  const fetchImpl: HttpFetch =
    opts.fetchImpl ??
    ((url, init) => grocyFetch(url, init as any) as unknown as Promise<HttpFetchResponse>);

  const controller = new AbortController();
  let timedOut = false;
  const abortTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.timeoutMs);
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    deadlineTimer = setTimeout(
      () => reject(new Error('timeout')),
      config.timeoutMs
    );
  });

  const getJson = async (path: string): Promise<any> => {
    const res = await fetchImpl(`${baseUrl}/api${path}`, {
      method: 'GET',
      headers: {
        'GROCY-API-KEY': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  // Grocy version drift: master uses due_soon_days; older releases used
  // expiring_days (or reject the parameter). On HTTP 400, retry without
  // the query string so the server default applies.
  const getVolatile = async (): Promise<any> => {
    try {
      return await getJson(
        `/stock/volatile?due_soon_days=${config.dueSoonDays}`
      );
    } catch (err) {
      if ((err as { status?: number }).status === 400) {
        return getJson('/stock/volatile');
      }
      throw err;
    }
  };

  try {
    return await Promise.race([
      (async (): Promise<KitchenContextResult> => {
        const [stockR, volatileR, shoppingR, fulfillmentR, catalogR] =
          await Promise.allSettled([
            getJson('/stock'),
            getVolatile(),
            getJson('/objects/shopping_list'),
            getJson('/recipes/fulfillment'),
            loadCatalog(getJson, baseUrl, config.catalogTtlMs, now.getTime()),
          ]);

        const core = [stockR, volatileR, shoppingR, fulfillmentR];
        const coreFailed = core.filter((r) => r.status === 'rejected').length;
        if (coreFailed === core.length) {
          return {
            kind: 'unavailable',
            reason: timedOut ? 'timeout' : 'all sources failed',
          };
        }

        const unavailable: string[] = [];
        if (stockR.status === 'rejected') unavailable.push('stock');
        if (volatileR.status === 'rejected') unavailable.push('volatile');
        if (shoppingR.status === 'rejected') unavailable.push('shopping_list');
        if (fulfillmentR.status === 'rejected') {
          unavailable.push('fulfillment');
        }

        let catalog = emptyCatalog();
        if (catalogR.status === 'fulfilled') {
          catalog = catalogR.value.data;
          if (catalogR.value.stale) unavailable.push('catalog');
        } else {
          unavailable.push('catalog');
        }

        const volatile = volatileR.status === 'fulfilled' ? volatileR.value : {};
        const data: KitchenData = {
          stock:
            stockR.status === 'fulfilled'
              ? mapStock(stockR.value, catalog.units)
              : [],
          due:
            volatileR.status === 'fulfilled'
              ? mapStock(volatile?.due_products, catalog.units)
              : [],
          overdue:
            volatileR.status === 'fulfilled'
              ? mapStock(volatile?.overdue_products, catalog.units)
              : [],
          expired:
            volatileR.status === 'fulfilled'
              ? mapStock(volatile?.expired_products, catalog.units)
              : [],
          missing:
            volatileR.status === 'fulfilled'
              ? mapMissing(volatile?.missing_products)
              : [],
          shopping:
            shoppingR.status === 'fulfilled'
              ? mapShopping(shoppingR.value, catalog)
              : [],
          recipes:
            fulfillmentR.status === 'fulfilled'
              ? mapRecipes(fulfillmentR.value, catalog.recipes)
              : [],
        };

        const snapshot = renderSnapshot(data, {
          now,
          budgetChars: config.budgetChars,
          partial: unavailable.length > 0,
          unavailable,
        });
        return { kind: 'snapshot', snapshot };
      })(),
      deadline,
    ]);
  } catch {
    return { kind: 'unavailable', reason: timedOut ? 'timeout' : 'error' };
  } finally {
    clearTimeout(abortTimer);
    if (deadlineTimer) clearTimeout(deadlineTimer);
  }
}

export function contextMessage(
  result: KitchenContextResult
): string | null {
  if (result.kind === 'disabled') return null;
  if (result.kind === 'unavailable') {
    return `KITCHEN DATA UNAVAILABLE (reason: ${result.reason}). Do not invent kitchen data.`;
  }
  return result.snapshot.text;
}
