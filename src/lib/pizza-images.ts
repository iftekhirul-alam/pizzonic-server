/**
 * Keep `images` and `imageUrl` consistent. The first gallery image doubles as
 * the card thumbnail and the image snapshotted into an order.
 */
export function normalizeImages(images: string[], imageUrl: string) {
  const gallery = (images.length > 0 ? images : imageUrl ? [imageUrl] : []).filter(
    Boolean
  )

  return { images: gallery, imageUrl: gallery[0] ?? "" }
}
