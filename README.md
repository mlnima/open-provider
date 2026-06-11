# GGUF Model Provider

OpenAI-compatible HTTP provider for local GGUF models served by `llama.cpp` `llama-server`, plus local Higgs Audio v2 text to speech.

The provider scans `./models/gguf`, exposes model names as `<family>/<modelID>`, starts one private `llama-server` process per requested model, and keeps model behavior in per-model config files.

## Requirements

- Node.js 22+.
- A project-local `llama-server` binary built for this machine.
- GGUF model folders under `./models/gguf`.
- A project-local Python environment for TTS when using `/v1/audio/speech`.
- Voice samples as WAV files under `./voices`.

This project is prepared for Ubuntu ARM64 / DGX Spark style hosts. Do not install random global binaries. Build or place backend tools under this directory.

## Install Node Packages

```bash
npm install
```

This creates local `node_modules` and does not install global packages.

## Build `llama-server`

Use current `llama.cpp` for Gemma 4 and Qwen 3.6 support. Recommended local path:

```bash
mkdir -p vendor
git clone https://github.com/ggml-org/llama.cpp vendor/llama.cpp
cmake -S vendor/llama.cpp -B vendor/llama.cpp/build -DGGML_CUDA=ON
cmake --build vendor/llama.cpp/build --config Release -j --target llama-server
```

Set `-DGGML_CUDA=OFF` only if you intentionally want CPU-only inference. Keep the resulting binary at `./vendor/llama.cpp/build/bin/llama-server` or update `.env`.

## Configuration

Copy `.env.example` to `.env`:

```env
HOST=0.0.0.0
PORT=8088
API_KEY=change-me
MODEL_ROOT=./models/gguf
LLAMA_SERVER_BIN=./vendor/llama.cpp/build/bin/llama-server
LLAMA_SERVER_HOST=127.0.0.1
LLAMA_SERVER_PORT_START=18080
MODEL_IDLE_TTL_SECONDS=900
REQUEST_TIMEOUT_SECONDS=600
TTS_MODEL_ID=higgs-audio-v2
TTS_AUTO_DOWNLOAD=true
TTS_HF_MODEL_ID=bosonai/higgs-audio-v2-generation-3B-base
TTS_HF_TOKENIZER_ID=bosonai/higgs-audio-v2-tokenizer
TTS_MODEL_PATH=./models/tts/higgs-audio-v2/generation-3B-base
TTS_AUDIO_TOKENIZER_PATH=./models/tts/higgs-audio-v2/tokenizer
TTS_VOICE_DIR=./voices
TTS_PYTHON_BIN=./.venv/bin/python
HF_HOME=./models/hf-cache
LOG_LEVEL=info
```

`HOST=0.0.0.0` exposes only this provider to the local network. Backend `llama-server` processes bind to `127.0.0.1`.

Every `/v1/*` request requires:

```txt
Authorization: Bearer change-me
```

`/health` is public.

## Model Layout

```txt
models/gguf/<familyName>/<modelID>/
  <modelID>.gguf
  model.json
  template.txt
  params.json
  stops.json
  README.md optional
  mmproj.gguf optional
  projector.gguf optional
```

The exposed model ID is `<familyName>/<modelID>`, for example:

```txt
gemma4/gemma-4-12b-it-Q4_K_M
qwen3.6/Qwen3.6-27B-Q4_K_M
```

## Config Files

- `model.json`: metadata, backend, prompt mode, capabilities, files, and limits.
- `params.json`: default runtime and sampling parameters. Request values override these for that request only.
- `stops.json`: default stop strings. Caller `stop` overrides this.
- `template.txt`: fallback prompt rendering for `custom_template_txt` or `raw_prompt`.

Default `promptMode` should be `backend_chat_template`, so `llama-server` uses GGUF metadata and tokenizer chat templates.

The included model configs set `chat_template_kwargs` to `{"enable_thinking":false}` for normal OpenAI-style content responses. Set it to `true` in a model's `params.json` if you want reasoning traces from supported models.

## Running

```bash
npm run dev
```

Build and run compiled output:

```bash
npm run build
npm start
```

## Endpoints

```txt
GET  /health
GET  /v1/models
POST /v1/chat/completions
POST /v1/completions
POST /v1/audio/speech
```

`/v1/chat/completions` supports non-streaming and `stream: true` SSE proxying.

## Text To Speech

`/v1/audio/speech` provides OpenAI-style local TTS with Higgs Audio v2. It accepts text, selects a local voice sample from `./voices/<voice>.wav`, and returns audio as WAV by default.

Supported voices:

```txt
agent-smith
hlna
jarvis
red-queen
rick-sanchez
```

Basic request:

```bash
curl http://192.168.1.50:8088/v1/audio/speech \
  -H "Authorization: Bearer change-me" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "higgs-audio-v2",
    "voice": "hlna",
    "input": "Hello, this is local text to speech.",
    "normalizer": false
  }' \
  --output speech.wav
```

The optional normalizer uses one of the local LLM models to rewrite raw text into speech-ready chunks for Higgs Audio v2. It expands symbols, numbers, URLs, and abbreviations, and may add supported Higgs Audio emotion, style, SFX, or prosody tags when they improve delivery.

This is useful for both agentic real-time conversation and normal TTS. An agent can emit concise, tool-like, or partially formatted text, then the normalizer turns it into natural speakable chunks before audio generation. For direct TTS where the input is already spoken-form text, keep `normalizer` disabled.

Normalizer request:

```bash
curl http://192.168.1.50:8088/v1/audio/speech \
  -H "Authorization: Bearer change-me" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "higgs-audio-v2",
    "voice": "jarvis",
    "input": "Order #42 is ready. ETA: 3 min. Confirm?",
    "normalizer": true,
    "normalizer-model": "gemma4/gemma-4-12b-it-Q4_K_M"
  }' \
  --output speech.wav
```

Optional fields:

- `response_format`: `wav` or `pcm`.
- `return_chunks`: return JSON with normalized chunk text and base64 audio per chunk.
- `stream`: when `true`, return `application/x-ndjson` and send each generated
  chunk as soon as it is ready. Each line is a JSON object:
  `{"type":"chunk","index":0,"text":"...","generation_ms":123,"content_type":"audio/wav","audio":"base64..."}`.
  The final line is `{"type":"done","total_generation_ms":1234}`.

## OpenAI SDK

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://192.168.1.50:8088/v1",
  apiKey: "change-me"
});

const result = await client.chat.completions.create({
  model: "gemma4/gemma-4-12b-it-Q4_K_M",
  messages: [
    { role: "user", content: "Write one sentence about local GGUF inference." }
  ]
});

console.log(result.choices[0]?.message?.content);
```

## curl

```bash
curl http://192.168.1.50:8088/v1/chat/completions \
  -H "Authorization: Bearer change-me" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemma4/gemma-4-12b-it-Q4_K_M",
    "messages": [
      { "role": "user", "content": "Hello" }
    ]
  }'
```

## Image Input

```json
{
  "model": "gemma4/gemma-4-12b-it-Q4_K_M",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "Describe this image." },
        {
          "type": "image_url",
          "image_url": { "url": "data:image/png;base64,..." }
        }
      ]
    }
  ]
}
```

## Audio Input

```json
{
  "model": "gemma4/gemma-4-E2B-it-qat-UD-Q4_K_XL",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "Transcribe this audio." },
        {
          "type": "input_audio",
          "input_audio": { "data": "base64-audio", "format": "wav" }
        }
      ]
    }
  ]
}
```

Audio support in `llama.cpp` is experimental. A 16 kHz mono WAV is the safest input. If the backend rejects audio, the provider returns a clear backend error.

## Video Input

Use frame-sequence prompting: send selected frames as ordered `image_url` parts before the instruction text. Current `llama.cpp` OpenAI-compatible server documentation covers image and audio input; direct video file content is not exposed by this provider.

## Auto-Loading

The provider does not load models on startup. On the first request for a model:

1. It loads `model.json`, `params.json`, `stops.json`, and `template.txt`.
2. It detects `llama-server --help` capabilities.
3. It starts one backend process on a private localhost port.
4. Later requests reuse that process.
5. Idle processes stop after `MODEL_IDLE_TTL_SECONDS`.

Duplicate simultaneous loads for the same model share one load lock.

## Multimodal Projectors

If a model folder contains `mmproj.gguf` or `projector.gguf`, reference it from `model.json`:

```json
"files": {
  "model": "model.gguf",
  "template": "template.txt",
  "params": "params.json",
  "stops": "stops.json",
  "mmproj": "mmproj.gguf"
}
```

The provider passes `--mmproj` only when the installed `llama-server` advertises that flag. It does not guess silently.

## Security

This is local-network tooling, not an internet-hardened service. Use a strong `API_KEY`, keep the port behind your LAN/firewall, and do not expose it directly to the public internet.

## Troubleshooting

- Wrong template: keep `promptMode: "backend_chat_template"` first. If output is malformed, replace `template.txt` with the official model template and use `custom_template_txt`.
- Missing projector/mmproj: add the exact projector file from the same model release and reference it in `model.json`.
- Model not found: check the API model name matches `<family>/<folder>`.
- Backend port busy: increase `LLAMA_SERVER_PORT_START` or stop stale processes.
- CUDA build issues: rebuild `llama.cpp` locally with the CUDA toolkit installed on this ARM64 host.
- Audio rejected by backend: confirm model capability, projector availability, and backend support. Try 16 kHz mono WAV.
- Out of VRAM/unified memory: lower `ctx_size`, `batch_size`, `ubatch_size`, or `gpu_layers`.

## Add A Model Family

1. Create `models/gguf/<family>/<modelID>/`.
2. Place the `.gguf` and optional projector files there.
3. Add `model.json`, `params.json`, `stops.json`, and `template.txt`.
4. Restart is not required for listing; `/v1/models` scans the folder.

Keep model-specific behavior in config files. Do not hardcode family templates in TypeScript.

## File Size Rule

Every source file containing code must remain under 300 lines. Split modules by responsibility before a file reaches that limit.

## Sources Used

- OpenAI Chat Completions API documents text, `image_url`, and `input_audio` content parts.
- `llama.cpp` multimodal documentation states `llama-server` supports multimodal input through OpenAI-compatible `/chat/completions`, with audio experimental.
- `llama.cpp` server README documents OpenAI-compatible routes and loaded model behavior.
- Google Gemma llama.cpp docs and Unsloth Gemma 4 model cards document current Gemma 4 local serving guidance and capabilities.
- Qwen llama.cpp docs document official Qwen GGUF serving expectations with `llama.cpp`.
