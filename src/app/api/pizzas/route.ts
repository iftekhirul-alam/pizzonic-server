import type { QueryFilter } from "mongoose"

import {
  badRequest,
  conflict,
  created,
  fail,
  handleUnexpected,
  notFound,
  okList,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { auth } from "@/lib/auth"
import { parseRoles, requireVendorOrAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { withVendorInfo } from "@/lib/pizza-json"
import { normalizeImages } from "@/lib/pizza-images"
import { menuLimitFor, FREE_MENU_LIMIT } from "@/lib/plans"
import { escapeRegex, isObjectId } from "@/lib/query"
import { toSlug } from "@/lib/slug"
import { ensureVendorProfile } from "@/lib/vendor"
import { pizzaCreateSchema, pizzaListQuerySchema } from "@/lib/validators"
import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"
import { VendorProfile } from "@/models/vendor-profile"

export async function GET(request: Request) {
  try {
    await connectToDatabase()

    const url = new URL(request.url)
    const parsed = pizzaListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams)
    )
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const {
      search,
      category,
      location,
      available,
      mine,
      status,
      featured,
      sort,
      page,
      limit,
    } = parsed.data
    const filter: QueryFilter<typeof Pizza> = {}

    // Admins moderate every item; vendors manage their own; the public only
    // ever sees approved items.
    const session = await auth.api
      .getSession({ headers: request.headers })
      .catch(() => null)
    const roles = parseRoles(session?.user.role)
    const isAdmin = roles.includes("admin")

    let ownedVendorId: string | undefined
    if (mine === "true") {
      if (!session || !roles.includes("vendor")) {
        return fail(403, "You do not have access to this resource")
      }

      ownedVendorId = session.user.id
      filter.vendorId = ownedVendorId
    }

    // `status=all` is the admin moderation view (it includes house items and
    // every vendor's submissions). Anybody else is pinned to public items.
    const managing = mine === "true" || (isAdmin && status !== undefined)

    if (isAdmin && status && status !== "all") {
      filter.status = status
    } else if (!managing) {
      filter.status = "approved"
    }

    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i")
      filter.$or = [{ name: pattern }, { description: pattern }]
    }

    if (location) {
      // Case-insensitive exact match keeps "Naples" and "naples" together.
      filter.location = new RegExp(`^${escapeRegex(location)}$`, "i")
    }

    if (available) {
      filter.isAvailable = available === "true"
    } else if (!managing) {
      // The public menu shows active items only. Admin and vendor management
      // views keep unavailable items visible so they can be restored.
      filter.isAvailable = true
    }

    if (featured === "true") {
      // Homepage placement is a Premium benefit, so only pizzas owned by
      // Premium vendors qualify — and only when they are actually on sale.
      const premiumVendorIds = await VendorProfile.distinct("userId", {
        plan: "premium",
      })

      filter.vendorId = ownedVendorId
        ? premiumVendorIds.includes(ownedVendorId)
          ? ownedVendorId
          : { $in: [] }
        : { $in: premiumVendorIds }
      filter.status = "approved"
      filter.isAvailable = true
    }

    if (category) {
      const categoryDoc = isObjectId(category)
        ? await Category.findById(category)
        : await Category.findOne({ slug: category })

      if (!categoryDoc) {
        return notFound("Category")
      }

      filter.categoryId = categoryDoc._id
    }

    const sortSpec: Record<string, 1 | -1> =
      sort === "price_asc"
        ? { price: 1, name: 1 }
        : sort === "price_desc"
          ? { price: -1, name: 1 }
          : { name: 1 }

    const [pizzas, total] = await Promise.all([
      Pizza.find(filter)
        .sort(sortSpec)
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("category", "name slug"),
      Pizza.countDocuments(filter),
    ])

    return okList(await withVendorInfo(pizzas), {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    })
  } catch (error) {
    return handleUnexpected(error)
  }
}

/**
 * A vendor's own items must be globally unique by slug (that is how the detail
 * endpoint resolves them), so a name clash gets a suffix instead of an error.
 */
async function uniqueSlug(base: string, suffix: string) {
  if (!(await Pizza.exists({ slug: base }))) {
    return base
  }

  const candidate = `${base}-${suffix}`
  let slug = candidate
  let counter = 2

  while (await Pizza.exists({ slug })) {
    slug = `${candidate}-${counter}`
    counter += 1
  }

  return slug
}

export async function POST(request: Request) {
  try {
    const guard = await requireVendorOrAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const roles = parseRoles(guard.session.user.role)
    const isAdmin = roles.includes("admin")
    let vendorId: string | null = null

    if (!isAdmin) {
      vendorId = guard.session.user.id

      const profile = await ensureVendorProfile(guard.session.user)
      const menuLimit = menuLimitFor(profile.plan)

      if (menuLimit !== null) {
        // Pending submissions occupy a slot too, otherwise a vendor could
        // queue an unlimited number of items while review catches up.
        const used = await Pizza.countDocuments({
          vendorId,
          status: { $ne: "rejected" },
        })

        if (used >= menuLimit) {
          return fail(
            403,
            `The Free plan allows ${FREE_MENU_LIMIT} active menu items. Upgrade to Premium for an unlimited menu.`
          )
        }
      }
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = pizzaCreateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const gallery = normalizeImages(parsed.data.images, parsed.data.imageUrl)
    const location = parsed.data.location.trim()

    // Vendors must upload a picture and say where the kitchen is; these are
    // the two pieces customers use to choose between restaurants.
    if (!isAdmin) {
      if (!gallery.imageUrl) {
        return badRequest("Upload at least one image for this menu item")
      }
      if (location.length < 2) {
        return badRequest("Add the delivery area or city for this menu item")
      }
    }

    const category = await Category.findById(parsed.data.categoryId)
    if (!category) {
      return badRequest("The selected category does not exist")
    }

    let slug = parsed.data.slug ?? toSlug(parsed.data.name)
    if (!slug) {
      return badRequest("Could not build a slug from the name; send one explicitly")
    }

    if (!parsed.data.slug && vendorId) {
      slug = await uniqueSlug(slug, vendorId.slice(-6).toLowerCase())
    } else if (await Pizza.exists({ slug })) {
      return conflict(`A pizza with slug "${slug}" already exists`)
    }

    const pizza = await Pizza.create({
      ...parsed.data,
      ...gallery,
      location,
      slug,
      vendorId,
      // Vendor submissions wait for review; house items are live immediately.
      status: isAdmin ? "approved" : "pending",
      reviewedBy: isAdmin ? guard.session.user.id : null,
      reviewedAt: isAdmin ? new Date() : null,
    })
    await pizza.populate("category", "name slug")

    const [data] = await withVendorInfo([pizza])

    return created(data)
  } catch (error) {
    return handleUnexpected(error)
  }
}
