import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

// Cada escenario usa una sesión y organización nuevas en la API de prueba.
export async function eventOwner(page: Page) {
  const email = `playwright-${randomUUID()}@example.test`;
  const password = randomUUID();
  const headers = { Origin: new URL(test.info().project.use.baseURL!).origin };
  async function post(path: string, data: object) {
    const result = await page.request.post("/api/" + path, { data, headers });
    expect(result.ok(), path + " HTTP " + result.status()).toBeTruthy();
    return result.json();
  }
  await post("auth/register", {
    name: "Persona de prueba",
    email,
    password,
    confirmPassword: password,
    termsAccepted: true,
    privacyAccepted: true,
  });
  await post("auth/login", { email, password });
  await post("organizations", {
    name: "Equipo local",
    slug: "org-" + randomUUID(),
  });
  const { organizations } = await (
    await page.request.get("/api/organizations")
  ).json();
  const root = "organizations/" + organizations[0].id;
  return { root, post };
}
