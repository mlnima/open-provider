import { createApp } from "./app.js";
import { loadEnvFile, parseEnv } from "./config/env.js";
import { ModelManager } from "./models/modelManager.js";
import { TtsManager } from "./tts/manager.js";
import { createLogger } from "./utils/logger.js";

loadEnvFile();

const env = parseEnv();
const logger = createLogger(env);
const manager = new ModelManager(env);
const ttsManager = new TtsManager(env, { modelManager: manager });
const app = await createApp({ env, manager, ttsManager });

const shutdown = async (): Promise<void> => {
  await ttsManager.stopAll();
  await manager.stopAll();
  await app.close();
};

process.once("SIGINT", () => {
  void shutdown().finally(() => process.exit(0));
});

process.once("SIGTERM", () => {
  void shutdown().finally(() => process.exit(0));
});

await app.listen({ host: env.HOST, port: env.PORT });
logger.info({ host: env.HOST, port: env.PORT }, "gguf-model-provider listening");
