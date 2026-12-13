import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

export const TRANSACTION_STATUSES = [
  "pending",
  "succeeded",
  "failed",
  "refunded",
] as const

export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number]

/**
 * Immutable vendor subscription payment ledger.
 * Populated strictly from verified Stripe events; admins have read-only access
 * and cannot edit payment statuses.
 */
const transactionSchema = new Schema(
  {
    vendorId: {
      type: String,
      required: true,
      index: true,
    },
    plan: {
      type: String,
      enum: ["free", "premium"],
      default: "premium",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      default: "usd",
      lowercase: true,
      trim: true,
    },
    stripeSessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    stripeSubscriptionId: {
      type: String,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: "pending",
      index: true,
    },
  },
  {
    collection: "transactions",
    timestamps: true,
    toJSON: documentToJson,
  }
)

export type TransactionDoc = InferSchemaType<typeof transactionSchema>

export const Transaction =
  (models.Transaction as Model<TransactionDoc> | undefined) ??
  model<TransactionDoc>("Transaction", transactionSchema)
