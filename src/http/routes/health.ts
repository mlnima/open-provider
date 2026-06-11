import type { FastifyInstance } from "fastify";

export const registerHealthRoute = async (app: FastifyInstance): Promise<void> => {
  app.get("/", async (_request, reply) => reply.type("text/plain").send("ok"));

  app.get("/health", async () => ({
    status: "ok",
    service: "gguf-model-provider"
  }));
};
