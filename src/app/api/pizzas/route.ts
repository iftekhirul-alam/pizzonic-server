import type { QueryFilter } from "mongoose"

import {
  badRequest,
  conflict,
  created,
  handleUnexpected,
  notFound,
  okList,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { requireAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { escapeRegex, isObjectId } from "@/lib/query"
import { toSlug } from "@/lib/slug"
import { pizzaCreateSchema, pizzaListQuerySchema } from "@/lib/validators"
import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"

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

    const { search, category, available, page, limit } = parsed.data
    const filter: QueryFilter<typeof Pizza> = {}

    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i")
      filter.$or = [{ name: pattern }, { description: pattern }]
    }

    if (available) {
      filter.isAvailable = available === "true"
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

    return okList(pizzas, {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    })
  } catch (error) {
    return handleUnexpected(error)
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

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

    const slug = parsed.data.slug ?? toSlug(parsed.data.name)
    if (!slug) {
      return badRequest("Could not build a slug from the name; send one explicitly")
    }

    if (await Pizza.exists({ slug })) {
      return conflict(`A pizza with slug "${slug}" already exists`)
    }

    const pizza = await Pizza.create({ ...parsed.data, slug })
    await pizza.populate("category", "name slug")

    return created(pizza)
  } catch (error) {
    return handleUnexpected(error)
  }
}
