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
import { parseRoles, requireRole, requireVendorOrAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { withVendorInfo } from "@/lib/pizza-json"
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

    const { search, category, available, mine, featured, page, limit } =
      parsed.data
    const filter: QueryFilter<typeof Pizza> = {}

    let ownedVendorId: string | undefined
    if (mine === "true") {
      const guard = await requireRole(request, ["vendor"])
      if ("response" in guard) {
        return guard.response
      }

      ownedVendorId = guard.session.user.id
      filter.vendorId = ownedVendorId
    }

    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i")
      filter.$or = [{ name: pattern }, { description: pattern }]
    }

    if (available) {
      filter.isAvailable = available === "true"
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

    const [pizzas, total] = await Promise.all([
      Pizza.find(filter)
        .sort({ name: 1 })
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
      const limit = menuLimitFor(profile.plan)

      if (limit !== null) {
        const owned = await Pizza.countDocuments({ vendorId })
        if (owned >= limit) {
          return fail(
            403,
            `The Free plan allows ${FREE_MENU_LIMIT} menu items. Upgrade to Premium for an unlimited menu.`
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

    const pizza = await Pizza.create({ ...parsed.data, slug, vendorId })
    await pizza.populate("category", "name slug")

    const [data] = await withVendorInfo([pizza])

    return created(data)
  } catch (error) {
    return handleUnexpected(error)
  }
}
