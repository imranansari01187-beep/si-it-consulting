// Shared Bulletproof AI Engine for SI IT Consulting
// Auto-Discovered Gemini (404-proof + 503 retry) -> Groq Llama-3.3 Failover

let cachedModels = null;
let cachedWinner = null;
const deadModels = new Set();

const cleanEnv = v => String(v || '').trim().replace(/^["']|["']$/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(800, timeoutMs));
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readShortError(resp) {
  try {
    const parsed = JSON.parse(await resp.text());
    const msg = parsed.message || parsed.error?.message || parsed.detail || '';
    return msg ? `HTTP ${resp.status}: ${String(msg).slice(0, 60)}` : `HTTP ${resp.status}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

function extractGeminiText(aiData) {
  const parts = aiData?.candidates?.[0]?.content?.parts || [];
  const clean = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim();
  return clean || parts.map(p => p.text || '').join('\n').trim();
}

function safeParseJson(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (m) return JSON.parse(m[0]);
    throw new Error('Malformed JSON');
  }
}

async function discoverGeminiModels(apiKey) {
  if (Array.isArray(cachedModels) && cachedModels.length) {
    return cachedModels.filter(m => !deadModels.has(m));
  }
  try {
    const resp = await fetchWithTimeout(
      `[https://generativelanguage.googleapis.com/v1beta/models?key=$](https://generativelanguage.googleapis.com/v1beta/models?key=$){encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      2200
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const list = (data.models || [])
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(name =>
        /^gemini-/i.test(name) &&
        !deadModels.has(name) &&
        !/(image|audio|tts|live|vision|embedding|aqa|robotics|computer|learnlm|deep-research|nano|veo|imagen)/i.test(name)
      );

    const rank = name => {
      const ver = parseFloat((name.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '2');
      const tier = /flash-lite/i.test(name) ? 30 : (/flash/i.test(name) ? 20 : (/pro/i.test(name) ? 10 : 0));
      const stability = /(preview|exp)/i.test(name) ? -0.4 : 0.2;
      const latest = /latest/i.test(name) ? 0.5 : 0;
      return tier + ver + stability + latest;
    };

    const sorted = [...new Set(list)].sort((a, b) => rank(b) - rank(a)).slice(0, 8);
    if (sorted.length) cachedModels = sorted;
    return sorted;
  } catch {
    return [];
  }
}

async function callGemini({ model, apiKey, parts, system, json, temperature, maxTokens, timeoutMs }) {
  const endpoint = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      ...(json ? { responseMimeType: 'application/json' } : {})
    }
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  return await fetchWithTimeout(
    endpoint,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    timeoutMs
  );
}

async function callGroq({ apiKey, promptText, system, json, temperature, maxTokens, timeoutMs }) {
  const sysText = json && !/json/i.test(`${system || ''} ${promptText}`)
    ? `${system ? system + '\n' : ''}Return strict valid JSON only.`
    : (system || '');

  const messages = [];
  if (sysText) messages.push({ role: 'system', content: sysText });
  messages.push({ role: 'user', content: promptText });

  return await fetchWithTimeout(
    '[https://api.groq.com/openai/v1/chat/completions](https://api.groq.com/openai/v1/chat/completions)',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages
      })
    },
    timeoutMs
  );
}

async function runAi({
  prompt = '',
  parts = null,
  system = '',
  json = true,
  temperature = 0.2,
  maxTokens = 2048,
  timeoutMs = 5500,
  totalBudgetMs = 14000
}) {
  const startedAt = Date.now();
  const msLeft = () => Math.max(0, totalBudgetMs - (Date.now() - startedAt));
  const geminiKey = cleanEnv(process.env.GEMINI_API_KEY);
  const groqKey = cleanEnv(process.env.GROQ_API_KEY);
  const errors = [];

  const finalParts = Array.isArray(parts) && parts.length ? parts : [{ text: String(prompt || '') }];
  const textOnlyPrompt = finalParts.filter(p => typeof p.text === 'string').map(p => p.text).join('\n\n').trim() || String(prompt || '');

  // 1. Gemini Auto-Discovered Failover
  if (geminiKey) {
    const discovered = await discoverGeminiModels(geminiKey);
    const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
    const queue = [cachedWinner, ...discovered, envModel]
      .filter((m, i, a) => m && !deadModels.has(m) && a.indexOf(m) === i);

    const busy = [];

    for (const model of queue.slice(0, 5)) {
      if (msLeft() < 1200) break;
      try {
        const resp = await callGemini({
          model, apiKey: geminiKey, parts: finalParts, system, json, temperature, maxTokens,
          timeoutMs: Math.min(timeoutMs, msLeft())
        });
        if (resp.ok) {
          const text = extractGeminiText(await resp.json());
          const data = json ? safeParseJson(text) : null;
          cachedWinner = model;
          return { ok: true, text, data, model, provider: 'gemini', errors };
        }
        errors.push(`${model}:${await readShortError(resp)}`);
        if (resp.status === 404) {
          deadModels.add(model);
          if (cachedWinner === model) cachedWinner = null;
        } else if (resp.status === 503 || resp.status === 429) {
          busy.push(model);
        }
      } catch (err) {
        errors.push(`${model}:${err.name === 'AbortError' ? 'timeout' : err.message}`);
      }
    }

    // Single fast retry on temporary 503 spike
    if (busy.length && msLeft() > 2200) {
      await sleep(500);
      const retryModel = busy[0];
      try {
        const resp = await callGemini({
          model: retryModel, apiKey: geminiKey, parts: finalParts, system, json, temperature, maxTokens,
          timeoutMs: Math.min(4000, msLeft())
        });
        if (resp.ok) {
          const text = extractGeminiText(await resp.json());
          const data = json ? safeParseJson(text) : null;
          cachedWinner = retryModel;
          return { ok: true, text, data, model: retryModel, provider: 'gemini', errors };
        }
      } catch {}
    }
  } else {
    errors.push('GEMINI_API_KEY missing');
  }

  // 2. Groq Llama-3.3 Automatic Backup (text-based failover)
  if (groqKey && textOnlyPrompt && msLeft() > 1400) {
    try {
      const resp = await callGroq({
        apiKey: groqKey, promptText: textOnlyPrompt, system, json, temperature, maxTokens,
        timeoutMs: Math.min(4500, msLeft())
      });
      if (resp.ok) {
        const gData = await resp.json();
        const text = gData?.choices?.[0]?.message?.content || '';
        const data = json ? safeParseJson(text) : null;
        return { ok: true, text, data, model: 'groq/llama-3.3-70b-versatile', provider: 'groq', errors };
      }
      errors.push(`Groq:${await readShortError(resp)}`);
    } catch (err) {
      errors.push(`Groq:${err.name === 'AbortError' ? 'timeout' : err.message}`);
    }
  }

  return { ok: false, text: '', data: null, model: '', provider: '', errors };
}

module.exports = { runAi, safeParseJson, cleanEnv };
