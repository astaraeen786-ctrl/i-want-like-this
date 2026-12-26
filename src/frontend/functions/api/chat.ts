interface Env {
  AI?: {
    run(
      model: string,
      input: { messages: ChatMessage[] },
    ): Promise<unknown>;
  };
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
const GEMINI_MODEL_FALLBACKS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-flash-latest",
  "gemini-2.5-pro",
] as const;
const RETRYABLE_GEMINI_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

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

function getWorkersAiReply(result: unknown): string | null {
  if (typeof result === "string") return result.trim() || null;
  if (
    result !== null &&
    typeof result === "object" &&
    "response" in result &&
    typeof result.response === "string"
  ) {
    return result.response.trim() || null;
  }
  return null;
}

async function getUpstreamError(response: Response): Promise<string> {
  const body = await response.text();
  try {
    const parsed: unknown = JSON.parse(body);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "error" in parsed &&
      parsed.error !== null &&
      typeof parsed.error === "object" &&
      "message" in parsed.error &&
      typeof parsed.error.message === "string"
    ) {
      return parsed.error.message;
    }
  } catch {
    // Keep the upstream body visible when Google does not return JSON.
  }
  return body || response.statusText || "No error message provided.";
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

  if (!messages.some((message) => message.role === "user")) {
    return jsonResponse({ error: "The chat needs a user message." }, 400);
  }
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (env.AI) {
    for (const model of [
      "@cf/meta/llama-3.2-3b-instruct",
      "@cf/meta/llama-3.1-8b-instruct",
    ]) {
      try {
        const aiResult = await env.AI.run(model, { messages });
        const reply = getWorkersAiReply(aiResult);
        if (reply) return jsonResponse({ reply });
      } catch {
        // Try the next Workers AI model or Gemini.
      }
    }
  }
  if (!apiKey) {
    return jsonResponse(
      {
        error: env.AI
          ? "Cloudflare Workers AI could not respond and Gemini fallback is not configured."
          : "Built-in Cloud AI is not configured.",
      },
      env.AI ? 502 : 503,
    );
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
  const contents = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));
  const useBearerAuth = apiKey.startsWith("AQ.");
  const requestModel = (model: string, useBearer: boolean) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(useBearer
            ? { Authorization: `Bearer ${apiKey}` }
            : { "x-goog-api-key": apiKey }),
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
  const requestModelWithAuthFallback = async (
    modelName: string,
  ): Promise<Response> => {
    let response = await requestModel(modelName, useBearerAuth);
    if (
      useBearerAuth &&
      !response.ok &&
      [400, 401, 403].includes(response.status)
    ) {
      response = await requestModel(modelName, false);
    }
    return response;
  };
  const models = [
    model,
    ...GEMINI_MODEL_FALLBACKS.filter((fallback) => fallback !== model),
  ];
  let response: Response;
  try {
    response = await requestModelWithAuthFallback(models[0]);
    for (const fallback of models.slice(1)) {
      if (
        response.ok ||
        !RETRYABLE_GEMINI_STATUSES.has(response.status)
      ) {
        break;
      }
      response = await requestModelWithAuthFallback(fallback);
    }
  } catch {
    return jsonResponse(
      { error: "Built-in Cloud AI could not be reached." },
      502,
    );
  }
  if (!response.ok) {
    const upstreamError = await getUpstreamError(response);
    return jsonResponse({
      error: `Google AI returned HTTP ${response.status}: ${upstreamError}`,
    }, 502);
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