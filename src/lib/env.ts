import { z } from "zod"

/** Treat an empty env var (`GOOGLE_CLIENT_ID=`) as "not configured". */
const optionalSecret = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().min(1).optional()
)

/**
 * Fail fast and loudly on a missing or malformed environment.
 * The alternative is a cryptic `undefined` deep inside the auth or db layer.
 */
const envSchema = z.object({
  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required")
    .refine((value) => value.startsWith("mongodb"), {
      message: "MONGODB_URI must start with mongodb:// or mongodb+srv://",
    }),
  MONGODB_DB: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url().default("http://localhost:8000"),
  CLIENT_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
  // Optional: Google login stays hidden/disabled until both are set.
  GOOGLE_CLIENT_ID: optionalSecret,
  GOOGLE_CLIENT_SECRET: optionalSecret,
  // Optional: menu item image uploads. Without it the API explains what to add.
  IMGBB_API_KEY: optionalSecret,
  // Optional: Stripe Checkout + webhook verification.
  STRIPE_SECRET_KEY: optionalSecret,
  STRIPE_WEBHOOK_SECRET: optionalSecret,
  STRIPE_PREMIUM_PRICE_ID: optionalSecret,
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.map(String).join(".")}: ${issue.message}`)
    .join("\n")

  throw new Error(
    `Invalid environment variables:\n${details}\n\nCopy .env.example to .env.local and fill in the missing values.`
  )
}

export const env = parsed.data
