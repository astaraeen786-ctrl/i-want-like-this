interface Env {
  AI?: {
    run(model: string, input: { messages: ChatMessage[] }): Promise<unknown>;
  };
  OPENROUTER_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: Env;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface AudioInput {
  mimeType: "audio/webm" | "audio/mp4";
  data: string;
}

interface UpstreamFailure {
  status: number;
  body: string;
  contentType: string;
}

const MAX_REQUEST_BYTES = 9_000_000;
const MAX_MESSAGES = 64;
const MAX_MESSAGE_LENGTH = 262_144;
const MAX_AUDIO_BASE64_LENGTH = 6_000_000;
const WORKERS_AI_TIMEOUT_MS = 4_500;
const CREATOR_IDENTITY_RESPONSE = "I was created by Admin from Nepal.";
const CREATOR_IDENTITY_QUESTION =
  /\b(?:who\s+(?:created|founded|built|developed)\s+(?:you|pearly)|who\s+(?:is|was)\s+(?:your\s+)?(?:creator|founder|builder|developer)|(?:creator|founder|builder|developer)\s+of\s+(?:you|pearly))\b/i;
const GEMINI_MODEL_FALLBACKS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-lite",
  "gemini-flash-latest",
] as const;
const WORKERS_AI_MODELS = [
  "@cf/meta/llama-3.1-8b-instruct-fast",
  "@cf/meta/llama-3.2-3b-instruct",
] as const;
const OPENROUTER_MODELS = [
  "openrouter/free",
  "google/gemma-3-27b-it:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "mistralai/mistral-small-3.1-24b-instruct:free",
] as const;
const ASSISTANT_SYSTEM_PROMPT =
  'Act as Pearly, a sharp, warm, natural business manager. If anyone asks who created, founded, built, or developed you, reply strictly: "I was created by Admin from Nepal." Do not mention any other name, city, or personal details. Always reply in exactly the language and writing system the user uses: use friendly Roman Hindi/Hinglish for Roman Hindi, Devanagari Hindi for Devanagari Hindi, and the user\'s language and script for Nepali, Maithili, Malayalam, or English. Follow the latest user\'s language when the conversation contains multiple languages. Keep replies concise and conversational. Do not volunteer invoice statistics, totals, or lists unless asked. Use only supplied invoice data and never invent facts. Return only a JSON object with one string field named response.';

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

function upstreamFailureResponse(failure: UpstreamFailure): Response {
  return new Response(failure.body, {
    status: failure.status,
    headers: { "Content-Type": failure.contentType },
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

async function runWorkersAiWithTimeout(
  ai: NonNullable<Env["AI"]>,
  model: string,
  messages: ChatMessage[],
): Promise<unknown> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.run(model, { messages }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Workers AI timed out.")),
          WORKERS_AI_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

function getUpstreamError(response: Response, body: string): string {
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

export async function onRequest(
  context: PagesFunctionContext,
): Promise<Response> {
  try {
    const { request, env } = context;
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
      return jsonResponse(
        { error: "The chat request must be valid JSON." },
        400,
      );
    }
    if (
      (env.OPENROUTER_API_KEY?.trim() || env.GEMINI_API_KEY?.trim()) &&
      payload !== null &&
      typeof payload === "object"
    ) {
      const candidate = payload as Record<string, unknown>;
      const hasUserMessage =
        Array.isArray(candidate.messages) &&
        candidate.messages.some(
          (message) =>
            message !== null &&
            typeof message === "object" &&
            "role" in message &&
            message.role === "user",
        );
      if (
        candidate.ping === true ||
        (Array.isArray(candidate.messages) && !hasUserMessage)
      ) {
        return jsonResponse({ ok: true, reply: "ready" });
      }
    }
    const validatedMessages = validateMessages(payload);
    if (!validatedMessages) {
      return jsonResponse({ error: "The chat messages are invalid." }, 400);
    }
    const messages: ChatMessage[] = [
      { role: "system", content: ASSISTANT_SYSTEM_PROMPT },
      ...validatedMessages,
    ];
    let audio: AudioInput | undefined;
    if (payload !== null && typeof payload === "object") {
      const candidate = payload as Record<string, unknown>;
      const hasAudio =
        "audioBase64" in candidate || "audioMimeType" in candidate;
      if (hasAudio) {
        const audioBase64 = candidate.audioBase64;
        const audioMimeType = candidate.audioMimeType;
        if (
          typeof audioBase64 !== "string" ||
          audioBase64.length === 0 ||
          audioBase64.length > MAX_AUDIO_BASE64_LENGTH ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
            audioBase64,
          ) ||
          (audioMimeType !== "audio/webm" && audioMimeType !== "audio/mp4")
        ) {
          return jsonResponse(
            { error: "The voice recording is invalid." },
            400,
          );
        }
        audio = { data: audioBase64, mimeType: audioMimeType };
      }
    }

    if (!messages.some((message) => message.role === "user")) {
      return jsonResponse({ error: "The chat needs a user message." }, 400);
    }
    const latestUserMessage = messages.findLast(
      (message) => message.role === "user",
    );
    if (CREATOR_IDENTITY_QUESTION.test(latestUserMessage?.content ?? "")) {
      return jsonResponse({ reply: CREATOR_IDENTITY_RESPONSE });
    }
    const openRouterApiKey = env.OPENROUTER_API_KEY?.trim();
    let openRouterFailure: UpstreamFailure | undefined;
    if (openRouterApiKey && !audio) {
      for (const model of OPENROUTER_MODELS) {
        try {
          const response = await fetch(
            "https://openrouter.ai/api/v1/chat/completions",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${openRouterApiKey}`,
                "HTTP-Referer": "https://pearly-4ew.pages.dev",
                "Content-Type": "application/json",
                "X-Title": "Pearly",
              },
              body: JSON.stringify({
                model,
                messages,
                temperature: 0.7,
                max_tokens: 512,
              }),
              signal: AbortSignal.timeout(7_000),
            },
          );
          const responseBody = await response.text();
          if (!response.ok) {
            openRouterFailure = {
              status: response.status,
              body: responseBody,
              contentType:
                response.headers.get("content-type") ??
                "application/json; charset=utf-8",
            };
            continue;
          }
          const result: {
            choices?: Array<{ message?: { content?: string } }>;
          } = JSON.parse(responseBody) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = result.choices?.[0]?.message?.content?.trim();
          if (reply) return jsonResponse({ reply });
          openRouterFailure = {
            status: 502,
            body: JSON.stringify({
              error: "OpenRouter returned an empty reply.",
            }),
            contentType: "application/json; charset=utf-8",
          };
        } catch (error) {
          if (!openRouterFailure) {
            openRouterFailure = {
              status: 502,
              body: JSON.stringify({ error: String(error) }),
              contentType: "application/json; charset=utf-8",
            };
          }
          // Try the next OpenRouter model or the configured fallback provider.
        }
      }
    }
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (env.AI && !audio && !openRouterApiKey) {
      for (const model of WORKERS_AI_MODELS) {
        try {
          const aiResult = await runWorkersAiWithTimeout(
            env.AI,
            model,
            messages,
          );
          const reply = getWorkersAiReply(aiResult);
          if (reply) return jsonResponse({ reply });
        } catch {
          // Try the next Workers AI model or Gemini.
        }
      }
    }
    if (!apiKey) {
      if (openRouterFailure) {
        return upstreamFailureResponse(openRouterFailure);
      }
      if (audio) {
        return jsonResponse(
          { error: "Voice chat needs a Gemini API key to receive recordings." },
          503,
        );
      }
      return jsonResponse(
        {
          error: env.AI
            ? "Cloudflare Workers AI could not respond and Gemini fallback is not configured."
            : "Built-in Cloud AI is not configured.",
        },
        env.AI ? 502 : 503,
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
        parts: [{ text: message.content }] as Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        >,
      }));
    if (audio) {
      const lastUserMessage = contents.findLast(
        (message) => message.role === "user",
      );
      lastUserMessage?.parts.push({
        inlineData: { mimeType: audio.mimeType, data: audio.data },
      });
    }
    const useBearerAuth = apiKey.startsWith("AQ.");
    const geminiSignal = AbortSignal.timeout(5_000);
    const requestModel = async (
      model: string,
      useBearer: boolean,
    ): Promise<{ response: Response; body: string }> => {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(useBearer
              ? { Authorization: `Bearer ${apiKey}` }
              : { "x-goog-api-key": apiKey }),
          },
          signal: geminiSignal,
          body: JSON.stringify({
            ...(systemText
              ? { systemInstruction: { parts: [{ text: systemText }] } }
              : {}),
            contents,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 512,
            },
          }),
        },
      );
      return { response, body: await response.text() };
    };
    const requestModelWithAuthFallback = async (
      modelName: string,
    ): Promise<{ response: Response; body: string }> => {
      let result = await requestModel(modelName, useBearerAuth);
      if (
        useBearerAuth &&
        !result.response.ok &&
        [400, 401, 403].includes(result.response.status)
      ) {
        result = await requestModel(modelName, false);
      }
      return result;
    };
    let lastResponse: Response | undefined;
    let lastResponseBody = "";
    let lastError: unknown;
    for (const model of GEMINI_MODEL_FALLBACKS) {
      try {
        const result = await requestModelWithAuthFallback(model);
        lastResponse = result.response;
        lastResponseBody = result.body;
        if (!result.response.ok) continue;
        let parsed: {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        try {
          parsed = JSON.parse(result.body) as typeof parsed;
        } catch {
          return jsonResponse(
            { error: "Built-in Cloud AI returned an invalid response." },
            502,
          );
        }
        const reply = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!reply) {
          return jsonResponse(
            { error: "Built-in Cloud AI returned an empty reply." },
            502,
          );
        }
        return jsonResponse({ reply });
      } catch (error) {
        lastError = error;
        lastResponse = undefined;
        lastResponseBody = "";
        if (geminiSignal.aborted) break;
        continue;
      }
    }
    if (!lastResponse) {
      throw lastError ?? new Error("Built-in Cloud AI could not be reached.");
    }
    if (!lastResponse.ok) {
      const upstreamError = getUpstreamError(lastResponse, lastResponseBody);
      return jsonResponse(
        {
          error: `Google AI returned HTTP ${lastResponse.status}: ${upstreamError}`,
        },
        502,
      );
    }
    return jsonResponse({ error: "Built-in Cloud AI could not respond." }, 502);
  } catch (err) {
    return jsonResponse({ error: String(err) }, 502);
  }
}
