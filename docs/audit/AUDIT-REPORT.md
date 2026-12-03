# Auditoría de OL. Indumenti: informe consolidado

**Fecha:** 3 de diciembre de 2026
**Sitio:** https://www.olindumenti.com.ar (Next.js 16, Better Auth, Prisma + Neon, Mercado Pago, Vercel)
**Rama:** `audit/full-store` (publicada en `main` hasta `8f576c3`)
**Detalle por fase:** [00](00-baseline.md) · [01](01-automated.md) · [02](02-security.md) · [03](03-payments.md) · [04](04-checkout-flow.md) · [05](05-seo-perf.md)

---

## Resumen ejecutivo

La tienda está **en condiciones técnicas de lanzarse**. No quedan hallazgos críticos ni altos que afecten a las clientas: el cobro con Mercado Pago está verificado con una compra real en la cuenta de la clienta, el stock no se puede sobrevender, los precios y el envío se calculan en el servidor y el panel de administración está protegido.

Lo que falta antes de abrir al público es **de contenido y de operación, no de código**:
1. **Los chequeos automáticos de GitHub no se ejecutan** por un bloqueo de facturación de la cuenta.
2. Hay **productos y textos de prueba publicados**, entre ellos un blazer a **$ 9** que se puede comprar.
3. Conviene **configurar el monitoreo de errores (Sentry) y el email de alertas**, para enterarse si algo falla con un pago.

| Fase | Hallazgos | Corregidos | Abiertos |
|---|---|---|---|
| 1. Barrido automático | 6 | 2 | 3 de baja prioridad (+1 se mantiene por decisión) |
| 2. Seguridad del código (OWASP) | 8 | 6 | 2 |
| 3. Pagos y webhooks | 9 | 5 | 4 |
| 4. Recorrido de compra | 10 | 4 | 3 (+3 informativos) |
| 5. SEO y rendimiento | 10 | 7 | 3 |
| Dependencias (re-chequeo del 3/12) | 9 avisos | 6 | 3, solo de desarrollo |
| **Total** | **52** | **30** | **18** |

**Pruebas automáticas:** los tests unitarios pasaron de 86 a 116. Los E2E pasaron de 9 escenarios a 30, en escritorio y celular. Incluyen compras completas contra una base de pruebas aislada en Neon (`e2e-testing`, sin datos de clientas), que nunca cobran ni envían emails reales. Última corrida: 52 pasan y 8 se saltean a propósito (los que escriben datos corren solo en escritorio).

---

## Estado por área

| Área | Estado | Lo más importante |
|---|---|---|
| Seguridad | **Bien** | Cabeceras de seguridad activas, admin con doble verificación de rol, sin secretos en el repositorio ni en el historial, errores internos ocultos a las clientas, límites de uso en las acciones públicas |
| Pagos | **Bien** | El webhook consulta el pago real a Mercado Pago y valida monto y moneda; acreditación idempotente; ya no quedan órdenes colgadas si falla el link de pago; responde rápido |
| Recorrido de compra | **Bien** | Carrito, checkout, transferencia, acreditación manual, vencimiento y concurrencia por la última unidad cubiertos por tests |
| Privacidad | **Bien** | El recibo ya no muestra DNI y el email va enmascarado; la analítica no recibe el ID de las órdenes; newsletter con doble confirmación |
| SEO técnico | **Bien** | Sitemap, `robots.txt`, canonicals, datos estructurados de tienda, producto y preguntas frecuentes |
| Rendimiento | **Aceptable** | Home en celular de 2,8 MB a 787 KB y de 6,1 a 2,4 s (medido en producción). La ficha de producto sigue en ≈3,2 s |
| Operación | **A resolver** | CI bloqueado, Sentry sin configurar, sin conciliación automática de pagos |

---

## Pendientes priorizados

### Antes de abrir al público

| # | Qué | Por qué | Quién | Esfuerzo |
|---|---|---|---|---|
| 1 | **Destrabar GitHub Actions** (Settings → Billing and plans) | Desde el 9/11 ningún cambio se verifica automáticamente; el CI existe pero no arranca | Vos | Bajo |
| 2 | **Archivar los productos de prueba**: "Blazer sastrero Ico" ($ 9), "Vestido de Prueba"; completar "Buzo canguro" | Están publicados y se pueden comprar | Admin | Bajo |
| 3 | **Corregir colecciones**: descripciones "nnnn" y "mmm", "Everiday" → "Everyday" | Se ven en la tienda y en Google | Admin | Bajo |
| 4 | **Cargar fotos reales** (hasta ~2000 px), un **video vertical** para celular y el teléfono con `+54 9 11 …` | Las fotos de muestra son de Unsplash; el celular hoy usa el video de escritorio | Admin | Medio |
| 5 | **Configurar `NEXT_PUBLIC_SENTRY_DSN` y `ADMIN_NOTIFY_EMAIL` en Vercel** | Sin ellos, un error en producción o un pago con monto distinto solo queda en los logs y nadie se entera | Vos | Bajo |

### Primeras semanas

| # | Qué | Ref. | Esfuerzo |
|---|---|---|---|
| 6 | **Conciliación de pagos**: antes de vencer una orden de Mercado Pago, que el cron consulte si tiene un pago aprobado | F3-06 | Medio |
| 7 | **Pop-up de bienvenida**: abrirlo tras unos segundos o al desplazarse (hoy tapa la pantalla a los 0,6 s, lo que Google considera intrusivo en celular) | F5-08 | Bajo, decisión de la clienta |
| 8 | **Ficha de producto en celular** (LCP 3,2 s, objetivo 2,5 s) y bloqueo por JavaScript (~1 s) | Fase 5 | Medio |
| 9 | **CSP**: revisar en la consola del navegador qué bloquearía la política completa (hoy en modo "solo reporte") y pasarla a modo bloqueo | F1-03 | Bajo |

### Mejoras de fondo

| # | Qué | Ref. |
|---|---|---|
| 10 | Guardar solo los datos necesarios del pago en `rawWebhookData` (hoy guarda email, documento y dígitos de tarjeta) | F3-08 |
| 11 | Áreas táctiles de 44 px en "Seguir comprando", "Volver al catálogo" y el pie | F4-06 |
| 12 | Decidir si la firma del webhook pasa a ser obligatoria (hoy es opcional; no permite pagos falsos porque se consulta a Mercado Pago) | F3-07 |
| 13 | Páginas inexistentes que responden 200 con `noindex` (efecto del streaming; mitigado) | F4-04, F5-09 |
| 14 | Reintegros y contracargos solo avisan por email: no reponen stock ni cambian la orden | F3-09 |
| 15 | Si algún día se sale de Vercel, revisar el límite por IP (usa `x-forwarded-for`) | OWASP-A07-001 |
| 16 | Dependencias de desarrollo: `deepmerge-ts` (requiere actualizar Prisma a una versión mayor) y `minimatch` 10 (ESLint); 3 avisos de lint | F1-01/02/06 |

**Decisión tomada:** se mantienen los dominios de fotos de muestra (Unsplash, iStock) en la configuración de imágenes mientras no estén las fotos reales (F1-04).

---

## Qué se corrigió

<details>
<summary>Detalle de las 30 correcciones</summary>

| Área | Corrección |
|---|---|
| Dependencias | `next` 16.4.2 → 16.4.6 y parches de `better-auth`, `mercadopago`, `react`, Sentry, Resend y otras; overrides para `engine.io`, `ws`, `minimatch`, `glob`, `cross-spawn` (crítica, Windows) y `effect` |
| CI | `pnpm audit --prod --audit-level=high` agregado al pipeline |
| Seguridad | Cabeceras: `frame-ancestors`, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP en modo reporte |
| Seguridad | Lecturas de órdenes y creación de preferencias fuera de los endpoints públicos; recibo sin DNI y con email enmascarado |
| Seguridad | Errores internos (Prisma, SDK de Mercado Pago) ocultos a las clientas |
| Seguridad | Límites de uso en cotización de envío, reintento de pago y arrepentimiento por email |
| Privacidad | Newsletter con doble confirmación; arrepentimiento sin envío de constancias a terceros |
| Privacidad | GA4 y Vercel Analytics sin IDs de orden; páginas de orden con `noindex` y `no-referrer` |
| Pagos | Webhook: responde sin esperar los emails, descarta IDs inválidos |
| Pagos | Preferencia con descripción, categoría y descriptor "OL INDUMENTI" en el resumen de tarjeta |
| Pagos | Aviso al arrancar si producción usa modo de prueba o credenciales `TEST-` |
| Compra | Si falla el link de pago, la orden se cancela y libera el stock al instante; el email de confirmación sale solo con el link listo |
| Checkout | `useWatch` y guard de hidratación (el compilador de React optimiza el formulario) |
| Rendimiento | Video de campaña diferido, sin foto original duplicada; carrusel escalonado; Sentry solo con DSN; una sola precarga en la ficha |
| SEO | Imagen para compartir en categorías y colecciones; descripción automática si la cargada es de relleno; enlace de Instagram limpio |
| Tests | Suite E2E con base aislada, seed de pruebas y salvaguardas que impiden escribir en producción |

</details>

---

## Cómo correr las pruebas

```bash
pnpm typecheck && pnpm lint && pnpm test
```

```bash
pnpm test:e2e
```

Con `.env.e2e` (no versionado) apuntando a la rama `e2e-testing` de Neon, los E2E compilan su propio build en `.next-e2e` y habilitan las compras completas. Sin ese archivo corren solo las pruebas de lectura. Si la rama queda vacía: `pnpm db:seed:e2e` y después `pnpm db:seed` con el entorno de `.env.e2e`.

---

## Después del lanzamiento

1. Dar de alta el sitio en **Google Search Console** y enviar el sitemap.
2. Crear el **Perfil de Empresa de Google** (Leandro N. Alem 657).
3. A las dos o tres semanas, revisar las métricas reales en **Vercel Speed Insights**.
4. Repetir `pnpm audit` cada mes: en dos días aparecieron 9 avisos nuevos.

## Límites de esta auditoría

- Revisión estática del código más pruebas automáticas; no es un test de penetración.
- No se vio la configuración completa de Vercel, Neon ni Cloudinary, ni los valores de las variables de entorno de producción.
- La aprobación de un pago por webhook se verificó con la compra real de la clienta, no con un test automático (requiere la API de Mercado Pago).
- Rendimiento medido en laboratorio (celular emulado). Faltan datos de visitas reales.
