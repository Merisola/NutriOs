import { supabase, supabaseUrl, getSession } from './supabase.js';
import { uuid } from './utils.js';

const PREFIX = 'nt_mcp_';

export function mcpEndpoint() {
  return supabaseUrl ? `${supabaseUrl}/functions/v1/mcp` : '';
}

async function sha256Hex(text) {
  if (!globalThis.crypto?.subtle) throw new Error('This browser cannot create a secure token here.');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return PREFIX + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function createMcpToken(name = 'AI client') {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const session = await getSession();
  if (!session?.user) return { error: 'Sign in first.' };
  try {
    const token = newToken();
    const token_hash = await sha256Hex(token);
    const prefix = token.slice(0, 16) + '…';
    const { error } = await supabase.from('mcp_tokens').insert({
      id: uuid(), user_id: session.user.id, name: String(name || 'AI client').slice(0, 60), prefix, token_hash
    });
    if (error) return { error: error.message };
    return { token, prefix };
  } catch (e) {
    return { error: e?.message || 'Could not create a token.' };
  }
}

export async function listMcpTokens() {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const session = await getSession();
  if (!session?.user) return { error: 'Sign in first.' };
  const { data, error } = await supabase.from('mcp_tokens')
    .select('id,name,prefix,created_at,last_used_at,revoked_at')
    .order('created_at', { ascending: false });
  if (error) return { error: error.message };
  return { tokens: data || [] };
}

export async function revokeMcpToken(id) {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const { error } = await supabase.from('mcp_tokens')
    .update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) return { error: error.message };
  return { ok: true };
}

export function mcpConfig(token) {
  return JSON.stringify({
    mcpServers: {
      nutrios: {
        type: 'http',
        url: mcpEndpoint(),
        headers: { Authorization: `Bearer ${token}` }
      }
    }
  }, null, 2);
}
