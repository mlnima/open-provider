import { access } from "node:fs/promises";
import type { Env } from "../config/env.js";
import { OpenAIHttpError } from "../http/errors.js";
import type { ModelManager } from "../models/modelManager.js";
import { TtsDaemonProcess, type GenerateInput } from "./daemonProcess.js";
import { TtsDownloader } from "./downloader.js";
import { normalizeForTts } from "./normalizer.js";
import { resolveVoicePath } from "./config.js";
import type {
  ResponseFormat,
  SpeechRequest,
  SpeechResult,
  SpeechStreamEvent
} from "./speechTypes.js";
import { createWav } from "./wav.js";

type Daemon = {
  generate(input: GenerateInput): Promise<SpeechResult>;
  isRunning(): boolean;
  stop(): Promise<void>;
};

type Options = {
  downloader?: Pick<TtsDownloader, "ensureAssets">;
  createDaemon?: () => Daemon;
  modelManager?: ModelManager;
};

export class TtsManager {
  readonly modelId: string;
  private daemon?: Daemon;
  private activeRequests = 0;
  private lastUsed = Date.now();
  private queue = Promise.resolve();
  private readonly downloader: Pick<TtsDownloader, "ensureAssets">;
  private readonly idleTimer?: NodeJS.Timeout;

  constructor(private readonly env: Env, private readonly options: Options = {}) {
    this.modelId = env.TTS_MODEL_ID;
    this.downloader = options.downloader ?? new TtsDownloader(env);

    if (env.MODEL_IDLE_TTL_SECONDS > 0) {
      this.idleTimer = setInterval(() => {
        void this.stopIfIdle();
      }, 30_000);
      this.idleTimer.unref();
    }
  }

  async generate(request: SpeechRequest): Promise<SpeechResult> {
    this.assertModel(request.model);
    const inputs = await this.prepareInputs(request);

    return this.enqueue(async () => {
      this.activeRequests += 1;
      try {
        await this.downloader.ensureAssets();
        const voicePath = resolveVoicePath(this.env, request.voice);
        await this.assertVoiceExists(voicePath, request.voice);
        const daemon = this.ensureDaemon();
        const chunks = [];
        const responseFormat = this.chunkResponseFormat(request, inputs.length);
        const totalStartedAt = performance.now();

        for (const [index, input] of inputs.entries()) {
          const startedAt = performance.now();
          const result = await daemon.generate({
            voicePath,
            input,
            responseFormat
          });
          chunks.push({
            index,
            text: input,
            generationMs: Math.round(performance.now() - startedAt),
            ...result
          });
        }
        const totalGenerationMs = Math.round(performance.now() - totalStartedAt);

        if (request.return_chunks) {
          return this.createChunkJson(chunks, totalGenerationMs);
        }

        return this.combineChunks(chunks, request.response_format);
      } finally {
        this.activeRequests -= 1;
        this.lastUsed = Date.now();
      }
    });
  }

  async generateStream(
    request: SpeechRequest,
    emit: (event: SpeechStreamEvent) => void | Promise<void>
  ): Promise<void> {
    this.assertModel(request.model);
    const inputs = await this.prepareInputs(request);

    await this.enqueue(async () => {
      this.activeRequests += 1;
      try {
        await this.downloader.ensureAssets();
        const voicePath = resolveVoicePath(this.env, request.voice);
        await this.assertVoiceExists(voicePath, request.voice);
        const daemon = this.ensureDaemon();
        const totalStartedAt = performance.now();

        for (const [index, input] of inputs.entries()) {
          const startedAt = performance.now();
          const result = await daemon.generate({
            voicePath,
            input,
            responseFormat: request.response_format
          });
          await emit({
            type: "chunk",
            index,
            text: input,
            generation_ms: Math.round(performance.now() - startedAt),
            content_type: result.contentType,
            audio: result.audio.toString("base64")
          });
        }

        await emit({
          type: "done",
          total_generation_ms: Math.round(performance.now() - totalStartedAt)
        });
      } finally {
        this.activeRequests -= 1;
        this.lastUsed = Date.now();
      }
    });
  }

  async stopAll(): Promise<void> {
    if (this.idleTimer) {
      clearInterval(this.idleTimer);
    }
    await this.daemon?.stop();
    this.daemon = undefined;
  }

  private async prepareInputs(request: SpeechRequest): Promise<string[]> {
    if (!request.normalizer) {
      return [request.input];
    }

    if (!this.options.modelManager || !request["normalizer-model"]) {
      throw new OpenAIHttpError({
        message: "normalizer-model is required for local normalization",
        status: 400,
        type: "invalid_request_error",
        param: "normalizer-model",
        code: "normalizer_model_required"
      });
    }

    return normalizeForTts(
      request.input,
      request["normalizer-model"],
      this.options.modelManager,
      this.env.REQUEST_TIMEOUT_SECONDS
    );
  }

  private assertModel(model: string): void {
    if (model === this.modelId) {
      return;
    }

    throw new OpenAIHttpError({
      message: `TTS model not found: ${model}`,
      status: 404,
      type: "not_found_error",
      param: "model",
      code: "model_not_found"
    });
  }

  private chunkResponseFormat(
    request: SpeechRequest,
    chunkCount: number
  ): ResponseFormat {
    if (request.return_chunks || request.response_format === "pcm" || chunkCount === 1) {
      return request.response_format;
    }

    return "pcm";
  }

  private createChunkJson(
    chunks: Array<SpeechResult & { generationMs: number; index: number; text: string }>,
    totalGenerationMs: number
  ): SpeechResult {
    return {
      audio: Buffer.from(
        JSON.stringify({
          total_generation_ms: totalGenerationMs,
          chunks: chunks.map((chunk) => ({
            index: chunk.index,
            text: chunk.text,
            generation_ms: chunk.generationMs,
            content_type: chunk.contentType,
            audio: chunk.audio.toString("base64")
          }))
        }),
        "utf8"
      ),
      contentType: "application/json"
    };
  }

  private combineChunks(
    chunks: Array<SpeechResult & { index: number; text: string }>,
    responseFormat: ResponseFormat
  ): SpeechResult {
    if (chunks.length === 1) {
      return chunks[0] as SpeechResult;
    }

    const audio = Buffer.concat(chunks.map((chunk) => chunk.audio));

    if (responseFormat === "pcm") {
      return { audio, contentType: "audio/pcm" };
    }

    return { audio: createWav(audio), contentType: "audio/wav" };
  }

  private ensureDaemon(): Daemon {
    if (this.daemon?.isRunning()) {
      return this.daemon;
    }

    this.daemon = this.options.createDaemon?.() ?? new TtsDaemonProcess(this.env);
    return this.daemon;
  }

  private async assertVoiceExists(path: string, voice: string): Promise<void> {
    try {
      await access(path);
    } catch {
      throw new OpenAIHttpError({
        message: `Voice file not found: ${voice}`,
        status: 400,
        type: "invalid_request_error",
        param: "voice",
        code: "voice_not_found"
      });
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async stopIfIdle(): Promise<void> {
    if (
      !this.daemon ||
      this.activeRequests > 0 ||
      Date.now() - this.lastUsed < this.env.MODEL_IDLE_TTL_SECONDS * 1000
    ) {
      return;
    }

    await this.daemon.stop();
    this.daemon = undefined;
  }
}
