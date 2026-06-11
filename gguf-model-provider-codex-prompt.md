# Codex Prompt: Build an OpenAI-Compatible GGUF Model Provider

## Goal

Build a local-network reachable **OpenAI API compatible model provider** for GGUF models, designed around `llama.cpp` / `llama-server`, with strict per-model configuration files.

The provider must support:

- Qwen 3.5 family
- Qwen 3.6 family
- Full Gemma 4 family
- Perfect first-class support for **Gemma 4 12B**, including text, image input, and audio input when supported by the selected `llama.cpp` build/model files
- Future model families through config-only expansion
- OpenAI-compatible HTTP API
- Auto-loading models on first API request
- Model-specific `template.txt`, `params.json`, and `stops.json`
- Model files loaded from a strict filesystem layout
- `.env` based host/port/API-key configuration
- Clean README
- No source file bigger than 300 lines; split files before that limit

Use TypeScript + Node.js ESM. Use arrow functions. Do not use CommonJS. Do not use `function` declarations.

The implementation should be production-clean but still simple enough to run locally on Windows/Linux.

---

## Important Technical Reality

Use `llama.cpp` as the inference backend. Prefer managing `llama-server` child processes instead of embedding `libllama` directly.

`llama-server` currently provides OpenAI-compatible endpoints and supports multimodal input through `libmtmd` via OpenAI-compatible `/chat/completions`. Image input is supported. Audio input exists but is experimental and may have reduced quality depending on the model, projector/mmproj files, and `llama.cpp` build.

Therefore:

- The provider must expose a clean OpenAI-compatible API.
- It must support OpenAI-style multimodal message content arrays.
- It must pass image/audio content through to `llama-server` when backend capability exists.
- It must fail clearly when a requested model does not have required multimodal files/capability.
- It must not silently pretend audio works if the backend/model cannot actually process it.

---

## Filesystem Layout

The model root must be configurable but defaults to:

```txt
/models/gguf
```

Each model must live here:

```txt
/models/gguf/<familyName>/<modelID>/
  <modelID>.gguf
  template.txt
  params.json
  stops.json
  model.json
  README.md optional
  mmproj.gguf optional
  projector.gguf optional
```

Examples:

```txt
/models/gguf/gemma4/gemma4-12b-it-q4/
  gemma4-12b-it-q4.gguf
  template.txt
  params.json
  stops.json
  model.json
  mmproj.gguf

/models/gguf/qwen3.5/qwen3.5-32b-it-q4/
  qwen3.5-32b-it-q4.gguf
  template.txt
  params.json
  stops.json
  model.json

/models/gguf/qwen3.6/qwen3.6-27b-it-q4/
  qwen3.6-27b-it-q4.gguf
  template.txt
  params.json
  stops.json
  model.json
```

The model name exposed through the OpenAI API should be:

```txt
<familyName>/<modelID>
```

Example:

```txt
gemma4/gemma4-12b-it-q4
```

---

## Configuration Files

### `model.json`

Purpose: high-level metadata and feature declarations.

Example:

```json
{
  "id": "gemma4-12b-it-q4",
  "family": "gemma4",
  "displayName": "Gemma 4 12B IT Q4",
  "architecture": "gemma4",
  "backend": "llama-server",
  "capabilities": {
    "text": true,
    "image": true,
    "audio": true,
    "tools": false,
    "jsonSchema": true,
    "embeddings": false
  },
  "files": {
    "model": "gemma4-12b-it-q4.gguf",
    "template": "template.txt",
    "params": "params.json",
    "stops": "stops.json",
    "mmproj": "mmproj.gguf"
  },
  "limits": {
    "maxContext": 8192,
    "maxOutputTokens": 4096
  }
}
```

### `template.txt`

Purpose: converts OpenAI chat messages into the exact prompt format required by the model.

The provider must support this format with simple placeholders:

```txt
{{#system}}
...
{{/system}}
{{#messages}}
...
{{/messages}}
```

Do not hardcode templates in source code. Templates must be loaded from model folders.

Example Gemma 4 template placeholder:

```txt
{{#system}}
<|turn>system
{{system}}<turn|>
{{/system}}
{{#messages}}
<|turn>{{role}}
{{content}}<turn|>
{{/messages}}
<|turn>assistant
```

Important: this template is initial scaffolding. The final implementation must prefer GGUF metadata or model-provided tokenizer/chat-template data when available, and the README must explain how to replace `template.txt` with the exact official template for each model.

### `params.json`

Purpose: runtime and sampler settings.

Example:

```json
{
  "ctx_size": 8192,
  "temperature": 0.7,
  "top_p": 0.95,
  "top_k": 64,
  "min_p": 0.0,
  "repeat_penalty": 1.05,
  "repeat_last_n": 256,
  "max_tokens": 2048,
  "seed": -1,
  "gpu_layers": -1,
  "flash_attention": true,
  "cache_type_k": "f16",
  "cache_type_v": "f16",
  "parallel": 1,
  "threads": 0,
  "batch_size": 512,
  "ubatch_size": 512
}
```

### `stops.json`

Purpose: stop tokens/strings for the model.

Example:

```json
{
  "stop": [
    "<turn|>",
    "<|turn>",
    "<|tool_call>",
    "<|tool_response>"
  ]
}
```

---

## `.env` Requirements

Create `.env.example`:

```env
HOST=0.0.0.0
PORT=8088
API_KEY=change-me
MODEL_ROOT=/models/gguf
LLAMA_SERVER_BIN=llama-server
LLAMA_SERVER_HOST=127.0.0.1
LLAMA_SERVER_PORT_START=18080
MODEL_IDLE_TTL_SECONDS=900
REQUEST_TIMEOUT_SECONDS=600
LOG_LEVEL=info
```

Behavior:

- `HOST=0.0.0.0` makes the provider reachable on local network.
- Every API request except `/health` must require `Authorization: Bearer <API_KEY>`.
- Reject missing/wrong API key with HTTP 401.
- Never log the API key.

---

## API Compatibility

Implement these endpoints:

```txt
GET  /health
GET  /v1/models
POST /v1/chat/completions
POST /v1/completions optional but preferred
POST /v1/embeddings optional only if backend/model supports it
```

### `GET /health`

Return:

```json
{
  "status": "ok",
  "service": "gguf-model-provider"
}
```

### `GET /v1/models`

Scan `MODEL_ROOT` and return OpenAI-compatible model list:

```json
{
  "object": "list",
  "data": [
    {
      "id": "gemma4/gemma4-12b-it-q4",
      "object": "model",
      "created": 0,
      "owned_by": "local"
    }
  ]
}
```

### `POST /v1/chat/completions`

Must accept OpenAI-compatible request shape:

```json
{
  "model": "gemma4/gemma4-12b-it-q4",
  "messages": [
    {
      "role": "user",
      "content": "Hello"
    }
  ],
  "temperature": 0.7,
  "stream": false
}
```

Must also accept multimodal content arrays:

```json
{
  "model": "gemma4/gemma4-12b-it-q4",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "Describe this image." },
        {
          "type": "image_url",
          "image_url": {
            "url": "data:image/png;base64,..."
          }
        }
      ]
    }
  ]
}
```

Also support audio content if the backend supports it. Use an OpenAI-style content part shape internally, for example:

```json
{
  "type": "input_audio",
  "input_audio": {
    "data": "base64-audio",
    "format": "wav"
  }
}
```

If `model.json.capabilities.audio` is false, return HTTP 400 with a clear error.

If audio is true but the backend process rejects it, return a clear backend capability error.

### Streaming

Support `stream: true` using SSE.

Return OpenAI-compatible streaming chunks:

```txt
data: {"id":"...","object":"chat.completion.chunk",...}

data: [DONE]
```

---

## Backend Process Design

Create a `ModelManager` that:

- Scans the model folders.
- Validates required files.
- Loads `model.json`, `params.json`, `stops.json`, and `template.txt`.
- Starts one `llama-server` child process per loaded model on demand.
- Assigns each loaded model a local backend port from `LLAMA_SERVER_PORT_START` upward.
- Reuses running processes for later requests.
- Stops idle model processes after `MODEL_IDLE_TTL_SECONDS`.
- Handles crash/restart cleanly.
- Prevents duplicate simultaneous loads for the same model by using a per-model load lock.

### llama-server startup

Generate arguments from config.

Base example:

```txt
llama-server \
  -m /models/gguf/gemma4/gemma4-12b-it-q4/gemma4-12b-it-q4.gguf \
  --host 127.0.0.1 \
  --port 18080 \
  -c 8192 \
  -ngl -1 \
  --flash-attn \
  --cache-type-k f16 \
  --cache-type-v f16
```

If `mmproj.gguf` or `projector.gguf` exists, pass the correct multimodal/projector argument expected by the installed `llama-server` version.

Do not guess silently. Implement a small backend capability detection module that can:

- Run `llama-server --help` once at startup.
- Detect supported flags for multimodal/projector/mmproj.
- Pick the right flag when available.
- Fail clearly if the model declares image/audio capability but the installed backend lacks required flags.

---

## Request Handling Rules

For every `/v1/chat/completions` request:

1. Authenticate API key.
2. Validate request shape.
3. Resolve `model` from `MODEL_ROOT`.
4. Load model config.
5. Auto-start backend model if not already running.
6. Merge request sampling overrides with `params.json` defaults.
7. Add configured stop tokens from `stops.json` unless caller provided explicit stop values.
8. Forward request to that model’s internal `llama-server` endpoint.
9. Return OpenAI-compatible response to caller.
10. Preserve streaming behavior if `stream: true`.

Important:

- Request params override `params.json` only for that request.
- Never mutate model config files at runtime.
- Never expose backend internal ports in public responses.
- Do not load all models on startup.
- Do not unload a model while it has active requests.

---

## Template Handling

Create a `TemplateRenderer` module.

It must:

- Load `template.txt`.
- Render system message if present.
- Render messages in order.
- Convert plain string content directly.
- For multimodal content, preserve text in the rendered prompt and pass media parts to backend if supported.

Do not over-engineer a full template language. Keep it simple and tested.

Supported placeholders:

```txt
{{system}}
{{role}}
{{content}}
{{#system}}...{{/system}}
{{#messages}}...{{/messages}}
```

If the selected `llama-server` already applies the GGUF embedded chat template correctly, allow config to bypass local rendering and forward OpenAI messages directly.

Add this field to `model.json`:

```json
{
  "promptMode": "backend_chat_template"
}
```

Supported values:

```txt
backend_chat_template
custom_template_txt
raw_prompt
```

Default should be `backend_chat_template` for safest behavior.

---

## Error Format

Return OpenAI-style errors:

```json
{
  "error": {
    "message": "Model not found: gemma4/missing-model",
    "type": "invalid_request_error",
    "param": "model",
    "code": "model_not_found"
  }
}
```

Use proper HTTP status codes:

```txt
400 invalid request
401 auth error
404 model not found
408 timeout
409 model loading conflict only if unrecoverable
500 internal error
502 backend error
503 backend unavailable
```

---

## Project Structure

Use this structure:

```txt
gguf-model-provider/
  package.json
  tsconfig.json
  .env.example
  README.md
  src/
    index.ts
    app.ts
    config/env.ts
    http/auth.ts
    http/errors.ts
    http/routes/health.ts
    http/routes/models.ts
    http/routes/chatCompletions.ts
    models/modelScanner.ts
    models/modelConfig.ts
    models/modelManager.ts
    models/modelProcess.ts
    backend/llamaServer.ts
    backend/capabilities.ts
    openai/types.ts
    openai/responseMapper.ts
    openai/streamMapper.ts
    prompt/templateRenderer.ts
    utils/json.ts
    utils/logger.ts
    utils/ports.ts
  models.example/
    gguf/
      gemma4/
        gemma4-12b-it-q4/
          model.json
          template.txt
          params.json
          stops.json
          README.md
```

Every `.ts` file must stay under 300 lines. Split modules before crossing that limit.

---

## Dependencies

Use minimal dependencies:

```txt
fastify
zod
dotenv
undici
nanoid
pino
```

Use Node.js built-ins for child processes, filesystem, path, and streams.

Do not add heavy frameworks.

---

## README Requirements

Create a detailed `README.md` covering:

1. What the provider does.
2. Requirements.
3. Installing `llama.cpp` / `llama-server`.
4. `.env` setup.
5. Model folder layout.
6. Example Gemma 4 12B folder.
7. Meaning of `template.txt`, `params.json`, `stops.json`, `model.json`.
8. How auto-loading works.
9. How to call from OpenAI SDK.
10. How to call with `curl`.
11. Image input example.
12. Audio input example with warning that backend support may be experimental.
13. Local network access.
14. Security warning: API key is required but this is not internet-hardened.
15. Troubleshooting:
    - wrong template
    - missing projector/mmproj
    - model not found
    - backend port busy
    - CUDA/Vulkan/Metal build issues
    - audio rejected by backend
    - out of VRAM
16. How to add a new model family.
17. How to keep files under 300 lines.

---

## Example OpenAI SDK Usage

README must include this TypeScript example:

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://192.168.1.50:8088/v1",
  apiKey: "change-me"
});

const result = await client.chat.completions.create({
  model: "gemma4/gemma4-12b-it-q4",
  messages: [
    { role: "user", content: "Write one sentence about local GGUF inference." }
  ]
});

console.log(result.choices[0]?.message?.content);
```

---

## Example curl Usage

README must include:

```bash
curl http://192.168.1.50:8088/v1/chat/completions \
  -H "Authorization: Bearer change-me" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemma4/gemma4-12b-it-q4",
    "messages": [
      { "role": "user", "content": "Hello" }
    ]
  }'
```

---

## Tests

Add basic tests using Node test runner or Vitest.

Test at least:

- `.env` parsing
- API key auth
- model scanning
- missing model error
- config loading
- template rendering
- stops merging
- params merging
- port allocation
- OpenAI error shape

Mock `llama-server` in tests. Do not require real GGUF files for basic tests.

---

## Implementation Priorities

Build in this order:

1. Project setup.
2. Env loader.
3. Fastify app.
4. Auth middleware.
5. OpenAI-compatible errors.
6. Model scanner/config loader.
7. `/v1/models`.
8. Backend process manager.
9. `/v1/chat/completions` non-streaming proxy.
10. Streaming proxy.
11. Multimodal request validation and forwarding.
12. Idle model unloading.
13. Example Gemma 4 12B config folder.
14. README.
15. Tests.

---

## Acceptance Criteria

The project is complete when:

- `npm install` works.
- `npm run dev` starts provider using `.env`.
- `GET /health` works without auth.
- `GET /v1/models` requires auth and lists model folders.
- `POST /v1/chat/completions` requires auth.
- A request for an unloaded model starts its own `llama-server` process.
- Later requests reuse the same backend process.
- Invalid API key returns 401.
- Missing model returns OpenAI-style 404.
- Bad multimodal request returns OpenAI-style 400.
- `stream: true` returns SSE chunks.
- Gemma 4 12B folder supports model metadata declaring text/image/audio.
- If image/audio support cannot be enabled in backend, startup/request fails with clear error.
- README explains exact setup.
- No `.ts` source file exceeds 300 lines.

---

## Do Not Do

- Do not build a GUI.
- Do not use Ollama or LM Studio as backend.
- Do not hardcode Qwen/Gemma templates in TypeScript.
- Do not assume all GGUF models support image/audio.
- Do not silently ignore missing projector/mmproj files.
- Do not expose unauthenticated `/v1/*` endpoints.
- Do not bind backend `llama-server` processes to `0.0.0.0`; only the provider should be LAN reachable.
- Do not make source files over 300 lines.
- Do not add unrelated features.

---

## Notes for Gemma 4 12B

Create an example folder under `models.example/gguf/gemma4/gemma4-12b-it-q4/`.

The example must include:

### `model.json`

```json
{
  "id": "gemma4-12b-it-q4",
  "family": "gemma4",
  "displayName": "Gemma 4 12B IT Q4",
  "architecture": "gemma4",
  "backend": "llama-server",
  "promptMode": "backend_chat_template",
  "capabilities": {
    "text": true,
    "image": true,
    "audio": true,
    "tools": false,
    "jsonSchema": true,
    "embeddings": false
  },
  "files": {
    "model": "gemma4-12b-it-q4.gguf",
    "template": "template.txt",
    "params": "params.json",
    "stops": "stops.json",
    "mmproj": "mmproj.gguf"
  },
  "limits": {
    "maxContext": 8192,
    "maxOutputTokens": 4096
  }
}
```

### `params.json`

```json
{
  "ctx_size": 8192,
  "temperature": 0.7,
  "top_p": 0.95,
  "top_k": 64,
  "min_p": 0.0,
  "repeat_penalty": 1.05,
  "repeat_last_n": 256,
  "max_tokens": 2048,
  "seed": -1,
  "gpu_layers": -1,
  "flash_attention": true,
  "cache_type_k": "f16",
  "cache_type_v": "f16",
  "parallel": 1,
  "threads": 0,
  "batch_size": 512,
  "ubatch_size": 512
}
```

### `stops.json`

```json
{
  "stop": [
    "<turn|>",
    "<|turn>",
    "<|tool_call>",
    "<|tool_response>"
  ]
}
```

### `template.txt`

```txt
{{#system}}
<|turn>system
{{system}}<turn|>
{{/system}}
{{#messages}}
<|turn>{{role}}
{{content}}<turn|>
{{/messages}}
<|turn>assistant
```

README must clearly say this template is a starter and must be replaced by the exact model chat template if the GGUF/backend metadata does not apply it correctly.

---

## Final Output Expected from Codex

Codex must produce a complete repository with:

- Source code
- Example model config
- `.env.example`
- README
- Tests
- `package.json` scripts:

```json
{
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "test": "vitest run",
    "lint": "tsc --noEmit"
  }
}
```

Use strict TypeScript.
