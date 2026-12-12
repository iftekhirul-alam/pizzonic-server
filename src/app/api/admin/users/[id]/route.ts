import { ObjectId } from "mongodb"

import {
  badRequest,
  conflict,
  fail,
  handleUnexpected,
  notFound,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { auth } from "@/lib/auth"
import { parseRoles, requireAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"
import { adminUserActionSchema } from "@/lib/validators"
import { Pizza } from "@/models/pizza"
import { VendorProfile } from "@/models/vendor-profile"

type Context = { params: Promise<{ id: string }> }

/** Better Auth stores ids as strings on the API, ObjectIds in Mongo. */
type AuthUserDoc = { _id: ObjectId; role?: string | null }

/**
 * PATCH /api/admin/users/:id
 *
 * Two controls: suspend an account, and close a restaurant by moving the
 * vendor back to customer. Promotion to vendor still goes through the
 * application flow, so this endpoint cannot mint new vendors.
 */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    const { id } = await params
    if (!/^[a-f\d]{24}$/i.test(id)) {
      return notFound("User")
    }

    const target = await mongoClient
      .db(env.MONGODB_DB)
      .collection<AuthUserDoc>("user")
      .findOne({ _id: new ObjectId(id) })

    if (!target) {
      return notFound("User")
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = adminUserActionSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const { action } = parsed.data
    const targetRoles = parseRoles(target.role)

    if (id === guard.session.user.id) {
      return badRequest("You cannot change your own access")
    }

    if (targetRoles.includes("admin")) {
      return fail(403, "Admin accounts cannot be banned or demoted here")
    }

    if (action === "demote" && !targetRoles.includes("vendor")) {
      return conflict("This user is not a vendor")
    }

    if (action === "ban") {
      await auth.api.banUser({
        body: {
          userId: id,
          banReason: "Banned by a platform admin",
        },
        headers: request.headers,
      })
    }

    if (action === "unban") {
      await auth.api.unbanUser({
        body: { userId: id },
        headers: request.headers,
      })
    }

    if (action === "demote") {
      await auth.api.setRole({
        body: { userId: id, role: "customer" },
        headers: request.headers,
      })

      await connectToDatabase()

      // Their kitchen is closed: stop selling the items and drop Premium so a
      // later re-approval starts from the Free plan.
      await Pizza.updateMany(
        { vendorId: id },
        { $set: { isAvailable: false } }
      )
      await VendorProfile.updateOne(
        { userId: id },
        { $set: { plan: "free", premiumSince: null } }
      )
    }

    return ok({ id, action })
  } catch (error) {
    return handleUnexpected(error)
  }
}
