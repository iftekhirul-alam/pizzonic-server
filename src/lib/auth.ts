import { mongodbAdapter } from "@better-auth/mongo-adapter"
import { betterAuth } from "better-auth"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { admin, bearer, jwt } from "better-auth/plugins"

import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"
import { roles } from "@/lib/roles"

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/
const PASSWORD_MESSAGE =
  "Password must be at least 6 characters and include at least one uppercase and one lowercase letter."
const PENDING_SIGNUP_ROLE = Symbol("pendingSignupRole")
const pendingSignupRolesByRequest = new WeakMap<
  Request,
  "customer" | "vendor"
>()

/**
 * Only register Google when both credentials exist, so email/password keeps
 * working while the OAuth client is still being set up.
 */
const googleProvider =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        },
      }
    : undefined

export const auth = betterAuth({
  appName: "Pizzonic",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,

  // Passing `client` enables transactions, which Atlas replica sets support.
  database: mongodbAdapter(mongoClient.db(env.MONGODB_DB), {
    client: mongoClient,
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },

  // Google is enabled as soon as GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET exist.
  socialProviders: googleProvider,

  // The browser app lives on a different port, so it counts as a separate
  // origin for CORS and CSRF checks.
  trustedOrigins: env.CLIENT_ORIGINS,

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // extend once per day of activity
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email") {
        const body = (ctx.body ?? {}) as Record<string, unknown>
        const password = typeof body.password === "string" ? body.password : ""

        if (!PASSWORD_RULE.test(password)) {
          throw new APIError("BAD_REQUEST", { message: PASSWORD_MESSAGE })
        }

        if (body.role !== undefined) {
          if (body.role === "admin") {
            throw new APIError("FORBIDDEN", {
              message:
                "Admin accounts cannot be created through public registration.",
            })
          }
          if (body.role !== "customer" && body.role !== "vendor") {
            throw new APIError("BAD_REQUEST", {
              message: "Account role must be either customer or vendor.",
            })
          }

          const safeSignupRole = body.role
          // Strip `role` before schema validation (admin plugin sets role.input = false)
          // and forward the validated choice to `databaseHooks.user.create.before`.
          delete body.role
          Reflect.set(body, PENDING_SIGNUP_ROLE, safeSignupRole)
          if (ctx.request) {
            pendingSignupRolesByRequest.set(ctx.request, safeSignupRole)
          }
        }
      }

      if (ctx.path === "/change-password") {
        const body = (ctx.body ?? {}) as Record<string, unknown>
        const newPassword =
          typeof body.newPassword === "string" ? body.newPassword : ""

        if (!PASSWORD_RULE.test(newPassword)) {
          throw new APIError("BAD_REQUEST", { message: PASSWORD_MESSAGE })
        }
      }
    }),
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user, context) => {
          const body =
            context?.path === "/sign-up/email" &&
            context.body &&
            typeof context.body === "object"
              ? (context.body as Record<string | symbol, unknown>)
              : null

          const requestedRole =
            body?.[PENDING_SIGNUP_ROLE] ??
            (context?.request
              ? pendingSignupRolesByRequest.get(context.request)
              : undefined) ??
            body?.role
          // Never allow admin elevation during public sign-up.
          const safeRole = requestedRole === "vendor" ? "vendor" : "customer"

          return {
            data: {
              ...user,
              role: safeRole,
            },
          }
        },
      },
    },
  },

  // Adds `role` / `banned` to the user document, Bearer token parsing, and
  // short-lived EdDSA JWTs via `/api/auth/token` + `/api/auth/jwks`.
  plugins: [
    admin({
      defaultRole: "customer",
      roles,
    }),
    bearer(),
    jwt({
      jwt: {
        issuer: env.BETTER_AUTH_URL,
        audience: env.CLIENT_ORIGINS,
        expirationTime: "15m",
        definePayload: ({ user }) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role ?? "customer",
        }),
      },
    }),
  ],
})

export type Session = typeof auth.$Infer.Session
