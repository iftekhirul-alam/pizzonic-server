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
import { pizzaUpdateSchema, type PizzaUpdateInput } from "@/lib/validators"
import { Category } from "@/models/category"
import { Pizza } from "@/models/pizza"

type Context = { params: Promise<{ id: string }> }

async function findPizza(idOrSlug: string) {
  const query = isObjectId(idOrSlug)
    ? Pizza.findById(idOrSlug)
    : Pizza.findOne({ slug: idOrSlug })

  return query.populate("category", "name slug")
}

export async function GET(_request: Request, { params }: Context) {
  try {
    await connectToDatabase()

    const { id } = await params
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    return ok(pizza)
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
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = pizzaUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const updates = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined)
    ) as PizzaUpdateInput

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

    pizza.set(updates)
    await pizza.save()
    await pizza.populate("category", "name slug")

    return ok(pizza)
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
    const pizza = await findPizza(id)
    if (!pizza) {
      return notFound("Pizza")
    }

    await pizza.deleteOne()

    return ok({ id: pizza.id })
  } catch (error) {
    return handleUnexpected(error)
  }
}
