import { VendorProfile } from "@/models/vendor-profile"

/**
 * Serialise pizzas for the client and attach the owner's restaurant + plan.
 *
 * `isPremium` is derived on every read rather than stored on the pizza: when a
 * vendor cancels, their badge and homepage placement disappear immediately.
 */
export async function withVendorInfo(docs: Array<{ toJSON(): unknown }>) {
  const pizzas = docs.map(
    (doc) => doc.toJSON() as Record<string, unknown> & { vendorId?: string | null }
  )

  const vendorIds = [
    ...new Set(
      pizzas
        .map((pizza) => pizza.vendorId)
        .filter((value): value is string => typeof value === "string")
    ),
  ]

  const profiles = vendorIds.length
    ? await VendorProfile.find({ userId: { $in: vendorIds } })
    : []

  const byUser = new Map(profiles.map((profile) => [profile.userId, profile]))

  return pizzas.map((pizza) => {
    const profile = pizza.vendorId ? byUser.get(pizza.vendorId) : undefined

    return {
      ...pizza,
      isPremium: profile?.plan === "premium",
      vendor: profile
        ? { restaurantName: profile.restaurantName, plan: profile.plan }
        : null,
    }
  })
}
