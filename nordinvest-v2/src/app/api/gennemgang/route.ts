import { NextResponse } from "next/server";
import Stripe from "stripe";
import { site } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * POST /api/gennemgang: starts a one-off Stripe Checkout for a personal review
 * of one property. No login and no subscription; the webhook mails the order
 * to contact@ when it is paid.
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (form?.get("samtykke") !== "ja") return NextResponse.redirect(`${site.url}/gennemgang`, 303);

  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.redirect(`${site.url}/gennemgang?fejl=1`, 303);

  try {
    const session = await new Stripe(key).checkout.sessions.create({
      mode: "payment",
      locale: "da",
      // A personal service, not a digital product, so NordInvest is the seller.
      managed_payments: { enabled: false },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "dkk",
          unit_amount: 10000,
          product_data: { name: "Personlig gennemgang af én ejendom", description: "Leveres på mail inden for 2 hverdage af Nikolaj Blond, NordInvest." },
        },
      }],
      custom_fields: [{
        key: "ejendom",
        label: { type: "custom", custom: "Link til ejendommen eller adressen" },
        type: "text",
        text: { maximum_length: 255 },
      }],
      metadata: { product: "gennemgang", samtykke: "ja" },
      success_url: `${site.url}/gennemgang?tak=1`,
      cancel_url: `${site.url}/gennemgang`,
    } as Stripe.Checkout.SessionCreateParams);
    return NextResponse.redirect(session.url ?? `${site.url}/gennemgang?fejl=1`, 303);
  } catch (err) {
    console.error("[gennemgang] checkout failed:", (err as Error).message);
    return NextResponse.redirect(`${site.url}/gennemgang?fejl=1`, 303);
  }
}
