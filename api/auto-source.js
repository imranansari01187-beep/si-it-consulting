// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine
// 4-API Search Waterfall (Serper -> Tavily -> Exa.ai -> Firecrawl)
// + Strict Geo-Gate + Auto-Discovered Gemini Failover (503-proof) + Optional Groq Backup

const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
  OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  DC: 'Washington DC'
};

const STATE_NAME_TO_CODE = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code])
);

// Warm-instance caches to avoid repeated discovery or hitting dead 404 models
let cachedModelList = null;
let cachedWorkingModel = null;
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

function splitRoleTitle(roleTitle) {
  const raw = String(roleTitle || 'Specialist').replace(/["']/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = raw.split(/(?:\s+-\s*|\s*-\s+|\s*[–—|:]\s*|\s*\()/);
  const coreTitle = (parts[0] || raw).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  const specialty = parts.slice(1).join(' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  return { coreTitle: coreTitle || raw, specialty };
}

function cleanKeyword(term) {
  return String(term || '')
    .replace(/["'()]/g, '')
    .replace(/\b(processes|process|operations|activities|services|solutions|experience|skills)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getGeoConfig(market, location) {
  const m = String(market || '').toLowerCase();
  const loc = String(location || '').trim();
  const locLower = loc.toLowerCase();
  const isRemote = /\bremote\b/i.test(loc);

  const locClean = loc
    .replace(/["'()]/g, ' ')
    .replace(/\b(on-?site|remote|hybrid|contract|full-?time|relocation|only|local|locals)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const rawParts = locClean.split(/[,/|-]+/).map(s => s.trim()).filter(s => s.length >= 2);
  const stateNames = [];
  const stateCodes = [];
  const cityTokens = [];

  for (const part of rawParts) {
    const up = part.toUpperCase();
    const low = part.toLowerCase();
    if (US_STATES[up]) {
      stateNames.push(US_STATES[up]);
      stateCodes.push(up);
    } else if (STATE_NAME_TO_CODE[low]) {
      stateNames.push(US_STATES[STATE_NAME_TO_CODE[low]]);
      stateCodes.push(STATE_NAME_TO_CODE[low]);
    } else {
      cityTokens.push(part);
    }
  }

  let marketKey = 'USA';
  if (m.includes('india') || /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|noida|gurugram|gurgaon|kolkata|kochi|ahmedabad|kerala|jharkhand)\b/i.test(locLower)) {
    marketKey = 'India';
  } else if (m.includes('dubai') || m.includes('uae') || /\b(dubai|abu dhabi|sharjah|ajman|uae|united arab emirates)\b/i.test(locLower)) {
    marketKey = 'Dubai';
  }

  if (marketKey === 'India') {
    return {
      marketKey,
      marketLabel: 'India',
      gl: 'in',
      isRemote,
      locClean,
      cityTokens,
      stateTokens: stateNames,
      stateCodes,
      xraySitePrimary: 'site:in.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in "India"',
      domains: ['in.linkedin.com', 'linkedin.com'],
      countryQueryHint: 'India'
    };
  }

  if (marketKey === 'Dubai') {
    return {
      marketKey,
      marketLabel: 'Dubai / UAE',
      gl: 'ae',
      isRemote,
      locClean,
      cityTokens,
      stateTokens: stateNames,
      stateCodes,
      xraySitePrimary: 'site:ae.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in ("Dubai" OR "UAE")',
      domains: ['ae.linkedin.com', 'linkedin.com'],
      countryQueryHint: 'Dubai UAE'
    };
  }

  return {
    marketKey: 'USA',
    marketLabel: 'United States (USA)',
    gl: 'us',
    isRemote,
    locClean,
    cityTokens,
    stateTokens: stateNames,
    stateCodes,
    xraySitePrimary: 'site:linkedin.com/in -site:in.linkedin.com -site:ae.linkedin.com',
    xraySiteFallback: 'site:linkedin.com/in "United States"',
    domains: ['www.linkedin.com', 'linkedin.com'],
    countryQueryHint: 'USA'
  };
}

function passesHardGeoFilter(url, title, snippet, geo) {
  if (!/linkedin\.com\/in\/[^/?#]+/i.test(url)) return false;

  const sub = url.match(/^https?:\/\/([a-z]{2})\.linkedin\.com\//i);
  const subCode = sub ? sub[1].toLowerCase() : '';

  if (geo.marketKey === 'USA' && subCode && subCode !== 'us') return false;
  if (geo.marketKey === 'India' && subCode && subCode !== 'in') return false;
  if (geo.marketKey === 'Dubai' && subCode && subCode !== 'ae') return false;

  const hay = `${title || ''} ${snippet || ''}`.toLowerCase();
  const targetTokens = [...geo.cityTokens, ...geo.stateTokens].map(t => t.toLowerCase()).filter(Boolean);
  const hitsTargetToken = targetTokens.some(t => hay.includes(t));

  if (geo.marketKey === 'USA') {
    const foreignUS = /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|noida|gurugram|gurgaon|kolkata|new delhi|ahmedabad|dubai|abu dhabi|sharjah|united arab emirates|uae|pakistan|lahore|karachi|islamabad|philippines|manila|united kingdom|london, england|manchester, england|nigeria|lagos|toronto, ontario|vancouver, british columbia|sydney, new south wales|melbourne, victoria)\b/i;
    if (foreignUS.test(hay) && !hitsTargetToken && !/\bunited states\b/i.test(hay)) {
      return false;
    }
  } else if (geo.marketKey === 'Dubai') {
    const hasUAE = subCode === 'ae' || /\b(dubai|abu dhabi|sharjah|ajman|uae|united arab emirates|emirates|ras al khaimah|fujairah)\b/i.test(hay);
    if (!hasUAE && !hitsTargetToken) return false;
  } else if (geo.marketKey === 'India') {
    const hasIndia = subCode === 'in' || /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|ncr|noida|gurugram|gurgaon|kolkata|ahmedabad|kochi|thiruvananthapuram|jaipur|chandigarh|indore|coimbatore|nagpur|surat|vadodara)\b/i.test(hay);
    if (!hasIndia && !hitsTargetToken) return false;
  }

  return true;
}

function buildQueries(roleTitle, jdText, extraKeywords, geo) {
  const { coreTitle, specialty } = splitRoleTitle(roleTitle);
  const coreLower = coreTitle.toLowerCase();

  let terms = String(extraKeywords || '').split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  if (!terms.length) {
    const m = String(jdText || '').match(/(?:core skills|must-have skills|skills)\s*:\s*([^\n]+)/i);
    if (m && m[1]) terms = m[1].split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  }
  if (specialty) {
    const specTokens = specialty.split(/[,/|]+/).map(s => s.trim()).filter(Boolean);
    terms = [...specTokens, ...terms];
  }

  const uniqueSkills = [];
  for (const t of terms) {
    const cleaned = cleanKeyword(t);
    const low = cleaned.toLowerCase();
    if (cleaned.length >= 2 && cleaned.length <= 24 && !coreLower.includes(low) && !uniqueSkills.some(u => u.toLowerCase() === low)) {
      uniqueSkills.push(cleaned);
    }
    if (uniqueSkills.length >= 2) break;
  }

  const city = geo.cityTokens[0] || '';
  const stateName = geo.stateTokens[0] || '';
  const stateCode = geo.stateCodes[0] || '';
  const shortTitle = coreTitle.split(/\s+/).slice(0, 3).join(' ');

  let xrayLoc1 = `"${geo.countryQueryHint}"`;
  if (city && stateName) {
    xrayLoc1 = stateCode ? `"${city}" ("${stateName}" OR "${stateCode}")` : `"${city}" "${stateName}"`;
  } else if (city) {
    xrayLoc1 = `"${city}"`;
  } else if (stateName) {
    xrayLoc1 = stateCode ? `("${stateName}" OR "${stateCode}")` : `"${stateName}"`;
  }

  const xrayLoc2 = stateName
    ? (stateCode ? `("${stateName}" OR "${stateCode}")` : `"${stateName}"`)
    : (city ? `"${city}"` : `"${geo.countryQueryHint}"`);

  const skillXray = uniqueSkills.length
    ? `(${uniqueSkills.map(s => `"${s}"`).join(' OR ')})`
    : '';

  const xray1 = `${geo.xraySitePrimary} "${coreTitle}" ${skillXray} ${xrayLoc1}`.replace(/\s+/g, ' ').trim();
  const xray2 = `${geo.xraySiteFallback} "${shortTitle}" ${xrayLoc2}`.replace(/\s+/g, ' ').trim();

  const skillStr = uniqueSkills.join(' ');
  const primaryLoc = [city, stateName || geo.cityTokens[1]].filter(Boolean).join(' ') || geo.countryQueryHint;
  const broadLoc = stateName || city || geo.countryQueryHint;

  const sem1 = `${coreTitle} ${skillStr} ${primaryLoc} ${primaryLoc.toLowerCase().includes(geo.countryQueryHint.toLowerCase()) ? '' : geo.countryQueryHint}`.replace(/\s+/g, ' ').trim();
  const sem2 = `${shortTitle} ${broadLoc} ${broadLoc.toLowerCase().includes(geo.countryQueryHint.toLowerCase()) ? '' : geo.countryQueryHint}`.replace(/\s+/g, ' ').trim();

  return {
    semantic: sem1 === sem2 ? [sem1] : [sem1, sem2],
    xray: xray1 === xray2 ? [xray1] : [xray1, xray2]
  };
}

// --- 4 SEARCH API ADAPTERS ---

async function readShortError(resp) {
  try {
    const txt = await resp.text();
    const parsed = JSON.parse(txt);
    const msg = parsed.message || parsed.error?.message || parsed.detail || '';
    return msg ? `HTTP ${resp.status}: ${String(msg).slice(0, 55)}` : `HTTP ${resp.status}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

async function searchSerper(query, key, geo) {
  const resp = await fetchWithTimeout(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, num: 10, gl: geo.gl })
    },
    2600
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.organic || []).map(x => ({ title: x.title, url: x.link, snippet: x.snippet }));
}

async function searchTavily(query, key, geo) {
  const resp = await fetchWithTimeout(
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({
        api_key: key,
        query,
        topic: 'general',
        search_depth: 'basic',
        max_results: 15,
        include_domains: geo.domains
      })
    },
    2800
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.results || []).map(x => ({ title: x.title, url: x.url, snippet: x.content }));
}

async function searchExa(query, key, geo) {
  const resp = await fetchWithTimeout(
    'https://api.exa.ai/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({
        query: `LinkedIn profile: ${query}`,
        type: 'auto',
        numResults: 15,
        includeDomains: geo.domains,
        contents: { text: { maxCharacters: 240 } }
      })
    },
    3000
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.results || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.text || (Array.isArray(x.highlights) ? x.highlights.join(' ') : '')
  }));
}

async function searchFirecrawl(query, key, geo) {
  const resp = await fetchWithTimeout(
    'https://api.firecrawl.dev/v1/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({ query, limit: 15, country: geo.gl })
    },
    3400
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.data || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.description || x.markdown || ''
  }));
}

// --- GEMINI AUTO-DISCOVERY + 503-PROOF RANKER ---

async function discoverGeminiModels(apiKey) {
  if (Array.isArray(cachedModelList) && cachedModelList.length) {
    return cachedModelList.filter(m => !deadModels.has(m));
  }
  try {
    const resp = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      2000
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

    // Prioritize: flash-lite (fastest, fewest 503s) -> flash -> pro (backup if all flash models spike)
    const scoreModel = name => {
      const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/i);
      const ver = verMatch ? parseFloat(verMatch[1]) : 2.0;
      let tier = 0;
      if (/flash-lite/i.test(name)) tier = 30;
      else if (/flash/i.test(name)) tier = 20;
      else if (/pro/i.test(name)) tier = 10;
      const previewPenalty = /(preview|exp)/i.test(name) ? -0.4 : 0.2;
      const latestBonus = /latest/i.test(name) ? 0.5 : 0;
      return tier + ver + previewPenalty + latestBonus;
    };

    const sorted = [...new Set(list)].sort((a, b) => scoreModel(b) - scoreModel(a)).slice(0, 8);
    if (sorted.length) cachedModelList = sorted;
    return sorted;
  } catch {
    return [];
  }
}

async function callGemini(model, apiKey, prompt, timeoutMs = 4200) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 2048,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
}

async function callGroq(apiKey, prompt, timeoutMs = 3500) {
  return await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.1,
        max_tokens: 1800,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }]
      })
    },
    timeoutMs
  );
}

function extractGeminiText(aiData) {
  const parts = aiData?.candidates?.[0]?.content?.parts || [];
  const nonThought = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim();
  return nonThought || parts.map(p => p.text || '').join('\n').trim();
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
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('Malformed JSON');
  }
}

function buildOutreach(name, currentTitle, currentCompany, hook, roleTitle, location, recruiterName) {
  const first = String(name || 'there').trim().split(/\s+/)[0];
  const opener = hook
    ? hook.trim()
    : `I saw your background as ${currentTitle || 'a specialist'}${currentCompany && currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}.`;
  return `Hi ${first},\n\n${opener} We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that aligns well with your background.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`;
}

function normalizeAiCandidates(list, roleTitle, location, recruiterName) {
  return list
    .filter(c => c && c.linkedinUrl)
    .sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0))
    .slice(0, 10)
    .map((c, i) => ({
      rank: i + 1,
      name: c.name || `Candidate ${i + 1}`,
      currentTitle: c.currentTitle || roleTitle || 'Specialist',
      currentCompany: c.currentCompany || 'See LinkedIn Profile',
      location: c.location || location || 'Verify Location',
      linkedinUrl: c.linkedinUrl,
      matchScore: Number(c.matchScore) || 75,
      skillsMatched: Array.isArray(c.skillsMatched) ? c.skillsMatched : [],
      matchReasons: Array.isArray(c.matchReasons) ? c.matchReasons : [],
      personalizedOutreach: buildOutreach(
        c.name, c.currentTitle, c.currentCompany, c.outreachHook, roleTitle, location, recruiterName
      )
    }));
}

function parseSnippetLocally(item, idx, roleTitle, location, recruiterName, providerLabel) {
  const rawTitle = String(item.title || '').replace(/\s*\|\s*LinkedIn.*$/i, '').trim();
  const parts = rawTitle.split(/\s+[-–—|]\s+/);
  const name = (parts[0] || `Candidate ${idx + 1}`).trim();
  const currentTitle = (parts[1] || roleTitle || 'Relevant Professional').trim();
  const currentCompany = (parts[2] || 'See LinkedIn Profile').trim();
  const snippet = String(item.snippet || '').trim();

  return {
    rank: idx + 1,
    name,
    currentTitle,
    currentCompany,
    location: location || 'Verify on LinkedIn',
    linkedinUrl: item.link,
    matchScore: Math.max(66, 90 - idx * 2),
    skillsMatched: [],
    matchReasons: [
      snippet ? snippet.slice(0, 165) : `Matched live LinkedIn profile via ${providerLabel}.`
    ],
    personalizedOutreach: buildOutreach(name, currentTitle, currentCompany, '', roleTitle, location, recruiterName)
  };
}

// --- MAIN HANDLER ---

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const startedAt = Date.now();
  const msLeft = () => Math.max(0, 9200 - (Date.now() - startedAt));

  const providers = [
    { id: 'serper', label: 'Serper', key: cleanEnv(process.env.SERPER_API_KEY), type: 'xray', fn: searchSerper },
    { id: 'tavily', label: 'Tavily', key: cleanEnv(process.env.TAVILY_API_KEY), type: 'semantic', fn: searchTavily },
    { id: 'exa', label: 'Exa.ai', key: cleanEnv(process.env.EXA_API_KEY), type: 'semantic', fn: searchExa },
    { id: 'firecrawl', label: 'Firecrawl', key: cleanEnv(process.env.FIRECRAWL_API_KEY), type: 'xray', fn: searchFirecrawl }
  ].filter(p => p.key);

  if (!providers.length) {
    return res.status(200).json({
      ok: false,
      reason: 'NO_SEARCH_KEYS',
      message: 'No search API keys configured. Add SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, or FIRECRAWL_API_KEY in Vercel Environment Variables.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, extraKeywords, recruiterName } = body;

    if (!roleTitle && !jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required.' });
    }

    const geo = getGeoConfig(market, location);
    const querySets = buildQueries(roleTitle, jdText, extraKeywords, geo);

    const usedQueries = [];
    const rawProfiles = [];
    const seenSlugs = new Set();
    const providerErrors = [];
    const providersHit = [];

    // 4-API Waterfall with Top-Up if primary returns < 6 profiles (stays under 3.8s total)
    for (const provider of providers) {
      if (rawProfiles.length >= 6 || Date.now() - startedAt > 3600) break;

      const queries = querySets[provider.type];
      let addedByThisProvider = 0;

      try {
        for (const q of queries) {
          if (rawProfiles.length >= 10 || Date.now() - startedAt > 3800) break;
          usedQueries.push(`[${provider.label}] ${q}`);
          const results = await provider.fn(q, provider.key, geo);

          for (const item of results) {
            const url = String(item.url || '').split('?')[0].replace(/\/+$/, '');
            const title = String(item.title || '').slice(0, 140);
            const snippet = String(item.snippet || '').slice(0, 220);

            if (!passesHardGeoFilter(url, title, snippet, geo)) continue;

            const slugMatch = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
            const slugKey = slugMatch ? slugMatch[1].toLowerCase() : url.toLowerCase();
            if (seenSlugs.has(slugKey)) continue;
            seenSlugs.add(slugKey);

            rawProfiles.push({ title, link: url, snippet });
            addedByThisProvider++;
          }

          if (rawProfiles.length >= 8) break;
        }

        if (addedByThisProvider > 0) {
          providersHit.push(provider.label);
        } else {
          providerErrors.push(`${provider.label}: 0 matches`);
        }
      } catch (err) {
        const msg = err.name === 'AbortError' ? 'timeout' : err.message;
        providerErrors.push(`${provider.label}: ${msg}`);
        usedQueries[usedQueries.length - 1] += ` (${msg})`;
      }
    }

    const activeProvider = providersHit.join(' + ') || providers[0].label;

    if (!rawProfiles.length) {
      return res.status(200).json({
        ok: true,
        mode: 'empty',
        model: `Geo-Filtered (${providers.map(p => p.label).join(' -> ')})`,
        queriesUsed: usedQueries,
        totalScanned: 0,
        candidates: [],
        message: `No live LinkedIn profiles passed the strict ${geo.marketLabel} location filter (${location || geo.marketLabel}). Check spelling or try a nearby metro city/state.`
      });
    }

    const batch = rawProfiles.slice(0, 12);
    const geminiKey = cleanEnv(process.env.GEMINI_API_KEY);
    const groqKey = cleanEnv(process.env.GROQ_API_KEY);
    let rankedCandidates = null;
    let aiApplied = false;
    let rankingMode = 'local';
    let activeModel = `Local Geo-Rank`;
    const aiErrors = [];

    const rankPrompt = `You are a Principal Technical Recruiter. Evaluate these ${batch.length} LinkedIn profiles for the role below.

RULES:
1. GEO-GATE: Market="${geo.marketLabel}", Location="${location || geo.marketLabel}".
   - DROP candidates in a DIFFERENT country than ${geo.marketLabel}.
   - ${geo.isRemote ? `Remote in ${geo.marketLabel}: allow anywhere inside ${geo.marketLabel}.` : `Onsite/Hybrid: DROP candidates clearly in a faraway state/region from "${location || geo.marketLabel}". Keep local, same-state, or nearby metro.`}
2. DROP staffing recruiters (unless role is recruiting).
3. Keep fields concise.

ROLE: ${roleTitle || 'N/A'} | LOC: ${location || 'N/A'} | MARKET: ${geo.marketLabel}
REQ: ${String(jdText || extraKeywords || '').slice(0, 750)}

PROFILES:
${batch.map((p, i) => `[${i + 1}] ${p.link} | ${p.title} | ${p.snippet}`).join('\n')}

Return STRICT JSON only (max 10 eligible candidates, sorted by matchScore desc):
{
  "candidates": [
    {
      "name": "Full Name",
      "currentTitle": "Role",
      "currentCompany": "Company",
      "location": "Detected City, State/Country",
      "linkedinUrl": "exact URL",
      "matchScore": 88,
      "skillsMatched": ["Skill1", "Skill2"],
      "matchReasons": ["crisp skill match", "location note"],
      "outreachHook": "1 short personalized sentence referencing their exact title/company"
    }
  ]
}`;

    // --- 1. GEMINI AUTO-DISCOVERED FAILOVER ---
    if (geminiKey && msLeft() > 1500) {
      const discovered = await discoverGeminiModels(geminiKey);
      const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
      const candidatesModels = [
        cachedWorkingModel,
        ...discovered,
        envModel
      ].filter((m, i, a) => m && !deadModels.has(m) && a.indexOf(m) === i);

      const busyModels = [];

      for (const model of candidatesModels.slice(0, 5)) {
        if (msLeft() < 1200) break;
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, Math.min(3600, msLeft()));
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const parsed = safeParseJson(extractGeminiText(aiData));
            if (parsed && Array.isArray(parsed.candidates)) {
              cachedWorkingModel = model;
              aiApplied = true;
              rankingMode = 'gemini';
              activeModel = `${model} (${activeProvider})`;
              rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
              break;
            }
          } else {
            const errTxt = await readShortError(aiResp);
            aiErrors.push(`${model}:${errTxt}`);
            if (aiResp.status === 404) {
              deadModels.add(model);
              if (cachedWorkingModel === model) cachedWorkingModel = null;
            } else if (aiResp.status === 503 || aiResp.status === 429) {
              busyModels.push(model);
            }
          }
        } catch (err) {
          aiErrors.push(`${model}:${err.name === 'AbortError' ? 'timeout' : 'parse'}`);
        }
      }

      // Single fast retry on temporary 503 spike if budget allows
      if (!aiApplied && busyModels.length && msLeft() > 2200) {
        await sleep(550);
        const retryModel = busyModels[0];
        try {
          const aiResp = await callGemini(retryModel, geminiKey, rankPrompt, Math.min(3200, msLeft()));
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const parsed = safeParseJson(extractGeminiText(aiData));
            if (parsed && Array.isArray(parsed.candidates)) {
              cachedWorkingModel = retryModel;
              aiApplied = true;
              rankingMode = 'gemini';
              activeModel = `${retryModel} (${activeProvider})`;
              rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
            }
          }
        } catch {
          // Proceed to Groq or local fallback
        }
      }
    }

    // --- 2. OPTIONAL GROQ FREE LLM BACKUP (Triggers only if all Gemini models are 503/down) ---
    if (!aiApplied && groqKey && msLeft() > 1400) {
      try {
        const gResp = await callGroq(groqKey, rankPrompt, Math.min(3200, msLeft()));
        if (gResp.ok) {
          const gData = await gResp.json();
          const rawText = gData?.choices?.[0]?.message?.content || '';
          const parsed = safeParseJson(rawText);
          if (parsed && Array.isArray(parsed.candidates)) {
            aiApplied = true;
            rankingMode = 'gemini';
            activeModel = `Groq Llama-3.3 (${activeProvider})`;
            rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
          }
        } else {
          aiErrors.push(`Groq:${await readShortError(gResp)}`);
        }
      } catch (err) {
        aiErrors.push(`Groq:${err.name === 'AbortError' ? 'timeout' : 'parse'}`);
      }
    }

    // --- 3. SAFE LOCAL FALLBACK ---
    if (!aiApplied) {
      const diag = aiErrors.length ? ` [${aiErrors.slice(0, 2).join(' | ')}]` : '';
      activeModel = `Local Geo-Rank (${activeProvider})${diag}`;
      rankedCandidates = batch.slice(0, 10).map((item, idx) =>
        parseSnippetLocally(item, idx, roleTitle, location, recruiterName, activeProvider)
      );
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      searchProvider: activeProvider,
      fallbackLog: [...providerErrors, ...aiErrors],
      queriesUsed: usedQueries,
      totalScanned: batch.length,
      candidates: rankedCandidates || [],
      ...(rankedCandidates && !rankedCandidates.length ? {
        message: `Scanned ${batch.length} profiles via ${activeProvider}, but none matched the exact ${location || geo.marketLabel} location gate. Try widening to the nearest major metro/state.`
      } : {})
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: 'SERVER_ERROR',
      message: err.name === 'AbortError'
        ? 'Search API took too long. Please click Auto-Source again.'
        : (err.message || 'Auto-sourcing request failed.')
    });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
