import Fastify, { type FastifyInstance } from "fastify";
import type { Env } from "./config/env.js";
import { createAuthHook } from "./http/auth.js";
import { registerErrorHandler } from "./http/errors.js";
import { registerChatCompletionsRoute } from "./http/routes/chatCompletions.js";
import { registerCompletionsRoute } from "./http/routes/completions.js";
import { registerAudioSpeechRoute } from "./http/routes/audioSpeech.js";
import { registerHealthRoute } from "./http/routes/health.js";
import { registerModelsRoute } from "./http/routes/models.js";
import type { ModelManager } from "./models/modelManager.js";
import type { TtsManager } from "./tts/manager.js";

export type AppOptions = {
  env: Env;
  manager: ModelManager;
  ttsManager?: TtsManager;
};

export const createApp = async ({
  env,
  manager,
  ttsManager
}: AppOptions): Promise<FastifyInstance> => {
  const app = Fastify({ logger: false });

  registerErrorHandler(app);
  await registerHealthRoute(app);

  await app.register(
    async (v1) => {
      v1.addHook("preHandler", createAuthHook(env.API_KEY));
      await registerModelsRoute(v1, manager);
      await registerChatCompletionsRoute(
        v1,
        manager,
        env.REQUEST_TIMEOUT_SECONDS
      );
      await registerCompletionsRoute(v1, manager, env.REQUEST_TIMEOUT_SECONDS);
      if (ttsManager) {
        await registerAudioSpeechRoute(v1, ttsManager);
      }
    },
    { prefix: "/v1" }
  );

  return app;
};
