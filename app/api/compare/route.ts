import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return NextResponse.json({ error: "OpenRouter is not configured." }, { status: 503 });

  try {
    const body = await request.json();
    const requestedModels = Array.isArray(body.models)
      ? [...new Set(body.models.filter((value: unknown): value is string => typeof value === "string" && value.trim().length > 0).map((value: string) => value.trim()))].slice(0, 8)
      : [];
    const messages = Array.isArray(body.messages)
      ? body.messages.slice(-12).map((m: any) => ({
          role: ["user", "assistant"].includes(m.role) ? m.role : "user",
          content: String(m.content ?? "").slice(0, 8000),
        }))
      : [];

    // Use the explicit prompt when present, but fall back to the latest user
    // message. This keeps Competition working if a client omits/stales prompt.
    const latestUserMessage = [...messages].reverse().find((message: { role: string; content: string }) => message.role === "user");
    const prompt = (typeof body.prompt === "string" ? body.prompt.trim() : "") ||
      (latestUserMessage?.content ?? "").trim();

    if (requestedModels.length < 2) {
      return NextResponse.json({ error: "Select at least two different chatbots." }, { status: 400 });
    }
    if (!prompt) {
      return NextResponse.json({ error: "Enter a question before starting the competition." }, { status: 400 });
    }

    // Ensure the latest user prompt is included even if the client history is stale.
    const requestMessages = messages.length
      ? messages
      : [{ role: "user" as const, content: prompt }];

    async function ask(model: string) {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
          "X-Title": "NOVA AI Model Comparison",
        },
        signal: AbortSignal.timeout(48_000),
        body: JSON.stringify({
          model,
          messages: requestMessages,
          temperature: 0.5,
          ...(body.webSearch === true ? { tools: [{ type: "openrouter:web_search", parameters: { max_results: 4, max_total_results: 4, max_uses: 1, search_context_size: "low" } }] } : {}),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error?.message ?? `${model} returned HTTP ${response.status}`);
      const reply = data?.choices?.[0]?.message?.content;
      if (!reply) throw new Error(`${model} returned an empty response.`);
      return { model: data.model ?? model, reply };
    }

    const results = await Promise.allSettled(requestedModels.map(model => ask(model)));
    const output = results.map((result, index) => ({
      requestedModel: requestedModels[index],
      ...(result.status === "fulfilled" ? { ...result.value, ok: true } : { ok: false, error: result.reason instanceof Error ? result.reason.message : "Model request failed." }),
    }));
    return NextResponse.json({ results: output });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json(
      { error: timedOut ? "Model comparison timed out. Try again with faster models." : error instanceof Error ? error.message : "Comparison failed." },
      { status: timedOut ? 504 : 500 }
    );
  }
}
