import { request } from "undici";
import { OpenAIHttpError } from "../http/errors.js";
import type { ModelManager } from "../models/modelManager.js";
import { mergeChatRequest } from "../openai/responseMapper.js";

const allowedTags = new Set([
  "emotion:elation",
  "emotion:amusement",
  "emotion:enthusiasm",
  "emotion:determination",
  "emotion:pride",
  "emotion:contentment",
  "emotion:affection",
  "emotion:relief",
  "emotion:contemplation",
  "emotion:confusion",
  "emotion:surprise",
  "emotion:awe",
  "emotion:longing",
  "emotion:arousal",
  "emotion:anger",
  "emotion:fear",
  "emotion:disgust",
  "emotion:bitterness",
  "emotion:sadness",
  "emotion:shame",
  "emotion:helplessness",
  "style:singing",
  "style:shouting",
  "style:whispering",
  "sfx:cough",
  "sfx:laughter",
  "sfx:crying",
  "sfx:screaming",
  "sfx:burping",
  "sfx:humming",
  "sfx:sigh",
  "sfx:sniff",
  "sfx:sneeze",
  "prosody:speed_very_slow",
  "prosody:speed_slow",
  "prosody:speed_fast",
  "prosody:speed_very_fast",
  "prosody:pitch_low",
  "prosody:pitch_high",
  "prosody:pause",
  "prosody:long_pause",
  "prosody:expressive_high",
  "prosody:expressive_low"
]);

const systemPrompt = `Rewrite text for Higgs Audio v2 speech synthesis.
Return only a valid JSON array of strings, like ["chunk one", "chunk two"].
Each array item must be a natural speech chunk, usually one to three sentences.
Expand numbers, symbols, URLs, and abbreviations into natural spoken words.
Preserve meaning and language.
Do not return markdown, code fences, objects, or explanations.
Use only tags from this list when they improve delivery: ${[...allowedTags]
  .map((tag) => `<|${tag}|>`)
  .join(" ")}.`;

export const normalizeForTts = async (
  input: string,
  model: string,
  manager: ModelManager,
  timeoutSeconds: number
): Promise<string[]> => {
  const normalized = await callNormalizer(input, model, manager, timeoutSeconds);

  console.log(`[tts normalizer raw]\n${normalized}`);
  const chunks = validateNormalizedChunks(normalized);

  console.log(`[tts normalizer chunks]\n${JSON.stringify(chunks, null, 2)}`);
  return chunks;
};

export const validateNormalizedText = (text: string): string => {
  const trimmed = text.trim();

  if (!trimmed || trimmed.includes("```")) {
    throw normalizerError("Normalizer returned invalid text");
  }

  for (const match of trimmed.matchAll(/<\|([^|]+)\|>/g)) {
    if (!allowedTags.has(match[1] ?? "")) {
      throw normalizerError(`Normalizer returned unsupported tag: ${match[0]}`);
    }
  }

  return trimmed;
};

export const validateNormalizedChunks = (text: string): string[] => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(extractJsonArray(text));
  } catch {
    throw normalizerError("Normalizer must return a JSON array");
  }

  if (!Array.isArray(parsed)) {
    throw normalizerError("Normalizer must return a JSON array");
  }

  const chunks = parsed.map((chunk) => {
    if (typeof chunk !== "string") {
      throw normalizerError("Normalizer chunks must be strings");
    }

    return validateNormalizedText(chunk);
  });

  if (chunks.length === 0) {
    throw normalizerError("Normalizer returned no chunks");
  }

  return chunks;
};

const extractJsonArray = (text: string): string => {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);

  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  return trimmed;
};

const callNormalizer = async (
  input: string,
  model: string,
  manager: ModelManager,
  timeoutSeconds: number
): Promise<string> =>
  manager.withBackend(model, async (backend) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutSeconds * 1000);

    try {
      const response = await request(`${backend.process.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          mergeChatRequest(
            {
              model,
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: input }
              ],
              temperature: 0.2,
              max_tokens: 1200,
              response_format: {
                type: "json_object",
                schema: {
                  type: "array",
                  minItems: 1,
                  items: {
                    type: "string",
                    minLength: 1,
                    maxLength: 1200
                  }
                }
              }
            },
            backend.config
          )
        ),
        signal: controller.signal
      });
      const body = (await response.body.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      return body.choices?.[0]?.message?.content ?? "";
    } finally {
      clearTimeout(timeout);
    }
  });

const normalizerError = (message: string): OpenAIHttpError =>
  new OpenAIHttpError({
    message,
    status: 400,
    type: "invalid_request_error",
    code: "normalizer_invalid_output"
  });
