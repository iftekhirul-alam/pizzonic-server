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
import { parseRoles, requireVendorOrAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { normalizeImages } from "@/lib/pizza-images"
import { withVendorInfo } from "@/lib/pizza-json"
import { menuLimitFor, FREE_MENU_LIMIT } from "@/lib/plans"
import { isObjectId } from "@/lib/query"
import { pizzaUpdateSchema, type PizzaUpdateInput } from "@/lib/validators"
import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"
import { VendorProfile } from "@/models/vendor-profile"

type Context = { params: Promise<{ id: string }> }

async function findPizza(idOrSlug: string) {
  const query = isObjectId(idOrSlug)
    ? Pizza.findById(idOrSlug)
    : Pizza.findOne({ slug: idOrSlug })

  return query.populate("category", "name slug")
}

export async function GET(request: Request, { params }: Context) {
  try {
    await connectToDatabase()

    const { id } = await params
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    // A pending or rejected item is invisible to the public: customers,
    // logged-out visitors and other vendors must not discover it.
    if (pizza.status !== "approved") {
      const session = await auth.api
        .getSession({ headers: request.headers })
        .catch(() => null)
      const roles = parseRoles(session?.user.role)
      const isOwner =
        roles.includes("vendor") && pizza.vendorId === session?.user.id

      if (!roles.includes("admin") && !isOwner) {
        return notFound("Pizza")
      }
    }

    const [data] = await withVendorInfo([pizza])

    return ok(data)
  } catch (error) {
    return handleUnexpected(error)
  }
}

/** Admins may edit any pizza; a vendor only the items their restaurant owns. */
function canManage(
  role: string | null | undefined,
  vendorId: string | null | undefined,
  userId: string
) {
  return parseRoles(role).includes("admin") || vendorId === userId
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await requireVendorOrAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    if (!canManage(guard.session.user.role, pizza.vendorId, guard.session.user.id)) {
      return fail(403, "You can only edit your own menu items")
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = pizzaUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const roles = parseRoles(guard.session.user.role)
    const isAdmin = roles.includes("admin")

    const updates = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined)
    ) as PizzaUpdateInput

    // Moderation fields are an admin-only lever. Silently dropping them keeps
    // a vendor's ordinary edit request working without letting them self-approve.
    if (!isAdmin) {
      delete updates.status
      delete updates.rejectionReason
    }

    if (Object.keys(updates).length === 0) {
      return badRequest("Provide at least one field to update")
    }

    if (updates.categoryId) {
      const category = await Category.findById(updates.categoryId)
      if (!category) {
        return badRequest("The selected category does not exist")
      }
    }

    if (updates.slug && updates.slug !== pizza.slug) {
      if (await Pizza.exists({ slug: updates.slug, _id: { $ne: pizza._id } })) {
        return conflict(`A pizza with slug "${updates.slug}" already exists`)
      }
    }

    if (isAdmin && updates.status === "approved") {
      pizza.status = "approved"
      // Image and location are required to go live; if the vendor submitted
      // without them, the admin fixes the listing first.
      const gallery = normalizeImages(
        updates.images ?? pizza.images,
        updates.imageUrl ?? pizza.imageUrl
      )
      const location = (updates.location ?? pizza.location).trim()

      if (!gallery.imageUrl) {
        return badRequest("Add an image before approving this menu item")
      }
      if (location.length < 2) {
        return badRequest("Add a location before approving this menu item")
      }

      // A Free vendor may only have three active items — approval is the last
      // gate, so the limit cannot be bypassed by queuing submissions.
      if (pizza.vendorId) {
        const profile = await VendorProfile.findOne({ userId: pizza.vendorId })
        const limit = menuLimitFor(profile?.plan ?? "free")

        if (limit !== null) {
          const approved = await Pizza.countDocuments({
            vendorId: pizza.vendorId,
            status: "approved",
            _id: { $ne: pizza._id },
          })

          if (approved >= limit) {
            return conflict(
              `This vendor is on the Free plan, which allows ${FREE_MENU_LIMIT} active items. Upgrade to Premium or reject this item.`
            )
          }
        }
      }

      pizza.reviewedBy = guard.session.user.id
      pizza.reviewedAt = new Date()
      pizza.rejectionReason = ""
    } else if (isAdmin && updates.status === "rejected") {
      pizza.status = "rejected"
      pizza.reviewedBy = guard.session.user.id
      pizza.reviewedAt = new Date()
      pizza.rejectionReason = updates.rejectionReason ?? ""
    }

    // A vendor editing a rejected item sends it back for review.
    if (!isAdmin && pizza.status === "rejected") {
      pizza.status = "pending"
      pizza.rejectionReason = ""
      pizza.reviewedBy = null
      pizza.reviewedAt = null
    }

    if (updates.images !== undefined || updates.imageUrl !== undefined) {
      const gallery = normalizeImages(
        updates.images ?? pizza.images,
        updates.imageUrl ?? pizza.imageUrl
      )
      pizza.images = gallery.images
      pizza.imageUrl = gallery.imageUrl
      delete updates.images
      delete updates.imageUrl
    }

    delete updates.status
    delete updates.rejectionReason
    pizza.set(updates)
    await pizza.save()
    await pizza.populate("category", "name slug")

    const [data] = await withVendorInfo([pizza])

    return ok(data)
  } catch (error) {
    return handleUnexpected(error)
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const guard = await requireVendorOrAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    if (!canManage(guard.session.user.role, pizza.vendorId, guard.session.user.id)) {
      return fail(403, "You can only delete your own menu items")
    }

    await pizza.deleteOne()

    return ok({ id: pizza.id })
  } catch (error) {
    return handleUnexpected(error)
  }
}
