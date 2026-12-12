import { fail } from "@/lib/api"
import { auth } from "@/lib/auth"
import type { AppRole } from "@/lib/roles"

/**
 * Turn the stored role string into known roles.
 *
 * Better Auth keeps roles comma-separated (a user can hold several). Accounts
 * created before the role rework have `user`, which means customer.
 */
export function parseRoles(role: string | null | undefined): AppRole[] {
  const stored = (role ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)

  if (stored.includes("user")) {
    stored.push("customer")
  }

  const known: AppRole[] = ["customer", "vendor", "admin"]
  return known.filter((value) => stored.includes(value))
}

/**
 * Gate for mutating endpoints. Returns either the session or a ready-made
 * error response, so route handlers stay linear:
 *
 *   const guard = await requireRole(request, ["vendor", "admin"])
 *   if ("response" in guard) return guard.response
 */
export async function requireRole(request: Request, allowed: AppRole[]) {
  const session = await auth.api.getSession({ headers: request.headers })

  if (!session) {
    return { response: fail(401, "You must be signed in") }
  }

  const roles = parseRoles(session.user.role)

  if (!roles.some((role) => allowed.includes(role))) {
    return { response: fail(403, "You do not have access to this resource") }
  }

  return { session }
}

export async function requireAdmin(request: Request) {
  return requireRole(request, ["admin"])
}

/** Menu writes: vendors own their menu items, admins can edit anything. */
export async function requireVendorOrAdmin(request: Request) {
  return requireRole(request, ["vendor", "admin"])
}
