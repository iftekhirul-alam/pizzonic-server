import { mongodbAdapter } from "@better-auth/mongo-adapter"
import { betterAuth } from "better-auth"
import { admin } from "better-auth/plugins"

import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"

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

  // The browser app lives on a different port, so it counts as a separate
  // origin for CORS and CSRF checks.
  trustedOrigins: env.CLIENT_ORIGINS,

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // extend once per day of activity
  },

  // Adds `role` / `banned` to the user document plus the admin-only endpoints.
  plugins: [admin()],
})

export type Session = typeof auth.$Infer.Session
