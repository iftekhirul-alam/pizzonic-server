import { auth } from "@/lib/auth"
import { requireRole } from "@/lib/auth-guard"
import {
  badRequest,
  conflict,
  handleUnexpected,
  notFound,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { connectToDatabase } from "@/lib/db"
import { vendorApplicationReviewSchema } from "@/lib/validators"
import { VendorApplication } from "@/models/vendor-application"
import { VendorProfile } from "@/models/vendor-profile"

type Context = { params: Promise<{ id: string }> }

/**
 * PATCH /api/vendor-applications/:id — an admin approves or rejects a request.
 *
 * Approval is the only place a customer becomes a vendor. The role is set
 * through Better Auth's own admin API rather than by writing to Mongo, so its
 * role validation and access control stay the single source of truth.
 */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await requireRole(request, ["admin"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return notFound("Vendor application")
    }

    const application = await VendorApplication.findById(id)
    if (!application) {
      return notFound("Vendor application")
    }

    if (application.status !== "pending") {
      return conflict(`This application was already ${application.status}`)
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = vendorApplicationReviewSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    if (parsed.data.status === "approved") {
      await auth.api.setRole({
        body: { userId: application.userId, role: "vendor" },
        headers: request.headers,
      })

      // The application data is the first version of the restaurant profile.
      // `$setOnInsert` means an existing plan is never reset if approval is
      // repeated for an account that already has one.
      await VendorProfile.updateOne(
        { userId: application.userId },
        {
          $setOnInsert: {
            userId: application.userId,
            restaurantName: application.restaurantName,
            description: application.description,
            address: application.address,
            phone: application.phone,
            plan: "free",
            premiumSince: null,
          },
        },
        { upsert: true }
      )
    }

    application.set({
      status: parsed.data.status,
      reviewedBy: guard.session.user.id,
      reviewedAt: new Date(),
    })
    await application.save()

    return ok(application)
  } catch (error) {
    return handleUnexpected(error)
  }
}
