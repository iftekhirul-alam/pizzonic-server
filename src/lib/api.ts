type ValidationIssue = {
  path: readonly PropertyKey[]
  message: string
}

/** Every success response is `{ "data": ... }`. */
export function ok(data: unknown, init?: ResponseInit) {
  return Response.json({ data }, init)
}

export function okList(data: unknown, meta: Record<string, unknown>) {
  return Response.json({ data, meta })
}

export function created(data: unknown) {
  return Response.json({ data }, { status: 201 })
}

/** Every failure response is `{ "error": { "message": ... } }`. */
export function fail(status: number, message: string, issues?: unknown) {
  return Response.json(
    { error: { message, ...(issues ? { issues } : {}) } },
    { status }
  )
}

export function badRequest(message: string) {
  return fail(400, message)
}

export function notFound(resource: string) {
  return fail(404, `${resource} not found`)
}

export function conflict(message: string) {
  return fail(409, message)
}

export function validationError(issues: readonly ValidationIssue[]) {
  return fail(
    422,
    "Validation failed",
    issues.map((issue) => ({
      path: issue.path.map(String).join(".") || "body",
      message: issue.message,
    }))
  )
}

export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json()

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return null
    }

    return body as Record<string, unknown>
  } catch {
    return null
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  )
}

export function handleUnexpected(error: unknown) {
  if (isDuplicateKeyError(error)) {
    return conflict("A record with that slug already exists")
  }

  console.error("[pizzonic-server]", error)
  return fail(500, "Unexpected server error")
}
