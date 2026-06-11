import type { FastifyReply, FastifyRequest } from "fastify";
import { OpenAIHttpError, sendOpenAIError } from "./errors.js";

export const createAuthHook =
  (apiKey: string) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const auth = request.headers.authorization;
    const expected = `Bearer ${apiKey}`;

    if (auth !== expected) {
      sendOpenAIError(
        reply,
        new OpenAIHttpError({
          message: "Missing or invalid API key",
          status: 401,
          type: "authentication_error",
          code: "invalid_api_key"
        })
      );
    }
  };
