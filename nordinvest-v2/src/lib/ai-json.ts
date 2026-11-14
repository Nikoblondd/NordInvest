/*
 * One JSON answer from an AI model, without silent dead ends.
 *
 * Tries Claude (the configured model first, then current model names), then
 * OpenAI. A wrong model name or a provider outage moves on to the next one
 * instead of failing quietly. Callers must still have a code-only fallback.
 */

const CLAUDE = Array.from(new Set([process.env.NORDINVEST_AGENT_MODEL, process.env.NORDINVEST_ANALYST_MODEL, "claude-sonnet-5-5", "claude-sonnet-5", "claude-haiku-5-5"].filter((x): x is string => !!x)));
const OPENAI = process.env.OPENAI_TEXT_MODEL || "gpt-4.1";

export type AiResult<T> = { data: T; source: string; errors: string[] } | { data: null; source: null; errors: string[] };

function parse<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

export async function aiJson<T>(system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number; models?: string[] } = {}): Promise<AiResult<T>> {
  const errors: string[] = [];
  const max = opts.maxTokens ?? 1200;
  const timeout = opts.timeoutMs ?? 40_000;
  const key = process.env.ANTHROPIC_API_KEY;
  if (key) {
    for (const model of opts.models ?? CLAUDE) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: max, system: `${system}\nSvar KUN med gyldig JSON.`, messages: [{ role: "user", content: user }] }),
        signal: AbortSignal.timeout(timeout),
      }).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }) as unknown as Response);
      const j = (await r.json().catch(() => null)) as { content?: { type: string; text?: string }[]; error?: { message?: string } } | null;
      if (r.ok) {
        const data = parse<T>((j?.content ?? []).map((b) => b.text ?? "").join(""));
        if (data) return { data, source: model, errors };
        errors.push(`${model}: svar uden JSON`);
        break;
      }
      errors.push(`${model}: ${r.status} ${j?.error?.message?.slice(0, 80) ?? ""}`);
      // Only a wrong model name is worth trying the next Claude model for; other errors go to OpenAI.
      if (!(r.status === 404 || (r.status === 400 && /model/i.test(j?.error?.message ?? "")))) break;
    }
  }
  const okey = process.env.OPENAI_API_KEY;
  if (okey) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${okey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: OPENAI, response_format: { type: "json_object" }, temperature: 0.3, max_tokens: max, messages: [{ role: "system", content: `${system}\nSvar KUN med gyldig JSON.` }, { role: "user", content: user }] }),
      signal: AbortSignal.timeout(timeout),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
    const data = r?.ok ? parse<T>(j?.choices?.[0]?.message?.content ?? "") : null;
    if (data) return { data, source: OPENAI, errors };
    errors.push(`${OPENAI}: ${r?.status ?? 0} ${j?.error?.message?.slice(0, 80) ?? ""}`);
  }
  if (!key && !okey) errors.push("Ingen AI-nøgle på serveren.");
  return { data: null, source: null, errors };
}
