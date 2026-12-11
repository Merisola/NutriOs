import { supabase, supabaseUrl, getSession } from './supabase.js';

const PREFIX = 'nt_mcp_';

export function mcpEndpoint() {
  return supabaseUrl ? `${supabaseUrl}/functions/v1/mcp` : '';
}

function newKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return PREFIX + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function ensureMcpKey() {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const session = await getSession();
  if (!session?.user) return { error: 'Sign in first.' };
  try {
    const { data: existing } = await supabase.from('mcp_keys')
      .select('secret,last_used_at').eq('user_id', session.user.id).maybeSingle();
    if (existing?.secret) return { key: existing.secret, lastUsed: existing.last_used_at || null };
    const key = newKey();
    const { error } = await supabase.from('mcp_keys')
      .insert({ user_id: session.user.id, secret: key });
    if (error) {
      if (error.code === '23505') {
        const { data: retry } = await supabase.from('mcp_keys')
          .select('secret,last_used_at').eq('user_id', session.user.id).maybeSingle();
        if (retry?.secret) return { key: retry.secret, lastUsed: retry.last_used_at || null };
      }
      return { error: error.message };
    }
    return { key, lastUsed: null };
  } catch (e) {
    return { error: e?.message || 'Could not create MCP key.' };
  }
}

export async function regenerateMcpKey() {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const session = await getSession();
  if (!session?.user) return { error: 'Sign in first.' };
  try {
    const key = newKey();
    const { error } = await supabase.from('mcp_keys')
      .upsert({ user_id: session.user.id, secret: key, last_used_at: null }, { onConflict: 'user_id' });
    if (error) return { error: error.message };
    return { key, lastUsed: null };
  } catch (e) {
    return { error: e?.message || 'Could not regenerate MCP key.' };
  }
}

export async function testMcpConnection(key) {
  if (!supabase) return { error: 'Supabase is not configured.' };
  try {
    const url = `${mcpEndpoint()}?key=${encodeURIComponent(key)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    });
    if (!r.ok) {
      const text = await r.text();
      return { error: `HTTP ${r.status}: ${text}` };
    }
    const data = await r.json();
    const tools = data?.result?.tools || [];
    return { ok: true, toolCount: tools.length, tools };
  } catch (e) {
    return { error: e?.message || 'Connection test failed.' };
  }
}

export function personalMcpUrl(key) {
  const base = mcpEndpoint();
  return base ? `${base}?key=${encodeURIComponent(key)}` : '';
}

export function mcpConfig(key) {
  const url = personalMcpUrl(key);
  return JSON.stringify({
    mcpServers: {
      nutrios: {
        type: 'http',
        url: mcpEndpoint(),
        headers: { Authorization: `Bearer ${key}` }
      }
    }
  }, null, 2);
}