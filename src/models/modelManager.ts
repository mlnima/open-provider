import type { Env } from "../config/env.js";
import { PortAllocator } from "../utils/ports.js";
import { findModelConfig, scanModels } from "./modelScanner.js";
import type { LoadedModelConfig } from "./modelConfig.js";
import { ModelProcess } from "./modelProcess.js";

type RunningModel = {
  config: LoadedModelConfig;
  process: ModelProcess;
  activeRequests: number;
  lastUsed: number;
};

export class ModelManager {
  private readonly ports: PortAllocator;
  private readonly running = new Map<string, RunningModel>();
  private readonly loadLocks = new Map<string, Promise<RunningModel>>();
  private readonly idleTimer?: NodeJS.Timeout;

  constructor(private readonly env: Env) {
    this.ports = new PortAllocator(env.LLAMA_SERVER_PORT_START);

    if (env.MODEL_IDLE_TTL_SECONDS > 0) {
      this.idleTimer = setInterval(() => {
        void this.stopIdleModels();
      }, 30_000);
      this.idleTimer.unref();
    }
  }

  async listModels(): Promise<LoadedModelConfig[]> {
    return scanModels(this.env.MODEL_ROOT);
  }

  async getConfig(modelKey: string): Promise<LoadedModelConfig> {
    return findModelConfig(this.env.MODEL_ROOT, modelKey);
  }

  async withBackend<T>(
    modelKey: string,
    handler: (backend: RunningModel) => Promise<T>
  ): Promise<T> {
    const backend = await this.ensureRunning(modelKey);
    backend.activeRequests += 1;

    try {
      return await handler(backend);
    } finally {
      backend.activeRequests -= 1;
      backend.lastUsed = Date.now();
    }
  }

  async stopAll(): Promise<void> {
    const models = [...this.running.values()];
    await Promise.all(models.map((model) => model.process.stop()));
    this.running.clear();
  }

  private async ensureRunning(modelKey: string): Promise<RunningModel> {
    const current = this.running.get(modelKey);

    if (current?.process.isRunning()) {
      return current;
    }

    const existingLock = this.loadLocks.get(modelKey);

    if (existingLock) {
      return existingLock;
    }

    const lock = this.startModel(modelKey).finally(() => {
      this.loadLocks.delete(modelKey);
    });
    this.loadLocks.set(modelKey, lock);
    return lock;
  }

  private async startModel(modelKey: string): Promise<RunningModel> {
    const config = await this.getConfig(modelKey);
    const port = this.ports.allocate(modelKey);
    const process = new ModelProcess(config, this.env, port);
    await process.start();

    const running = {
      config,
      process,
      activeRequests: 0,
      lastUsed: Date.now()
    };

    this.running.set(modelKey, running);
    return running;
  }

  private async stopIdleModels(): Promise<void> {
    const ttlMs = this.env.MODEL_IDLE_TTL_SECONDS * 1000;
    const now = Date.now();

    for (const [key, model] of this.running) {
      if (model.activeRequests > 0 || now - model.lastUsed < ttlMs) {
        continue;
      }

      await model.process.stop();
      this.running.delete(key);
    }
  }
}
