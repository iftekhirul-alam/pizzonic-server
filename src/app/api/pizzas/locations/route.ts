import { handleUnexpected, ok } from "@/lib/api"
import { connectToDatabase } from "@/lib/db"
import { Pizza } from "@/models/pizza"

/**
 * GET /api/pizzas/locations
 *
 * Distinct delivery areas with at least one approved, available item — used by
 * the Browse Menu location filter.
 */
export async function GET() {
  try {
    await connectToDatabase()

    const locations = await Pizza.distinct("location", {
      status: "approved",
      isAvailable: true,
      location: { $nin: ["", null] },
    })

    return ok(
      (locations as string[])
        .filter((value) => typeof value === "string" && value.trim().length > 0)
        .sort((a, b) => a.localeCompare(b))
    )
  } catch (error) {
    return handleUnexpected(error)
  }
}
