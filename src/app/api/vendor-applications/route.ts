import {
  badRequest,
  conflict,
  created,
  handleUnexpected,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { parseRoles, requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { vendorApplicationCreateSchema } from "@/lib/validators"
import { VendorApplication } from "@/models/vendor-application"

const statuses = ["pending", "approved", "rejected"] as const

/**
 * GET /api/vendor-applications
 *
 * Admins get every application (optionally `?status=pending`); everybody else
 * gets only their own latest application, so a customer can see the review
 * state without seeing anyone else's data.
 */
export async function GET(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const roles = parseRoles(guard.session.user.role)

    if (roles.includes("admin")) {
      const requested = new URL(request.url).searchParams.get("status")
      const status = statuses.find((value) => value === requested)

      const applications = await VendorApplication.find(
        status ? { status } : {}
      ).sort({ createdAt: -1 })

      return ok(applications)
    }

    const applications = await VendorApplication.find({
      userId: guard.session.user.id,
    })
      .sort({ createdAt: -1 })
      .limit(1)

    return ok(applications)
  } catch (error) {
    return handleUnexpected(error)
  }
}

/**
 * POST /api/vendor-applications — a customer applies to become a vendor.
 *
 * A rejected application can be submitted again; it goes back to `pending`
 * with the previous review cleared. The role itself never changes here: only
 * an admin approval does that.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["customer"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = vendorApplicationCreateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const existing = await VendorApplication.findOne({
      userId: guard.session.user.id,
    }).sort({ createdAt: -1 })

    if (existing?.status === "pending") {
      return conflict("You already have an application under review")
    }

    // A previously approved application only blocks re-submission while the
    // account still holds the vendor role. If an admin closed the restaurant,
    // the customer can apply again.
    if (
      existing?.status === "approved" &&
      parseRoles(guard.session.user.role).includes("vendor")
    ) {
      return conflict("Your vendor account has already been approved")
    }

    if (existing) {
      existing.set({
        ...parsed.data,
        applicantName: guard.session.user.name,
        applicantEmail: guard.session.user.email,
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
      })
      await existing.save()

      return ok(existing)
    }

    const application = await VendorApplication.create({
      ...parsed.data,
      userId: guard.session.user.id,
      applicantName: guard.session.user.name,
      applicantEmail: guard.session.user.email,
    })

    return created(application)
  } catch (error) {
    return handleUnexpected(error)
  }
}
