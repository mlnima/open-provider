#!/usr/bin/env python3
import base64
import json
import tempfile
import sys
import wave
from pathlib import Path


class HiggsWorker:
    def __init__(self):
        self.engine = None
        self.model_path = None
        self.tokenizer_path = None

    def generate(self, payload):
        self._ensure_engine(payload["model_path"], payload["tokenizer_path"])
        wav_bytes = self._run_higgs(payload)
        pcm = self._wav_to_pcm(wav_bytes)
        if payload["response_format"] == "pcm":
            return pcm, "audio/pcm"
        return wav_bytes, "audio/wav"

    def _ensure_engine(self, model_path, tokenizer_path):
        if self.engine and self.model_path == model_path and self.tokenizer_path == tokenizer_path:
            return

        try:
            import torch
            from transformers import AutoProcessor, HiggsAudioV2ForConditionalGeneration
        except Exception as exc:
            raise RuntimeError(f"Higgs Audio dependencies are missing from project .venv: {exc}") from exc

        device = "cuda" if torch.cuda.is_available() else "cpu"
        self._patch_processor_config(model_path, tokenizer_path)
        processor = AutoProcessor.from_pretrained(model_path, local_files_only=True)
        processor.audio_tokenizer = processor.audio_tokenizer.to(device)
        model = HiggsAudioV2ForConditionalGeneration.from_pretrained(
            model_path,
            local_files_only=True,
        ).to(device)
        self.engine = {"processor": processor, "model": model}
        self.model_path = model_path
        self.tokenizer_path = tokenizer_path

    @staticmethod
    def _patch_processor_config(model_path, tokenizer_path):
        path = Path(model_path) / "processor_config.json"
        data = json.loads(path.read_text())
        audio_tokenizer = data.setdefault("audio_tokenizer", {})
        audio_tokenizer["audio_tokenizer_name_or_path"] = str(Path(tokenizer_path).resolve())
        path.write_text(json.dumps(data, indent=2) + "\n")

    def _run_higgs(self, payload):
        processor = self.engine["processor"]
        model = self.engine["model"]
        conversation = [
            {
                "role": "system",
                "content": [{"type": "text", "text": "Generate audio following instruction."}],
            },
            {
                "role": "scene",
                "content": [
                    {"type": "text", "text": "Audio is recorded from a quiet room."},
                    {"type": "text", "text": "SPEAKER0:"},
                    {"type": "audio", "url": payload["voice_path"]},
                ],
            },
            {
                "role": "user",
                "content": [{"type": "text", "text": f"[SPEAKER0] {payload['input']}"}],
            },
        ]
        inputs = processor.apply_chat_template(
            conversation,
            add_generation_prompt=True,
            tokenize=True,
            return_dict=True,
            sampling_rate=24000,
            return_tensors="pt",
        ).to(model.device)
        outputs = model.generate(
            **inputs,
            max_new_tokens=1000,
            do_sample=False,
        )
        decoded = processor.batch_decode(outputs)
        with tempfile.NamedTemporaryFile(suffix=".wav") as output:
            processor.save_audio(decoded, output.name)
            output.seek(0)
            return output.read()

    @staticmethod
    def _wav_to_pcm(wav_bytes):
        with tempfile.NamedTemporaryFile(suffix=".wav") as input_file:
            input_file.write(wav_bytes)
            input_file.flush()
            with wave.open(input_file.name, "rb") as wav:
                return wav.readframes(wav.getnframes())


def write_response(message_id, ok, audio=None, content_type=None, error=None):
    response = {"id": message_id, "ok": ok}
    if ok:
        response["audio"] = base64.b64encode(audio).decode("ascii")
        response["content_type"] = content_type
    else:
        response["error"] = error
    print(json.dumps(response), flush=True)


def main():
    worker = HiggsWorker()
    for line in sys.stdin:
        if not line.strip():
            continue
        payload = json.loads(line)
        try:
            audio, content_type = worker.generate(payload)
            write_response(payload["id"], True, audio=audio, content_type=content_type)
        except Exception as exc:
            write_response(payload.get("id"), False, error=str(exc))


if __name__ == "__main__":
    main()
