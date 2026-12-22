import { redis } from "./runtime/redis.ts";
import { app } from "./app.ts";
import { log } from "./runtime/log.ts";
import { drainBackground, onShutdown } from "./runtime/lifecycle.ts";
import { prisma } from "./database/prisma.ts";
import { transport } from "./config/mail.ts";
const host = process.env.API_BIND === "0.0.0.0" ? "0.0.0.0" : "127.0.0.1";
const server = app.listen(3100, host, () =>
  log.info({ port: 3100 }, "API listening"),
);
onShutdown("api", async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
  await drainBackground();
  transport.close();
  redis.disconnect();
  await prisma.$disconnect();
});
