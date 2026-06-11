import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { nanoid } from "nanoid";
import type { Env } from "../config/env.js";
import { OpenAIHttpError } from "../http/errors.js";
import { workerScriptPath } from "./config.js";
import type { ResponseFormat, SpeechResult } from "./speechTypes.js";

type Pending = {
  resolve: (result: SpeechResult) => void;
  reject: (error: Error) => void;
};

export type GenerateInput = {
  voicePath: string;
  input: string;
  responseFormat: ResponseFormat;
};

export class TtsDaemonProcess {
  private child?: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<string, Pending>();
  private stdout = "";
  private stderr: string[] = [];

  constructor(private readonly env: Env) {}

  isRunning(): boolean {
    return this.child?.exitCode === null && !this.child.killed;
  }

  async generate(input: GenerateInput): Promise<SpeechResult> {
    this.start();
    const id = nanoid();
    const payload = {
      id,
      type: "generate",
      model_path: this.env.TTS_MODEL_PATH,
      tokenizer_path: this.env.TTS_AUDIO_TOKENIZER_PATH,
      voice_path: input.voicePath,
      input: input.input,
      response_format: input.responseFormat
    };

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.child?.stdin.write(`${JSON.stringify(payload)}\n`, (error) => {
        if (error) {
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  async stop(): Promise<void> {
    const child = this.child;

    if (!child || child.killed) {
      return;
    }

    child.kill("SIGTERM");
    this.child = undefined;
    this.pending.clear();
  }

  private start(): void {
    if (this.isRunning()) {
      return;
    }

    this.child = spawn(this.env.TTS_PYTHON_BIN, [workerScriptPath(this.env)], {
      env: {
        ...process.env,
        HF_HOME: this.env.HF_HOME,
        HF_HUB_OFFLINE: "1",
        TRANSFORMERS_OFFLINE: "1"
      },
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.child.stdout.on("data", (data: Buffer) => this.handleStdout(data));
    this.child.stderr.on("data", (data: Buffer) => this.handleStderr(data));
    this.child.on("error", (error) => {
      this.rejectAll(`Failed to start TTS daemon: ${error.message}`);
    });
    this.child.on("exit", () => this.rejectAll("TTS daemon exited"));
  }

  private handleStdout(data: Buffer): void {
    this.stdout += data.toString("utf8");
    let newline = this.stdout.indexOf("\n");

    while (newline >= 0) {
      const line = this.stdout.slice(0, newline);
      this.stdout = this.stdout.slice(newline + 1);
      this.handleLine(line);
      newline = this.stdout.indexOf("\n");
    }
  }

  private handleLine(line: string): void {
    const response = JSON.parse(line) as {
      id: string;
      ok: boolean;
      audio?: string;
      content_type?: string;
      error?: string;
    };
    const pending = this.pending.get(response.id);

    if (!pending) {
      return;
    }

    this.pending.delete(response.id);
    if (!response.ok) {
      pending.reject(this.backendError(response.error ?? "TTS generation failed"));
      return;
    }

    pending.resolve({
      audio: Buffer.from(response.audio ?? "", "base64"),
      contentType: response.content_type ?? "audio/wav"
    });
  }

  private handleStderr(data: Buffer): void {
    this.stderr.push(data.toString("utf8"));
    if (this.stderr.length > 30) {
      this.stderr.shift();
    }
  }

  private rejectAll(message: string): void {
    for (const pending of this.pending.values()) {
      pending.reject(this.backendError(message));
    }
    this.pending.clear();
  }

  private backendError(message: string): OpenAIHttpError {
    const detail = this.stderr.join("").trim();

    return new OpenAIHttpError({
      message: detail ? `${message}: ${detail}` : message,
      status: 503,
      type: "backend_error",
      code: "tts_daemon_failed"
    });
  }
}
