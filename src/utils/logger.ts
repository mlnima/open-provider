import pino, { type Logger } from "pino";
import type { Env } from "../config/env.js";

export const createLogger = (env: Pick<Env, "LOG_LEVEL">): Logger =>
  pino({
    level: env.LOG_LEVEL,
    redact: ["req.headers.authorization", "API_KEY"]
  });
