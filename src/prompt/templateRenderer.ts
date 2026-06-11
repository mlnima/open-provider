import type { ChatMessage, ContentPart } from "../openai/types.js";

const textFromParts = (parts: ContentPart[]): string =>
  parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n");

export const messageContentText = (message: ChatMessage): string => {
  if (typeof message.content === "string") {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return textFromParts(message.content);
  }

  return "";
};

const renderSystemBlock = (template: string, system: string): string =>
  template.replace(
    /\{\{#system\}\}([\s\S]*?)\{\{\/system\}\}/g,
    (_match, block: string) =>
      system ? block.replaceAll("{{system}}", system) : ""
  );

const renderMessageBlock = (template: string, messages: ChatMessage[]): string =>
  template.replace(/\{\{#messages\}\}([\s\S]*?)\{\{\/messages\}\}/g, (_match, block) =>
    messages
      .map((message) =>
        String(block)
          .replaceAll("{{role}}", message.role)
          .replaceAll("{{content}}", messageContentText(message))
      )
      .join("")
  );

export const renderTemplate = (
  template: string,
  messages: ChatMessage[]
): string => {
  const system = messages
    .filter((message) => message.role === "system" || message.role === "developer")
    .map(messageContentText)
    .filter(Boolean)
    .join("\n");
  const conversation = messages.filter(
    (message) => message.role !== "system" && message.role !== "developer"
  );

  return renderMessageBlock(renderSystemBlock(template, system), conversation)
    .replaceAll("{{system}}", system)
    .trimStart();
};
