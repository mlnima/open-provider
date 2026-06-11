import type { FastifyInstance } from "fastify";
import type { TtsManager } from "../../tts/manager.js";
import { speechRequestSchema } from "../../tts/speechTypes.js";

export const registerAudioSpeechRoute = async (
  app: FastifyInstance,
  manager: Pick<TtsManager, "generate">
): Promise<void> => {
  app.post("/audio/speech", async (fastifyRequest, reply) => {
    const body = speechRequestSchema.parse(fastifyRequest.body);
    const result = await manager.generate(body);

    reply.header("content-type", result.contentType);
    return reply.send(result.audio);
  });
};
