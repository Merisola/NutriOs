import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, fail } from '../_shared/cors.ts';

const VISION_DAILY_LIMIT = 5;
const MAX_BYTES = 8 * 1024 * 1024;

function toBase64(bytes: Uint8Array) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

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

  let body: { photo_path?: string; prompt?: string };
  try { body = await req.json(); } catch (e) { return fail('Invalid JSON', 400); }
  const path = String(body.photo_path || '');
  if (!path.startsWith(`${user.id}/`) || path.includes('..')) return fail('Invalid photo path', 400);
  const prompt = String(body.prompt || 'Name the foods on this plate and estimate the portion.').slice(0, 2000);

  const { data: blob, error: downloadError } = await db.storage.from('meal-photos').download(path);
  if (downloadError || !blob) return fail('Photo not found', 404);
  if (blob.size > MAX_BYTES) return fail('Photo is too large', 413);

  const { data: usage, error: usageError } = await db.rpc('consume_ai_usage', {
    p_user: user.id,
    p_kind: 'vision',
    p_limit: VISION_DAILY_LIMIT
  });
  if (usageError) return fail('Usage check failed', 500);
  const row = Array.isArray(usage) ? usage[0] : usage;
  if (!row?.allowed) return fail('Daily photo limit reached', 429);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mediaType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: Deno.env.get('CLAUDE_VISION_MODEL') || Deno.env.get('CLAUDE_MODEL') || 'claude-3-5-haiku-latest',
        max_tokens: 500,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: toBase64(bytes) } },
            { type: 'text', text: `${prompt}\nJSON only: {"foods":["name"],"size":"little|normal|lot"}` }
          ]
        }]
      })
    });
    if (!res.ok) return fail('Claude request failed', 502);
    const data = await res.json();
    const text = (data.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n');
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = match ? JSON.parse(match[0]) : null;
    return json({ json: parsed, text, usage: row.used });
  } catch (e) {
    return fail('Claude request failed', 502);
  }
});
