import { connectorRoute } from "@/modules/connector/respond";
import { stockAdjust } from "@/modules/connector/stock";

export async function POST(request: Request) {
  return connectorRoute(request, ({ tx, body, later }) => stockAdjust(tx!, body, later));
}
