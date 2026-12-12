import { handleUnexpected, okList, validationError } from "@/lib/api"
import { auth } from "@/lib/auth"
import { parseRoles, requireAdmin } from "@/lib/auth-guard"
import { userSearchSchema } from "@/lib/validators"

type ListedUser = {
  id: string
  name: string
  email: string
  image?: string | null
  role?: string | null
  banned: boolean | null
  createdAt: Date
}

function toSafeUser(user: ListedUser) {
  const roles = parseRoles(user.role)

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    roles,
    role: roles[roles.length - 1] ?? "customer",
    banned: Boolean(user.banned),
    createdAt: user.createdAt,
  }
}

/**
 * GET /api/admin/users?search=&role=
 *
 * Better Auth owns the user collection, so the list comes from its admin API
 * instead of querying Mongo directly. Search by email and name separately and
 * merge the results — `listUsers` only supports one field at a time.
 */
export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    const url = new URL(request.url)
    const parsed = userSearchSchema.safeParse(
      Object.fromEntries(url.searchParams)
    )
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const { search, role } = parsed.data
    const baseQuery = {
      limit: 200,
      offset: 0,
      sortBy: "createdAt",
      sortDirection: "desc" as const,
      ...(role
        ? {
            filterField: "role",
            filterValue: role,
            filterOperator: "contains" as const,
          }
        : {}),
    }

    const runs = search
      ? await Promise.all([
          auth.api.listUsers({
            query: {
              ...baseQuery,
              searchValue: search,
              searchField: "email",
              searchOperator: "contains",
            },
            headers: request.headers,
          }),
          auth.api.listUsers({
            query: {
              ...baseQuery,
              searchValue: search,
              searchField: "name",
              searchOperator: "contains",
            },
            headers: request.headers,
          }),
        ])
      : [
          await auth.api.listUsers({
            query: baseQuery,
            headers: request.headers,
          }),
        ]

    const seen = new Set<string>()
    const users = runs
      .flatMap((run) => run.users as ListedUser[])
      .filter((user) => {
        if (seen.has(user.id)) return false
        seen.add(user.id)
        return true
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 200)

    return okList(users.map(toSafeUser), { total: users.length })
  } catch (error) {
    return handleUnexpected(error)
  }
}
