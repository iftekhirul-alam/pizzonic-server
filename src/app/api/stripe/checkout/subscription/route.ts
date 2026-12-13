import { conflict, handleUnexpected, ok } from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { env } from "@/lib/env"
import { PREMIUM_MONTHLY_CENTS } from "@/lib/plans"
import { clientOriginFor, getStripe, stripeNotConfigured } from "@/lib/stripe"
import { ensureVendorProfile } from "@/lib/vendor"

/**
 * POST /api/stripe/checkout/subscription
 *
 * Creates a recurring Stripe Checkout session for Vendor Premium ($19/month,
 * or `STRIPE_PREMIUM_PRICE_ID` when provided).
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["vendor"])
    if ("response" in guard) {
      return guard.response
    }

    const stripe = getStripe()
    if (!stripe) {
      return stripeNotConfigured()
    }

    await connectToDatabase()

    const profile = await ensureVendorProfile(guard.session.user)
    if (profile.plan === "premium") {
      return conflict("Your restaurant is already on the Premium plan")
    }

    const origin = clientOriginFor(request)
    const lineItem = env.STRIPE_PREMIUM_PRICE_ID
      ? { price: env.STRIPE_PREMIUM_PRICE_ID, quantity: 1 }
      : {
          price_data: {
            currency: "usd",
            product_data: {
              name: "Pizzonic Vendor Premium",
              description:
                "Unlimited active menu items, homepage placement & Premium badge",
            },
            unit_amount: PREMIUM_MONTHLY_CENTS,
            recurring: { interval: "month" as const },
          },
          quantity: 1,
        }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      ...(profile.stripeCustomerId
        ? { customer: profile.stripeCustomerId }
        : { customer_email: guard.session.user.email }),
      line_items: [lineItem],
      metadata: {
        kind: "subscription",
        userId: guard.session.user.id,
      },
      success_url: `${origin}/vendor?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/vendor?checkout=cancelled#subscription`,
    })

    return ok({ url: session.url, sessionId: session.id })
  } catch (error) {
    return handleUnexpected(error)
  }
}
