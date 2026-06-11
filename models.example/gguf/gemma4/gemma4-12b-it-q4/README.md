# Gemma 4 12B Example

Copy this folder into `models/gguf/gemma4/` and place the matching GGUF files beside the config files.

`template.txt` is a starter only. Prefer `promptMode: "backend_chat_template"` so `llama-server` can use GGUF metadata. Replace this template with the exact official template if your backend does not apply the embedded chat template correctly.
