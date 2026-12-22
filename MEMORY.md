# MEMORY.md — OL. Indumenti (resumen para arrancar sesiones)

Actualizado: 2026-12-11. Leer esto primero; detalle en `README.md`, `DESIGN.md`, `docs/audit/AUDIT-REPORT.md`, `docs/hoja-de-ruta-ecommerce.md`.

## Qué es
Ecommerce de indumentaria femenina (Argentina) en producción: https://www.olindumenti.com.ar. Catálogo con variantes talle/color, checkout (Mercado Pago, transferencia, efectivo en local), envíos, cuentas, panel `/admin`.

## Stack
Next.js 16.4 (App Router, `cacheComponents`, `proxy.ts` en vez de middleware) · React 19 · TypeScript · Prisma 6 + Neon (Postgres) · Better Auth · Mercado Pago · Cloudinary · Resend + React Email · Tailwind 4 + Motion · Sentry · Vercel (región gru1) · pnpm. **AGENTS.md: leer `node_modules/next/dist/docs/` antes de usar APIs de Next.**

## Estructura
`src/app/(shop)` tienda · `(admin)/admin` panel · `api/` webhook MP + cron. Lógica por dominio en `src/modules/{orders,products,admin,auth,coupons,content,legal,newsletter,settings,seo}`. Infra en `src/lib`. Emails en `src/emails`. Tests: Vitest (`*.test.ts`) y Playwright en `e2e/`.

## Reglas de trabajo (importantes)
- **GitHub Actions está bloqueado por decisión**: el hook `.githooks/pre-push` corre typecheck+lint+test en cada push (activar en un clon nuevo con `pnpm hooks:install`; saltear con `SKIP_CHECKS=1`). Si se toca checkout/pagos/órdenes, correr también `pnpm test:e2e`.
- La `DATABASE_URL` del `.env` es **producción**: no aplicar migraciones ni escribir datos sin avisar. Desde 19/12/2026 la build de Vercel corre `prisma migrate deploy` **solo en producción** (`scripts/migrate-on-deploy.mjs`, usa DIRECT_URL): mergear a main aplica las migraciones; las vistas previas no migran (comparten la base de prod). Revisar cada migración antes de mergear. E2E usa rama Neon aislada (`.env.e2e`). `db:seed` y `admin:create` se cancelan salvo contra esa base o con `ALLOW_PROD_DB=yes` (`scripts/db-guard.ts`). Falta crear una rama Neon de desarrollo.
- Diseño: seguir `DESIGN.md` (tokens ink/espresso/chocolate/caramel/sand/cream/paper; Cormorant Garamond + Plus Jakarta Sans; áreas táctiles ≥44px). Sin hex sueltos.
- Si se suma un servicio externo (pixel, chat, mapa), agregar su dominio a la CSP en `next.config.ts`.
- Tras cada deploy, verificar la web publicada (una vez el CSS salió sin tema por caché de build).
- Textos del usuario en español rioplatense; código/commits en inglés (conventional commits).

## Estado
- Envíos: Andreani vía Envia.com (cotización en vivo, sucursales, etiquetas y webhook de seguimiento); si Envia falla, tarifario Andreani 2026. Zipnova se quitó (Andreani solo en su plan pago).
- Auditoría 3/12/2026: 52 hallazgos, 35 corregidos, sin críticos. 123 tests unitarios, 31 escenarios E2E.
- **Contenido aún de prueba** (la clienta lo reemplaza): blazer "Ico" a $9, "Vestido de Prueba", colecciones "nnnn"/"mmm"/"Everiday", fotos de Unsplash. Ignorar precios/descripciones al revisar.
- Pagos ya registrados en prod son de prueba; no se recortan.

## Pendientes abiertos conocidos
Firma del webhook MP opcional (#12) · 404 con HTTP 200 (#13) · reintegros/contracargos no reponen stock (#14) · límite por IP depende de `x-forwarded-for` (#15) · deps dev (`deepmerge-ts`, `minimatch`) · three/R3F y columnas viejas (`combinable`, `campaignEyebrow`, `heroVideoUrl`, `sizeGuideUrl`) sin uso · feriados en horas hábiles · limpieza periódica de `shipping_webhook_events`.

## Revisión UX/Dev/Usuaria 2026-12-11
Envío gratis ya unificado en $100.000 y color/talle verificados ficha→carrito→checkout (OK). Resuelto: hook pre-push y guarda de base. Abierto: rama Neon de desarrollo (necesita cuenta del dueño), medios de pago/cuotas en footer y checkout, checkout largo sin opción de invitada, envío "—" hasta cargar CP, reintegros sin reponer stock (#14).

## Conector con el sistema de gestión (rama `feat/system-connector`, 12/12/2026, sin aplicar en producción)
Contrato: repo `sistemaDeGestion`, `docs/conector.md`. Código en `src/modules/connector/` y `src/app/api/connector/v1/*` (stock/take, stock/adjust, stock, stock/snapshot, products/{key}, orders) + `/api/cron/connector-outbox`. Todo apagado salvo `CONNECTOR_ENABLED=true` + `CONNECTOR_SECRET` (≥32, igual que el sistema) + `CONNECTOR_SYSTEM_URL`; `CRON_SECRET` ya existe. Eventos `order.paid` (webhook MP, conciliación y aprobación manual), `order.refunded` y `order.paid_without_stock` se anotan en `connector_events` dentro de la transacción y se envían con `after()` + cron externo. Con el conector activo, el admin no edita stock, precio, descuento ni variantes de productos con `externalKey`.
**Antes de activar**: aplicar la migración `20261212020000_connector` (aditiva) en Neon, cargar las variables en Vercel, y probar contra una rama Neon de desarrollo (no hay pruebas de integración con base: solo unitarias).
**Pendiente**: usar `ProductVariant.cashPrice` (precio de transferencia por variante) en tienda, carrito y checkout; hoy se guarda pero la tienda sigue con el % global (15). Aviso en el admin de "gestionado por el sistema".


## Subcategorías con nombre repetido (17/12/2026, rama `fix/subcategory-slug`)
El slug de categoría es único en toda la tienda. Una subcategoría cuyo nombre ya usa otra categoría toma el slug de su principal como prefijo ("Short" dentro de "Denim" → `denim-short`), en el admin y en el conector (`src/modules/admin/category-slug.ts`). Dentro de una misma principal no puede haber dos subcategorías con el mismo nombre.

## Acceso al sistema de gestión desde el admin (17/12/2026, rama `feat/admin-system-link`, sin publicar)
Botón "Sistema de gestión" en el pie del menú del admin y en la barra superior. Sale de `MANAGEMENT_SYSTEM_URL` o, si falta, de `CONNECTOR_SYSTEM_URL` (`getManagementSystemUrl` en `src/lib/app-url.ts`). Las cuentas de admin siguen separadas: para que olindumenti@gmail.com sea admin de la web hay que correr `admin:create` contra producción (con `ALLOW_PROD_DB=yes`).

## Acceso al panel desde Mi cuenta (17/12/2026, rama `feat/account-admin-shortcut`)
Si la cuenta es ADMIN activa, `/mi-cuenta` muestra "Panel de la tienda" con "Entrar al panel" (/admin) y "Ir al sistema de gestión". Después del login sin callbackUrl se llega a `/mi-cuenta`, así la clienta no escribe /admin. Solo es un atajo: el proxy y `requireAdmin()` siguen protegiendo el panel.

## Modo Próximamente (19/12/2026, rama `feat/store-coming-soon`)
Interruptor "Tienda abierta / cerrada" en `/admin` y `/admin/configuracion` (`StoreAccessCard`), guardado en `store_settings.store_open` (migración aditiva `20261219120000_store_open`, abierta por defecto). Cerrada: el proxy reescribe cualquier página de la tienda a `/proximamente` (logo, Instagram, link "Acceso para la tienda") con `X-Robots-Tag: noindex`, salvo para cuentas ADMIN; el checkout y el reintento de pago lo vuelven a validar. Quedan abiertos `/login`, recuperar/restablecer contraseña, verificar email, `/admin` y toda `/api` (webhook MP, conector, cron). El proxy guarda el estado 10 s por instancia. `storeOpen` se lee aparte (`store-access.ts`) y se omite en `readStoreSettings`, así una base sin la columna sigue andando (abierta) y el interruptor avisa que falta la migración.
