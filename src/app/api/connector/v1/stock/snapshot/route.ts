import { db } from "@/lib/db";
import { connectorRoute, ok } from "@/modules/connector/respond";
import { stockQuery } from "@/modules/connector/stock";

export async function GET(request: Request) {
  return connectorRoute(request, async () => ok(await stockQuery(db, null)));
}
