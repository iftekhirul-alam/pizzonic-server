import { ObjectId } from "mongodb"

import { badRequest, handleUnexpected, okList } from "@/lib/api"
import { requireAdmin } from "@/lib/auth-guard"
import { connectToDatabase } from "@/lib/db"
import { env } from "@/lib/env"
import { mongoClient } from "@/lib/mongo-client"
import {
  TRANSACTION_STATUSES,
  Transaction,
  type TransactionStatus,
} from "@/models/transaction"
import { VendorProfile } from "@/models/vendor-profile"

type StoredUser = {
  _id: ObjectId
  name: string
  email: string
}

/**
 * GET /api/admin/transactions
 *
 * Read-only subscription payment ledger for admins. No mutating endpoints
 * exist on purpose so payment records cannot be altered after the fact.
 */
export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request)
    if ("response" in guard) {
      return guard.response
    }

    await connectToDatabase()

    const requestedStatus = new URL(request.url).searchParams.get("status")
    if (
      requestedStatus &&
      !(TRANSACTION_STATUSES as readonly string[]).includes(requestedStatus)
    ) {
      return badRequest(`Unknown transaction status "${requestedStatus}"`)
    }

    const filter = requestedStatus
      ? { status: requestedStatus as TransactionStatus }
      : {}

    const transactions = await Transaction.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)

    const vendorIds = [
      ...new Set(transactions.map((entry) => entry.vendorId).filter(Boolean)),
    ]

    const objectIds = vendorIds
      .filter((id) => /^[a-f\d]{24}$/i.test(id))
      .map((id) => new ObjectId(id))

    const [profiles, users] = await Promise.all([
      vendorIds.length
        ? VendorProfile.find({ userId: { $in: vendorIds } })
        : [],
      objectIds.length
        ? mongoClient
            .db(env.MONGODB_DB)
            .collection<StoredUser>("user")
            .find({ _id: { $in: objectIds } })
            .toArray()
        : [],
    ])

    const profileByUser = new Map(profiles.map((p) => [p.userId, p]))
    const userById = new Map(users.map((u) => [String(u._id), u]))

    const data = transactions.map((entry) => {
      const json = entry.toJSON() as unknown as Record<string, unknown>
      const profile = profileByUser.get(entry.vendorId)
      const user = userById.get(entry.vendorId)

      return {
        ...json,
        vendor: {
          id: entry.vendorId,
          name: user?.name ?? "Unknown vendor",
          email: user?.email ?? "",
          restaurantName: profile?.restaurantName ?? null,
        },
      }
    })

    const succeeded = transactions.filter((entry) => entry.status === "succeeded")
    const revenue =
      Math.round(succeeded.reduce((sum, entry) => sum + entry.amount, 0) * 100) /
      100

    return okList(data, {
      total: data.length,
      succeededCount: succeeded.length,
      revenue,
    })
  } catch (error) {
    return handleUnexpected(error)
  }
}
