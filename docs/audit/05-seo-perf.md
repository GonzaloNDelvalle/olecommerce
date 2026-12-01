# Fase 5: SEO técnico y rendimiento (2026-12-01)

**Alcance:** el sitio publicado `https://www.olindumenti.com.ar` (25 URLs del sitemap más páginas de error y parametrizadas) y el código.
**Método:** rastreo propio de cabeceras, `robots.txt`, sitemap, metadatos y datos estructurados; medición de laboratorio con Playwright (celular emulado: CPU 4× más lenta, 1,6 Mbps, 150 ms de latencia; escritorio sin límites).
**No medido:** datos reales de usuarios (Core Web Vitals de campo, INP), Search Console, certificado TLS, IndexNow (no implementado).

## Estado por categoría
| Categoría | Estado | Notas |
|---|---|---|
| Rastreo | Bien | `robots.txt` y sitemap correctos; redirecciones a `https://www` en un salto (308) |
| Indexación | Bien, con observaciones | Canonicals correctos; privadas con `noindex`. Soft 404 en productos y categorías inexistentes |
| Seguridad (cabeceras) | Bien | Las de la Fase 1 están activas en producción |
| URLs | Bien | Limpias y descriptivas |
| Móvil | Aceptable | Pop-up modal inmediato (ver F5-08); áreas táctiles chicas (F4-06) |
| Datos estructurados | Bien | `ClothingStore`, `WebSite`, `Product` con oferta, envío y devoluciones, `BreadcrumbList`, `FAQPage` |
| Rendimiento | Home mejorada; resto sin cambios | Ver tabla |
| Renderizado | Bien | Contenido en el HTML del servidor |

## Rendimiento en celular (laboratorio), medido en producción

"Antes": una medición sobre el sitio publicado en `4820f26`. "Después": mediana de tres mediciones sobre el sitio publicado en `8f576c3` (con una pasada previa de calentamiento).

| Página | Peso antes → después | LCP antes → después | TBT antes → después |
|---|---|---|---|
| Home | **2.792 → 787 KB** | **6,1 → 2,4 s** | 1,35 → 1,06 s |
| Tienda | 748 → 684 KB | 2,6 → 2,8 s | 0,85 → 0,91 s |
| Ficha | 680 → 615 KB | 3,3 → 3,2 s | 0,91 → 1,24 s |
| Categoría | 546 → 482 KB | 2,6 → 2,6 s | 0,80 → 1,07 s |

**Lectura honesta**
- La mejora de la **home está confirmada** en la web real y coincide con la estimación local (815 KB, 2,35 s).
- En las demás páginas **el LCP no cambió**: la estimación local (1,6 a 1,7 s en tienda y categoría) fue **optimista** y no se repite en producción. Solo bajaron unos 60 KB (Sentry).
- El **TBT no mejoró**; la variación entre corridas (0,75 a 1,6 s) es mayor que la diferencia. Queda pendiente.
- Dispersión: en una de las tres corridas el LCP subió a 3,4–4,0 s en tienda, ficha y categoría.
- La ficha (3,2 s) sigue por encima del objetivo de 2,5 s; tienda y categoría, apenas por encima.
- CLS: entre 0 y 0,033 (límite 0,1). El salto de 0,033 en la home apareció en 2 corridas y no se reprodujo en 4 intentos de diagnóstico.

**Escritorio** (tres corridas): LCP entre 0,5 y 1,7 s en las cuatro páginas, TBT ≤ 0,12 s, CLS ≤ 0,03. Peso de la home: 2.927 → 922 KB.

**Verificado en producción:** el video no se pide al cargar, arranca al llegar a la sección, sin errores de JavaScript, y Sentry ya no viaja en el paquete.

## Hallazgos y correcciones

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| F5-01 | **Alta** | El video de campaña se descargaba entero (1,5 MB) al entrar, aunque está más abajo, y en celular se pedía antes de saber el tamaño de pantalla. | Corregido: se pide al acercarse a la sección. |
| F5-02 | Media | El `poster` del video descargaba la foto original (429 KB) que ya se cargaba optimizada. | Corregido: se quitó el `poster`. |
| F5-03 | Media | La librería de Sentry viajaba a cada visita **sin DSN configurado** (no hacía nada). | Corregido: se descarga solo si hay `NEXT_PUBLIC_SENTRY_DSN`. |
| F5-04 | Baja | Las tres imágenes del carrusel competían durante la carga inicial. | Corregido: la 2.ª y 3.ª se piden después. |
| F5-05 | Baja | En escritorio la ficha precargaba dos versiones de la foto principal. | Corregido. |
| F5-06 | Baja | Categorías y colecciones sin imagen para compartir en redes. | Corregido: foto propia o imagen de marca. |
| F5-07 | Baja | Dos colecciones publicaban como descripción "nnnn" y "mmm"; el enlace de Instagram en los datos estructurados llevaba parámetros de rastreo. | Corregido en código (descripción automática si el texto tiene menos de 40 caracteres; enlace limpio). El texto visible en la página se corrige en el admin. |
| F5-08 | Media | El **pop-up de bienvenida** se abre como modal a los 600 ms, también en celular. Google considera "intersticial intrusivo" un diálogo que tapa el contenido al llegar, y puede afectar el posicionamiento móvil. | Abierto (decisión de producto): abrirlo tras unos segundos o al desplazarse, o como franja inferior pequeña. |
| F5-09 | Baja | Productos y categorías inexistentes responden 200 con `noindex` (streaming). | Abierto, mitigado. |
| F5-10 | Info | El video de campaña en celular usa la versión de escritorio (1920 px) porque no hay video vertical cargado. | Cargar un video vertical desde el admin. |

## Contenido a corregir antes del lanzamiento (desde el admin)
- Archivar **"Vestido de Prueba"** y **"Blazer sastrero Ico"** (publicado a **$ 9**).
- **"Buzo canguro"**: descripción de relleno ("etc etc").
- Colecciones con descripción **"nnnn"** y **"mmm"**; el nombre **"Everiday Items"** tiene un error ("Everyday") y no coincide con su URL (`otono-invierno-2026`).
- Reemplazar las fotos de muestra (Unsplash) por las reales, con buena resolución pero sin pasar de ~2000 px de lado.
- Teléfono sin prefijo internacional: cargarlo como `+54 9 11 …`.

## Después del lanzamiento
1. Dar de alta el sitio en **Google Search Console** y enviar el sitemap.
2. Crear el **Perfil de Empresa de Google** (local en Leandro N. Alem 657).
3. Revisar Core Web Vitals reales en Vercel Speed Insights a las dos o tres semanas.
