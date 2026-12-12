import { mongodbAdapter } from "@better-auth/mongo-adapter"
import { betterAuth } from "better-auth"
import { admin } from "better-auth/plugins"

import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"
import { roles } from "@/lib/roles"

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
    minPasswordLength: 8,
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

  // Adds `role` / `banned` to the user document plus the admin-only endpoints.
  // New sign-ups become customers; admins can promote them to vendor/admin.
  plugins: [
    admin({
      defaultRole: "customer",
      roles,
    }),
  ],
})

export type Session = typeof auth.$Infer.Session
