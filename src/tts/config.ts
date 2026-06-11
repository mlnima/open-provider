import path from "node:path";
import type { Env } from "../config/env.js";
import { OpenAIHttpError } from "../http/errors.js";
import type { VoiceName } from "./speechTypes.js";

const ensureInside = (candidate: string, root: string, label: string): void => {
  const relative = path.relative(root, candidate);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new OpenAIHttpError({
      message: `${label} must be inside ${root}`,
      status: 400,
      type: "invalid_request_error",
      param: label,
      code: "tts_path_outside_project"
    });
  }
};

export const assertTtsProjectPaths = (env: Env): void => {
  const root = path.resolve(env.PROJECT_ROOT, "models", "tts");

  ensureInside(env.TTS_MODEL_PATH, root, "TTS_MODEL_PATH");
  ensureInside(env.TTS_AUDIO_TOKENIZER_PATH, root, "TTS_AUDIO_TOKENIZER_PATH");
  ensureInside(env.HF_HOME, env.PROJECT_ROOT, "HF_HOME");
  ensureInside(env.TTS_VOICE_DIR, env.PROJECT_ROOT, "TTS_VOICE_DIR");
  ensureInside(env.TTS_PYTHON_BIN, env.PROJECT_ROOT, "TTS_PYTHON_BIN");
};

export const resolveVoicePath = (env: Env, voice: VoiceName): string =>
  path.join(env.TTS_VOICE_DIR, `${voice}.wav`);

export const workerScriptPath = (env: Env): string =>
  path.join(env.PROJECT_ROOT, "scripts", "tts_worker.py");

export const downloaderScriptPath = (env: Env): string =>
  path.join(env.PROJECT_ROOT, "scripts", "tts_download.py");
