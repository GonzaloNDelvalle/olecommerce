import { upsertProduct } from "@/modules/connector/catalog";
import { connectorRoute } from "@/modules/connector/respond";

export async function PUT(request: Request, { params }: { params: Promise<{ externalKey: string }> }) {
  const { externalKey } = await params;
  return connectorRoute(request, ({ tx, body, later }) => upsertProduct(tx!, decodeURIComponent(externalKey), body, later));
}
