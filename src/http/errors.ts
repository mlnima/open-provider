import type { FastifyInstance, FastifyReply } from "fastify";
import { ZodError } from "zod";

type ErrorType =
  | "invalid_request_error"
  | "authentication_error"
  | "not_found_error"
  | "timeout_error"
  | "backend_error"
  | "server_error";

export class OpenAIHttpError extends Error {
  readonly status: number;
  readonly type: ErrorType;
  readonly param?: string;
  readonly code: string;

  constructor(input: {
    message: string;
    status: number;
    type: ErrorType;
    code: string;
    param?: string;
  }) {
    super(input.message);
    this.status = input.status;
    this.type = input.type;
    this.param = input.param;
    this.code = input.code;
  }
}

export const openAIErrorBody = (error: OpenAIHttpError) => ({
  error: {
    message: error.message,
    type: error.type,
    param: error.param ?? null,
    code: error.code
  }
});

export const sendOpenAIError = (
  reply: FastifyReply,
  error: OpenAIHttpError
): FastifyReply => reply.status(error.status).send(openAIErrorBody(error));

export const registerErrorHandler = (app: FastifyInstance): void => {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof OpenAIHttpError) {
      sendOpenAIError(reply, error);
      return;
    }

    if (error instanceof ZodError) {
      sendOpenAIError(
        reply,
        new OpenAIHttpError({
          message: error.issues[0]?.message ?? "Invalid request body",
          status: 400,
          type: "invalid_request_error",
          code: "invalid_request"
        })
      );
      return;
    }

    sendOpenAIError(
      reply,
      new OpenAIHttpError({
        message: "Internal server error",
        status: 500,
        type: "server_error",
        code: "internal_error"
      })
    );
  });
};
