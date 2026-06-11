import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { OpenAIHttpError } from "../http/errors.js";

const execFileAsync = promisify(execFile);

export type BackendCapabilities = {
  helpText: string;
  supportsMmproj: boolean;
  supportsJinja: boolean;
  supportsAlias: boolean;
  supportsFlashAttention: boolean;
};

let cached: BackendCapabilities | undefined;

export const parseBackendCapabilities = (helpText: string): BackendCapabilities => ({
  helpText,
  supportsMmproj: helpText.includes("--mmproj"),
  supportsJinja: helpText.includes("--jinja"),
  supportsAlias: helpText.includes("--alias"),
  supportsFlashAttention: helpText.includes("--flash-attn")
});

export const detectBackendCapabilities = async (
  llamaServerBin: string
): Promise<BackendCapabilities> => {
  if (cached) {
    return cached;
  }

  try {
    const result = await execFileAsync(llamaServerBin, ["--help"], {
      timeout: 10_000,
      maxBuffer: 1024 * 1024
    });
    cached = parseBackendCapabilities(`${result.stdout}\n${result.stderr}`);
    return cached;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new OpenAIHttpError({
      message: `Unable to run llama-server --help: ${message}`,
      status: 503,
      type: "backend_error",
      param: "LLAMA_SERVER_BIN",
      code: "backend_unavailable"
    });
  }
};

export const resetBackendCapabilityCache = (): void => {
  cached = undefined;
};
