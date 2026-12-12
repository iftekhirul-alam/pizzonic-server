import mongoose from "mongoose"

import { connectToDatabase } from "@/lib/db"

/**
 * Liveness/readiness probe. Returns 503 when the database cannot be reached so
 * uptime checks notice a half-broken deployment.
 */
export async function GET() {
  let database: "connected" | "unreachable" = "unreachable"
  let detail: string | undefined

  try {
    await connectToDatabase()
    database = mongoose.connection.readyState === 1 ? "connected" : "unreachable"
    if (database === "unreachable") {
      detail = "MongoDB connection is not ready"
    }
  } catch (error) {
    console.error("[pizzonic-server] health check failed", error)
    detail = error instanceof Error ? error.message : "Unknown database error"
  }

  return Response.json(
    {
      status: database === "connected" ? "ok" : "degraded",
      service: "pizzonic-server",
      database,
      ...(detail ? { detail } : {}),
      timestamp: new Date().toISOString(),
    },
    { status: database === "connected" ? 200 : 503 }
  )
}
