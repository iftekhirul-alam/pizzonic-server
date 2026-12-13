import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

const pendingItemSchema = new Schema(
  {
    pizzaId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 20 },
    imageUrl: { type: String, default: "" },
  },
  { _id: false }
)

/**
 * Temporary snapshot for an in-flight Stripe Checkout order.
 * Converted into a real `Order` only after Stripe confirms payment, so
 * abandoned checkouts never clutter the kitchen queue.
 */
const pendingCheckoutSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    customerName: { type: String, required: true, trim: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    vendorId: { type: String, default: null },
    items: { type: [pendingItemSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    deliveryDate: { type: Date, required: true },
    address: { type: String, required: true, trim: true, maxlength: 200 },
    phone: { type: String, default: "", trim: true, maxlength: 30 },
    notes: { type: String, default: "", trim: true, maxlength: 500 },
    stripeSessionId: { type: String, default: null, index: true },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

export type PendingCheckoutDoc = InferSchemaType<typeof pendingCheckoutSchema>

export const PendingCheckout =
  (models.PendingCheckout as Model<PendingCheckoutDoc> | undefined) ??
  model<PendingCheckoutDoc>("PendingCheckout", pendingCheckoutSchema)
