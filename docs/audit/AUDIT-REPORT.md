# Auditoría de OL. Indumenti: informe consolidado

**Fecha:** 3 de diciembre de 2026
**Sitio:** https://www.olindumenti.com.ar (Next.js 16, Better Auth, Prisma + Neon, Mercado Pago, Vercel)
**Rama:** `audit/full-store` (publicada en `main` hasta `827eba5`)
**Actualizado:** 3/12/2026, con el seguimiento de los pendientes (ver [Seguimiento](#seguimiento-del-312))
**Detalle por fase:** [00](00-baseline.md) · [01](01-automated.md) · [02](02-security.md) · [03](03-payments.md) · [04](04-checkout-flow.md) · [05](05-seo-perf.md)

---

## Resumen ejecutivo

La tienda está **en condiciones técnicas de lanzarse**. No quedan hallazgos críticos ni altos que afecten a las clientas: el cobro con Mercado Pago está verificado con una compra real en la cuenta de la clienta, el stock no se puede sobrevender, los precios y el envío se calculan en el servidor y el panel de administración está protegido.

Lo único que falta antes de abrir al público es **de contenido, a cargo de la clienta**: hay **productos y textos de prueba publicados**, entre ellos un blazer a **$ 9** que se puede comprar, y faltan las fotos reales.

La operación quedó resuelta el 3/12: Sentry y el email de alertas están configurados, y los chequeos automáticos se corren a mano antes de cada cambio (GitHub Actions sigue bloqueado por decisión). También se resolvieron los cuatro pendientes de las primeras semanas.

| Fase | Hallazgos | Corregidos | Abiertos |
|---|---|---|---|
| 1. Barrido automático | 6 | 3 | 2 de baja prioridad (+1 se mantiene por decisión) |
| 2. Seguridad del código (OWASP) | 8 | 6 | 2 |
| 3. Pagos y webhooks | 9 | 7 | 2 |
| 4. Recorrido de compra | 10 | 5 | 2 (+3 informativos) |
| 5. SEO y rendimiento | 10 | 8 | 2 |
| Dependencias (re-chequeo del 3/12) | 9 avisos | 6 | 3, solo de desarrollo |
| **Total** | **52** | **35** | **13** |

**Pruebas automáticas:** los tests unitarios pasaron de 86 a 123. Los E2E pasaron de 9 escenarios a 31, en escritorio y celular. Incluyen compras completas contra una base de pruebas aislada en Neon (`e2e-testing`, sin datos de clientas), que nunca cobran ni envían emails reales. Última corrida (Fase 7): 53 pasan y 9 se saltean a propósito (los que escriben datos corren solo en escritorio).

---

## Estado por área

| Área | Estado | Lo más importante |
|---|---|---|
| Seguridad | **Bien** | Cabeceras de seguridad activas y CSP completa en modo bloqueo, admin con doble verificación de rol, sin secretos en el repositorio ni en el historial, errores internos ocultos a las clientas, límites de uso en las acciones públicas |
| Pagos | **Bien** | El webhook consulta el pago real a Mercado Pago y valida monto y moneda; acreditación idempotente; ya no quedan órdenes colgadas si falla el link de pago; responde rápido; el cron concilia con Mercado Pago antes de vencer una orden |
| Recorrido de compra | **Bien** | Carrito, checkout, transferencia, acreditación manual, vencimiento y concurrencia por la última unidad cubiertos por tests |
| Privacidad | **Bien** | El recibo ya no muestra DNI y el email va enmascarado; la analítica no recibe el ID de las órdenes; newsletter con doble confirmación |
| SEO técnico | **Bien** | Sitemap, `robots.txt`, canonicals, datos estructurados de tienda, producto y preguntas frecuentes |
| Rendimiento | **Bien** | Home en celular de 2,8 MB a 787 KB y de 6,1 a 2,4 s; ficha de producto de 3,2 a 2,44 s (medido en producción, laboratorio). Faltan datos de visitas reales |
| Operación | **Bien** | Sentry y email de alertas configurados; conciliación de pagos diaria; chequeos locales antes de cada cambio en lugar del CI |

---

## Pendientes priorizados

### Antes de abrir al público

| # | Qué | Por qué | Quién | Esfuerzo |
|---|---|---|---|---|
| 1 | ~~Destrabar GitHub Actions~~ | **Decidido 3/12:** sigue bloqueado; antes de cada cambio se corren `pnpm typecheck`, `pnpm lint` y `pnpm test` a mano (y `pnpm test:e2e` si toca checkout o pagos) | Vos | ✅ |
| 2 | **Archivar los productos de prueba**: "Blazer sastrero Ico" ($ 9), "Vestido de Prueba"; completar "Buzo canguro" | Están publicados y se pueden comprar | Admin | Bajo |
| 3 | **Corregir colecciones**: descripciones "nnnn" y "mmm", "Everiday" → "Everyday" | Se ven en la tienda y en Google | Admin | Bajo |
| 4 | **Cargar fotos reales** (hasta ~2000 px), un **video vertical** para celular y el teléfono con `+54 9 11 …` | Las fotos de muestra son de Unsplash; el celular hoy usa el video de escritorio | Admin | Medio |
| 5 | ~~Configurar `NEXT_PUBLIC_SENTRY_DSN` y `ADMIN_NOTIFY_EMAIL` en Vercel~~ | **Hecho 3/12:** verificado en producción que Sentry recibe datos (respuesta 200) | Vos | ✅ |

### Primeras semanas

Todos resueltos el 3/12 (detalle en [Seguimiento](#seguimiento-del-312)).

| # | Qué | Ref. | Estado |
|---|---|---|---|
| 6 | ~~Conciliación de pagos~~ | F3-06 | ✅ `ed0b65f` |
| 7 | ~~Pop-up de bienvenida diferido~~ (10 s o una pantalla de desplazamiento; la clienta puede pedir otro tiempo) | F5-08 | ✅ `ab11ad3` |
| 8 | ~~Ficha de producto en celular~~: LCP 3,2 → 2,44 s | Fase 5 | ✅ `827eba5` |
| 9 | ~~CSP en modo bloqueo~~ | F1-03 | ✅ `f9463cb` |

### Mejoras de fondo

| # | Qué | Ref. |
|---|---|---|
| 10 | ~~Guardar solo los datos necesarios del pago en `rawWebhookData`~~ ✅ Fase 7 (los pagos ya guardados conservan el detalle completo: ver Fase 7) | F3-08 |
| 11 | ~~Áreas táctiles de 44 px en "Seguir comprando", "Volver al catálogo" y el pie~~ ✅ Fase 7 | F4-06 |
| 12 | Decidir si la firma del webhook pasa a ser obligatoria (hoy es opcional; no permite pagos falsos porque se consulta a Mercado Pago) | F3-07 |
| 13 | Páginas inexistentes que responden 200 con `noindex` (efecto del streaming; mitigado) | F4-04, F5-09 |
| 14 | Reintegros y contracargos solo avisan por email: no reponen stock ni cambian la orden | F3-09 |
| 15 | Si algún día se sale de Vercel, revisar el límite por IP (usa `x-forwarded-for`) | OWASP-A07-001 |
| 16 | Dependencias de desarrollo: `deepmerge-ts` (requiere actualizar Prisma a una versión mayor) y `minimatch` 10 (ESLint). Los avisos de lint quedaron en 0 en la Fase 7 | F1-01/02 |

**Decisiones tomadas:** GitHub Actions queda bloqueado y se reemplaza por chequeos locales antes de cada cambio. Se mantienen los dominios de fotos de muestra (Unsplash, iStock) en la configuración de imágenes y en la CSP mientras no estén las fotos reales (F1-04).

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

## Seguimiento del 3/12

| Pendiente | Qué se hizo | Verificación |
|---|---|---|
| Conciliación de pagos (F3-06) | El cron diario (`/api/cron/expire-orders`, 9:00 UTC) consulta en Mercado Pago los pagos de cada orden pendiente cuyo link venció, antes de vencerla. Un pago aprobado se acredita con la misma lógica del webhook (ahora compartida en `mercadopago-payment-sync.ts`); un cupón de efectivo pendiente mantiene la reserva; si Mercado Pago no responde, esa orden no se vence en esa corrida | Tests unitarios de la elección del pago y E2E del cron. La consulta real a Mercado Pago se confirma en la primera corrida: en los logs de Vercel, `reconcileFailed` debe estar vacío |
| CSP (F1-03) | Se revisaron 10 páginas en producción con la política en "solo reporte": la única violación era la prueba de `eval` de Zod, desactivada (`jitless`). La política completa pasó a bloqueo; incluye los dominios de Google Analytics por si se activa | Cabecera publicada y sin bloqueos en la consola en home, catálogo, ficha, checkout y contacto. **Si se suma un servicio externo, hay que agregar su dominio en `next.config.ts`** |
| Pop-up (F5-08) | Se abre a los 10 s o al bajar una pantalla, lo que pase primero | Test E2E: no aparece al llegar, sí al desplazarse |
| Ficha de producto | Las fichas se prerenderizan (`generateStaticParams`): Vercel las sirve desde caché sin esperar la base. El stock se refresca cada minuto y al reservar o liberar stock del producto | Celular emulado (CPU 4×, 1,6 Mbps, 150 ms), mediana de 3 corridas: **LCP 2,44 s** (antes 3,2), TBT 0,44 s (antes 1,24; varía mucho), 669 KB |

## Fase 7: correcciones finales (3/12)

Los cuatro pendientes de las primeras semanas ya estaban resueltos en el seguimiento del 3/12. La Fase 7 cerró las mejoras de fondo que se resuelven con código:

| Ref. | Corrección |
|---|---|
| F3-08 | El pago se guarda como un **resumen** (estado, montos, medio, cuotas, fechas, IDs). Ya no se guardan email, documento, teléfono ni dígitos de tarjeta. Test que lo verifica. |
| F4-06 | Áreas táctiles de 44 px: flecha "Seguir comprando" del checkout, "Volver al catálogo" y enlaces del pie, sin mover el diseño. En celular la flecha ahora tiene nombre para lectores de pantalla (antes no tenía ninguno). |
| F1-06 | Formularios de producto del admin con `useWatch` y un import sin uso eliminado: **0 avisos de lint**. Nuevo test E2E del formulario (precio final y SKU sugerido en vivo). |

**Pendiente de decisión:** los pagos ya registrados en producción conservan el detalle completo de Mercado Pago. Se pueden recortar con una consulta única sobre la base; no se hizo sin autorización.

**Quedan abiertos, por decisión o por bajo impacto:** firma obligatoria del webhook (#12), páginas inexistentes con HTTP 200 (#13), reintegros sin reponer stock (#14), límite por IP fuera de Vercel (#15) y dos dependencias de desarrollo (#16).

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

1. Revisar el log del cron del día siguiente a cada cambio en pagos (`reconciledOrderNumbers` y `reconcileFailed`).
2. Dar de alta el sitio en **Google Search Console** y enviar el sitemap.
3. Crear el **Perfil de Empresa de Google** (Leandro N. Alem 657).
4. A las dos o tres semanas, revisar las métricas reales en **Vercel Speed Insights**.
5. Repetir `pnpm audit` cada mes: en dos días aparecieron 9 avisos nuevos.

## Límites de esta auditoría

- Revisión estática del código más pruebas automáticas; no es un test de penetración.
- No se vio la configuración completa de Vercel, Neon ni Cloudinary, ni los valores de las variables de entorno de producción.
- La aprobación de un pago por webhook se verificó con la compra real de la clienta, no con un test automático (requiere la API de Mercado Pago).
- Rendimiento medido en laboratorio (celular emulado). Faltan datos de visitas reales.
