import app from "./app.js";
import { closeMongoDB, connectToMongoDB } from "./config/db.js";
import { env } from "./config/env.js";

let server = null;

async function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down HandiGo API...`);

  if (server) {
    await new Promise((resolve) => server.close(resolve));
    server = null;
  }

  await closeMongoDB();
  process.exit(0);
}

export async function startServer() {
  // Vercel imports the app and invokes it as a serverless function.
  if (process.env.VERCEL) {
    return;
  }

  try {
    await connectToMongoDB();

    server = app.listen(env.port, () => {
      console.log(
        `HandiGo API listening on http://localhost:${env.port} (${env.nodeEnv})`
      );
    });

    server.on("error", (error) => {
      console.error("HTTP server error:", error);
      process.exit(1);
    });

    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });
    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("Unable to start the HandiGo API:", error);
    process.exit(1);
  }
}
