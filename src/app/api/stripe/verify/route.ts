import {
  badRequest,
  fail,
  handleUnexpected,
  ok,
  readJsonBody,
} from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { getStripe, stripeNotConfigured } from "@/lib/stripe"
import { fulfillCheckoutSession } from "@/lib/stripe-fulfillment"

/**
 * POST /api/stripe/verify
 *
 * Called by the browser right after returning from Stripe Checkout `success_url`,
 * so local development works immediately without needing a webhook tunnel.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    const stripe = getStripe()
    if (!stripe) {
      return stripeNotConfigured()
    }

    const body = await readJsonBody(request)
    const sessionId =
      typeof body?.sessionId === "string" ? body.sessionId.trim() : ""

    if (!sessionId) {
      return badRequest("Provide a Stripe checkout sessionId")
    }

    await connectToDatabase()

    const session = await stripe.checkout.sessions.retrieve(sessionId)

    if (session.metadata?.userId !== guard.session.user.id) {
      return fail(403, "This checkout session belongs to another account")
    }

    const result = await fulfillCheckoutSession(session)

    return ok(result)
  } catch (error) {
    if (
      error instanceof Error &&
      /not completed|not found|expired|Unrecognised/i.test(error.message)
    ) {
      return badRequest(error.message)
    }

    return handleUnexpected(error)
  }
}
