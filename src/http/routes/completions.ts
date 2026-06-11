import type { FastifyInstance } from "fastify";
import { request } from "undici";
import { OpenAIHttpError } from "../errors.js";
import type { ModelManager } from "../../models/modelManager.js";
import { completionSchema } from "../../openai/types.js";
import { mergeCompletionRequest } from "../../openai/responseMapper.js";
import { pipeBackendStream } from "../../openai/streamMapper.js";

export const registerCompletionsRoute = async (
  app: FastifyInstance,
  manager: ModelManager,
  requestTimeoutSeconds: number
): Promise<void> => {
  app.post("/completions", async (fastifyRequest, reply) => {
    const body = completionSchema.parse(fastifyRequest.body);
    const config = await manager.getConfig(body.model);

    return manager.withBackend(body.model, async (backend) => {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        requestTimeoutSeconds * 1000
      );

      try {
        const backendResponse = await request(`${backend.process.baseUrl}/v1/completions`, {
          method: "POST",
          body: JSON.stringify(mergeCompletionRequest(body, config)),
          headers: { "content-type": "application/json" },
          signal: controller.signal
        });

        if (backendResponse.statusCode >= 400) {
          throw new OpenAIHttpError({
            message: await backendResponse.body.text(),
            status: backendResponse.statusCode >= 500 ? 502 : 400,
            type: "backend_error",
            code: "backend_request_failed"
          });
        }

        if (body.stream === true) {
          await pipeBackendStream(reply, backendResponse.body);
          return reply;
        }

        return reply.status(backendResponse.statusCode).send(await backendResponse.body.json());
      } finally {
        clearTimeout(timeout);
      }
    });
  });
};
