import { adminAc, defaultAc, userAc } from "better-auth/plugins/admin/access"

/**
 * Application roles.
 *
 * Better Auth stores the active role(s) as a comma-separated string on the
 * user document. `customer` and `admin` replace its defaults (`user`/`admin`);
 * `vendor` is an extra role.
 *
 * Access control here only covers Better Auth's *own* admin endpoints
 * (user/session management) — application rules (who may edit the menu, whose
 * orders a vendor sees) belong to `auth-guard.ts` and the route handlers.
 *
 * - admin    → full admin endpoints
 * - vendor   → no admin endpoints, but the app grants menu ownership
 * - customer → no admin endpoints
 */
export const roles = {
  customer: userAc,
  vendor: defaultAc.newRole({ user: [], session: [] }),
  admin: adminAc,
}

export type AppRole = keyof typeof roles
