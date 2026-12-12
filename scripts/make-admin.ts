/**
 * Promote an existing user to admin.
 *
 *   npm run make-admin -- you@example.com
 *
 * Sign the user up through the app first; this only flips the `role` field that
 * the Better Auth admin plugin reads.
 */
import { MongoClient } from "mongodb"

async function main() {
  const email = process.argv[2]

  if (!email) {
    console.error("Usage: npm run make-admin -- <email>")
    process.exit(1)
  }

  const uri = process.env.MONGODB_URI
  const dbName = process.env.MONGODB_DB ?? "pizzonic"

  if (!uri) {
    console.error("MONGODB_URI is missing. Run with --env-file=.env.local")
    process.exit(1)
  }

  const client = new MongoClient(uri)

  try {
    await client.connect()
    const result = await client
      .db(dbName)
      .collection("user")
      .updateOne({ email }, { $set: { role: "admin" } })

    if (result.matchedCount === 0) {
      console.error(`No user found with email ${email}. Sign up first.`)
      process.exitCode = 1
    } else {
      console.log(`Promoted ${email} to admin.`)
    }
  } finally {
    await client.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
