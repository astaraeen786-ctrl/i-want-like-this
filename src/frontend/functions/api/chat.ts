interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: Env;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const MAX_REQUEST_BYTES = 1_048_576;
const MAX_MESSAGES = 64;
const MAX_MESSAGE_LENGTH = 262_144;

async function readLimitedBody(
  request: Request,
): Promise<{ tooLarge: boolean; text: string }> {
  if (!request.body) return { tooLarge: false, text: "" };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let byteLength = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    byteLength += value.byteLength;
    if (byteLength > MAX_REQUEST_BYTES) {
      try {
        await reader.cancel();
      } catch {
        // The oversized request is rejected regardless of stream cancellation.
      }
      return { tooLarge: true, text: "" };
    }
    text += decoder.decode(value, { stream: true });
  }
  return { tooLarge: false, text: text + decoder.decode() };
}

function jsonResponse(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function validateMessages(value: unknown): ChatMessage[] | null {
  if (
    value === null ||
    typeof value !== "object" ||
    !("messages" in value) ||
    !Array.isArray(value.messages) ||
    value.messages.length === 0 ||
    value.messages.length > MAX_MESSAGES
  ) {
    return null;
  }
  const messages: ChatMessage[] = [];
  for (const message of value.messages) {
    if (
      message === null ||
      typeof message !== "object" ||
      !("role" in message) ||
      !("content" in message) ||
      (message.role !== "system" &&
        message.role !== "user" &&
        message.role !== "assistant") ||
      typeof message.content !== "string" ||
      message.content.length > MAX_MESSAGE_LENGTH
    ) {
      return null;
    }
    messages.push({ role: message.role, content: message.content });
  }
  return messages;
}

export async function onRequest({
  request,
  env,
}: PagesFunctionContext): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Use POST for chat requests." }, 405);
  }
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_BYTES) {
    return jsonResponse({ error: "The chat request is too large." }, 413);
  }
  let body: { tooLarge: boolean; text: string };
  try {
    body = await readLimitedBody(request);
  } catch {
    return jsonResponse({ error: "Could not read the chat request." }, 400);
  }
  if (body.tooLarge) {
    return jsonResponse({ error: "The chat request is too large." }, 413);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body.text);
  } catch {
    return jsonResponse({ error: "The chat request must be valid JSON." }, 400);
  }
  const messages = validateMessages(payload);
  if (!messages) {
    return jsonResponse({ error: "The chat messages are invalid." }, 400);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse({ error: "Built-in Cloud AI is not configured." }, 503);
  }
  const model = env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    return jsonResponse(
      { error: "The configured Cloud AI model is invalid." },
      500,
    );
  }

  const systemText = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n");
  if (!messages.some((message) => message.role === "user")) {
    return jsonResponse({ error: "The chat needs a user message." }, 400);
  }
  const contents = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));
  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          ...(systemText
            ? { systemInstruction: { parts: [{ text: systemText }] } }
            : {}),
          contents,
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    );
  } catch {
    return jsonResponse(
      { error: "Built-in Cloud AI could not be reached." },
      502,
    );
  }
  if (!response.ok) {
    return jsonResponse(
      { error: "Built-in Cloud AI could not complete the request." },
      502,
    );
  }
  let result: {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  try {
    result = (await response.json()) as typeof result;
  } catch {
    return jsonResponse(
      { error: "Built-in Cloud AI returned an invalid response." },
      502,
    );
  }
  const reply = result.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("");
  if (!reply) {
    return jsonResponse(
      { error: "Built-in Cloud AI returned an empty reply." },
      502,
    );
  }
  return jsonResponse({ reply });
}
