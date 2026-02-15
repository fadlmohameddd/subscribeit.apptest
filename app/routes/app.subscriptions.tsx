import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  cancelSubscription,
  listSubscriptionsByShop,
} from "../utils/supabase.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "active";

  const subscriptions = await listSubscriptionsByShop({
    shopDomain: session.shop,
    status,
    limit: 200,
  });

  return {
    status,
    subscriptions,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();

  const intent = formData.get("intent")?.toString();
  if (intent !== "cancel") {
    return Response.json({ ok: false, error: "Unknown intent" }, { status: 400 });
  }

  const subscriptionId = formData.get("subscriptionId")?.toString();
  if (!subscriptionId) {
    return Response.json(
      { ok: false, error: "Missing subscriptionId" },
      { status: 400 },
    );
  }

  const updated = await cancelSubscription(session.shop, subscriptionId);
  return Response.json({ ok: Boolean(updated) });
};

export default function SubscriptionsRoute() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const cancelSuccess = Boolean(
    (fetcher.data as { ok?: boolean } | undefined)?.ok,
  );

  return (
    <s-page heading="Subscriptions">
      <s-section>
        <Form method="get">
          <s-stack direction="inline" gap="base" alignItems="end">
            <div>
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue={data.status}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <button type="submit">Apply</button>
          </s-stack>
        </Form>
      </s-section>

      <s-section>
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>ID</th>
                <th style={{ textAlign: "left" }}>Status</th>
                <th style={{ textAlign: "left" }}>Next charge</th>
                <th style={{ textAlign: "left" }}>Interval</th>
                <th style={{ textAlign: "left" }}>Variant</th>
                <th style={{ textAlign: "left" }}>Customer</th>
                <th style={{ textAlign: "left" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.subscriptions.map((sub) => (
                <tr key={sub.id}>
                  <td>{sub.id}</td>
                  <td>{sub.status}</td>
                  <td>{sub.next_charge_date}</td>
                  <td>{sub.interval_days} days</td>
                  <td>{sub.variant_id}</td>
                  <td>{sub.customer_id}</td>
                  <td>
                    {sub.status === "active" ? (
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="cancel" />
                        <input
                          type="hidden"
                          name="subscriptionId"
                          value={sub.id}
                        />
                        <button type="submit">Cancel</button>
                      </fetcher.Form>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
              {data.subscriptions.length === 0 && (
                <tr>
                  <td colSpan={7}>No subscriptions found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </s-box>
      </s-section>

      {cancelSuccess && <s-paragraph>Subscription cancelled.</s-paragraph>}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
