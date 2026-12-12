export type SubscriptionPlan = "free" | "premium"

/**
 * Free vendors may publish this many pizzas. Premium is unlimited, which is
 * represented as `null` (not a magic number) so the UI can say "Unlimited".
 */
export const FREE_MENU_LIMIT = 5

export function menuLimitFor(plan: string): number | null {
  return plan === "premium" ? null : FREE_MENU_LIMIT
}

export const premiumBenefits = [
  "Unlimited menu items (Free plan: 5)",
  'Featured placement on the homepage',
  'A "Premium" badge on every pizza',
]
