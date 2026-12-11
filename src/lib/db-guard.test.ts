import { afterEach, describe, expect, it } from "vitest";
import { assertSafeDatabase } from "../../scripts/db-guard";

const original = { ...process.env };

afterEach(() => {
  process.env = { ...original };
});

describe("assertSafeDatabase", () => {
  it("se niega a escribir en una base que no es la de pruebas", () => {
    process.env.DATABASE_URL = "postgres://u:p@ep-prod-123.sa-east-1.aws.neon.tech/db";
    delete process.env.ALLOW_PROD_DB;
    expect(() => assertSafeDatabase("test")).toThrow(/ALLOW_PROD_DB=yes/);
  });

  it("permite la confirmación explícita", () => {
    process.env.DATABASE_URL = "postgres://u:p@ep-prod-123.sa-east-1.aws.neon.tech/db";
    process.env.ALLOW_PROD_DB = "yes";
    expect(() => assertSafeDatabase("test")).not.toThrow();
  });

  it("falla sin DATABASE_URL", () => {
    delete process.env.DATABASE_URL;
    expect(() => assertSafeDatabase("test")).toThrow(/DATABASE_URL/);
  });
});
