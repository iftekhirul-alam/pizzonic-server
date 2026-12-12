import { VendorApplication } from "@/models/vendor-application"
import { VendorProfile } from "@/models/vendor-profile"

type SessionUser = { id: string; name: string }

/**
 * Every vendor has exactly one restaurant profile. It is normally created when
 * an admin approves the application; this lazy helper covers accounts that were
 * approved before profiles existed (and keeps the dashboard from 500-ing).
 */
export async function ensureVendorProfile(user: SessionUser) {
  const existing = await VendorProfile.findOne({ userId: user.id })
  if (existing) {
    return existing
  }

  const application = await VendorApplication.findOne({
    userId: user.id,
    status: "approved",
  }).sort({ createdAt: -1 })

  try {
    return await VendorProfile.create({
      userId: user.id,
      restaurantName: application?.restaurantName ?? `${user.name}'s Kitchen`,
      description: application?.description ?? "",
      address: application?.address ?? "",
      phone: application?.phone ?? "",
      plan: "free",
    })
  } catch {
    // A concurrent request won the unique-index race; use its document.
    const created = await VendorProfile.findOne({ userId: user.id })
    if (!created) {
      throw new Error("Could not create the vendor profile")
    }
    return created
  }
}
