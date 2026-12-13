export type SubscriptionPlan = "free" | "premium"

/**
 * Free vendors may keep this many menu items live. Premium is unlimited, which
 * is represented as `null` (not a magic number) so the UI can say "Unlimited".
 */
export const FREE_MENU_LIMIT = 3
export const PREMIUM_MONTHLY_CENTS = 1900

export function menuLimitFor(plan: string): number | null {
  return plan === "premium" ? null : FREE_MENU_LIMIT
}

export const premiumBenefits = [
  "Unlimited active menu items (Free plan: 3)",
  "Featured placement on the homepage",
  'A "Premium" badge on every menu item',
]
