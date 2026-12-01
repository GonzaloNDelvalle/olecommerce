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
| Rendimiento | **Mejorado en esta fase** | Ver tabla |
| Renderizado | Bien | Contenido en el HTML del servidor |

## Rendimiento en celular (laboratorio)
| Página | Peso antes → después | LCP antes → después |
|---|---|---|
| Home | **2.792 KB → 815 KB** | **6,1 s → 2,35 s** |
| Tienda | 748 → 747 KB | 2,6 → 1,7 s |
| Ficha | 680 → 657 KB | 3,3 → 3,1 s |
| Categoría | 546 → 517 KB | 2,6 → 1,6 s |

CLS 0 en todas. **Comparación orientativa:** el "antes" se midió contra el sitio publicado y el "después" contra un build local con los cambios; el tiempo de respuesta del servidor difiere (≈0,3 s contra 0,16 s) y la home publicada tardó 3 s en responder en esa medición (en cinco pedidos posteriores, 0,2 s). El peso transferido sí es comparable en líneas generales. Conviene repetir la medición sobre producción después del deploy.
**TBT** (bloqueo del hilo principal): 0,8 a 1,3 s antes; en el build local dio valores mayores, no comparables porque el servidor corría en la misma máquina. Queda como pendiente a medir en producción.
Escritorio, antes de los cambios: LCP < 1 s en las cuatro páginas.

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
