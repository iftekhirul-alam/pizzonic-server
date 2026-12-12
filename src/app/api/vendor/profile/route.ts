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
import { vendorProfileUpdateSchema } from "@/lib/validators"

/**
 * GET /api/vendor/profile — the signed-in vendor's restaurant profile.
 *
 * POST /api/vendor/profile is not supported on purpose: a profile is born from
 * an approved application, never from the vendor editing a blank form.
 */
export async function GET(request: Request) {
  try {
    const guard = await requireRole(request, ["vendor"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const profile = await ensureVendorProfile(guard.session.user)

    return ok(profile)
  } catch (error) {
    return handleUnexpected(error)
  }
}

/** PATCH /api/vendor/profile — edit the public restaurant details. */
export async function PATCH(request: Request) {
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

    const parsed = vendorProfileUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const updates = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined)
    )

    if (Object.keys(updates).length === 0) {
      return badRequest("Provide at least one field to update")
    }

    const profile = await ensureVendorProfile(guard.session.user)
    profile.set(updates)
    await profile.save()

    return ok(profile)
  } catch (error) {
    return handleUnexpected(error)
  }
}
