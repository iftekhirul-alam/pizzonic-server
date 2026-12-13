import {
  badRequest,
  handleUnexpected,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { getStripe } from "@/lib/stripe"
import { subscriptionUpdateSchema } from "@/lib/validators"
import { ensureVendorProfile } from "@/lib/vendor"

/**
 * POST /api/vendor/subscription — cancel Premium or (when Stripe is not
 * configured) toggle plans in demo mode.
 *
 * Paid upgrades go through `POST /api/stripe/checkout/subscription` when
 * `STRIPE_SECRET_KEY` is present.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["vendor"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = subscriptionUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const profile = await ensureVendorProfile(guard.session.user)
    const stripe = getStripe()

    if (parsed.data.action === "upgrade") {
      if (stripe) {
        return badRequest(
          "Use Stripe Checkout to upgrade to the Premium plan."
        )
      }

      profile.plan = "premium"
      profile.premiumSince ??= new Date()
    } else {
      if (stripe && profile.stripeSubscriptionId) {
        await stripe.subscriptions
          .cancel(profile.stripeSubscriptionId)
          .catch(() => null)
      }

      profile.plan = "free"
      profile.premiumSince = null
      profile.stripeSubscriptionId = null
    }

    await profile.save()

    return ok(profile)
  } catch (error) {
    return handleUnexpected(error)
  }
}
