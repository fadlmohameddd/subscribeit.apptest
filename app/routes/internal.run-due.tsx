import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { apiVersion } from "../shopify.server";
import {
  advanceSubscriptionNextChargeDate,
  getTodayDateString,
  listDueSubscriptions,
} from "../utils/supabase.server";

type DraftOrderResult = {
  id: string;
};

function toShopifyGid(type: "ProductVariant" | "Customer", id: string) {
  if (id.startsWith("gid://")) {
    return id;
  }

  return `gid://shopify/${type}/${id}`;
}

async function createDraftOrder(input: {
  shopDomain: string;
  accessToken: string;
  customerId: string;
  variantId: string;
}) {
  const endpoint = `https://${input.shopDomain}/admin/api/${apiVersion}/graphql.json`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": input.accessToken,
    },
    body: JSON.stringify({
      query: `#graphql
        mutation DraftOrderCreate($input: DraftOrderInput!) {
          draftOrderCreate(input: $input) {
            draftOrder {
              id
            }
            userErrors {
              field
              message
            }
          }
        }
      `,
      variables: {
        input: {
          customerId: toShopifyGid("Customer", input.customerId),
          lineItems: [
            {
              variantId: toShopifyGid("ProductVariant", input.variantId),
              quantity: 1,
            },
          ],
        },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Shopify API error: ${response.status} ${text}`);
  }

  const json = (await response.json()) as {
    data?: {
      draftOrderCreate?: {
        draftOrder?: DraftOrderResult | null;
        userErrors?: Array<{ field?: string[]; message: string }>;
      };
    };
    errors?: Array<{ message: string }>;
  };

  const topLevelErrors = json.errors ?? [];
  if (topLevelErrors.length > 0) {
    throw new Error(`GraphQL error: ${topLevelErrors.map((e) => e.message).join(", ")}`);
  }

  const payload = json.data?.draftOrderCreate;
  const userErrors = payload?.userErrors ?? [];
  if (userErrors.length > 0) {
    throw new Error(
      `draftOrderCreate userErrors: ${userErrors
        .map((e) => e.message)
        .join(", ")}`,
    );
  }

  if (!payload?.draftOrder?.id) {
    throw new Error("draftOrderCreate returned no draft order ID");
  }

  return payload.draftOrder;
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
  }

  const expectedSecret = process.env.CRON_SECRET;
  const incomingSecret = request.headers.get("x-cron-secret");

  if (!expectedSecret || incomingSecret !== expectedSecret) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const today = getTodayDateString();
  const dueSubscriptions = await listDueSubscriptions(today);

  const results = {
    totalDue: dueSubscriptions.length,
    processed: 0,
    succeeded: 0,
    failed: 0,
    errors: [] as Array<{ subscriptionId: string; shopDomain: string; error: string }>,
  };

  for (const sub of dueSubscriptions) {
    results.processed += 1;

    try {
      const offlineSession = await db.session.findFirst({
        where: {
          shop: sub.shop_domain,
          isOnline: false,
        },
      });

      if (!offlineSession?.accessToken) {
        throw new Error("No offline session/access token found for shop");
      }

      await createDraftOrder({
        shopDomain: sub.shop_domain,
        accessToken: offlineSession.accessToken,
        customerId: sub.customer_id,
        variantId: sub.variant_id,
      });

      await advanceSubscriptionNextChargeDate({
        subscriptionId: sub.id,
        intervalDays: sub.interval_days,
        baseDate: today,
      });

      results.succeeded += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("run-due failed", {
        subscriptionId: sub.id,
        shopDomain: sub.shop_domain,
        error: message,
      });
      results.failed += 1;
      results.errors.push({
        subscriptionId: sub.id,
        shopDomain: sub.shop_domain,
        error: message,
      });
    }
  }

  return Response.json({ ok: true, ...results });
};
