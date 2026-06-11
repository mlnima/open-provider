import { config as loadDotenv } from "dotenv";
import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8088),
  API_KEY: z.string().min(1).default("change-me"),
  MODEL_ROOT: z.string().default("./models/gguf"),
  LLAMA_SERVER_BIN: z
    .string()
    .default("./vendor/llama.cpp/build/bin/llama-server"),
  LLAMA_SERVER_HOST: z.string().default("127.0.0.1"),
  LLAMA_SERVER_PORT_START: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(18080),
  MODEL_IDLE_TTL_SECONDS: z.coerce.number().int().min(0).default(1800),
  REQUEST_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(600),
  TTS_MODEL_ID: z.string().min(1).default("higgs-audio-v2"),
  TTS_AUTO_DOWNLOAD: z
    .string()
    .default("true")
    .transform((value) => value !== "false"),
  TTS_HF_MODEL_ID: z
    .string()
    .min(1)
    .default("bosonai/higgs-audio-v2-generation-3B-base"),
  TTS_HF_TOKENIZER_ID: z
    .string()
    .min(1)
    .default("bosonai/higgs-audio-v2-tokenizer"),
  TTS_MODEL_PATH: z
    .string()
    .default("./models/tts/higgs-audio-v2/generation-3B-base"),
  TTS_AUDIO_TOKENIZER_PATH: z
    .string()
    .default("./models/tts/higgs-audio-v2/tokenizer"),
  TTS_VOICE_DIR: z.string().default("./voices"),
  TTS_PYTHON_BIN: z.string().default("./.venv/bin/python"),
  HF_HOME: z.string().default("./models/hf-cache"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info")
});

const resolveLocalPath = (value: string, cwd: string): string =>
  path.isAbsolute(value) ? value : path.resolve(cwd, value);

export type Env = z.infer<typeof envSchema> & {
  PROJECT_ROOT: string;
  MODEL_ROOT: string;
  LLAMA_SERVER_BIN: string;
  TTS_MODEL_PATH: string;
  TTS_AUDIO_TOKENIZER_PATH: string;
  TTS_VOICE_DIR: string;
  TTS_PYTHON_BIN: string;
  HF_HOME: string;
};

export const loadEnvFile = (cwd = process.cwd()): void => {
  loadDotenv({ path: path.resolve(cwd, ".env") });
};

export const parseEnv = (
  source: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd()
): Env => {
  const parsed = envSchema.parse(source);

  return {
    ...parsed,
    PROJECT_ROOT: path.resolve(cwd),
    MODEL_ROOT: resolveLocalPath(parsed.MODEL_ROOT, cwd),
    LLAMA_SERVER_BIN: resolveLocalPath(parsed.LLAMA_SERVER_BIN, cwd),
    TTS_MODEL_PATH: resolveLocalPath(parsed.TTS_MODEL_PATH, cwd),
    TTS_AUDIO_TOKENIZER_PATH: resolveLocalPath(
      parsed.TTS_AUDIO_TOKENIZER_PATH,
      cwd
    ),
    TTS_VOICE_DIR: resolveLocalPath(parsed.TTS_VOICE_DIR, cwd),
    TTS_PYTHON_BIN: resolveLocalPath(parsed.TTS_PYTHON_BIN, cwd),
    HF_HOME: resolveLocalPath(parsed.HF_HOME, cwd)
  };
};
