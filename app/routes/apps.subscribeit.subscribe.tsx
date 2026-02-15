import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { createSubscription, ensureShop } from "../utils/supabase.server";

const ALLOWED_INTERVALS = new Set([7, 14, 30, 45, 60]);

export const action = async ({ request }: ActionFunctionArgs) => {
  const appProxyContext = await authenticate.public.appProxy(request);

  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
  }

  const payload = (await request.json()) as {
    shop?: string;
    customer_id?: string;
    variant_id?: string;
    interval_days?: number;
  };

  if (!payload.customer_id) {
    return Response.json({ ok: false, error: "customer_id is required" }, { status: 401 });
  }

  const shopFromSession = appProxyContext.session?.shop;
  const requestedShop = payload.shop?.trim().toLowerCase();
  const shopDomain = shopFromSession ?? requestedShop;

  if (!shopDomain) {
    return Response.json({ ok: false, error: "shop is required" }, { status: 400 });
  }

  if (shopFromSession && requestedShop && shopFromSession !== requestedShop) {
    return Response.json(
      { ok: false, error: "shop mismatch" },
      { status: 400 },
    );
  }

  if (!payload.variant_id) {
    return Response.json({ ok: false, error: "variant_id is required" }, { status: 400 });
  }

  const intervalDays = Number(payload.interval_days);
  if (!ALLOWED_INTERVALS.has(intervalDays)) {
    return Response.json(
      { ok: false, error: "interval_days must be one of 7/14/30/45/60" },
      { status: 400 },
    );
  }

  await ensureShop(shopDomain);
  const subscription = await createSubscription({
    shopDomain,
    customerId: payload.customer_id,
    variantId: payload.variant_id,
    intervalDays,
  });

  return Response.json({
    ok: true,
    subscription_id: subscription?.id ?? null,
  });
};
