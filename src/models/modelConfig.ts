import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OpenAIHttpError } from "../http/errors.js";
import { readJsonFile } from "../utils/json.js";

const capabilitiesSchema = z.object({
  text: z.boolean().default(true),
  image: z.boolean().default(false),
  audio: z.boolean().default(false),
  video: z.boolean().default(false),
  tools: z.boolean().default(false),
  jsonSchema: z.boolean().default(false),
  embeddings: z.boolean().default(false)
});

const filesSchema = z.object({
  model: z.string().min(1),
  template: z.string().min(1),
  params: z.string().min(1),
  stops: z.string().min(1),
  mmproj: z.string().min(1).optional(),
  projector: z.string().min(1).optional()
});

const modelSchema = z.object({
  id: z.string().min(1),
  family: z.string().min(1),
  displayName: z.string().min(1),
  architecture: z.string().min(1),
  backend: z.literal("llama-server"),
  promptMode: z
    .enum(["backend_chat_template", "custom_template_txt", "raw_prompt"])
    .default("backend_chat_template"),
  capabilities: capabilitiesSchema,
  files: filesSchema,
  limits: z.object({
    maxContext: z.number().int().positive(),
    maxOutputTokens: z.number().int().positive()
  })
});

const paramsSchema = z.record(z.string(), z.unknown());
const stopsSchema = z.object({ stop: z.array(z.string()).default([]) });

export type ModelConfig = z.infer<typeof modelSchema>;
export type RuntimeParams = z.infer<typeof paramsSchema>;
export type StopsConfig = z.infer<typeof stopsSchema>;

export type LoadedModelConfig = {
  key: string;
  dir: string;
  model: ModelConfig;
  params: RuntimeParams;
  stops: StopsConfig;
  template: string;
  paths: {
    model: string;
    mmproj?: string;
    projector?: string;
  };
};

const assertFile = async (filePath: string, label: string): Promise<void> => {
  try {
    await access(filePath);
  } catch {
    throw new OpenAIHttpError({
      message: `Missing required ${label} file: ${filePath}`,
      status: 400,
      type: "invalid_request_error",
      param: label,
      code: "model_config_file_missing"
    });
  }
};

export const loadModelConfig = async (
  modelDir: string
): Promise<LoadedModelConfig> => {
  const modelJsonPath = path.join(modelDir, "model.json");
  const rawModel = await readJsonFile<unknown>(modelJsonPath);
  const model = modelSchema.parse(rawModel);

  const modelPath = path.join(modelDir, model.files.model);
  const templatePath = path.join(modelDir, model.files.template);
  const paramsPath = path.join(modelDir, model.files.params);
  const stopsPath = path.join(modelDir, model.files.stops);
  const mmproj = model.files.mmproj
    ? path.join(modelDir, model.files.mmproj)
    : undefined;
  const projector = model.files.projector
    ? path.join(modelDir, model.files.projector)
    : undefined;

  await assertFile(modelPath, "model");
  await assertFile(templatePath, "template");
  await assertFile(paramsPath, "params");
  await assertFile(stopsPath, "stops");

  if (mmproj) {
    await assertFile(mmproj, "mmproj");
  }

  if (projector) {
    await assertFile(projector, "projector");
  }

  const params = paramsSchema.parse(await readJsonFile<unknown>(paramsPath));
  const stops = stopsSchema.parse(await readJsonFile<unknown>(stopsPath));
  const template = await readFile(templatePath, "utf8");

  return {
    key: `${model.family}/${model.id}`,
    dir: modelDir,
    model,
    params,
    stops,
    template,
    paths: { model: modelPath, mmproj, projector }
  };
};
