import { readdir } from "node:fs/promises";
import path from "node:path";
import { OpenAIHttpError } from "../http/errors.js";
import { loadModelConfig, type LoadedModelConfig } from "./modelConfig.js";

const listDirectories = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
};

export const scanModels = async (
  modelRoot: string
): Promise<LoadedModelConfig[]> => {
  const families = await listDirectories(modelRoot).catch(() => []);
  const loaded: LoadedModelConfig[] = [];

  for (const family of families) {
    const familyDir = path.join(modelRoot, family);
    const modelDirs = await listDirectories(familyDir).catch(() => []);

    for (const modelId of modelDirs) {
      const modelDir = path.join(familyDir, modelId);
      loaded.push(await loadModelConfig(modelDir));
    }
  }

  return loaded.sort((a, b) => a.key.localeCompare(b.key));
};

export const findModelConfig = async (
  modelRoot: string,
  key: string
): Promise<LoadedModelConfig> => {
  const [family, ...modelParts] = key.split("/");
  const modelId = modelParts.join("/");

  if (!family || !modelId || modelParts.length !== 1) {
    throw new OpenAIHttpError({
      message: `Invalid model name: ${key}`,
      status: 400,
      type: "invalid_request_error",
      param: "model",
      code: "invalid_model"
    });
  }

  try {
    const config = await loadModelConfig(path.join(modelRoot, family, modelId));

    if (config.key !== key) {
      throw new Error(`model.json declares ${config.key}`);
    }

    return config;
  } catch (error) {
    if (error instanceof OpenAIHttpError) {
      throw error;
    }

    throw new OpenAIHttpError({
      message: `Model not found: ${key}`,
      status: 404,
      type: "not_found_error",
      param: "model",
      code: "model_not_found"
    });
  }
};
