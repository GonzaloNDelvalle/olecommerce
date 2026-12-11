import { db } from "@/lib/db";
import { connectorRoute, ok } from "@/modules/connector/respond";
import { stockQuery } from "@/modules/connector/stock";

export async function GET(request: Request) {
  return connectorRoute(request, async ({ url }) => {
    const skus = (url.searchParams.get("skus") ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    return ok(await stockQuery(db, skus));
  });
}
