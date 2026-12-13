import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

/**
 * A restaurant on the platform. One profile per vendor account, created when
 * an admin approves the vendor application (or on first access for accounts
 * approved before this model existed).
 */
const vendorProfileSchema = new Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    restaurantName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    address: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
      maxlength: 30,
    },
    plan: {
      type: String,
      enum: ["free", "premium"],
      default: "free",
      index: true,
    },
    premiumSince: {
      type: Date,
      default: null,
    },
    stripeCustomerId: {
      type: String,
      default: null,
    },
    stripeSubscriptionId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

export type VendorProfileDoc = InferSchemaType<typeof vendorProfileSchema>

export const VendorProfile =
  (models.VendorProfile as Model<VendorProfileDoc> | undefined) ??
  model<VendorProfileDoc>("VendorProfile", vendorProfileSchema)
