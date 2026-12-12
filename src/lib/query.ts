export function isObjectId(value: string) {
  return /^[a-f\d]{24}$/i.test(value)
}

/** Turn user input into a safe literal for a MongoDB `$regex`. */
export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
