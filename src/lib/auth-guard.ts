import { fail } from "@/lib/api"
import { auth } from "@/lib/auth"

/**
 * Gate for every mutating endpoint. Returns either the session or a ready-made
 * error response, so route handlers stay linear:
 *
 *   const guard = await requireAdmin(request)
 *   if ("response" in guard) return guard.response
 */
export async function requireAdmin(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers })

  if (!session) {
    return { response: fail(401, "You must be signed in") }
  }

  if (session.user.role !== "admin") {
    return { response: fail(403, "Admin access required") }
  }

  return { session }
}
