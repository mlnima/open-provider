import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import type { Env } from "../config/env.js";
import { OpenAIHttpError } from "../http/errors.js";
import { assertTtsProjectPaths, downloaderScriptPath } from "./config.js";

export type DownloadJob = {
  repoId: string;
  targetDir: string;
};

type DownloadRunner = (job: DownloadJob) => Promise<void>;

const hasUsableAssetFiles = async (dir: string): Promise<boolean> => {
  try {
    const files = await collectFileSizes(dir);
    return files.length > 1 && files.reduce((sum, size) => sum + size, 0) > 1_000_000;
  } catch {
    return false;
  }
};

const collectFileSizes = async (dir: string): Promise<number[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const sizes: number[] = [];

  for (const entry of entries) {
    const child = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      sizes.push(...(await collectFileSizes(child)));
    } else if (entry.isFile()) {
      sizes.push((await stat(child)).size);
    }
  }

  return sizes;
};

export class TtsDownloader {
  private lock?: Promise<void>;

  constructor(
    private readonly env: Env,
    private readonly runner: DownloadRunner = (job) => this.runDownload(job)
  ) {}

  async ensureAssets(): Promise<void> {
    assertTtsProjectPaths(this.env);

    if (
      (await hasUsableAssetFiles(this.env.TTS_MODEL_PATH)) &&
      (await hasUsableAssetFiles(this.env.TTS_AUDIO_TOKENIZER_PATH))
    ) {
      return;
    }

    if (!this.env.TTS_AUTO_DOWNLOAD) {
      throw new OpenAIHttpError({
        message: "TTS model files are missing and TTS_AUTO_DOWNLOAD is false",
        status: 503,
        type: "backend_error",
        code: "tts_model_missing"
      });
    }

    this.lock ??= this.downloadMissing().finally(() => {
      this.lock = undefined;
    });
    await this.lock;
  }

  private async downloadMissing(): Promise<void> {
    if (!(await hasUsableAssetFiles(this.env.TTS_MODEL_PATH))) {
      await this.runner({
        repoId: this.env.TTS_HF_MODEL_ID,
        targetDir: this.env.TTS_MODEL_PATH
      });
    }

    if (!(await hasUsableAssetFiles(this.env.TTS_AUDIO_TOKENIZER_PATH))) {
      await this.runner({
        repoId: this.env.TTS_HF_TOKENIZER_ID,
        targetDir: this.env.TTS_AUDIO_TOKENIZER_PATH
      });
    }
  }

  private runDownload(job: DownloadJob): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(
        this.env.TTS_PYTHON_BIN,
        [
          downloaderScriptPath(this.env),
          "--repo-id",
          job.repoId,
          "--target-dir",
          job.targetDir,
          "--cache-dir",
          this.env.HF_HOME
        ],
        { env: { ...process.env, HF_HOME: this.env.HF_HOME } }
      );
      const stderr: Buffer[] = [];

      child.stderr.on("data", (data: Buffer) => stderr.push(data));
      child.on("error", (error) => {
        reject(
          new OpenAIHttpError({
            message: `Failed to start TTS downloader: ${error.message}`,
            status: 503,
            type: "backend_error",
            code: "tts_download_failed"
          })
        );
      });
      child.on("exit", (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        reject(
          new OpenAIHttpError({
            message:
              Buffer.concat(stderr).toString("utf8").trim() ||
              `TTS model download failed with exit code ${code}`,
            status: 503,
            type: "backend_error",
            code: "tts_download_failed"
          })
        );
      });
    });
  }
}
