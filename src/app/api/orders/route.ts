import type { QueryFilter } from "mongoose"

import {
  badRequest,
  created,
  fail,
  handleUnexpected,
  okList,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { parseRoles, requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { ORDER_STATUSES } from "@/lib/orders"
import { orderCreateSchema } from "@/lib/validators"
import { Order } from "@/models/order"
import { Pizza } from "@/models/pizza"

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

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = orderCreateSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    // Delivery must be today or later, at most 30 days out. Dates are stored at
    // UTC midnight so "Dec 15" is the same day for every server.
    const deliveryDate = new Date(`${parsed.data.deliveryDate}T00:00:00.000Z`)
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    const latest = new Date(today)
    latest.setUTCDate(latest.getUTCDate() + 30)

    if (Number.isNaN(deliveryDate.getTime())) {
      return badRequest("Provide a valid delivery date")
    }
    if (deliveryDate < today) {
      return badRequest("The delivery date cannot be in the past")
    }
    if (deliveryDate > latest) {
      return badRequest("Orders can be scheduled at most 30 days ahead")
    }

    // Merge duplicate lines, then load every pizza in one query.
    const quantities = new Map<string, number>()
    for (const item of parsed.data.items) {
      const quantity = Math.min(20, (quantities.get(item.pizzaId) ?? 0) + item.quantity)
      quantities.set(item.pizzaId, quantity)
    }

    const pizzas = await Pizza.find({ _id: { $in: [...quantities.keys()] } })
    const byId = new Map(pizzas.map((pizza) => [pizza.id, pizza]))

    for (const pizzaId of quantities.keys()) {
      const pizza = byId.get(pizzaId)
      if (!pizza) {
        return badRequest("One of the selected pizzas no longer exists")
      }
      if (!pizza.isAvailable) {
        return badRequest(`${pizza.name} is currently unavailable`)
      }
      if (pizza.status !== "approved") {
        return badRequest(`${pizza.name} is not available for ordering`)
      }
      // A vendor account can shop elsewhere, but not from its own kitchen.
      if (pizza.vendorId === guard.session.user.id) {
        return fail(403, "You cannot order your own menu items")
      }
    }

    const vendorIds = new Set(
      pizzas
        .map((pizza) => pizza.vendorId)
        .filter((value): value is string => typeof value === "string")
    )

    if (vendorIds.size > 1) {
      return badRequest("One order can only contain pizzas from one restaurant")
    }

    const items = [...quantities.entries()].map(([pizzaId, quantity]) => {
      const pizza = byId.get(pizzaId)!
      return {
        pizzaId,
        name: pizza.name,
        price: pizza.price,
        quantity,
        imageUrl: pizza.imageUrl,
      }
    })

    const total = Math.round(
      items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100
    ) / 100

    const order = await Order.create({
      userId: guard.session.user.id,
      customerName: guard.session.user.name,
      customerEmail: guard.session.user.email,
      vendorId: vendorIds.size === 1 ? [...vendorIds][0] : null,
      items,
      total,
      deliveryDate,
      address: parsed.data.address,
      phone: parsed.data.phone,
      notes: parsed.data.notes,
      history: [
        { status: "pending", at: new Date(), by: guard.session.user.id },
      ],
    })

    return created(order)
  } catch (error) {
    return handleUnexpected(error)
  }
}
