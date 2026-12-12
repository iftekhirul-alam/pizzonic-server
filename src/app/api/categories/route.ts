import {
  badRequest,
  conflict,
  created,
  handleUnexpected,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { requireAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { toSlug } from "@/lib/slug"
import { categoryCreateSchema } from "@/lib/validators"
import { Category } from "@/models/category"

export async function GET() {
  try {
    await connectToDatabase()

    const categories = await Category.find().sort({ sortOrder: 1, name: 1 })

    return ok(categories)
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

    const parsed = categoryCreateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const slug = parsed.data.slug ?? toSlug(parsed.data.name)
    if (!slug) {
      return badRequest("Could not build a slug from the name; send one explicitly")
    }

    if (await Category.exists({ slug })) {
      return conflict(`A category with slug "${slug}" already exists`)
    }

    const category = await Category.create({ ...parsed.data, slug })

    return created(category)
  } catch (error) {
    return handleUnexpected(error)
  }
}
