import { badRequest, conflict, fail, readJsonBody, validationError } from "@/lib/api"
import { ACTIVE_ORDER_STATUSES } from "@/lib/orders"
import { orderCreateSchema } from "@/lib/validators"
import { Order } from "@/models/order"
import { Pizza } from "@/models/pizza"

export type OrderDraftItem = {
  pizzaId: string
  name: string
  price: number
  quantity: number
  imageUrl: string
}

export type OrderDraft = {
  userId: string
  customerName: string
  customerEmail: string
  vendorId: string | null
  items: OrderDraftItem[]
  total: number
  deliveryDate: Date
  address: string
  phone: string
  notes: string
  slugHint: string
}

type SessionUser = { id: string; name: string; email: string }

/**
 * Look up an active order by the same customer for any of the same items on
 * the same UTC delivery day so duplicate active orders are prevented.
 */
async function findDuplicateActiveOrder(
  userId: string,
  pizzaIds: string[],
  deliveryDate: Date
) {
  const dayStart = new Date(deliveryDate)
  const dayEnd = new Date(deliveryDate)
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1)

  return Order.findOne({
    userId,
    status: { $in: ACTIVE_ORDER_STATUSES },
    deliveryDate: { $gte: dayStart, $lt: dayEnd },
    "items.pizzaId": { $in: pizzaIds },
  }).select("items.pizzaId items.name status")
}

/**
 * Validate an incoming order request against live menu data.
 * Shared by cash orders (`POST /api/orders`) and Stripe Checkout
 * (`POST /api/stripe/checkout/order`) so pricing and ownership rules never drift.
 */
export async function prepareOrderDraft(
  request: Request,
  user: SessionUser
): Promise<{ draft: OrderDraft } | { response: Response }> {
  const body = await readJsonBody(request)
  if (!body) {
    return { response: badRequest("Request body must be a JSON object") }
  }

  const parsed = orderCreateSchema.safeParse(body)
  if (!parsed.success) {
    return { response: validationError(parsed.error.issues) }
  }

  const deliveryDate = new Date(`${parsed.data.deliveryDate}T00:00:00.000Z`)
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const latest = new Date(today)
  latest.setUTCDate(latest.getUTCDate() + 30)

  if (Number.isNaN(deliveryDate.getTime())) {
    return { response: badRequest("Provide a valid delivery date") }
  }
  if (deliveryDate < today) {
    return { response: badRequest("The delivery date cannot be in the past") }
  }
  if (deliveryDate > latest) {
    return {
      response: badRequest("Orders can be scheduled at most 30 days ahead"),
    }
  }

  const quantities = new Map<string, number>()
  for (const item of parsed.data.items) {
    const quantity = Math.min(
      20,
      (quantities.get(item.pizzaId) ?? 0) + item.quantity
    )
    quantities.set(item.pizzaId, quantity)
  }

  const pizzas = await Pizza.find({ _id: { $in: [...quantities.keys()] } })
  const byId = new Map(pizzas.map((pizza) => [pizza.id, pizza]))

  for (const pizzaId of quantities.keys()) {
    const pizza = byId.get(pizzaId)
    if (!pizza) {
      return {
        response: badRequest("One of the selected pizzas no longer exists"),
      }
    }
    if (!pizza.isAvailable) {
      return { response: badRequest(`${pizza.name} is currently unavailable`) }
    }
    if (pizza.status !== "approved") {
      return {
        response: badRequest(`${pizza.name} is not available for ordering`),
      }
    }
    if (pizza.vendorId === user.id) {
      return { response: fail(403, "You cannot order your own menu items") }
    }
  }

  const duplicate = await findDuplicateActiveOrder(
    user.id,
    [...quantities.keys()],
    deliveryDate
  )
  if (duplicate) {
    const matchedItem = duplicate.items.find((item) =>
      quantities.has(item.pizzaId)
    )
    const statusLabel = duplicate.status.replace(/_/g, " ")
    return {
      response: conflict(
        `You already have an active (${statusLabel}) order for ${matchedItem?.name ?? "this item"} on ${parsed.data.deliveryDate}. Cancel it or pick another delivery date.`
      ),
    }
  }

  const vendorIds = new Set(
    pizzas
      .map((pizza) => pizza.vendorId)
      .filter((value): value is string => typeof value === "string")
  )

  if (vendorIds.size > 1) {
    return {
      response: badRequest(
        "One order can only contain pizzas from one restaurant"
      ),
    }
  }

  const items: OrderDraftItem[] = [...quantities.entries()].map(
    ([pizzaId, quantity]) => {
      const pizza = byId.get(pizzaId)!
      return {
        pizzaId,
        name: pizza.name,
        price: pizza.price,
        quantity,
        imageUrl: pizza.imageUrl,
      }
    }
  )

  const total =
    Math.round(
      items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100
    ) / 100

  const firstPizza = byId.get(items[0].pizzaId)!

  return {
    draft: {
      userId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      vendorId: vendorIds.size === 1 ? [...vendorIds][0] : null,
      items,
      total,
      deliveryDate,
      address: parsed.data.address,
      phone: parsed.data.phone,
      notes: parsed.data.notes,
      slugHint: firstPizza.slug,
    },
  }
}
