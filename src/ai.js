import { supabase, hasSupabase, getSession } from './supabase.js';
import { store } from './state.js';
import { uuid } from './utils.js';

export const MCP = {
  configured: () => !!(store.S.mcp.enabled && store.S.mcp.url),
  async ask() { throw { code: 'not_implemented' }; }
};

async function invoke(kind, body) {
  if (!supabase) return { error: 'backend' };
  const session = await getSession();
  if (!session) return { error: 'auth' };
  try {
    const { data, error } = await supabase.functions.invoke('claude-helper', {
      body: { kind, ...body },
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    if (error) {
      const status = error.context?.status;
      if (status === 429) return { error: 'limit' };
      if (status === 401) return { error: 'auth' };
      return { error: 'unavailable', detail: error.message };
    }
    return { data };
  } catch (e) {
    return { error: 'unavailable', detail: e?.message };
  }
}

export async function askHelperAI(prompt) {
  const r = await invoke('chat', { prompt });
  if (r.error) return { error: r.error };
  const text = r.data?.text || r.data?.reply || '';
  return text ? { text } : { error: 'unavailable' };
}

export async function analyzePhotoAI(file) {
  if (!supabase) return null;
  const session = await getSession();
  if (!session?.user) return null;
  const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const id = uuid();
  const path = `${session.user.id}/${id}.${ext || 'jpg'}`;
  const { error: upErr } = await supabase.storage.from('meal-photos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
  if (upErr) return null;
  try {
    const { data, error } = await supabase.functions.invoke('claude-vision', {
      body: { photo_path: path, prompt: 'Name the foods on this plate (Ethiopian dishes are likely) and judge the portion by eye. JSON only: {"foods":["name"],"size":"little|normal|lot"}' },
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    const x = data?.json || data;
    if (error || !x || !x.foods) return { photo_path: path };
    return { ...x, photo_path: path };
  } catch (e) {
    return { photo_path: path };
  }
}

/* Best-effort removal so replaced or deleted meals do not leave orphan uploads. */
export async function deletePhoto(path) {
  if (!supabase || !path) return;
  try { await supabase.storage.from('meal-photos').remove([path]); } catch (e) { /* offline is fine */ }
}

export async function suggestRecipeAI(prompt) {
  const r = await invoke('recipe', { prompt });
  if (r.error) return null;
  const raw = r.data?.recipe || r.data?.json || r.data?.text;
  if (!raw) return null;
  try {
    const x = typeof raw === 'string' ? JSON.parse(raw.match(/\{[\s\S]*\}/)[0]) : raw;
    return x && (x.name || x.needs_clarification) ? x : null;
  } catch (e) {
    return null;
  }
}
