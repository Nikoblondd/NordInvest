/*
 * The public site: every page except the front page wears the app's dark theme, the front page
 * stays as it is on a computer, its hero sits on one screen on a phone, and the brand and the
 * founder are where search engines read them.
 */
import { expect, test, type Page } from "@playwright/test";

const SITE_PAGES = [
  "/om", "/kontakt", "/blog", "/blog/ejendomsinvestering", "/funktioner", "/adgang", "/deals",
  "/investering-i-ejendom-aarhus", "/ordbog", "/methodology", "/juridisk/vilkaar", "/udlejerindeks",
  "/analyseren", "/data", "/spil", "/glossary", "/foraeldrekoeb", "/findes-ikke-test",
];

/** Relative luminance (0 black … 1 white) of a CSS colour. */
const lum = (c: string) => {
  const [r, g, b] = (c.match(/[\d.]+/g) ?? ["255", "255", "255"]).slice(0, 3).map(Number).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The first heading's text colour against the colour actually painted behind it. */
async function headingColours(page: Page) {
  return page.locator("h1").first().evaluate((h) => {
    const color = getComputedStyle(h).color;
    let el: Element | null = h, bg = "rgba(0, 0, 0, 0)";
    while (el) {
      const s = getComputedStyle(el);
      if (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") { bg = s.backgroundColor; break; }
      if (el.matches("[data-site]")) { bg = "rgb(10, 14, 12)"; break; } // the fixed green wash
      el = el.parentElement;
    }
    return { color, bg };
  });
}

test.describe("dark public pages", () => {
  for (const path of SITE_PAGES) {
    test(`${path} is dark, readable and has a dark bar`, async ({ page }) => {
      await page.goto(path);
      // A signed-in member (the local test member) is sent on to the app; visitors see the page.
      const toApp = await page.waitForURL(/\/app(\/|$)/, { timeout: 4000 }).then(() => true, () => false);
      test.skip(toApp, "members are sent to the app");
      await expect(page.locator("[data-site].theme-dark")).toHaveCount(1);
      const { color, bg } = await headingColours(page);
      expect(lum(bg), `background behind the heading on ${path}`).toBeLessThan(0.08);
      expect(contrast(color, bg), `heading contrast on ${path}`).toBeGreaterThan(7);
      const bar = await page.getByRole("navigation", { name: "Hovedmenu" }).evaluate((n) => getComputedStyle(n).backgroundColor);
      expect(lum(bar)).toBeLessThan(0.08);
    });
  }
});

test("the front page keeps its light design and green hero", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-site]")).toHaveCount(0);
  const hero = await page.locator("section").first().locator("div.ni-grain").evaluate((d) => getComputedStyle(d).backgroundColor);
  expect(hero).toBe("rgb(44, 148, 96)");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("NordInvest: Regn den til bunds.");
});

test("front page on a phone: both buttons on one row and the town with its figures on the first screen", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phone layout");
  await page.goto("/");
  const ask = page.getByRole("main").getByRole("link", { name: "Anmod om adgang" }).first();
  const login = page.getByRole("main").getByRole("link", { name: "Log ind" }).first();
  const [a, l] = [(await ask.boundingBox())!, (await login.boundingBox())!];
  expect(Math.abs(a.y - l.y)).toBeLessThan(2);
  const vh = page.viewportSize()!.height;
  const chip = page.locator("p.ni-chip").filter({ hasText: "+1.240 kr./md." });
  await expect(chip).toBeVisible();
  const box = (await chip.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(vh);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `e2e/.results/home-hero-${info.project.name}.png` });
});

test("search: the brand points at the front page, the founder at /om", async ({ request }) => {
  const home = await (await request.get("/")).text();
  expect(home).toContain('<link rel="canonical" href="https://nordinvest.io"');
  expect(home).toMatch(/<title>NordInvest · /);
  const graph = JSON.parse(home.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@graph".*?)<\/script>/)![1])["@graph"];
  const person = graph.find((n: { "@type": string }) => n["@type"] === "Person");
  expect(person).toMatchObject({ "@id": "https://nordinvest.io/om#nikolaj-blond", name: "Nikolaj Blond", jobTitle: "Stifter og CEO" });
  const org = graph.find((n: { "@type": string }) => n["@type"] === "Organization");
  expect(org.founder).toEqual({ "@id": "https://nordinvest.io/om#nikolaj-blond" });

  const om = await (await request.get("/om")).text();
  expect(om).toContain("<title>Nikolaj Blond, stifter og CEO af NordInvest · Om os</title>");
  expect(om).toContain('<link rel="canonical" href="https://nordinvest.io/om"');
  expect(om).toContain("Jeg hedder Nikolaj Blond.");
  expect(om).toContain("Stifter og CEO af NordInvest.");
});
