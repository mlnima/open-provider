import { z } from "zod";

export const voiceSchema = z.enum([
  "agent-smith",
  "hlna",
  "jarvis",
  "red-queen",
  "rick-sanchez"
]);

export const responseFormatSchema = z.enum(["wav", "pcm"]);

export const speechRequestSchema = z
  .object({
    model: z.string().min(1),
    voice: voiceSchema,
    input: z.string().trim().min(1),
    normalizer: z.boolean().default(false),
    "normalizer-model": z.string().min(1).optional(),
    return_chunks: z.boolean().default(false),
    stream: z.boolean().default(false),
    response_format: responseFormatSchema.default("wav")
  })
  .passthrough()
  .superRefine((value, context) => {
    if (value.normalizer && !value["normalizer-model"]) {
      context.addIssue({
        code: "custom",
        message: "normalizer-model is required when normalizer is true",
        path: ["normalizer-model"]
      });
    }
  });

export type SpeechRequest = z.infer<typeof speechRequestSchema>;
export type VoiceName = z.infer<typeof voiceSchema>;
export type ResponseFormat = z.infer<typeof responseFormatSchema>;

export type SpeechResult = {
  audio: Buffer;
  contentType: string;
};

export type SpeechStreamEvent =
  | {
      type: "chunk";
      index: number;
      text: string;
      generation_ms: number;
      content_type: string;
      audio: string;
    }
  | { type: "done"; total_generation_ms: number };
