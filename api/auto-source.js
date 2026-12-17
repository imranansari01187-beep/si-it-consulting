// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine (Tavily Bearer Auth + Gemini 3.8 Flash)
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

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
          temperature: 0.2,
          maxOutputTokens: 3200,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
}

function buildTavilyQueries(roleTitle, location, jdText, extraKeywords) {
  const cleanTitle = String(roleTitle || 'Specialist').replace(/["'()]/g, ' ').replace(/\s+/g, ' ').trim();
  const titleLower = cleanTitle.toLowerCase();

  const locClean = String(location || '')
    .replace(/["'()]/g, ' ')
    .replace(/\b(on-?site|remote|hybrid|contract|full-?time)\b/gi, '')
    .trim();
  const locParts = locClean.split(/[,/|-]+/).map(s => s.trim()).filter(s => s.length >= 2).slice(0, 2);
  const locStr = locParts.join(' ');

  let terms = String(extraKeywords || '').split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  if (!terms.length) {
    const m = String(jdText || '').match(/(?:core skills|must-have skills|skills)\s*:\s*([^\n]+)/i);
    if (m && m[1]) {
      terms = m[1].split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
    }
  }

  const uniqueSkills = terms
    .map(t => t.replace(/["'()]/g, '').trim())
    .filter(t => t.length >= 2 && t.length <= 24 && !titleLower.includes(t.toLowerCase()))
    .slice(0, 2);
  const skillStr = uniqueSkills.join(' ');

  const q1 = `${cleanTitle} ${skillStr} ${locStr}`.replace(/\s+/g, ' ').trim();
  const shortTitle = cleanTitle.split(/\s+/).slice(0, 2).join(' ');
  const q2 = `${shortTitle} ${locStr}`.replace(/\s+/g, ' ').trim();

  return q1 === q2 ? [q1] : [q1, q2];
}

async function searchTavilyLinkedIn(query, tavilyKey, maxResults = 20) {
  const cleanKey = String(tavilyKey || '').trim().replace(/^["']|["']$/g, '');
  const resp = await fetchWithTimeout(
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cleanKey}`
      },
      body: JSON.stringify({
        api_key: cleanKey,
        query,
        topic: 'general',
        search_depth: 'basic',
        max_results: maxResults,
        include_domains: ['linkedin.com']
      })
    },
    4500
  );

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Tavily API returned ${resp.status}: ${txt.slice(0, 160)}`);
  }

  const data = await resp.json();
  return Array.isArray(data.results) ? data.results : [];
}

function parseSnippetLocally(item, idx, roleTitle, location, recruiterName) {
  const rawTitle = String(item.title || '').replace(/\s*\|\s*LinkedIn.*$/i, '').trim();
  const parts = rawTitle.split(/\s+[-–—|]\s+/);
  const name = (parts[0] || `Candidate ${idx + 1}`).trim();
  const currentTitle = (parts[1] || roleTitle || 'Relevant Professional').trim();
  const currentCompany = (parts[2] || 'See LinkedIn Profile').trim();
  const snippet = String(item.snippet || item.content || '').trim();

  return {
    rank: idx + 1,
    name,
    currentTitle,
    currentCompany,
    location: location || 'Verify on LinkedIn',
    linkedinUrl: item.link || item.url,
    matchScore: Math.max(66, 90 - idx * 2),
    skillsMatched: [],
    matchReasons: [
      snippet ? snippet.slice(0, 165) : 'Matched live LinkedIn profile via Tavily search.'
    ],
    personalizedOutreach: `Hi ${name.split(' ')[0]},\n\nI saw your background as ${currentTitle}${currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}. We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that aligns closely with your experience.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const tavilyKey = String(process.env.TAVILY_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!tavilyKey) {
    return res.status(200).json({
      ok: false,
      reason: 'NO_TAVILY_KEY',
      message: 'TAVILY_API_KEY is not configured in Vercel Environment Variables. Add your free Tavily.com key (starts with tvly-).'
    });
  }

  if (!tavilyKey.startsWith('tvly-')) {
    return res.status(200).json({
      ok: false,
      reason: 'INVALID_TAVILY_KEY',
      message: 'TAVILY_API_KEY in Vercel does not start with "tvly-". Please copy the full API key from app.tavily.com and redeploy.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, extraKeywords, recruiterName } = body;

    if (!roleTitle && !jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required.' });
    }

    const queries = buildTavilyQueries(roleTitle, location, jdText, extraKeywords);
    const usedQueries = [];
    const rawProfiles = [];
    const seenUrls = new Set();

    for (let i = 0; i < queries.length; i++) {
      usedQueries.push(queries[i]);
      const results = await searchTavilyLinkedIn(queries[i], tavilyKey, 20);
      for (const item of results) {
        const url = String(item.url || '').split('?')[0].replace(/\/+$/, '');
        if (!/linkedin\.com\/in\/[^/?#]+/i.test(url)) continue;
        const norm = url.toLowerCase();
        if (seenUrls.has(norm)) continue;
        seenUrls.add(norm);
        rawProfiles.push({
          title: String(item.title || '').slice(0, 140),
          link: url,
          snippet: String(item.content || '').slice(0, 260)
        });
      }
      if (rawProfiles.length >= 6) break;
    }

    if (!rawProfiles.length) {
      return res.status(200).json({
        ok: true,
        mode: 'empty',
        model: 'Tavily LinkedIn Search',
        queriesUsed: usedQueries,
        totalScanned: 0,
        candidates: [],
        message: 'No live LinkedIn profiles matched this exact city/keyword combination. Try a nearby major city or state (e.g., Pittsburgh PA or Ohio).'
      });
    }

    const batch = rawProfiles.slice(0, 14);
    const geminiKey = process.env.GEMINI_API_KEY;
    let rankedCandidates = null;
    let rankingMode = 'local';
    let activeModel = 'Tavily Local Rank';

    if (geminiKey) {
      const rankPrompt = `You are a Principal Recruiter at SI IT Consulting & Staffing.
Evaluate these ${batch.length} live LinkedIn profiles for the role below. Filter out recruiters/agency staff (unless the role IS recruiting).
Return the TOP ${Math.min(10, batch.length)} MOST ELIGIBLE candidates sorted by matchScore (highest first).

ROLE: ${roleTitle || 'Not specified'} | LOCATION: ${location || 'Not specified'} | MARKET: ${market || 'USA'}
REQUIREMENTS: ${String(jdText || extraKeywords || '').slice(0, 1200)}

PROFILES:
${batch.map((p, i) => `[${i + 1}]${p.link} | ${p.title} \vert{}${p.snippet}`).join('\n')}

Return STRICT JSON only:
{
  "candidates": [
    {
      "rank": 1,
      "name": "Full Name",
      "currentTitle": "Role",
      "currentCompany": "Company",
      "location": "City, State/Country",
      "linkedinUrl": "exact URL from input",
      "matchScore": 88,
      "skillsMatched": ["Skill1", "Skill2"],
      "matchReasons": ["1 crisp reason", "1 verification note"],
      "personalizedOutreach": "Short 3-line outreach signed by ${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing"
    }
  ]
}`;

      const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
      const models = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', envModel]
        .filter((m, i, a) => m && a.indexOf(m) === i)
        .slice(0, 2);

      for (const model of models) {
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, 5000);
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed && Array.isArray(parsed.candidates) && parsed.candidates.length) {
              activeModel = model;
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
          break;
        }
      }
    }

    if (!rankedCandidates || !rankedCandidates.length) {
      rankedCandidates = batch.slice(0, 10).map((item, idx) =>
        parseSnippetLocally(item, idx, roleTitle, location, recruiterName)
      );
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      queriesUsed: usedQueries,
      totalScanned: batch.length,
      candidates: rankedCandidates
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
