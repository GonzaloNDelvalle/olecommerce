import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { isStoreOpenForProxy } from "@/modules/settings/store-access";
import { canUseStore, COMING_SOON_PATH, isGatedStorePath } from "@/modules/settings/store-gate";

/**
 * En Next.js 16, `middleware.ts` fue reemplazado por `proxy.ts` (runtime Node.js).
 *
 * 1. Redirige con 301 las URLs viejas de categoría (`/productos?categoria=x`)
 *    a su página propia (`/categoria/x`), conservando el resto de los filtros.
 * 2. Protege las páginas del Backoffice bajo `/admin/:path*` exigiendo una
 *    sesión de Better Auth con rol ADMIN. Es solo la primera capa: cada Server
 *    Action del admin vuelve a validar con `requireAdmin()`.
 * 3. Modo "Próximamente": con la tienda cerrada desde el panel, el público ve
 *    `/proximamente` en cualquier página de la tienda (sin cambiar la URL) y
 *    las cuentas ADMIN ven la tienda completa. El checkout vuelve a validarlo
 *    en el servidor. La API (webhooks, conector, cron, login) nunca pasa por acá.
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return protectAdmin(request);
  }

  if (pathname === "/productos") {
    const category = searchParams.get("categoria")?.trim();
    if (category) {
      const target = new URL(`/categoria/${encodeURIComponent(category)}`, request.nextUrl.origin);
      for (const [key, value] of searchParams) {
        if (key !== "categoria" && key !== "pagina") target.searchParams.set(key, value);
      }
      return NextResponse.redirect(target, 301);
    }
  }

  if (!isGatedStorePath(pathname) || (await isStoreOpenForProxy())) {
    return NextResponse.next();
  }

  const session = await auth.api.getSession({ headers: request.headers });
  const response = canUseStore(false, session?.user.role)
    ? NextResponse.next()
    : NextResponse.rewrite(new URL(COMING_SOON_PATH, request.nextUrl.origin));
  // Mientras está cerrada, nada de la tienda se indexa (ni lo que ve la dueña).
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

async function protectAdmin(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    const loginUrl = new URL("/login", request.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (session.user.role !== "ADMIN") {
    return NextResponse.redirect(new URL("/", request.nextUrl.origin));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    // Páginas de la tienda (modo Próximamente). Quedan afuera la API, los
    // archivos de Next, los archivos con extensión (robots.txt, sitemap.xml,
    // imágenes) y las imágenes generadas (opengraph-image, icon, apple-icon).
    "/((?!api/|_next/|admin|opengraph-image|twitter-image|apple-icon|icon|manifest|.*\\.[^/]+$).*)",
  ],
};
