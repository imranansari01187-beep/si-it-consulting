// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine
// 4-API Waterfall (Serper -> Tavily -> Exa.ai -> Firecrawl) + Strict Geo-Gate + Auto-Discovered Gemini Ranker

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

let cachedGeminiModel = null;

const cleanEnv = v => String(v || '').trim().replace(/^["']|["']$/g, '');

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
    return msg ? `HTTP ${resp.status}: ${String(msg).slice(0, 60)}` : `HTTP ${resp.status}`;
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
    2800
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
    3200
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
        contents: { text: { maxCharacters: 260 } }
      })
    },
    3400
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
    3800
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.data || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.description || x.markdown || ''
  }));
}

// --- GEMINI AUTO-DISCOVERY + FAST RANKER ---

async function discoverFlashModels(apiKey) {
  try {
    const resp = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      2200
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const list = (data.models || [])
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(name => /^gemini-.*flash/i.test(name) && !/(image|audio|tts|live|vision|embedding|aqa|robotics|computer|learnlm|thinking)/i.test(name));

    const scoreModel = name => {
      const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/i);
      const ver = verMatch ? parseFloat(verMatch[1]) : 1;
      const liteBonus = /flash-lite/i.test(name) ? 0.3 : 0;
      const stableBonus = /(preview|exp)/i.test(name) ? -0.15 : 0.1;
      return ver + liteBonus + stableBonus;
    };

    return list.sort((a, b) => scoreModel(b) - scoreModel(a)).slice(0, 3);
  } catch {
    return [];
  }
}

async function callGemini(model, apiKey, prompt, timeoutMs = 4800) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const generationConfig = {
    temperature: 0.1,
    maxOutputTokens: 1800,
    responseMimeType: 'application/json'
  };
  if (/^gemini-2\.5-flash($|-preview)/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig
      })
    },
    timeoutMs
  );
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

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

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
    let activeProvider = '';

    // 4-API Auto-Fallback Waterfall
    for (const provider of providers) {
      const queries = querySets[provider.type];
      let providerWorked = false;

      try {
        for (const q of queries) {
          usedQueries.push(`[${provider.label}] ${q}`);
          const results = await provider.fn(q, provider.key, geo);
          providerWorked = true;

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
          }

          if (rawProfiles.length >= 8) break;
        }

        if (rawProfiles.length > 0) {
          activeProvider = provider.label;
          break;
        }
        if (providerWorked) {
          providerErrors.push(`${provider.label}: 0 matches`);
        }
      } catch (err) {
        const msg = err.name === 'AbortError' ? 'timeout' : err.message;
        providerErrors.push(`${provider.label}: ${msg}`);
        usedQueries[usedQueries.length - 1] += ` (${msg})`;
      }
    }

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
    let rankedCandidates = null;
    let geminiApplied = false;
    let rankingMode = 'local';
    let activeModel = `${activeProvider} + Local Geo-Rank`;
    const geminiErrors = [];

    if (!geminiKey) {
      geminiErrors.push('No GEMINI_API_KEY');
    } else {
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

      const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
      let modelsToTry = [cachedGeminiModel, envModel, 'gemini-2.5-flash']
        .filter((m, i, a) => m && a.indexOf(m) === i);

      let discovered = false;
      for (let idx = 0; idx < modelsToTry.length && idx < 3; idx++) {
        const model = modelsToTry[idx];
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, 4800);
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const parsed = safeParseJson(rawText);
            if (parsed && Array.isArray(parsed.candidates)) {
              cachedGeminiModel = model;
              geminiApplied = true;
              activeModel = `${activeProvider} + ${model}`;
              rankingMode = 'gemini';
              rankedCandidates = parsed.candidates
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
              break;
            }
          } else {
            geminiErrors.push(`${model}:${await readShortError(aiResp)}`);
            if (aiResp.status === 404 && !discovered) {
              discovered = true;
              const liveModels = await discoverFlashModels(geminiKey);
              for (const lm of liveModels) {
                if (!modelsToTry.includes(lm)) modelsToTry.push(lm);
              }
            }
          }
        } catch (err) {
          geminiErrors.push(`${model}:${err.name === 'AbortError' ? 'timeout' : 'parse'}`);
        }
      }
    }

    if (!geminiApplied) {
      const diag = geminiErrors.length ? ` [${geminiErrors.slice(0, 2).join(' | ')}]` : '';
      activeModel = `${activeProvider} + Local Geo-Rank${diag}`;
      rankedCandidates = batch.slice(0, 10).map((item, idx) =>
        parseSnippetLocally(item, idx, roleTitle, location, recruiterName, activeProvider)
      );
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      searchProvider: activeProvider,
      fallbackLog: [...providerErrors, ...geminiErrors],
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
};
