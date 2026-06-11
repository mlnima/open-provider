import type { Env } from "../config/env.js";
import { OpenAIHttpError } from "../http/errors.js";
import type { LoadedModelConfig } from "../models/modelConfig.js";
import type { BackendCapabilities } from "./capabilities.js";

const boolArg = (enabled: unknown, arg: string): string[] =>
  enabled === true ? [arg] : [];

const valueArg = (value: unknown, arg: string): string[] =>
  value === undefined || value === null ? [] : [arg, String(value)];

const flashAttentionArg = (
  value: unknown,
  capabilities: BackendCapabilities
): string[] => {
  if (value === undefined || value === null) {
    return [];
  }

  if (!capabilities.supportsFlashAttention) {
    throw new OpenAIHttpError({
      message: "Installed llama-server does not support --flash-attn",
      status: 503,
      type: "backend_error",
      code: "backend_missing_flash_attention"
    });
  }

  if (typeof value === "boolean") {
    return ["--flash-attn", value ? "on" : "off"];
  }

  return ["--flash-attn", String(value)];
};

export const buildLlamaServerArgs = (
  config: LoadedModelConfig,
  env: Env,
  port: number,
  capabilities: BackendCapabilities
): string[] => {
  const params = config.params;
  const projector = config.paths.mmproj ?? config.paths.projector;
  const args = [
    "-m",
    config.paths.model,
    "--host",
    env.LLAMA_SERVER_HOST,
    "--port",
    String(port)
  ];

  if (capabilities.supportsAlias) {
    args.push("--alias", config.key);
  }

  if (projector) {
    if (!capabilities.supportsMmproj) {
      throw new OpenAIHttpError({
        message: "Installed llama-server does not support --mmproj",
        status: 503,
        type: "backend_error",
        code: "backend_missing_mmproj"
      });
    }
    args.push("--mmproj", projector);
  }

  if (params.jinja === true) {
    if (!capabilities.supportsJinja) {
      throw new OpenAIHttpError({
        message: "Installed llama-server does not support --jinja",
        status: 503,
        type: "backend_error",
        code: "backend_missing_jinja"
      });
    }
    args.push("--jinja");
  }

  args.push(...valueArg(params.ctx_size, "-c"));
  args.push(...valueArg(params.gpu_layers, "-ngl"));
  args.push(...valueArg(params.threads, "-t"));
  args.push(...valueArg(params.parallel, "--parallel"));
  args.push(...valueArg(params.batch_size, "-b"));
  args.push(...valueArg(params.ubatch_size, "-ub"));
  args.push(...valueArg(params.cache_type_k, "--cache-type-k"));
  args.push(...valueArg(params.cache_type_v, "--cache-type-v"));
  args.push(...flashAttentionArg(params.flash_attention, capabilities));

  if (typeof params.chat_template_kwargs === "string") {
    args.push("--chat-template-kwargs", params.chat_template_kwargs);
  }

  return args;
};
