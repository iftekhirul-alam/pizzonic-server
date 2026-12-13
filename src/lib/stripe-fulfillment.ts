import type Stripe from "stripe"

import { ensureVendorProfile } from "@/lib/vendor"
import { Order } from "@/models/order"
import { PendingCheckout } from "@/models/pending-checkout"
import { VendorProfile } from "@/models/vendor-profile"

function extractId(
  value: string | { id: string } | null | undefined
): string | null {
  if (!value) return null
  return typeof value === "string" ? value : value.id
}

/**
 * Idempotently convert a completed Stripe Checkout session into either a paid
 * `Order` or an active Vendor Premium plan. Safe if called by both the browser
 * return page (`/api/stripe/verify`) and the webhook (`/api/stripe/webhook`).
 */
export async function fulfillCheckoutSession(session: Stripe.Checkout.Session) {
  const kind = session.metadata?.kind
  const userId = session.metadata?.userId

  if (kind === "order") {
    const existing = await Order.findOne({ stripeSessionId: session.id })
    if (existing) {
      return { kind: "order" as const, order: existing }
    }

    if (session.payment_status !== "paid") {
      throw new Error("Payment has not completed yet")
    }

    const checkoutId = session.metadata?.checkoutId
    const pending = checkoutId
      ? await PendingCheckout.findById(checkoutId)
      : await PendingCheckout.findOne({ stripeSessionId: session.id })

    if (!pending) {
      throw new Error("Checkout snapshot could not be found or has expired")
    }

    const order = await Order.create({
      userId: pending.userId,
      customerName: pending.customerName,
      customerEmail: pending.customerEmail,
      vendorId: pending.vendorId,
      items: pending.items,
      total: pending.total,
      deliveryDate: pending.deliveryDate,
      address: pending.address,
      phone: pending.phone,
      notes: pending.notes,
      paymentMethod: "stripe",
      paymentStatus: "paid",
      stripeSessionId: session.id,
      paidAt: new Date(),
      history: [{ status: "pending", at: new Date(), by: pending.userId }],
    })

    await PendingCheckout.deleteOne({ _id: pending._id })

    return { kind: "order" as const, order }
  }

  if (kind === "subscription" && userId) {
    if (session.status !== "complete") {
      throw new Error("Subscription checkout has not completed yet")
    }

    const profile = await ensureVendorProfile({
      id: userId,
      name: session.customer_details?.name ?? "Vendor",
    })

    profile.plan = "premium"
    profile.premiumSince ??= new Date()
    profile.stripeCustomerId =
      extractId(session.customer) ?? profile.stripeCustomerId
    profile.stripeSubscriptionId =
      extractId(session.subscription) ?? profile.stripeSubscriptionId
    await profile.save()

    return { kind: "subscription" as const, profile }
  }

  throw new Error("Unrecognised Stripe checkout session")
}

export async function cancelVendorSubscriptionByStripeId(
  subscriptionId: string
) {
  await VendorProfile.updateOne(
    { stripeSubscriptionId: subscriptionId },
    {
      $set: {
        plan: "free",
        premiumSince: null,
        stripeSubscriptionId: null,
      },
    }
  )
}
