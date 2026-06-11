import type { FastifyReply } from "fastify";

export const pipeBackendStream = async (
  reply: FastifyReply,
  stream: AsyncIterable<Uint8Array>
): Promise<void> => {
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });

  for await (const chunk of stream) {
    reply.raw.write(chunk);
  }

  reply.raw.end();
};
