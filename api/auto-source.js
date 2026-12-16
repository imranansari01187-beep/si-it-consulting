// Vercel Serverless Function: Fast 1-Click AI Auto-Sourcing Engine (<5s, Timeout-Safe)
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

function buildSmartQueries(roleTitle, location, jdText, extraKeywords) {
  const cleanTitle = String(roleTitle || 'Specialist').replace(/\(.*?\)/g, '').trim();
  const titleLower = cleanTitle.toLowerCase();

  // Clean location like "Findlay, PA (On-site)" -> ["Findlay", "PA"]
  const locClean = String(location || '').replace(/\(.*?\)/g, '').replace(/\b(on-?site|remote|hybrid|contract|full-?time)\b/gi, '').trim();
  const locParts = locClean.split(/[,/|-]+/).map(s => s.trim()).filter(s => s.length >= 2).slice(0, 2);
  const locExpr = locParts.length > 1
    ? `(${locParts.map(p => `"${p}"`).join(' OR ')})`
    : (locParts.length === 1 ? `"${locParts[0]}"` : '');

  // Gather keywords from extraKeywords or JD skills line
  let terms = String(extraKeywords || '').split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
  if (!terms.length) {
    const m = String(jdText || '').match(/(?:core skills|must-have skills|skills)\s*:\s*([^\n]+)/i);
    if (m && m[1]) {
      terms = m[1].split(/[,;|]+/).map(s => s.trim()).filter(Boolean);
    }
  }

  // Deduplicate terms already inside role title
  const uniqueSkills = terms
    .filter(t => t.length >= 2 && t.length <= 30 && !titleLower.includes(t.toLowerCase()))
    .slice(0, 3);

  const skillExpr = uniqueSkills.length ? `(${uniqueSkills.map(s => `"${s}"`).join(' OR ')})` : '';

  const q1 = `site:linkedin.com/in/ "${cleanTitle}" ${skillExpr} ${locExpr} -recruiter -jobs`.replace(/\s+/g, ' ').trim();
  const shortTitle = cleanTitle.split(/\s+/).slice(0, 2).join(' ');
  const q2 = `site:linkedin.com/in/ "${shortTitle}" ${locExpr} -recruiter -jobs`.replace(/\s+/g, ' ').trim();

  return q1 === q2 ? [q1] : [q1, q2];
}

async function searchSerper(query, serperKey, market, num = 20) {
  const glMap = { USA: 'us', Dubai: 'ae', UAE: 'ae', India: 'in' };
  const gl = glMap[market] || 'us';

  const resp = await fetchWithTimeout(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: {
        'X-API-KEY': serperKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ q: query, gl, hl: 'en', num })
    },
    3500
  );

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Serper API returned ${resp.status}: ${txt.slice(0, 160)}`);
  }

  const data = await resp.json();
  return Array.isArray(data.organic) ? data.organic : [];
}

function parseLinkedinSnippetLocally(item, idx, roleTitle, location, recruiterName) {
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
    matchScore: Math.max(64, 88 - idx * 2),
    skillsMatched: [],
    matchReasons: [
      snippet ? snippet.slice(0, 160) : 'Matched live LinkedIn X-Ray search for this mandate.'
    ],
    personalizedOutreach: `Hi ${name.split(' ')[0]},\n\nI saw your background as ${currentTitle}${currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}. We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that fits your experience well.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const serperKey = process.env.SERPER_API_KEY;
  if (!serperKey) {
    return res.status(200).json({
      ok: false,
      reason: 'NO_SERPER_KEY',
      message: 'SERPER_API_KEY is not configured in Vercel Environment Variables. Add your free Serper.dev key and redeploy.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, extraKeywords, recruiterName } = body;

    if (!roleTitle && !jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required.' });
    }

    // STEP 1: Build sharp X-Ray queries instantly (0ms)
    const queries = buildSmartQueries(roleTitle, location, jdText, extraKeywords);
    const usedQueries = [];
    const rawProfiles = [];
    const seenUrls = new Set();

    // STEP 2: Fetch live LinkedIn profiles via Serper (run 2nd broader query only if < 6 results)
    for (let i = 0; i < queries.length; i++) {
      usedQueries.push(queries[i]);
      const results = await searchSerper(queries[i], serperKey, market, 20);
      for (const item of results) {
        const url = String(item.link || '').split('?')[0].replace(/\/+$/, '');
        if (!/linkedin\.com\/in\/[^/]+$/i.test(url)) continue;
        const norm = url.toLowerCase();
        if (seenUrls.has(norm)) continue;
        seenUrls.add(norm);
        rawProfiles.push({
          title: String(item.title || '').slice(0, 140),
          link: url,
          snippet: String(item.snippet || '').slice(0, 260)
        });
      }
      if (rawProfiles.length >= 6) break;
    }

    if (!rawProfiles.length) {
      return res.status(200).json({
        ok: true,
        mode: 'empty',
        model: 'Serper X-Ray',
        queriesUsed: usedQueries,
        totalScanned: 0,
        candidates: [],
        message: 'No live LinkedIn profiles matched this exact city/keyword combination. Try changing the location to a larger nearby city or state (e.g., Pittsburgh, PA).'
      });
    }

    // STEP 3: Single fast Gemini AI ranking pass (capped at 5.5s so Vercel never times out)
    const batch = rawProfiles.slice(0, 14);
    const geminiKey = process.env.GEMINI_API_KEY;
    let rankedCandidates = null;
    let rankingMode = 'local';
    let activeModel = 'Serper Local Rank';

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
          const aiResp = await callGemini(model, geminiKey, rankPrompt, 5200);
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
          // Timeout or transient error -> smoothly fall through to local live shortlist
          break;
        }
      }
    }

    if (!rankedCandidates || !rankedCandidates.length) {
      rankedCandidates = batch.slice(0, 10).map((item, idx) =>
        parseLinkedinSnippetLocally(item, idx, roleTitle, location, recruiterName)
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
