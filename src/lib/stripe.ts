import Stripe from "stripe"

import { fail } from "@/lib/api"
import { env } from "@/lib/env"

let cachedStripe: Stripe | null | undefined

/**
 * Lazy Stripe SDK instance. Returns `null` when `STRIPE_SECRET_KEY` is not set
 * so non-payment routes keep running cleanly during local setup.
 */
export function getStripe(): Stripe | null {
  if (cachedStripe !== undefined) {
    return cachedStripe
  }

  cachedStripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null
  return cachedStripe
}

export function stripeNotConfigured() {
  return fail(
    503,
    "Stripe is not configured. Add STRIPE_SECRET_KEY to pizzonic-server/.env.local and restart the server."
  )
}

/** Resolve a safe client origin for Stripe `success_url` / `cancel_url`. */
export function clientOriginFor(request: Request): string {
  const origin = request.headers.get("origin")
  if (origin && env.CLIENT_ORIGINS.includes(origin)) {
    return origin
  }
  return env.CLIENT_ORIGINS[0] ?? "http://localhost:3000"
}
