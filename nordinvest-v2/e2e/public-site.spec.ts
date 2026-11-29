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

/** Alpha of a CSS colour (1 when it has none). */
const alpha = (c: string) => { const m = c.match(/[\d.]+/g) ?? []; return m.length > 3 ? Number(m[3]) : 1; };

test.describe("what sits on top of a dark page", () => {
  // the second post opens it from an old dark panel, whose own palette must not leak into the dialog
  for (const path of ["/blog/ejendomsinvestering", "/blog/beregn-afkast-paa-udlejningsejendom"]) test(`the free test on ${path} opens on a solid card: readable, focus visible, amounts tidied`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /Prøv en gratis beregning/ }).first().click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog.getByText("Hvad giver boligen om måneden?")).toBeVisible();
    const card = await dialog.locator(".relative > div").first().evaluate((d) => getComputedStyle(d).backgroundColor);
    expect(alpha(card), "the card is not see-through").toBe(1);
    expect(lum(card)).toBeLessThan(0.05);
    const backdrop = await dialog.evaluate((d) => getComputedStyle(d, "::backdrop").backgroundColor);
    expect(alpha(backdrop)).toBeGreaterThanOrEqual(0.75);
    expect(lum(backdrop)).toBeLessThan(0.02);
    // every text in the card reads against the card
    const worst = await dialog.evaluate((d) => {
      const P = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const L = (c: string) => P(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      let min = 99, what = "";
      for (const el of d.querySelectorAll("p, label, li, span, input, a")) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim()) || (el as HTMLInputElement).value;
        if (!own) continue;
        let bg = ""; for (let e: Element | null = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== "rgba(0, 0, 0, 0)") { bg = c; break; } }
        const [a, b] = [L(getComputedStyle(el).color), L(bg)].sort((x, y) => y - x); const r = (a + 0.05) / (b + 0.05);
        if (r < min) { min = r; what = (el.textContent || (el as HTMLInputElement).value).trim(); }
      }
      return { min, what };
    });
    expect(worst.min, `weakest text: "${worst.what}"`).toBeGreaterThanOrEqual(4.5);
    const price = dialog.getByLabel("Udbudspris");
    await price.fill("2500000");
    const field = await price.evaluate((i) => getComputedStyle(i.parentElement!).boxShadow);
    expect(field, "the field shows it has focus").toContain("76, 194, 131");
    await dialog.getByLabel("Husleje").focus();
    await expect(price).toHaveValue("2.500.000");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("the cookie banner is dark on a dark page", async ({ page }) => {
    await page.goto("/om");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => window.dispatchEvent(new Event("ni-consent-reopen"))); // as "Cookie-indstillinger" does
    const banner = page.locator("[data-consent] .ni-consent");
    await expect(banner).toBeVisible({ timeout: 8000 });
    const bg = await banner.evaluate((d) => getComputedStyle(d).backgroundColor);
    expect(lum(bg)).toBeLessThan(0.05);
    expect(alpha(bg)).toBeGreaterThanOrEqual(0.95);
  });

  test("the phone menu is solid", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "phone menu");
    await page.goto("/blog");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Åbn menu" }).click();
    const bg = await page.locator(".ni-menu-panel").evaluate((d) => getComputedStyle(d).backgroundColor);
    expect(alpha(bg)).toBeGreaterThanOrEqual(0.95);
  });
});

test.describe("news articles (2026-11-29)", () => {
  test.setTimeout(300_000); // the links compile on first visit in dev
  const POSTS = [
    { slug: "rentetilpasning-f5-2027-udlejningsbolig", title: "F5-lån får 3,6 % rente 1. januar 2027: sådan rammer det" },
    { slug: "ejendomsvurdering-2027-udlejningsejendom", title: "Ejendomsvurdering 2027: indeksering og 20 %-reglen" },
    { slug: "boligpriser-2027-prognose", title: "Boligpriser 2027: prognoser og prisnedslag lige nu" },
  ];
  for (const p of POSTS) {
    test(`${p.slug}: search title, own image, FAQ, named author and working links`, async ({ request }) => {
      const res = await request.get(`/blog/${p.slug}`);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(`<title>${p.title}</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://nordinvest.io/blog/${p.slug}"`);
      expect(html).toContain(`og:image" content="https://nordinvest.io/blog/${p.slug}/hero.webp`);
      expect((await request.get(`/blog/${p.slug}/hero.webp`)).status()).toBe(200);
      expect(html).toContain('"@type":"FAQPage"');
      expect(html).toMatch(/rel="author"[^>]*>Nikolaj Blond</);
      expect(html).toContain('"jobTitle":"Stifter og CEO"');
      const links = [...new Set([...html.matchAll(/<article[\s\S]*?<\/article>/g)].join("").match(/href="\/[^"#?]*"/g) ?? [])].map((h) => h.slice(6, -1));
      expect(links.length).toBeGreaterThan(3);
      for (const l of links) expect((await request.get(l)).status(), l).toBeLessThan(400);
    });
  }
  test("the blog lists the new articles first and llms.txt carries their numbers", async ({ request }) => {
    const blog = await (await request.get("/blog")).text();
    const at = (s: string) => blog.indexOf(`/blog/${s}"`);
    expect(at("boligpriser-2027-prognose")).toBeGreaterThan(0);
    expect(at("boligpriser-2027-prognose")).toBeLessThan(at("ejendomsinvestering"));
    const llms = await (await request.get("/llms.txt")).text();
    expect(llms).toContain("46,5 % af 1.900 sat ned");
    expect(llms).toContain("/blog/rentetilpasning-f5-2027-udlejningsbolig");
  });
});
