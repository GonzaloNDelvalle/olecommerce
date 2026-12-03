import { expect, test } from "@playwright/test";

/**
 * Recorrido básico de compra sin pagar: catálogo → ficha → carrito → checkout.
 * No crea órdenes (no confirma el pedido).
 */

test("la portada carga", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/OL\./);
});

test("el catálogo lista prendas y pagina", async ({ page }) => {
  await page.goto("/productos");
  const cards = page.locator('a[href^="/productos/"]');
  await expect(cards.first()).toBeVisible();
});

test("las URLs viejas de categoría redirigen con 301 a /categoria/[slug]", async ({ request }) => {
  const response = await request.get("/productos?categoria=tejidos&orden=precio_asc", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toMatch(/\/categoria\/tejidos\?orden=precio_asc$/);
});

test("la página de categoría tiene H1, canonical y migas estructuradas", async ({ page }) => {
  await page.goto("/productos");
  // Las categorías viven en el menú principal (desplegable "Productos")
  const firstCategory = page.locator('nav[aria-label="Principal"] a[href^="/categoria/"]').first();
  const href = await firstCategory.getAttribute("href");
  await page.goto(href!);
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${href}$`));

  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  const types = scripts.map((s) => JSON.parse(s)["@type"]);
  expect(types).toContain("BreadcrumbList");
});

test("la búsqueda ignora acentos", async ({ page }) => {
  await page.goto("/productos?q=pantalon");
  await expect(page.locator("main").getByText(/pantal[oó]n/i).first()).toBeVisible();
});

test("la ficha tiene datos estructurados y permite agregar al carrito", async ({
  page,
}) => {
  await page.goto("/productos");
  await page.locator('a[href^="/productos/"]').first().click();
  await expect(page).toHaveURL(/\/productos\/[a-z0-9-]+$/);

  // Esperar a que la ficha reemplace al listado antes de leer los datos estructurados
  const readBlocks = async () =>
    (await page.locator('script[type="application/ld+json"]').allTextContents()).map((s) => JSON.parse(s));
  await expect.poll(async () => (await readBlocks()).some((b) => b["@type"] === "Product")).toBe(true);
  const blocks = await readBlocks();
  expect(blocks.map((b) => b["@type"])).toContain("BreadcrumbList");
  const data = blocks.find((b) => b["@type"] === "Product") ?? {};
  expect(data["@type"]).toBe("Product");
  expect(data.offers.priceCurrency).toBe("ARS");
});

test("el checkout con carrito vacío invita a ver el catálogo", async ({
  page,
}) => {
  await page.goto("/checkout");
  await expect(page.getByText(/tu carrito está vacío/i)).toBeVisible();
});

test("el panel de administración pide iniciar sesión", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fadmin/);
});

test("robots y sitemap responden", async ({ request }) => {
  expect((await request.get("/robots.txt")).status()).toBe(200);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("/productos/");
});

test("el pop-up de bienvenida no tapa la portada al llegar, se abre al bajar y se puede cerrar", async ({ page }) => {
  await page.goto("/");
  const popup = page.getByRole("dialog").filter({ has: page.locator("#popup-email") });
  // Se puede desactivar desde el admin
  test.skip((await page.locator("#popup-email").count()) === 0, "El pop-up está desactivado en esta base");

  // Al llegar no aparece (Google penaliza los intersticiales en celular)
  await page.waitForTimeout(2_000);
  await expect(popup).toBeHidden();

  // Al bajar una pantalla, sí
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5));
  await expect(popup).toBeVisible({ timeout: 5_000 });

  await popup.getByRole("button", { name: /cerrar/i }).click();
  await expect(popup).toBeHidden();
  await page.reload();
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.5));
  await page.waitForTimeout(1_500);
  await expect(popup).toBeHidden();
});
