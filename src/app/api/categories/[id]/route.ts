import {
  badRequest,
  conflict,
  handleUnexpected,
  notFound,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { requireAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { isObjectId } from "@/lib/query"
import { categoryUpdateSchema, type CategoryUpdateInput } from "@/lib/validators"
import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"

type Context = { params: Promise<{ id: string }> }

/** Accepts either a Mongo id or a slug, so URLs can stay readable. */
async function findCategory(idOrSlug: string) {
  return isObjectId(idOrSlug)
    ? Category.findById(idOrSlug)
    : Category.findOne({ slug: idOrSlug })
}

export async function GET(_request: Request, { params }: Context) {
  try {
    await connectToDatabase()

    const { id } = await params
    const category = await findCategory(id)
    if (!category) {
      return notFound("Category")
    }

    return ok(category)
  } catch (error) {
    return handleUnexpected(error)
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    const category = await findCategory(id)
    if (!category) {
      return notFound("Category")
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = categoryUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    // Drop `undefined` entries so a PATCH never erases fields it did not send.
    const updates = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined)
    ) as CategoryUpdateInput

    if (Object.keys(updates).length === 0) {
      return badRequest("Provide at least one field to update")
    }

    if (updates.slug && updates.slug !== category.slug) {
      if (await Category.exists({ slug: updates.slug, _id: { $ne: category._id } })) {
        return conflict(`A category with slug "${updates.slug}" already exists`)
      }
    }

    category.set(updates)
    await category.save()

    return ok(category)
  } catch (error) {
    return handleUnexpected(error)
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    const category = await findCategory(id)
    if (!category) {
      return notFound("Category")
    }

    const pizzasInCategory = await Pizza.exists({ categoryId: category._id })
    if (pizzasInCategory) {
      return conflict(
        "This category still has pizzas. Move or delete them first."
      )
    }

    await category.deleteOne()

    return ok({ id: category.id })
  } catch (error) {
    return handleUnexpected(error)
  }
}
