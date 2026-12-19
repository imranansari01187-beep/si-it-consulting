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

const STATE_NAME_TO_CODE = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code])
);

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
  // Split on spaced hyphen ("Engineer- Machining" / "Engineer - Machining"), en/em dash, pipe, colon, or parenthesis
  // Preserves compound words like "Full-Stack" or "Front-End"
  const parts = raw.split(/(?:\s+-\s*|\s*-\s+|\s*[–—|:]\s*|\s*\()/);
  const coreTitle = (parts[0] || raw).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  const specialty = parts.slice(1).join(' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  return { coreTitle: coreTitle || raw, specialty };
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
      stateTokens: stateNames,
      stateCodes,
      xraySitePrimary: 'site:ae.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in ("Dubai" OR "UAE") -site:in.linkedin.com -site:uk.linkedin.com',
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
    // Keep exclusion list compact so Google never truncates the 32-word limit; JS hard geo-gate blocks all other country subdomains
    xraySitePrimary: 'site:linkedin.com/in -site:in.linkedin.com -site:ae.linkedin.com -site:uk.linkedin.com -site:ca.linkedin.com -site:au.linkedin.com',
    xraySiteFallback: 'site:linkedin.com/in "United States" -site:in.linkedin.com -site:ae.linkedin.com -site:uk.linkedin.com',
    domains: ['www.linkedin.com', 'linkedin.com'],
    countryQueryHint: stateNames[0] || 'United States'
  };
}

function passesHardGeoFilter(url, title, snippet, geo) {
  if (!/linkedin\.com\/in\/[^/?#]+/i.test(url)) return false;

  // 1. Subdomain Country Lock (blocks de, fr, pk, ph, sg, br, uk, in, ae, etc. cleanly)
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
    const cleaned = t.replace(/["'()]/g, '').trim();
    const low = cleaned.toLowerCase();
    if (cleaned.length >= 2 && cleaned.length <= 26 && !coreLower.includes(low) && !uniqueSkills.some(u => u.toLowerCase() === low)) {
      uniqueSkills.push(cleaned);
    }
    if (uniqueSkills.length >= 2) break;
  }

  const city = geo.cityTokens[0] || '';
  const stateName = geo.stateTokens[0] || '';
  const stateCode = geo.stateCodes[0] || '';
  const shortTitle = coreTitle.split(/\s+/).slice(0, 3).join(' ');

  // Flexible X-Ray location clause: separates city & state so LinkedIn commas/abbreviations still match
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

  // Semantic queries for Tavily & Exa.ai
  const skillStr = uniqueSkills.join(' ');
  const primaryLoc = [city, stateName || geo.cityTokens[1]].filter(Boolean).join(' ') || geo.countryQueryHint;
  const broadLoc = stateName || city || geo.countryQueryHint;

  const sem1 = `${coreTitle} ${skillStr} ${primaryLoc} ${geo.marketKey === 'USA' && !primaryLoc.toLowerCase().includes('united states') ? 'USA' : ''}`.replace(/\s+/g, ' ').trim();
  const sem2 = `${shortTitle} ${broadLoc} ${geo.countryQueryHint}`.replace(/\s+/g, ' ').trim();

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
    3400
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
    3600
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
    3800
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
    4200
  );
  if (!resp.ok) throw new Error(`Firecrawl ${resp.status}: ${(await resp.text()).slice(0, 120)}`);
  const data = await resp.json();
  return (data.data || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.description || x.markdown || ''
  }));
}

// --- GEMINI RANKER + SAFE JSON PARSER ---

async function callGemini(model, apiKey, prompt, timeoutMs = 7500) {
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
          maxOutputTokens: 2800,
          responseMimeType: 'application/json'
        }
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
    throw new Error('Malformed JSON from Gemini');
  }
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

          if (rawProfiles.length >= 8) break;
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
        message: `No live LinkedIn profiles passed the strict ${geo.marketLabel} location filter (${location || geo.marketLabel}). Check spelling or try a nearby metro city/state.`
      });
    }

    const batch = rawProfiles.slice(0, 15);
    const geminiKey = cleanEnv(process.env.GEMINI_API_KEY);
    let rankedCandidates = null;
    let geminiApplied = false;
    let rankingMode = 'local';
    let activeModel = `${activeProvider} + Local Geo-Rank`;

    if (geminiKey) {
      const rankPrompt = `You are a Principal Technical Recruiter at SI IT Consulting & Staffing.
Evaluate these ${batch.length} live LinkedIn profiles for the mandate below.

STRICT RULES:
1. HARD GEO-GATE: Target Market is "${geo.marketLabel}", Location is "${location || geo.marketLabel}".
   - DISCARD any candidate whose current location is in a DIFFERENT country than ${geo.marketLabel}.
   - ${geo.isRemote ? `Remote role inside ${geo.marketLabel}: keep candidates anywhere inside ${geo.marketLabel}, drop foreign countries.` : `Onsite/Hybrid role: DISCARD candidates clearly based in a faraway state/region from "${location || geo.marketLabel}". Keep local, same-state, or nearby metro profiles.`}
2. DISCARD staffing agency recruiters (unless the mandate is recruiting).
3. Put the candidate's ACTUAL detected city/state/country in "location" (or "Verify Location" if unclear).

MANDATE: ${roleTitle || 'Not specified'} | LOCATION: ${location || 'Not specified'} | MARKET: ${geo.marketLabel}
REQUIREMENTS: ${String(jdText || extraKeywords || '').slice(0, 1000)}

PROFILES:
${batch.map((p, i) => `[${i + 1}] ${p.link} | ${p.title} | ${p.snippet}`).join('\n')}

Return STRICT JSON only (up to ${Math.min(10, batch.length)} eligible candidates sorted by matchScore descending):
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
      "matchReasons": ["1 crisp skill/role match reason", "1 location/verification note"],
      "personalizedOutreach": "Short 3-line outreach signed by ${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing"
    }
  ]
}`;

      const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
      const models = [envModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']
        .filter((m, i, a) => m && a.indexOf(m) === i)
        .slice(0, 3);

      for (let i = 0; i < models.length; i++) {
        const model = models[i];
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, i === 0 ? 7500 : 5500);
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const parsed = safeParseJson(rawText);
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
          } else {
            providerErrors.push(`Gemini(${model}): HTTP ${aiResp.status}`);
          }
        } catch (err) {
          providerErrors.push(`Gemini(${model}): ${err.name === 'AbortError' ? 'timeout' : err.message}`);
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
