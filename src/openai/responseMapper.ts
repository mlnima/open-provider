import { OpenAIHttpError } from "../http/errors.js";
import type { LoadedModelConfig } from "../models/modelConfig.js";
import { renderTemplate } from "../prompt/templateRenderer.js";
import type {
  ChatCompletionRequest,
  ChatMessage,
  CompletionRequest
} from "./types.js";

const samplerKeys = [
  "temperature",
  "top_p",
  "top_k",
  "min_p",
  "repeat_penalty",
  "repeat_last_n",
  "max_tokens",
  "seed",
  "n",
  "response_format",
  "tools",
  "tool_choice"
];

const requestHasPart = (
  messages: ChatMessage[],
  type: "image_url" | "input_audio"
): boolean =>
  messages.some(
    (message) =>
      Array.isArray(message.content) &&
      message.content.some((part) => part.type === type)
  );

export const assertModelSupportsRequest = (
  request: ChatCompletionRequest,
  config: LoadedModelConfig
): void => {
  if (requestHasPart(request.messages, "image_url") && !config.model.capabilities.image) {
    throw new OpenAIHttpError({
      message: `Model does not support image input: ${config.key}`,
      status: 400,
      type: "invalid_request_error",
      param: "messages",
      code: "unsupported_image_input"
    });
  }

  if (requestHasPart(request.messages, "input_audio") && !config.model.capabilities.audio) {
    throw new OpenAIHttpError({
      message: `Model does not support audio input: ${config.key}`,
      status: 400,
      type: "invalid_request_error",
      param: "messages",
      code: "unsupported_audio_input"
    });
  }
};

export const mergeChatRequest = (
  request: ChatCompletionRequest,
  config: LoadedModelConfig
): Record<string, unknown> => {
  const passthrough = request as Record<string, unknown>;
  const merged: Record<string, unknown> = {
    ...config.params,
    model: config.key,
    messages: request.messages,
    stream: request.stream ?? false
  };

  for (const key of samplerKeys) {
    if (passthrough[key] !== undefined) {
      merged[key] = passthrough[key];
    }
  }

  if (request.stop !== undefined) {
    merged.stop = request.stop;
  } else if (config.stops.stop.length > 0) {
    merged.stop = config.stops.stop;
  }

  if (config.model.promptMode === "custom_template_txt") {
    merged.messages = [{ role: "user", content: renderTemplate(config.template, request.messages) }];
  }

  if (config.model.promptMode === "raw_prompt") {
    merged.prompt = renderTemplate(config.template, request.messages);
    delete merged.messages;
  }

  return merged;
};

export const mergeCompletionRequest = (
  request: CompletionRequest,
  config: LoadedModelConfig
): Record<string, unknown> => {
  const passthrough = request as Record<string, unknown>;
  const merged: Record<string, unknown> = {
    ...config.params,
    model: config.key,
    prompt: request.prompt,
    stream: request.stream ?? false
  };

  for (const key of samplerKeys) {
    if (passthrough[key] !== undefined) {
      merged[key] = passthrough[key];
    }
  }

  if (request.stop !== undefined) {
    merged.stop = request.stop;
  } else if (config.stops.stop.length > 0) {
    merged.stop = config.stops.stop;
  }

  return merged;
};
