import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import { documentToJson } from "@/models/to-json"

const pizzaSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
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
      maxlength: 1000,
    },
    imageUrl: {
      type: String,
      default: "",
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      max: 1000,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true,
      index: true,
    },
    /**
     * The vendor that owns this pizza. `null` means it belongs to the house
     * menu (seeded or admin-created).
     */
    vendorId: {
      type: String,
      default: null,
      index: true,
    },
    ingredients: {
      type: [String],
      default: [],
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isVegetarian: {
      type: Boolean,
      default: false,
    },
    isSpicy: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: documentToJson,
  }
)

// Speeds up the `?search=` filter used by the menu endpoints.
pizzaSchema.index({ name: "text", description: "text" })

// The client gets the category inline, while `categoryId` stays a plain id.
pizzaSchema.virtual("category", {
  ref: "Category",
  localField: "categoryId",
  foreignField: "_id",
  justOne: true,
})

export type PizzaDoc = InferSchemaType<typeof pizzaSchema>

export const Pizza =
  (models.Pizza as Model<PizzaDoc> | undefined) ??
  model<PizzaDoc>("Pizza", pizzaSchema)
