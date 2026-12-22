import { Prisma } from "@prisma/client";
import { verifySignature } from "./signing";
import { connectorEnabled, connectorSecret } from "./config";
import { db } from "@/lib/db";

export type Reply = { status: number; body: unknown };

export const ok = (body: unknown): Reply => ({ status: 200, body });
export const fail = (status: number, code: string, message: string, details?: unknown): Reply => ({
  status,
  body: { error: { code, message, ...(details === undefined ? {} : { details }) } },
});

/** Corta la transacción devolviendo la respuesta de error (se hace rollback de todo lo escrito). */
export class Abort extends Error {
  constructor(readonly reply: Reply) {
    super(`abort ${reply.status}`);
  }
}

const json = (r: Reply) => Response.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });

/**
 * Envoltorio de cada ruta del conector: valida firma y hora, y para los pedidos que escriben
 * (POST/PUT) aplica idempotencia por `X-Connector-Event-Id`: el efecto y el resultado guardado
 * se confirman juntos, y un reenvío recibe la misma respuesta sin repetir el efecto.
 */
export async function connectorRoute(
  request: Request,
  handler: (ctx: { body: unknown; url: URL; tx: Prisma.TransactionClient | null; later: (fn: () => Promise<unknown>) => void }) => Promise<Reply>
): Promise<Response> {
  const secret = connectorSecret();
  if (!connectorEnabled() || !secret) return json(fail(503, "INTERNAL", "Conector apagado"));

  const url = new URL(request.url);
  const raw = request.method === "GET" ? "" : await request.text();
  const signedText = request.method === "GET" ? url.pathname + url.search : raw;
  const verdict = verifySignature({
    secret,
    timestamp: request.headers.get("x-connector-timestamp"),
    signature: request.headers.get("x-connector-signature"),
    signedText,
  });
  if (verdict !== "ok") return json(fail(401, verdict, "Firma u hora inválidas"));

  const laterFns: (() => Promise<unknown>)[] = [];
  const later = (fn: () => Promise<unknown>) => void laterFns.push(fn);
  const runLater = () => Promise.allSettled(laterFns.map((f) => f())).then(() => undefined);

  if (request.method === "GET") return json(await handler({ body: null, url, tx: null, later }));

  const eventId = request.headers.get("x-connector-event-id")?.trim() ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return json(fail(400, "INVALID_PAYLOAD", "Falta X-Connector-Event-Id"));
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json(fail(400, "INVALID_PAYLOAD", "JSON inválido"));
  }

  const stored = await db.connectorInbound.findUnique({ where: { eventId } });
  if (stored && stored.status) return json({ status: stored.status, body: stored.response });

  let reply: Reply;
  try {
    reply = await db.$transaction(async (tx) => {
      // La fila nace primero: un reenvío simultáneo espera acá y después lee el resultado guardado.
      await tx.connectorInbound.create({ data: { eventId, status: 0, response: {} } });
      const r = await handler({ body, url, tx, later });
      if (r.status !== 200) throw new Abort(r);
      await tx.connectorInbound.update({ where: { eventId }, data: { status: r.status, response: r.body as Prisma.InputJsonValue } });
      return r;
    });
  } catch (e) {
    if (e instanceof Abort) {
      reply = e.reply;
      await db.connectorInbound
        .upsert({ where: { eventId }, create: { eventId, status: reply.status, response: reply.body as Prisma.InputJsonValue }, update: {} })
        .catch(() => undefined);
    } else if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const again = await db.connectorInbound.findUnique({ where: { eventId } });
      reply = again && again.status ? { status: again.status, body: again.response } : fail(409, "INTERNAL", "Pedido en curso, reintentá");
    } else {
      console.error("[connector] error", e);
      reply = fail(500, "INTERNAL", "Error interno");
    }
  }
  if (reply.status === 200) await runLater();
  return json(reply);
}
