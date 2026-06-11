import { z } from "zod";

export const contentPartSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string()
  }),
  z.object({
    type: z.literal("image_url"),
    image_url: z.object({
      url: z.string().min(1),
      detail: z.enum(["auto", "low", "high"]).optional()
    })
  }),
  z.object({
    type: z.literal("input_audio"),
    input_audio: z.object({
      data: z.string().min(1),
      format: z.enum(["wav", "mp3"])
    })
  })
]);

export const chatMessageSchema = z.object({
  role: z.enum(["system", "developer", "user", "assistant", "tool"]),
  content: z.union([z.string(), z.array(contentPartSchema)]).optional(),
  name: z.string().optional(),
  tool_call_id: z.string().optional(),
  tool_calls: z.array(z.unknown()).optional()
});

export const chatCompletionSchema = z
  .object({
    model: z.string().min(1),
    messages: z.array(chatMessageSchema).min(1),
    stream: z.boolean().optional(),
    stop: z.union([z.string(), z.array(z.string())]).optional()
  })
  .passthrough();

export type ChatCompletionRequest = z.infer<typeof chatCompletionSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ContentPart = z.infer<typeof contentPartSchema>;

export const completionSchema = z
  .object({
    model: z.string().min(1),
    prompt: z.union([z.string(), z.array(z.string())]),
    stream: z.boolean().optional(),
    stop: z.union([z.string(), z.array(z.string())]).optional()
  })
  .passthrough();

export type CompletionRequest = z.infer<typeof completionSchema>;
