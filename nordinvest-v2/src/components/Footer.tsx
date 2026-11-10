import Link from "next/link";
import { Logo } from "./Logo";
import { CookieSettingsButton } from "./analytics/CookieSettingsButton";
import { CITIES } from "@/lib/cities";
import { site } from "@/lib/site";
import { Fold } from "./ui/Fold";

const columns = [
  {
    title: "Produkt",
    links: [
      { href: "/funktioner", label: "Alle funktioner" },
      { href: "/funktioner/boliganalyse", label: "Boliganalyse og bankrapport" },
      { href: "/funktioner/soegeagent", label: "Søgeagenter med AI" },
      { href: "/funktioner/pipeline", label: "Pipeline, kalender og bud" },
      { href: "/funktioner/dokumentgennemgang", label: "AI læser salgsopstillingen" },
      { href: "/udlejningsejendomme-til-salg", label: "Udlejningsejendomme til salg" },
      { href: "/deals", label: "Bedste boliger lige nu" },
      { href: "/beregn-husleje", label: "Beregn husleje" },
      { href: "/beregn-afkast", label: "Beregn afkast" },
      { href: "/udlejning-af-lejlighed", label: "Regler og skat ved udlejning" },
      { href: "/priser", label: "Priser" },
      { href: "/adgang", label: "Anmod om adgang" },
      { href: "/spil", label: "Ejendomsspillet" },
    ],
  },
  {
    title: "Ressourcer",
    links: [
      { href: "/blog", label: "Blog & guides" },
      { href: "/foraeldrekoeb", label: "Forældrekøb: regler og skat" },
      { href: "/saadan-byder-du-paa-en-bolig", label: "Sådan byder du på en bolig" },
      { href: "/salgsopstilling", label: "Sådan læser du en salgsopstilling" },
      { href: "/methodology", label: "Metode & datakilder" },
      { href: "/data", label: "Åbent datagrundlag" },
      { href: "/investment-models", label: "Investeringsstrategier" },
      { href: "/ordbog", label: "Ordbog" },
    ],
  },
  {
    title: "Markeder",
    links: CITIES.map((c) => ({
      href: `/investering-i-ejendom-${c.slug}`,
      label: `Ejendom ${c.inName}`,
    })),
  },
  {
    title: "NordInvest",
    links: [
      { href: "/om", label: "Om os" },
      { href: "/presse", label: "Presse" },
      { href: "/udlejerindeks", label: "Udlejerindekset" },
      { href: "/widget", label: "Widget til medier" },
      { href: "/kontakt", label: "Kontakt" },
      { href: "/juridisk/vilkaar", label: "Vilkår" },
      { href: "/juridisk/privatlivspolitik", label: "Privatlivspolitik" },
      { href: "/juridisk/cookies", label: "Cookiepolitik" },
      { href: "/juridisk/fortrydelsesret", label: "Fortrydelsesret" },
    ],
  },
];

const QUICK = [
  { href: "/adgang", label: "Anmod om adgang" },
  { href: "/funktioner", label: "Funktioner" },
  { href: "/spil", label: "Ejendomsspillet" },
  { href: "/deals", label: "Bedste boliger lige nu" },
  { href: "/blog", label: "Blog & guides" },
  { href: "/om", label: "Om os" },
  { href: "/kontakt", label: "Kontakt" },
];

const b = site.business;
const businessLine = [
  b.legalName,
  b.cvr && `CVR ${b.cvr}`,
  b.address,
  b.country,
].filter(Boolean).join(" · ");

const COMPACT = [
  { href: "/om", label: "Om NordInvest" },
  { href: "/kontakt", label: "Kontakt" },
  { href: "/blog", label: "Viden" },
  { href: "/juridisk/vilkaar", label: "Vilkår" },
  { href: "/juridisk/privatlivspolitik", label: "Privatliv" },
  { href: "/juridisk/cookies", label: "Cookies" },
];

export function Footer({ compact }: { compact?: boolean } = {}) {
  if (compact) return (
    <footer className="border-t border-slate-200 bg-white px-4 py-8 sm:px-8">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-5 text-[14px] text-slate-500 md:flex-row md:items-center md:justify-between">
        <div><Logo size={22} /><p className="mt-3">{businessLine}</p></div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {COMPACT.map((l) => <li key={l.href}><Link href={l.href} className="inline-flex min-h-[40px] items-center hover:text-slate-900">{l.label}</Link></li>)}
          <li><CookieSettingsButton className="inline-flex min-h-[40px] items-center hover:text-slate-900" /></li>
        </ul>
      </div>
    </footer>
  );
  return (
    <footer className="border-t border-slate-200 bg-white px-6 py-10 sm:py-14">
      <div className="mx-auto max-w-6xl">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          <div className="col-span-2 md:col-span-1">
            <Logo size={24} />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-500">
              Ét system for danske ejendomsinvestorer: find, regn, gennemgå og byd. Adgang efter en
              personlig samtale.
            </p>
          </div>
          {/* Phones: the six links people actually use, the rest one tap away. */}
          <ul className="col-span-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:hidden">
            {QUICK.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex min-h-[44px] items-center text-[15px] font-medium text-slate-700 hover:text-blue-600">{l.label}</Link>
              </li>
            ))}
          </ul>
          <Fold label="Alle links" labelOpen="Skjul links" className="col-span-2 md:col-span-4">
          <div className="fold-body grid grid-cols-2 gap-8 md:grid-cols-4">
          {columns.map((col) => (
            <div key={col.title}>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {col.title}
              </div>
              <ul className="mt-3 space-y-0.5">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-block py-1.5 text-sm text-slate-600 transition-colors hover:text-blue-600">
                      {l.label}
                    </Link>
                  </li>
                ))}
                {col.title === "NordInvest" && (
                  <li>
                    <CookieSettingsButton className="inline-block py-1.5 text-left text-sm text-slate-600 transition-colors hover:text-blue-600" />
                  </li>
                )}
              </ul>
            </div>
          ))}
          </div>
          </Fold>
        </div>
        <div className="mt-10 border-t sm:mt-12 border-slate-100 pt-6 text-sm text-slate-500">
          <div>{businessLine}</div>
          <div className="mt-1 text-slate-400">
            © {new Date().getFullYear()} {site.name}. Alle rettigheder forbeholdes.
          </div>
        </div>
      </div>
    </footer>
  );
}
