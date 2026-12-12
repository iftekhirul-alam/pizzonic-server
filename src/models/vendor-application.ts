import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

/**
 * A request from a signed-in customer to become a vendor (restaurant).
 *
 * The applicant's name and email are copied here on purpose: they describe
 * who applied at that moment, and the admin list should not break or change
 * when the user later edits their profile.
 */
const vendorApplicationSchema = new Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    applicantName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    applicantEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 200,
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
      required: true,
      trim: true,
      maxlength: 200,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedBy: {
      type: String,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

export type VendorApplicationDoc = InferSchemaType<
  typeof vendorApplicationSchema
>

export const VendorApplication =
  (models.VendorApplication as Model<VendorApplicationDoc> | undefined) ??
  model<VendorApplicationDoc>("VendorApplication", vendorApplicationSchema)
