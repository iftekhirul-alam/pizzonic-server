import { badRequest, created, fail, handleUnexpected } from "@/lib/api"
import { requireRole } from "@/lib/auth-guard"
import { env } from "@/lib/env"

const MAX_BYTES = 5 * 1024 * 1024

/**
 * POST /api/uploads — proxy a menu image to ImgBB.
 *
 * The key stays on the server; the browser only ever sees the final URL.
 * Any signed-in account may upload: vendors use it for menu items, and every
 * user can set a profile photo the same way.
 */
export async function POST(request: Request) {
  try {
    const guard = await requireRole(request, ["customer", "vendor", "admin"])
    if ("response" in guard) {
      return guard.response
    }

    if (!env.IMGBB_API_KEY) {
      return fail(
        503,
        "Image uploads are not configured. Add IMGBB_API_KEY to pizzonic-server/.env.local and restart the server."
      )
    }

    let form: FormData
    try {
      form = await request.formData()
    } catch {
      return badRequest("Request body must be multipart/form-data")
    }
    const file = form.get("file")

    if (!(file instanceof File)) {
      return badRequest("Attach an image file in the `file` field")
    }

    if (!file.type.startsWith("image/")) {
      return badRequest("Only image files can be uploaded")
    }

    if (file.size > MAX_BYTES) {
      return badRequest("Images must be 5 MB or smaller")
    }

    const body = new FormData()
    body.set("image", file, file.name || "menu-item.jpg")

    const response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      { method: "POST", body }
    )

    const payload = (await response.json().catch(() => null)) as
      | {
          success?: boolean
          data?: {
            url?: string
            display_url?: string
            thumb?: { url?: string }
            error?: { message?: string }
          }
          error?: { message?: string }
        }
      | null

    const url = payload?.data?.display_url ?? payload?.data?.url
    if (!response.ok || !url) {
      return fail(
        502,
        payload?.error?.message ??
          payload?.data?.error?.message ??
          "ImgBB rejected the upload"
      )
    }

    return created({
      url,
      thumbnail: payload?.data?.thumb?.url ?? url,
    })
  } catch (error) {
    return handleUnexpected(error)
  }
}
