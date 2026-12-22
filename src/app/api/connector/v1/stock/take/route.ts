import { connectorRoute } from "@/modules/connector/respond";
import { stockTake } from "@/modules/connector/stock";

export async function POST(request: Request) {
  return connectorRoute(request, ({ tx, body, later }) => stockTake(tx!, body, later));
}
