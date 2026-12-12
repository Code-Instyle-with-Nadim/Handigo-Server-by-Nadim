import { MongoClient } from "mongodb";

import { env } from "./env.js";

let client = null;
let connectPromise = null;

function getClient() {
  if (!env.mongoUri) {
    throw new Error(
      "MONGODB_CONNECT_URI is not configured. Add it to your .env file."
    );
  }

  if (!client) {
    client = new MongoClient(env.mongoUri);
  }

  return client;
}

/**
 * Connect once and reuse the same client for every request. If the first
 * connection fails, the promise is cleared so a later request can retry.
 */
export async function connectToMongoDB() {
  if (!connectPromise) {
    connectPromise = getClient()
      .connect()
      .catch((error) => {
        connectPromise = null;
        throw error;
      });
  }

  return connectPromise;
}

export async function getDb() {
  await connectToMongoDB();

  return getClient().db(env.dbName);
}

export async function getCollection(name) {
  const db = await getDb();

  return db.collection(name);
}

export async function closeMongoDB() {
  if (!client) {
    return;
  }

  await client.close();
  client = null;
  connectPromise = null;
}
