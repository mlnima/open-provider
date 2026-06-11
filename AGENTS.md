# Agents Instruction

- there will be only 1 start for whole project which runs for llm and tts or anything else.
- all models and new libraries must be inside the project directory and not system root.

## LLM Provider

- this project is about building a llm provider which over time supports all kind of AI models.

- we must support standard api compatiblity like openai.
- we must support text, audio, image, video, tool calling for supported model and their family and build them stand alone.
- we must investigate on models functionality and guids, for example we support `Gemma4` family model, in that familly there are different models which have different way of use like :
```
| Property                  | E2B                                   | E4B                                 | 12B Unified        | 31B Dense   |
| ------------------------- | ------------------------------------- | ----------------------------------- | ------------------ | ----------- |
| Total Parameters          | 2.3B effective (5.1B with embeddings) | 4.5B effective (8B with embeddings) | 11.95B             | 30.7B       |
| Layers                    | 35                                    | 42                                  | 48                 | 60          |
| Sliding Window            | 512 tokens                            | 512 tokens                          | 1024 tokens        | 1024 tokens |
| Context Length            | 128K tokens                           | 128K tokens                         | 256K tokens        | 256K tokens |
| Vocabulary Size           | 262K                                  | 262K                                | 262K               | 262K        |
| Supported Modalities      | Text, Image, Audio                    | Text, Image, Audio                  | Text, Image, Audio | Text, Image |
| Vision Encoder Parameters | ~150M                                 | ~150M                               | -                  | ~550M       |
| Audio Encoder Parameters  | ~300M                                 | ~300M                               | -                  | No Audio    |
```
as you see 2b and 4b support audio, image, video but has Encoder but 12b does support them too and has no encoder.
I want full support for this gemma4 familly by investigating online and find how we must serve it to support everything model supports.

- we must support models like 3.6 family.

- I already downloaded some models in `models` folder, they are gemma4 and qwen6 which we must support them, later we will have more family models and models so build the project clean and expandable.

## Text To Speech Provider

we should server a TTS service similar to openAI `/v1/audio/speech` which receive a text and converti it to speech.

example of openAI tts which we can inspire by for our tts api endpoint:

```
curl https://api.openai.com/v1/audio/speech \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini-tts",
    "voice": "coral",
    "input": "Hello, this is text to speech."
  }' \
  --output speech.mp3
```

- we use higgs-audio-v2 `https://huggingface.co/bosonai/higgs-audio-v2-generation-3B-base`.
- we build our own provide but we get inspire by their repo which I cloned at `/media/nima/Extreme Pro1/projects/higgs-audio`.

- we should be able to request specific voice, voices sample are in `voices` directory in `,wav` format, so when request is `hlna` for example, we use `hlna.wav`.
- we should have normalizer option which receive a text which might be not fine for tts and normalize it to speachable text using one of our llms. 

{
    "model": "higgs-audio-v2",
    "voice": "agent-smith" |"hlna" | "jarvis" | "red-queen" | "rick-sanchez",
    "input": "Hello, this is text to speech.",
    "normalizer": false | true,
    "normalizer-model": llm model to normalizer the text for tts
}

### normalizer 

when we send the text to the normalizer and it suppose to make the text speechable for the `higgs-audio-v2` only not globally, we should give the skill to model to make us a perfect text output, since `higgs-audio-v2` supports emotion, style, SFX, prosody, tags we should make the model to use them, here is the list of the tags:
```
<|emotion:elation|>
<|emotion:amusement|>
<|emotion:enthusiasm|>
<|emotion:determination|>
<|emotion:pride|>
<|emotion:contentment|>
<|emotion:affection|>
<|emotion:relief|>
<|emotion:contemplation|>
<|emotion:confusion|>
<|emotion:surprise|>
<|emotion:awe|>
<|emotion:longing|>
<|emotion:arousal|>
<|emotion:anger|>
<|emotion:fear|>
<|emotion:disgust|>
<|emotion:bitterness|>
<|emotion:sadness|>
<|emotion:shame|>
<|emotion:helplessness|>
<|style:singing|>
<|style:shouting|>
<|style:whispering|>
<|sfx:cough|>
<|sfx:laughter|>
<|sfx:crying|>
<|sfx:screaming|>
<|sfx:burping|>
<|sfx:humming|>
<|sfx:sigh|>
<|sfx:sniff|>
<|sfx:sneeze|>
<|prosody:speed_very_slow|>
<|prosody:speed_slow|>
<|prosody:speed_fast|>
<|prosody:speed_very_fast|>
<|prosody:pitch_low|>
<|prosody:pitch_high|>
<|prosody:pause|>
<|prosody:long_pause|>
<|prosody:expressive_high|>
<|prosody:expressive_low|>
```



