import { MongoClient } from "mongodb"

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error("MONGODB_URI missing")

  const client = new MongoClient(uri)
  await client.connect()
  const db = client.db(process.env.MONGODB_DB ?? "pizzonic")

  const names = new Set(
    (await db.listCollections().toArray()).map((entry) => entry.name)
  )

  if (names.has("pizzas")) {
    const docs = await db.collection("pizzas").find({}).toArray()

    if (docs.length > 0) {
      await db.collection("menuItems").bulkWrite(
        docs.map((doc) => {
          const { _id, ...rest } = doc
          const imageUrl = typeof rest.imageUrl === "string" ? rest.imageUrl : ""
          const images = Array.isArray(rest.images) && rest.images.length > 0
            ? rest.images
            : imageUrl
              ? [imageUrl]
              : []

          return {
            updateOne: {
              filter: { _id },
              update: {
                $set: {
                  ...rest,
                  status: rest.status ?? "approved",
                  location:
                    typeof rest.location === "string" && rest.location.trim()
                      ? rest.location
                      : "Naples District",
                  images,
                  imageUrl,
                },
              },
              upsert: true,
            },
          }
        })
      )
    }

    await db.collection("pizzas").rename("pizzas_legacy_backup", {
      dropTarget: true,
    })

    console.log(`Migrated ${docs.length} items from pizzas -> menuItems`)
  } else {
    console.log("No legacy pizzas collection found")
  }

  console.log(
    "menuItems:",
    await db.collection("menuItems").countDocuments(),
    "approved:",
    await db.collection("menuItems").countDocuments({ status: "approved" })
  )

  await client.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
