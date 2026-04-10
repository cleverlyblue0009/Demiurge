import { createApp } from "./src/app.js";

const requestedPort = Number(process.env.PORT || 3000);
const app = createApp({ port: requestedPort });

const shutdown = async () => {
  await app.stop();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

app
  .start()
  .then(({ port }) => {
    console.log(`Time Capsule Consciousness listening at http://localhost:${port}`);
  })
  .catch(async (error) => {
    console.error("Failed to start Time Capsule Consciousness:", error);
    await app.stop();
    process.exit(1);
  });
