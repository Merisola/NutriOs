import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, fail } from '../_shared/cors.ts';

const HELPER_DAILY_LIMIT = 20;
const MAX_PROMPT = 8000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return fail('Sign in required', 401);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!url || !serviceKey || !anthropicKey) return fail('Server is not configured', 500);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: userData, error: authError } = await db.auth.getUser(token);
  if (authError || !userData?.user) return fail('Sign in required', 401);
  const user = userData.user;

  let body: { kind?: string; prompt?: string };
  try { body = await req.json(); } catch (e) { return fail('Invalid JSON', 400); }
  const kind = body.kind === 'recipe' ? 'recipe' : 'chat';
  const prompt = String(body.prompt || '').slice(0, MAX_PROMPT);
  if (!prompt) return fail('Prompt is required', 400);

  const { data: usage, error: usageError } = await db.rpc('consume_ai_usage', {
    p_user: user.id,
    p_kind: 'helper',
    p_limit: HELPER_DAILY_LIMIT
  });
  if (usageError) return fail('Usage check failed', 500);
  const row = Array.isArray(usage) ? usage[0] : usage;
  if (!row?.allowed) return fail('Daily AI limit reached', 429);

  const system = kind === 'recipe'
    ? 'You are a practical Ethiopian-friendly recipe helper. Respect fasting: when fasting, suggest only vegan food (no meat, fish, eggs or dairy). Never invent ingredients or nutrition numbers; estimate conservatively. If the request is too vague or missing something that matters (what they have, time, foods to avoid), ask one short question instead of guessing. Reply with JSON only: {"name":"","ingredients":["ingredient name"],"steps":["step with amounts"],"protein":0,"carbs":0,"fat":0} or {"needs_clarification":"one short question"}.'
    : 'You are a warm, practical nutrition helper. Be encouraging and non-judgmental, never shame, and never give medical advice. Never invent foods, portions, or nutrition numbers; only use facts in the message. If the request is ambiguous or missing details, ask one short clarifying question instead of guessing. If you suggest a change, present it as a draft and say plainly that you have not changed anything; the user must add or edit it themselves. Never claim to have logged or saved data. Keep replies under 170 words and plain text.';

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: Deno.env.get('CLAUDE_MODEL') || 'claude-3-5-haiku-latest',
        max_tokens: kind === 'recipe' ? 700 : 500,
        system,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    if (!res.ok) return fail('Claude request failed', 502);
    const data = await res.json();
    const text = (data.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n');
    return json({ text, usage: row.used });
  } catch (e) {
    return fail('Claude request failed', 502);
  }
});
