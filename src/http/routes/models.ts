import type { FastifyInstance } from "fastify";
import type { ModelManager } from "../../models/modelManager.js";

export const registerModelsRoute = async (
  app: FastifyInstance,
  manager: ModelManager
): Promise<void> => {
  app.get("/models", async () => {
    const models = await manager.listModels();

    return {
      object: "list",
      data: models.map((model) => ({
        id: model.key,
        object: "model",
        created: 0,
        owned_by: "local"
      }))
    };
  });
};
