import type { FastifyInstance } from "fastify";
import { request } from "undici";
import { OpenAIHttpError } from "../errors.js";
import type { ModelManager } from "../../models/modelManager.js";
import { chatCompletionSchema } from "../../openai/types.js";
import {
  assertModelSupportsRequest,
  mergeChatRequest
} from "../../openai/responseMapper.js";
import { pipeBackendStream } from "../../openai/streamMapper.js";

const backendError = async (status: number, body: string): Promise<OpenAIHttpError> =>
  new OpenAIHttpError({
    message: body || `llama-server returned HTTP ${status}`,
    status: status >= 500 ? 502 : 400,
    type: "backend_error",
    code: "backend_request_failed"
  });

export const registerChatCompletionsRoute = async (
  app: FastifyInstance,
  manager: ModelManager,
  requestTimeoutSeconds: number
): Promise<void> => {
  app.post("/chat/completions", async (fastifyRequest, reply) => {
    const body = chatCompletionSchema.parse(fastifyRequest.body);
    const config = await manager.getConfig(body.model);

    assertModelSupportsRequest(body, config);

    return manager.withBackend(body.model, async (backend) => {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        requestTimeoutSeconds * 1000
      );

      try {
        const backendResponse = await request(
          `${backend.process.baseUrl}/v1/chat/completions`,
          {
            method: "POST",
            body: JSON.stringify(mergeChatRequest(body, backend.config)),
            headers: { "content-type": "application/json" },
            signal: controller.signal
          }
        );

        if (backendResponse.statusCode >= 400) {
          throw await backendError(
            backendResponse.statusCode,
            await backendResponse.body.text()
          );
        }

        if (body.stream === true) {
          await pipeBackendStream(reply, backendResponse.body);
          return reply;
        }

        reply.status(backendResponse.statusCode);
        reply.headers(Object.fromEntries(Object.entries(backendResponse.headers)));
        return reply.send(await backendResponse.body.json());
      } catch (error) {
        if (error instanceof OpenAIHttpError) {
          throw error;
        }

        if (error instanceof Error && error.name === "AbortError") {
          throw new OpenAIHttpError({
            message: "Backend request timed out",
            status: 408,
            type: "timeout_error",
            code: "request_timeout"
          });
        }

        throw new OpenAIHttpError({
          message: error instanceof Error ? error.message : String(error),
          status: 502,
          type: "backend_error",
          code: "backend_request_failed"
        });
      } finally {
        clearTimeout(timeout);
      }
    });
  });
};
