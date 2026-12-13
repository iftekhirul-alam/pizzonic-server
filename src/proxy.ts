import { NextResponse, type NextRequest } from "next/server"

import { env } from "@/lib/env"

/**
 * The browser app (localhost:3000) and this API (localhost:8000) are different
 * origins, so every API response needs CORS headers and preflights must be
 * answered before they reach a route handler.
 */
export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin")
  const allowed = origin !== null && env.CLIENT_ORIGINS.includes(origin)

  if (request.method === "OPTIONS") {
    const response = new NextResponse(null, { status: 204 })
    if (allowed) {
      applyCorsHeaders(response, origin)
    }
    return response
  }

  const response = NextResponse.next()
  if (allowed) {
    applyCorsHeaders(response, origin)
  }
  return response
}

function applyCorsHeaders(response: NextResponse, origin: string) {
  response.headers.set("Access-Control-Allow-Origin", origin)
  response.headers.set("Access-Control-Allow-Credentials", "true")
  response.headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PATCH, DELETE, OPTIONS"
  )
  response.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  )
  response.headers.set("Access-Control-Expose-Headers", "set-auth-jwt")
  response.headers.append("Vary", "Origin")
}

export const config = {
  matcher: "/api/:path*",
}
