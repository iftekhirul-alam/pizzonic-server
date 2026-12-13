import type Stripe from "stripe"

import { badRequest, fail, handleUnexpected, ok } from "@/lib/api"
import { connectToDatabase } from "@/lib/db"
import { env } from "@/lib/env"
import { getStripe, stripeNotConfigured } from "@/lib/stripe"
import {
  cancelVendorSubscriptionByStripeId,
  fulfillCheckoutSession,
  recordFailedSubscriptionCheckout,
} from "@/lib/stripe-fulfillment"

/**
 * POST /api/stripe/webhook
 *
 * Verifies Stripe's signature against the raw request body and processes
 * completed checkouts and cancelled subscriptions.
 */
export async function POST(request: Request) {
  try {
    const stripe = getStripe()
    if (!stripe) {
      return stripeNotConfigured()
    }

    if (!env.STRIPE_WEBHOOK_SECRET) {
      return fail(
        503,
        "STRIPE_WEBHOOK_SECRET is not configured in pizzonic-server/.env.local"
      )
    }

    const signature = request.headers.get("stripe-signature")
    if (!signature) {
      return badRequest("Missing stripe-signature header")
    }

    const rawBody = await request.text()

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        env.STRIPE_WEBHOOK_SECRET
      )
    } catch (error) {
      return badRequest(
        error instanceof Error ? error.message : "Invalid webhook signature"
      )
    }

    await connectToDatabase()

    if (event.type === "checkout.session.completed") {
      await fulfillCheckoutSession(
        event.data.object as Stripe.Checkout.Session
      )
    }

    if (event.type === "checkout.session.async_payment_failed") {
      await recordFailedSubscriptionCheckout(
        event.data.object as Stripe.Checkout.Session
      )
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription
      await cancelVendorSubscriptionByStripeId(subscription.id)
    }

    return ok({ received: true })
  } catch (error) {
    return handleUnexpected(error)
  }
}
