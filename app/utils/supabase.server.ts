const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

type SubscriptionStatus = "active" | "cancelled";

export type SubscriptionRow = {
  id: string;
  shop_domain: string;
  customer_id: string;
  variant_id: string;
  interval_days: number;
  next_charge_date: string;
  status: SubscriptionStatus;
  created_at: string;
};

type ShopRow = {
  id: string;
  shop_domain: string;
  billing_status: string | null;
  created_at: string;
};

type RestMethod = "GET" | "POST" | "PATCH";

function assertSupabaseEnv() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
}

function addDays(dateStr: string, days: number) {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeShopDomain(shopDomain: string) {
  return shopDomain.trim().toLowerCase();
}

async function supabaseRest<T>(
  table: string,
  method: RestMethod,
  options: {
    params?: URLSearchParams;
    body?: unknown;
    prefer?: string;
    select?: string;
    head?: boolean;
    extraHeaders?: Record<string, string>;
  } = {},
): Promise<{ data: T; headers: Headers }> {
  assertSupabaseEnv();

  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  if (options.params) {
    for (const [key, value] of options.params.entries()) {
      url.searchParams.set(key, value);
    }
  }
  if (options.select && !url.searchParams.has("select")) {
    url.searchParams.set("select", options.select);
  }

  const headers: Record<string, string> = {
    apikey: SUPABASE_SERVICE_ROLE_KEY as string,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    ...options.extraHeaders,
  };

  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  const response = await fetch(url.toString(), {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Supabase ${table} ${method} failed: ${response.status} ${text}`);
  }

  if (response.status === 204) {
    return { data: [] as T, headers: response.headers };
  }

  const text = await response.text();
  const json = text ? (JSON.parse(text) as T) : ([] as T);
  return { data: json, headers: response.headers };
}

export function getSupabaseAdmin() {
  assertSupabaseEnv();

  return {
    rest: supabaseRest,
  };
}

export async function ensureShop(shopDomain: string) {
  const client = getSupabaseAdmin();
  const shop = normalizeShopDomain(shopDomain);

  const { data } = await client.rest<ShopRow[]>("shops", "POST", {
    body: [{ shop_domain: shop }],
    prefer: "resolution=merge-duplicates,return=representation",
    select: "id,shop_domain,billing_status,created_at",
  });

  return data[0] ?? null;
}

export async function createSubscription(input: {
  shopDomain: string;
  customerId: string;
  variantId: string;
  intervalDays: number;
}) {
  const client = getSupabaseAdmin();
  const shop = normalizeShopDomain(input.shopDomain);
  const today = getTodayDateString();

  const { data } = await client.rest<SubscriptionRow[]>("subscriptions", "POST", {
    body: [
      {
        shop_domain: shop,
        customer_id: input.customerId,
        variant_id: input.variantId,
        interval_days: input.intervalDays,
        next_charge_date: addDays(today, input.intervalDays),
        status: "active",
      },
    ],
    prefer: "return=representation",
    select:
      "id,shop_domain,customer_id,variant_id,interval_days,next_charge_date,status,created_at",
  });

  return data[0] ?? null;
}

export async function cancelSubscription(shopDomain: string, subscriptionId: string) {
  const client = getSupabaseAdmin();
  const shop = normalizeShopDomain(shopDomain);

  const params = new URLSearchParams({
    id: `eq.${subscriptionId}`,
    shop_domain: `eq.${shop}`,
  });

  const { data } = await client.rest<SubscriptionRow[]>("subscriptions", "PATCH", {
    params,
    body: { status: "cancelled" },
    prefer: "return=representation",
    select:
      "id,shop_domain,customer_id,variant_id,interval_days,next_charge_date,status,created_at",
  });

  return data[0] ?? null;
}

export async function listSubscriptionsByShop(input: {
  shopDomain: string;
  status?: string;
  limit?: number;
  offset?: number;
}) {
  const client = getSupabaseAdmin();
  const shop = normalizeShopDomain(input.shopDomain);
  const params = new URLSearchParams({
    shop_domain: `eq.${shop}`,
    order: "next_charge_date.asc",
    limit: String(input.limit ?? 20),
    offset: String(input.offset ?? 0),
  });

  if (input.status && input.status !== "all") {
    params.set("status", `eq.${input.status}`);
  }

  const { data } = await client.rest<SubscriptionRow[]>("subscriptions", "GET", {
    params,
    select:
      "id,shop_domain,customer_id,variant_id,interval_days,next_charge_date,status,created_at",
  });

  return data;
}

export async function countSubscriptionsByShop(input: {
  shopDomain: string;
  status?: string;
  dueOnOrBefore?: string;
  dueOnOrAfter?: string;
}) {
  const client = getSupabaseAdmin();
  const shop = normalizeShopDomain(input.shopDomain);

  const params = new URLSearchParams({
    shop_domain: `eq.${shop}`,
  });

  if (input.status) {
    params.set("status", `eq.${input.status}`);
  }
  if (input.dueOnOrBefore) {
    params.set("next_charge_date", `lte.${input.dueOnOrBefore}`);
  }
  if (input.dueOnOrAfter) {
    params.set("next_charge_date", `gte.${input.dueOnOrAfter}`);
  }

  const { headers } = await client.rest<SubscriptionRow[]>("subscriptions", "GET", {
    params,
    select: "id",
    extraHeaders: {
      Prefer: "count=exact",
      Range: "0-0",
    },
  });

  const contentRange = headers.get("content-range") ?? "0-0/0";
  const total = Number(contentRange.split("/")[1] ?? 0);
  return Number.isNaN(total) ? 0 : total;
}

export async function listDueSubscriptions(asOfDate: string) {
  const client = getSupabaseAdmin();
  const params = new URLSearchParams({
    status: "eq.active",
    next_charge_date: `lte.${asOfDate}`,
    order: "next_charge_date.asc",
    limit: "500",
  });

  const { data } = await client.rest<SubscriptionRow[]>("subscriptions", "GET", {
    params,
    select:
      "id,shop_domain,customer_id,variant_id,interval_days,next_charge_date,status,created_at",
  });

  return data;
}

export async function advanceSubscriptionNextChargeDate(input: {
  subscriptionId: string;
  intervalDays: number;
  baseDate: string;
}) {
  const client = getSupabaseAdmin();
  const nextDate = addDays(input.baseDate, input.intervalDays);
  const params = new URLSearchParams({ id: `eq.${input.subscriptionId}` });

  await client.rest<SubscriptionRow[]>("subscriptions", "PATCH", {
    params,
    body: { next_charge_date: nextDate },
    prefer: "return=minimal",
  });

  return nextDate;
}

export function addDaysToDateString(dateStr: string, days: number) {
  return addDays(dateStr, days);
}
