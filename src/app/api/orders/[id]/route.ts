import {
  badRequest,
  conflict,
  fail,
  handleUnexpected,
  notFound,
  ok,
  readJsonBody,
  validationError,
} from "@/lib/api"
import { parseRoles, requireRole } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { actionStatus, canApplyAction, type OrderStatus } from "@/lib/orders"
import { isObjectId } from "@/lib/query"
import { orderActionSchema } from "@/lib/validators"
import { Order } from "@/models/order"

type Context = { params: Promise<{ id: string }> }

/** Admins see every order; vendors and customers only their own. */
function canView(
  roles: string[],
  order: { userId: string; vendorId?: string | null },
  userId: string
) {
  if (roles.includes("admin")) return true
  if (roles.includes("vendor") && order.vendorId === userId) return true
  return roles.includes("customer") && order.userId === userId
}

export async function GET(request: Request, { params }: Context) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    if (!isObjectId(id)) {
      return notFound("Order")
    }

    const order = await Order.findById(id)
    if (!order) {
      return notFound("Order")
    }

    const roles = parseRoles(guard.session.user.role)
    if (!canView(roles, order, guard.session.user.id)) {
      return fail(403, "You do not have access to this order")
    }

    return ok(order)
  } catch (error) {
    return handleUnexpected(error)
  }
}

/**
 * PATCH /api/orders/:id — move an order through its lifecycle.
 *
 * The transition table lives in `lib/orders.ts`; this handler only decides who
 * is allowed to trigger it. A customer can cancel a pending order, the owning
 * vendor can accept/reject and fulfil it, and an admin can do either.
 */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const { id } = await params
    if (!isObjectId(id)) {
      return notFound("Order")
    }

    const order = await Order.findById(id)
    if (!order) {
      return notFound("Order")
    }

    const roles = parseRoles(guard.session.user.role)
    const userId = guard.session.user.id
    const isAdmin = roles.includes("admin")

    const ownsAsVendor = roles.includes("vendor") && order.vendorId === userId
    const ownsAsCustomer =
      roles.includes("customer") && order.userId === userId

    if (!isAdmin && !ownsAsVendor && !ownsAsCustomer) {
      return fail(403, "You do not have access to this order")
    }

    const body = await readJsonBody(request)
    if (!body) {
      return badRequest("Request body must be a JSON object")
    }

    const parsed = orderActionSchema.safeParse(body)
    if (!parsed.success) {
      return validationError(parsed.error.issues)
    }

    const { action } = parsed.data

    // Cancelling is a customer right; everything else belongs to the kitchen.
    // Dual-role accounts are judged by which side owns this particular order.
    if (!isAdmin) {
      if (action === "cancel" && !ownsAsCustomer) {
        return fail(403, "You can only cancel an order you placed")
      }
      if (action !== "cancel" && !ownsAsVendor) {
        return fail(403, "Only the restaurant that owns this order can do that")
      }
    }

    if (!canApplyAction(order.status as OrderStatus, action)) {
      return conflict(
        `Cannot ${action} an order that is already ${order.status}`
      )
    }

    order.status = actionStatus[action]
    order.history.push({
      status: actionStatus[action],
      at: new Date(),
      by: userId,
    })
    await order.save()

    return ok(order)
  } catch (error) {
    return handleUnexpected(error)
  }
}
