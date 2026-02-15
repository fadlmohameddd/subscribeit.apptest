import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { cancelSubscription } from "../utils/supabase.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const appProxyContext = await authenticate.public.appProxy(request);

  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
  }

  const payload = (await request.json()) as {
    shop?: string;
    subscription_id?: string;
  };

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

  if (!payload.subscription_id) {
    return Response.json(
      { ok: false, error: "subscription_id is required" },
      { status: 400 },
    );
  }

  await cancelSubscription(shopDomain, payload.subscription_id);

  return Response.json({ ok: true });
};
