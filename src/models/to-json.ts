import type { SchemaOptions } from "mongoose"

/**
 * One JSON shape for every document we return: `_id` becomes `id`, and the
 * internal `__v` version key never leaks to clients.
 */
export const documentToJson: SchemaOptions["toJSON"] = {
  virtuals: true,
  versionKey: false,
  transform(_doc, ret) {
    const json = ret as unknown as Record<string, unknown>
    json.id = String(json._id)
    delete json._id
    delete json.__v
    return json
  },
}
