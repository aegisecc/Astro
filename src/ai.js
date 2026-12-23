// Astro AI: calls the Claude API straight from the device with the user's own
// API key (Settings → AI). The key is kept in this device's localStorage only;
// it is never synced to Firebase.
import Anthropic from '@anthropic-ai/sdk';

const KEY = 'astro_ai_key';
export const AI_MODEL = 'claude-opus-5-5';

export function getAIKey() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function setAIKey(k) { try { k ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); } catch {} client = null; }
export const hasAIKey = () => !!getAIKey();

export class NoKeyError extends Error { constructor() { super('Add your Claude API key in Settings to use Astro AI.'); } }

let client = null;
function getClient() {
  const apiKey = getAIKey();
  if (!apiKey) throw new NoKeyError();
  // The key belongs to the person using this device, so running in the
  // browser is intended here.
  if (!client) client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  return client;
}

// system: string, messages: [{role, content}]
export async function askClaude(system, messages, { maxTokens = 2000 } = {}) {
  const res = await getClient().beta.messages.create({
    model: AI_MODEL,
    max_tokens: maxTokens,
    system,
    messages,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  if (res.stop_reason === 'refusal') return "I can't help with that one. Try asking another way.";
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim() || 'No response';
}

export function aiErrorMessage(e) {
  if (e instanceof NoKeyError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return 'Your Claude API key was rejected. Check it in Settings.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key is not allowed to use that model.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited. Try again in a moment.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Claude. Check your connection.';
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status}.`;
  return 'Sorry, I had trouble connecting. Please try again.';
}
