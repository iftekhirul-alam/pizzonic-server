import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

const categorySchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    imageUrl: {
      type: String,
      default: "",
      trim: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

export type CategoryDoc = InferSchemaType<typeof categorySchema>

/**
 * `next dev` reloads modules on every edit. Reuse the compiled model when it
 * already exists, otherwise Mongoose throws "model already defined".
 */
export const Category =
  (models.Category as Model<CategoryDoc> | undefined) ??
  model<CategoryDoc>("Category", categorySchema)
