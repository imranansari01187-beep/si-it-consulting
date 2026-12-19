// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine
// 4-API Waterfall (Serper -> Tavily -> Exa.ai -> Firecrawl) + Strict Geo-Gate + Gemini Ranker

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
  const expandedStates = [];
  const cityTokens = [];

  for (const part of rawParts) {
    const up = part.toUpperCase();
    if (US_STATES[up]) {
      expandedStates.push(US_STATES[up]);
    } else {
      const fullMatch = Object.values(US_STATES).find(s => s.toLowerCase() === part.toLowerCase());
      if (fullMatch) expandedStates.push(fullMatch);
      else cityTokens.push(part);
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
      stateTokens: expandedStates,
      xraySitePrimary: 'site:in.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in "India" -site:ae.linkedin.com -site:uk.linkedin.com -site:ca.linkedin.com',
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
      stateTokens: expandedStates,
      xraySitePrimary: 'site:ae.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in ("Dubai" OR "United Arab Emirates" OR "UAE") -site:in.linkedin.com -site:uk.linkedin.com',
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
    stateTokens: expandedStates,
    xraySitePrimary: 'site:linkedin.com/in -site:in.linkedin.com -site:ae.linkedin.com -site:uk.linkedin.com -site:ca.linkedin.com -site:au.linkedin.com -site:de.linkedin.com -site:fr.linkedin.com -site:pk.linkedin.com -site:ph.linkedin.com -site:sg.linkedin.com',
    xraySiteFallback: 'site:linkedin.com/in "United States" -site:in.linkedin.com -site:ae.linkedin.com -site:uk.linkedin.com -site:ca.linkedin.com',
    domains: ['www.linkedin.com', 'linkedin.com'],
    countryQueryHint: expandedStates[0] || 'United States'
  };
}

function passesHardGeoFilter(url, title, snippet, geo) {
  if (!/linkedin\.com\/in\/[^/?#]+/i.test(url)) return false;

  // 1. Subdomain Country Lock
  const sub = url.match(/^https?:\/\/([a-z]{2})\.linkedin\.com\//i);
  const subCode = sub ? sub[1].toLowerCase() : '';

  if (geo.marketKey === 'USA' && subCode && subCode !== 'us') return false;
  if (geo.marketKey === 'India' && subCode && subCode !== 'in') return false;
  if (geo.marketKey === 'Dubai' && subCode && subCode !== 'ae') return false;

  // 2. Hard Foreign-Location Rejection from Title/Snippet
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
  const cleanTitle = String(roleTitle || 'Specialist').replace(/["'()]/g, ' ').replace(/\s+/g, ' ').trim();
  const titleLower = cleanTitle.toLowerCase();

  let terms = String(extraKeywords || '').split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  if (!terms.length) {
    const m = String(jdText || '').match(/(?:core skills|must-have skills|skills)\s*:\s*([^\n]+)/i);
    if (m && m[1]) terms = m[1].split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  }

  const uniqueSkills = terms
    .map(t => t.replace(/["'()]/g, '').trim())
    .filter(t => t.length >= 2 && t.length <= 24 && !titleLower.includes(t.toLowerCase()))
    .slice(0, 2);

  const skillStr = uniqueSkills.join(' ');
  const primaryLoc = [geo.cityTokens[0], geo.stateTokens[0] || geo.cityTokens[1]].filter(Boolean).join(' ') || geo.countryQueryHint;
  const broadLoc = geo.stateTokens[0] || geo.cityTokens[0] || geo.countryQueryHint;
  const shortTitle = cleanTitle.split(/\s+/).slice(0, 2).join(' ');

  const sem1 = `${cleanTitle} ${skillStr} ${primaryLoc} ${geo.marketKey === 'USA' && !primaryLoc.toLowerCase().includes('united states') ? 'USA' : ''}`.replace(/\s+/g, ' ').trim();
  const sem2 = `${shortTitle} ${broadLoc} ${geo.countryQueryHint}`.replace(/\s+/g, ' ').trim();

  const xray1 = `${geo.xraySitePrimary} "${cleanTitle}" ${skillStr ? `(${uniqueSkills.map(s => `"${s}"`).join(' OR ')})` : ''} "${primaryLoc}"`.replace(/\s+/g, ' ').trim();
  const xray2 = `${geo.xraySiteFallback} "${shortTitle}" "${broadLoc}"`.replace(/\s+/g, ' ').trim();

  return {
    semantic: sem1 === sem2 ? [sem1] : [sem1, sem2],
    xray: xray1 === xray2 ? [xray1] : [xray1, xray2]
  };
}

// --- 4 SEARCH API ADAPTERS ---

async function searchSerper(query, key, geo) {
  const resp = await fetchWithTimeout(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, num: 20, gl: geo.gl })
    },
    3800
  );
  if (!resp.ok) throw new Error(`Serper ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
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
        max_results: 20,
        include_domains: geo.domains
      })
    },
    4000
  );
  if (!resp.ok) throw new Error(`Tavily ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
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
        numResults: 20,
        includeDomains: geo.domains,
        contents: { text: { maxCharacters: 300 } }
      })
    },
    4000
  );
  if (!resp.ok) throw new Error(`Exa ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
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
    4500
  );
  if (!resp.ok) throw new Error(`Firecrawl ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
  const data = await resp.json();
  return (data.data || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.description || x.markdown || ''
  }));
}

// --- GEMINI RANKER + LOCAL FALLBACK ---

async function callGemini(model, apiKey, prompt, timeoutMs = 5500) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 3200,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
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
    personalizedOutreach: `Hi ${name.split(' ')[0]},\n\nI saw your background as ${currentTitle}${currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}. We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that aligns closely with your experience.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`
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
            const snippet = String(item.snippet || '').slice(0, 260);

            if (!passesHardGeoFilter(url, title, snippet, geo)) continue;

            const slugMatch = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
            const slugKey = slugMatch ? slugMatch[1].toLowerCase() : url.toLowerCase();
            if (seenSlugs.has(slugKey)) continue;
            seenSlugs.add(slugKey);

            rawProfiles.push({ title, link: url, snippet });
          }

          if (rawProfiles.length >= 6) break;
        }

        if (rawProfiles.length > 0) {
          activeProvider = provider.label;
          break;
        }
        if (providerWorked) {
          providerErrors.push(`${provider.label}: 0 geo-matched profiles`);
        }
      } catch (err) {
        providerErrors.push(`${provider.label}: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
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
        message: `No live LinkedIn profiles passed the strict ${geo.marketLabel} location filter (${location || geo.marketLabel}). Try a nearby metro city or state.`
      });
    }

    const batch = rawProfiles.slice(0, 14);
    const geminiKey = cleanEnv(process.env.GEMINI_API_KEY);
    let rankedCandidates = null;
    let geminiApplied = false;
    let rankingMode = 'local';
    let activeModel = `${activeProvider} + Local Geo-Rank`;

    if (geminiKey) {
      const rankPrompt = `You are a Principal Technical Recruiter at SI IT Consulting & Staffing.
Evaluate these ${batch.length} live LinkedIn profiles for the mandate below.

STRICT FILTERING RULES (MANDATORY):
1. HARD GEO-GATE: Target Market is "${geo.marketLabel}" and Location is "${location || geo.marketLabel}".
   - DISCARD any candidate whose current location in the snippet/URL is in a DIFFERENT country than ${geo.marketLabel}.
   - ${geo.isRemote ? `Remote role within ${geo.marketLabel}: accept candidates located anywhere inside${geo.marketLabel}, drop foreign countries.` : `Onsite/Hybrid role: DISCARD candidates clearly based in a completely different state/region far from "${location || geo.marketLabel}". Only keep local, same-state, or nearby metro candidates.`}
2. ROLE RELEVANCE: Discard agency recruiters/staffing staff (unless the mandate itself is recruiting).
3. HONEST LOCATION: In the "location" field, write the candidate's ACTUAL detected city/state/country from the snippet (or "Verify Location" if unclear).

MANDATE: ${roleTitle || 'Not specified'} | LOCATION: ${location || 'Not specified'} | MARKET: ${geo.marketLabel}
REQUIREMENTS: ${String(jdText || extraKeywords || '').slice(0, 1200)}

PROFILES:
${batch.map((p, i) => `[${i + 1}]${p.link} | ${p.title} \vert{}${p.snippet}`).join('\n')}

Return STRICT JSON only (up to ${Math.min(10, batch.length)} geo-eligible candidates sorted by matchScore descending; return empty array if none pass geo-gate):
{
  "candidates": [
    {
      "rank": 1,
      "name": "Full Name",
      "currentTitle": "Role",
      "currentCompany": "Company",
      "location": "Detected City, State/Country",
      "linkedinUrl": "exact URL from input",
      "matchScore": 88,
      "skillsMatched": ["Skill1", "Skill2"],
      "matchReasons": ["1 crisp role/skill match reason", "1 location/verification note"],
      "personalizedOutreach": "Short 3-line outreach signed by ${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing"
    }
  ]
}`;

      const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
      const models = [envModel, 'gemini-3.8-flash', 'gemini-3.8-flash-lite']
        .filter((m, i, a) => m && a.indexOf(m) === i)
        .slice(0, 2);

      for (const model of models) {
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, 5500);
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed && Array.isArray(parsed.candidates)) {
              geminiApplied = true;
              activeModel = `${activeProvider} + ${model}`;
              rankingMode = 'gemini';
              rankedCandidates = parsed.candidates
                .filter(c => c && c.linkedinUrl)
                .sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0))
                .slice(0, 10)
                .map((c, idx) => ({ ...c, rank: idx + 1 }));
              break;
            }
          }
        } catch {
          // Try next Gemini model or fall back to local ranker
        }
      }
    }

    if (!geminiApplied) {
      rankedCandidates = batch.slice(0, 10).map((item, idx) =>
        parseSnippetLocally(item, idx, roleTitle, location, recruiterName, activeProvider)
      );
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      searchProvider: activeProvider,
      fallbackLog: providerErrors,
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
