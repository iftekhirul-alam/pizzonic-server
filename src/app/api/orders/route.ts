import type { QueryFilter } from "mongoose"

import {
  badRequest,
  created,
  handleUnexpected,
  okList,
} from "@/lib/api"
import { parseRoles, requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { prepareOrderDraft } from "@/lib/order-draft"
import { ORDER_STATUSES } from "@/lib/orders"
import { Order } from "@/models/order"

/**
 * GET /api/orders
 *
 * Customers see their own orders, vendors see orders placed with their
 * restaurant, and admins see the whole platform ledger. `?status=` narrows it.
 */
export async function GET(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const requestedStatus = new URL(request.url).searchParams.get("status")
    if (
      requestedStatus &&
      !(ORDER_STATUSES as readonly string[]).includes(requestedStatus)
    ) {
      return badRequest(`Unknown order status "${requestedStatus}"`)
    }

    const roles = parseRoles(guard.session.user.role)
    const filter: QueryFilter<typeof Order> = {}
    const userId = guard.session.user.id

    if (!roles.includes("admin")) {
      const scopes: QueryFilter<typeof Order>[] = []
      if (roles.includes("vendor")) scopes.push({ vendorId: userId })
      if (roles.includes("customer")) scopes.push({ userId })

      // Dual-role accounts (vendor and customer) see both sides of their
      // history; single-role accounts get a simple equality filter.
      if (scopes.length === 2) {
        filter.$or = scopes
      } else if (scopes.length === 1) {
        Object.assign(filter, scopes[0])
      }
    }

    if (requestedStatus) {
      filter.status = requestedStatus
    }

    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(100)

    return okList(orders, { total: orders.length })
  } catch (error) {
    return handleUnexpected(error)
  }
}

/**
 * POST /api/orders — customers and vendors place an order.
 *
 * A vendor may order from other restaurants but never from their own menu, and
 * admins do not shop on the platform. Prices and names are copied from the
 * database, never from the request, so a tampered client cannot set its own
 * total.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const prepared = await prepareOrderDraft(request, guard.session.user)
    if ("response" in prepared) {
      return prepared.response
    }

    const { draft } = prepared
    const order = await Order.create({
      userId: draft.userId,
      customerName: draft.customerName,
      customerEmail: draft.customerEmail,
      vendorId: draft.vendorId,
      items: draft.items,
      total: draft.total,
      deliveryDate: draft.deliveryDate,
      address: draft.address,
      phone: draft.phone,
      notes: draft.notes,
      paymentMethod: "cash",
      paymentStatus: "unpaid",
      history: [
        { status: "pending", at: new Date(), by: guard.session.user.id },
      ],
    })

    return created(order)
  } catch (error) {
    return handleUnexpected(error)
  }
}
