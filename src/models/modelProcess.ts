import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import type { Env } from "../config/env.js";
import { detectBackendCapabilities } from "../backend/capabilities.js";
import { buildLlamaServerArgs } from "../backend/llamaServer.js";
import { OpenAIHttpError } from "../http/errors.js";
import type { LoadedModelConfig } from "./modelConfig.js";

type ProcessState = {
  process: ChildProcess;
  stderr: string[];
};

export class ModelProcess {
  private state?: ProcessState;

  constructor(
    private readonly config: LoadedModelConfig,
    private readonly env: Env,
    readonly port: number
  ) {}

  get baseUrl(): string {
    return `http://${this.env.LLAMA_SERVER_HOST}:${this.port}`;
  }

  isRunning(): boolean {
    return this.state?.process.exitCode === null && !this.state.process.killed;
  }

  async start(): Promise<void> {
    if (this.isRunning()) {
      return;
    }

    const capabilities = await detectBackendCapabilities(this.env.LLAMA_SERVER_BIN);
    const args = buildLlamaServerArgs(this.config, this.env, this.port, capabilities);
    const child = spawn(this.env.LLAMA_SERVER_BIN, args, {
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stderr: string[] = [];

    child.stderr?.on("data", (data: Buffer) => {
      stderr.push(data.toString("utf8"));
      if (stderr.length > 30) {
        stderr.shift();
      }
    });

    this.state = { process: child, stderr };
    await this.waitForReady();
  }

  async stop(): Promise<void> {
    const current = this.state?.process;

    if (!current || current.killed) {
      return;
    }

    current.kill("SIGTERM");
    await delay(500);

    if (current.exitCode === null && !current.killed) {
      current.kill("SIGKILL");
    }
  }

  private async waitForReady(): Promise<void> {
    const deadline = Date.now() + 120_000;

    while (Date.now() < deadline) {
      if (!this.isRunning()) {
        throw this.startupError("llama-server exited during startup");
      }

      if (await this.backendHealthy()) {
        return;
      }

      await delay(500);
    }

    throw this.startupError("Timed out waiting for llama-server to become ready");
  }

  private async backendHealthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/health`);
      return response.ok;
    } catch {
      return false;
    }
  }

  private startupError(message: string): OpenAIHttpError {
    const detail = this.state?.stderr.join("").trim();

    return new OpenAIHttpError({
      message: detail ? `${message}: ${detail}` : message,
      status: 503,
      type: "backend_error",
      code: "backend_start_failed"
    });
  }
}
