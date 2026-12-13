export const ORDER_STATUSES = [
  "pending",
  "accepted",
  "preparing",
  "out_for_delivery",
  "delivered",
  "rejected",
  "cancelled",
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** Orders that block placing another order for the same item and delivery date. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "accepted",
  "preparing",
  "out_for_delivery",
]

/**
 * Who may move an order to which status.
 *
 * A customer can only cancel their own order while it is still pending. A
 * vendor walks the fulfilment path. Admin may do either as an override.
 */
export function canApplyAction(
  status: OrderStatus,
  action: string
): boolean {
  switch (action) {
    case "accept":
      return status === "pending"
    case "reject":
      return status === "pending"
    case "prepare":
      return status === "accepted"
    case "dispatch":
      return status === "preparing"
    case "deliver":
      return status === "out_for_delivery"
    case "cancel":
      return status === "pending"
    default:
      return false
  }
}

export const actionStatus: Record<string, OrderStatus> = {
  accept: "accepted",
  reject: "rejected",
  prepare: "preparing",
  dispatch: "out_for_delivery",
  deliver: "delivered",
  cancel: "cancelled",
}
