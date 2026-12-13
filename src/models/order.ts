import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { ORDER_STATUSES } from "@/lib/orders"
import { documentToJson } from "@/models/to-json"

/**
 * Item details are snapshotted on purpose: renaming a pizza or changing its
 * price must not rewrite the history of orders that were already placed.
 */
const orderItemSchema = new Schema(
  {
    pizzaId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 20 },
    imageUrl: { type: String, default: "" },
  },
  { _id: false }
)

const historyEntrySchema = new Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, required: true },
    by: { type: String, default: null },
  },
  { _id: false }
)

const orderSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    customerName: { type: String, required: true, trim: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    /** `null` when the order only contains platform (house) menu items. */
    vendorId: { type: String, default: null, index: true },
    items: { type: [orderItemSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "pending",
      index: true,
    },
    deliveryDate: { type: Date, required: true, index: true },
    address: { type: String, required: true, trim: true, maxlength: 200 },
    phone: { type: String, default: "", trim: true, maxlength: 30 },
    notes: { type: String, default: "", trim: true, maxlength: 500 },
    paymentMethod: {
      type: String,
      enum: ["cash", "stripe"],
      default: "cash",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    stripeSessionId: { type: String, default: null, index: true },
    paidAt: { type: Date, default: null },
    history: { type: [historyEntrySchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

orderSchema.index({ userId: 1, deliveryDate: 1, status: 1 })

export type OrderDoc = InferSchemaType<typeof orderSchema>

export const Order =
  (models.Order as Model<OrderDoc> | undefined) ??
  model<OrderDoc>("Order", orderSchema)
