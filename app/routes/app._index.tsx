import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  addDaysToDateString,
  countSubscriptionsByShop,
  ensureShop,
  getTodayDateString,
  listSubscriptionsByShop,
} from "../utils/supabase.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  await ensureShop(shopDomain);

  const today = getTodayDateString();
  const in7Days = addDaysToDateString(today, 7);

  const [activeCount, dueNext7Count, upcoming] = await Promise.all([
    countSubscriptionsByShop({ shopDomain, status: "active" }),
    countSubscriptionsByShop({
      shopDomain,
      status: "active",
      dueOnOrAfter: today,
      dueOnOrBefore: in7Days,
    }),
    listSubscriptionsByShop({ shopDomain, limit: 20 }),
  ]);

  return {
    shopDomain,
    activeCount,
    dueNext7Count,
    upcoming,
  };
};

export default function AppDashboard() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="SubscribeIt Dashboard">
      <s-section heading="Summary">
        <s-stack direction="inline" gap="base">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <s-paragraph>Active subscriptions: {data.activeCount}</s-paragraph>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <s-paragraph>Due in next 7 days: {data.dueNext7Count}</s-paragraph>
          </s-box>
        </s-stack>
      </s-section>

      <s-section heading="Upcoming charges (next 20)">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Next charge</th>
                <th style={{ textAlign: "left" }}>Status</th>
                <th style={{ textAlign: "left" }}>Interval</th>
                <th style={{ textAlign: "left" }}>Variant</th>
                <th style={{ textAlign: "left" }}>Customer</th>
              </tr>
            </thead>
            <tbody>
              {data.upcoming.map((sub) => (
                <tr key={sub.id}>
                  <td>{sub.next_charge_date}</td>
                  <td>{sub.status}</td>
                  <td>{sub.interval_days} days</td>
                  <td>{sub.variant_id}</td>
                  <td>{sub.customer_id}</td>
                </tr>
              ))}
              {data.upcoming.length === 0 && (
                <tr>
                  <td colSpan={5}>No subscriptions yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </s-box>
      </s-section>

      <s-section>
        <s-paragraph>
          <Link to="/app/subscriptions">Manage subscriptions</Link>
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
