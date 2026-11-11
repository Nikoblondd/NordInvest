/*
 * The one model call in the case summary: which entries are about the same
 * matter, and what it means. Same pattern as lib/ai-json: Claude first, then
 * OpenAI, and the caller falls back to code (summary.groupByCode) when neither
 * answers. Both are asked with structured outputs (a JSON schema), not a
 * forced tool call, which the 5.5 models reject.
 */
import Anthropic from "@anthropic-ai/sdk";
import { MATCH_SCHEMA, MATCH_SYSTEM, collectEntries, matchPrompt, type Match } from "./summary";
import type { DocReview } from "./checklist";

const CLAUDE = Array.from(new Set([process.env.NORDINVEST_DD_MODEL, "claude-opus-5-5", "claude-sonnet-5-5"].filter((x): x is string => !!x)));
const OPENAI = process.env.OPENAI_TEXT_MODEL || "gpt-4.1";

export type MatchResult = { match: Match | null; source: string | null; errors: string[] };

function parse(text: string): Match | null {
  try {
    const j = JSON.parse(text) as Match;
    return j && Array.isArray(j.sager) && Array.isArray(j.modsigelser) ? j : null;
  } catch { return null; }
}

export async function matchCase(docs: DocReview[], opts: { timeoutMs?: number } = {}): Promise<MatchResult> {
  const errors: string[] = [];
  const entries = collectEntries(docs);
  if (!entries.length) return { match: null, source: null, errors: ["Ingen poster at samle."] };
  const user = matchPrompt(entries, docs);
  const timeout = opts.timeoutMs ?? 90_000;

  if (process.env.ANTHROPIC_API_KEY) {
    const client = new Anthropic({ maxRetries: 0, timeout });
    for (const model of CLAUDE) {
      try {
        const res = await client.messages.create({
          model,
          max_tokens: 16000,
          system: MATCH_SYSTEM,
          messages: [{ role: "user", content: user }],
          output_config: { effort: "medium", format: { type: "json_schema", schema: MATCH_SCHEMA as unknown as Record<string, unknown> } },
        });
        if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") { errors.push(`${model}: ${res.stop_reason}`); break; }
        const match = parse(res.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
        if (match) return { match, source: model, errors };
        errors.push(`${model}: svar uden gyldig JSON`);
        break;
      } catch (e) {
        const status = e instanceof Anthropic.APIError ? e.status : 0;
        const msg = e instanceof Error ? e.message : String(e);
        errors.push(`${model}: ${status ?? 0} ${msg.slice(0, 90)}`);
        // Only a wrong model name is worth trying the next Claude model for.
        if (!(e instanceof Anthropic.NotFoundError || (status === 400 && /model/i.test(msg)))) break;
      }
    }
  }

  const okey = process.env.OPENAI_API_KEY;
  if (okey) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${okey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: OPENAI,
        temperature: 0,
        max_tokens: 12000,
        response_format: { type: "json_schema", json_schema: { name: "sag", strict: true, schema: MATCH_SCHEMA } },
        messages: [{ role: "system", content: MATCH_SYSTEM }, { role: "user", content: user }],
      }),
      signal: AbortSignal.timeout(timeout),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
    const match = r?.ok ? parse(j?.choices?.[0]?.message?.content ?? "") : null;
    if (match) return { match, source: OPENAI, errors };
    errors.push(`${OPENAI}: ${r?.status ?? 0} ${j?.error?.message?.slice(0, 90) ?? ""}`);
  }
  if (!process.env.ANTHROPIC_API_KEY && !okey) errors.push("Ingen AI-nøgle på serveren.");
  return { match: null, source: null, errors };
}
