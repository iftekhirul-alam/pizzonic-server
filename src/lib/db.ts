import mongoose from "mongoose"
import { connection } from "next/server"

import { env } from "@/lib/env"

type MongooseCache = {
  connection: typeof mongoose | null
  promise: Promise<typeof mongoose> | null
}

/**
 * Cache the connection on `globalThis` so hot reloads in development reuse the
 * same pool instead of opening a new one per module reload.
 */
const globalForMongoose = globalThis as typeof globalThis & {
  __pizzonicMongoose?: MongooseCache
}

const cache = (globalForMongoose.__pizzonicMongoose ??= {
  connection: null,
  promise: null,
})

export async function connectToDatabase() {
  // Cache Components are enabled on this project. Without a request-time API
  // call, a GET handler that only talks to the database would be attempted
  // during `next build`. `connection()` opts this call site into request-time
  // rendering so builds never need the database.
  await connection()

  if (cache.connection) {
    return cache.connection
  }

  if (!cache.promise) {
    cache.promise = mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB,
      serverSelectionTimeoutMS: 10_000,
    })
  }

  try {
    cache.connection = await cache.promise
    return cache.connection
  } catch (error) {
    // Let the next request retry instead of caching a rejected promise.
    cache.promise = null
    throw error
  }
}
