import { z } from "zod"

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single dashes"
  )

/** An empty string means "no image yet"; otherwise it must be an absolute URL. */
const imageUrlSchema = z.union([z.url(), z.literal("")])

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Provide a valid category id")

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: slugSchema.optional(),
  description: z.string().trim().max(500).default(""),
  imageUrl: imageUrlSchema.default(""),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
})

/**
 * Update schemas deliberately avoid `.partial()` on the create schema: the
 * create schema carries defaults, and defaults would silently overwrite fields
 * the client did not send.
 */
export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  slug: slugSchema.optional(),
  description: z.string().trim().max(500).optional(),
  imageUrl: imageUrlSchema.optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
})

export const pizzaCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema.optional(),
  description: z.string().trim().max(1000).default(""),
  imageUrl: imageUrlSchema.default(""),
  images: z.array(z.string().trim().min(1).max(2000)).max(5).default([]),
  location: z.string().trim().max(120).default(""),
  price: z.coerce.number().min(0).max(1000),
  categoryId: objectIdSchema,
  ingredients: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .default([]),
  isAvailable: z.boolean().default(true),
  isVegetarian: z.boolean().default(false),
  isSpicy: z.boolean().default(false),
})

export const pizzaUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  slug: slugSchema.optional(),
  description: z.string().trim().max(1000).optional(),
  imageUrl: imageUrlSchema.optional(),
  images: z.array(z.string().trim().min(1).max(2000)).max(5).optional(),
  location: z.string().trim().max(120).optional(),
  price: z.coerce.number().min(0).max(1000).optional(),
  categoryId: objectIdSchema.optional(),
  ingredients: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  isAvailable: z.boolean().optional(),
  isVegetarian: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  /** Admin-only: approve or reject a vendor submission. */
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  rejectionReason: z.string().trim().max(300).optional(),
})

export const pizzaListQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.string().trim().max(60).optional(),
  location: z.string().trim().max(120).optional(),
  available: z.enum(["true", "false"]).optional(),
  /** `true` returns only the signed-in vendor's own pizzas. */
  mine: z.enum(["true", "false"]).optional(),
  /** Admin moderation: `all`, or one moderation state. */
  status: z.enum(["all", "pending", "approved", "rejected"]).optional(),
  /** `true` returns pizzas promoted by Premium vendors (homepage placement). */
  featured: z.enum(["true", "false"]).optional(),
  sort: z.enum(["name", "price_asc", "price_desc"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

/**
 * A customer applies to become a vendor. These fields become the first version
 * of the restaurant profile, so the admin can judge a real request.
 */
export const vendorApplicationCreateSchema = z.object({
  restaurantName: z
    .string()
    .trim()
    .min(2, "Restaurant name must be at least 2 characters")
    .max(80, "Restaurant name must be 80 characters or fewer"),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or fewer")
    .default(""),
  address: z
    .string()
    .trim()
    .min(3, "Address must be at least 3 characters")
    .max(200, "Address must be 200 characters or fewer"),
  phone: z
    .string()
    .trim()
    .min(5, "Phone number must be at least 5 characters")
    .max(30, "Phone number must be 30 characters or fewer"),
})

export const vendorApplicationReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
})

export const vendorProfileUpdateSchema = z.object({
  restaurantName: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
})

/**
 * Payment is out of scope for this project, so upgrading is an explicit
 * request rather than a checkout flow. A real integration would create a
 * Stripe subscription here and flip the plan from a webhook instead.
 */
export const subscriptionUpdateSchema = z.object({
  action: z.enum(["upgrade", "cancel"]),
})

const deliveryDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format")

export const orderCreateSchema = z.object({
  items: z
    .array(
      z.object({
        pizzaId: objectIdSchema,
        quantity: z.coerce.number().int().min(1).max(20).default(1),
      })
    )
    .min(1)
    .max(20),
  deliveryDate: deliveryDateSchema,
  address: z.string().trim().min(5).max(200),
  phone: z.string().trim().max(30).default(""),
  notes: z.string().trim().max(500).default(""),
})

export const orderActionSchema = z.object({
  action: z.enum(["accept", "reject", "prepare", "dispatch", "deliver", "cancel"]),
})

/**
 * Admin user controls. Role promotion to vendor stays in the application flow;
 * this only covers suspending an account and closing a restaurant.
 */
export const adminUserActionSchema = z.object({
  action: z.enum(["ban", "unban", "demote"]),
})

export const userSearchSchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: z.enum(["customer", "vendor", "admin"]).optional(),
})

export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>
export type PizzaUpdateInput = z.infer<typeof pizzaUpdateSchema>
