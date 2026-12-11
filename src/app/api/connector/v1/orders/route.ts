import { db } from "@/lib/db";
import { paidOrdersSince } from "@/modules/connector/feed";
import { connectorRoute, fail, ok } from "@/modules/connector/respond";

export async function GET(request: Request) {
  return connectorRoute(request, async ({ url }) => {
    const since = new Date(url.searchParams.get("paidSince") ?? "");
    if (Number.isNaN(since.getTime())) return fail(400, "INVALID_PAYLOAD", "paidSince inválido");
    return ok(await paidOrdersSince(db, since));
  });
}
