import type { FastifyInstance } from "fastify";
import type { TtsManager } from "../../tts/manager.js";
import { speechRequestSchema } from "../../tts/speechTypes.js";

export const registerAudioSpeechRoute = async (
  app: FastifyInstance,
  manager: Pick<TtsManager, "generate" | "generateStream">
): Promise<void> => {
  app.post("/audio/speech", async (fastifyRequest, reply) => {
    const body = speechRequestSchema.parse(fastifyRequest.body);

    if (body.stream) {
      let started = false;
      const writeEvent = (event: unknown): void => {
        if (!started) {
          started = true;
          reply.raw.writeHead(200, {
            "content-type": "application/x-ndjson; charset=utf-8",
            "cache-control": "no-cache, no-transform",
            connection: "keep-alive"
          });
        }
        reply.raw.write(`${JSON.stringify(event)}\n`);
      };

      try {
        await manager.generateStream(body, writeEvent);
      } catch (error) {
        if (!started) {
          throw error;
        }
        writeEvent({
          type: "error",
          message: error instanceof Error ? error.message : String(error)
        });
      } finally {
        if (started) {
          reply.raw.end();
        }
      }

      return reply;
    }

    const result = await manager.generate(body);

    reply.header("content-type", result.contentType);
    return reply.send(result.audio);
  });
};
