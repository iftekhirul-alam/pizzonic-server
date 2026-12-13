import { badRequest, handleUnexpected, ok } from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { prepareOrderDraft } from "@/lib/order-draft"
import { clientOriginFor, getStripe, stripeNotConfigured } from "@/lib/stripe"
import { PendingCheckout } from "@/models/pending-checkout"

/**
 * POST /api/stripe/checkout/order
 *
 * Validates the order against live menu prices, saves a temporary
 * `PendingCheckout` snapshot, and returns a hosted Stripe Checkout URL.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor"])
    if ("response" in guard) {
      return guard.response
    }

    const stripe = getStripe()
    if (!stripe) {
      return stripeNotConfigured()
    }

    await connectToDatabase()

    const prepared = await prepareOrderDraft(request, guard.session.user)
    if ("response" in prepared) {
      return prepared.response
    }

    const { slugHint, ...draft } = prepared.draft

    if (draft.total <= 0) {
      return badRequest("Stripe checkout requires an order total above $0.00")
    }

    const pending = await PendingCheckout.create(draft)
    const origin = clientOriginFor(request)

    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: draft.customerEmail,
        line_items: draft.items.map((item) => ({
          price_data: {
            currency: "usd",
            product_data: {
              name: item.name,
              ...(item.imageUrl ? { images: [item.imageUrl] } : {}),
            },
            unit_amount: Math.round(item.price * 100),
          },
          quantity: item.quantity,
        })),
        metadata: {
          kind: "order",
          checkoutId: pending.id,
          userId: guard.session.user.id,
        },
        success_url: `${origin}/orders/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/menu/${encodeURIComponent(slugHint)}?checkout=cancelled`,
      })

      pending.stripeSessionId = session.id
      await pending.save()

      return ok({ url: session.url, sessionId: session.id })
    } catch (error) {
      await PendingCheckout.deleteOne({ _id: pending._id })
      throw error
    }
  } catch (error) {
    return handleUnexpected(error)
  }
}
