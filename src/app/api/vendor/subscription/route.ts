import {
  badRequest,
  handleUnexpected,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { ensureVendorProfile } from "@/lib/vendor"
import { subscriptionUpdateSchema } from "@/lib/validators"

/**
 * POST /api/vendor/subscription — switch between Free and Premium.
 *
 * This project has no payment processor, so the plan changes immediately. A
 * production build would create a Stripe Checkout session here and only set
 * `plan` from the verified webhook.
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

    if (parsed.data.action === "upgrade") {
      profile.plan = "premium"
      profile.premiumSince ??= new Date()
    } else {
      profile.plan = "free"
      profile.premiumSince = null
    }

    await profile.save()

    return ok(profile)
  } catch (error) {
    return handleUnexpected(error)
  }
}
