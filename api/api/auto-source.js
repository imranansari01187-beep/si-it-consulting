// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine (Serper Google X-Ray + Gemini 3.8 Flash)
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(model, apiKey, prompt, maxTokens = 4096) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json'
      }
    })
  });
}

async function discoverStandardFlashModels(apiKey, triedModels) {
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!resp.ok) return [];
    const data = await resp.json();
    const stdRegex = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/i;
    const list = (data.models || [])
      .filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
      )
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(name => stdRegex.test(name) && !triedModels.includes(name));

    list.sort((a, b) => {
      const ma = a.match(stdRegex);
      const mb = b.match(stdRegex);
      const verA = parseFloat(ma[1]) || 0;
      const verB = parseFloat(mb[1]) || 0;
      if (verB !== verA) return verB - verA;
      return (ma[2] ? 1 : 0) - (mb[2] ? 1 : 0);
    });
    return list.slice(0, 2);
  } catch {
    return [];
  }
}

async function runGeminiJson(apiKey, prompt, maxTokens = 4096) {
  if (!apiKey) return { ok: false, error: 'NO_GEMINI_KEY' };
  const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
  const models = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', envModel]
    .filter((m, i, a) => m && a.indexOf(m) === i);

  let aiData = null;
  let activeModel = models[0];
  let lastError = '';
  let shouldFailover = false;
  const tried = [];

  for (const model of models) {
    activeModel = model;
    tried.push(model);
    let resp = await callGemini(model, apiKey, prompt, maxTokens);
    if (resp.status === 503) {
      await sleep(800);
      resp = await callGemini(model, apiKey, prompt, maxTokens);
    }
    if (resp.ok) {
      aiData = await resp.json();
      break;
    }
    const errTxt = await resp.text();
    lastError = `Gemini (${model}) ${resp.status}: ${errTxt.slice(0, 180)}`;
    if ([400, 404, 429, 503].includes(resp.status)) shouldFailover = true;
    else break;
  }

  if (!aiData && shouldFailover) {
    const backups = await discoverStandardFlashModels(apiKey, tried);
    for (const bModel of backups) {
      activeModel = bModel;
      const r2 = await callGemini(bModel, apiKey, prompt, maxTokens);
      if (r2.ok) {
        aiData = await r2.json();
        break;
      }
    }
  }

  if (!aiData) return { ok: false, error: lastError };

  try {
    const raw = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
    return { ok: true, model: activeModel, data: JSON.parse(cleaned) };
  } catch (e) {
    return { ok: false, error: 'JSON parse failed' };
  }
}

function buildFallbackQuery(roleTitle, location, jdText, extraKeywords) {
  const title = (roleTitle || 'Engineer').trim();
  const city = String(location || '').split(',')[0].replace(/\(.*?\)/g, '').trim();
  const extra = (extraKeywords || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean).slice(0, 3);
  let skillTerms = extra;

  if (!skillTerms.length) {
    const m = String(jdText || '').match(/(?:core skills|must-have skills|skills)\s*:\s*([^\n]+)/i);
    if (m && m[1]) {
      skillTerms = m[1].split(/[,;|]+/).map(x => x.trim()).filter(x => x.length >= 2 && x.length <= 28).slice(0, 3);
    }
  }
  const skillPart = skillTerms.length ? `(${skillTerms.map(s => `"${s}"`).join(' OR ')})` : '';
  const locPart = city ? `("${city}")` : '';
  return `site:[linkedin.com/in/](https://linkedin.com/in/) "${title}" ${skillPart} ${locPart} -recruiter -jobs`.replace(/\s+/g, ' ').trim();
}

async function searchSerper(query, serperKey, market, num = 20) {
  const glMap = { USA: 'us', Dubai: 'ae', UAE: 'ae', India: 'in' };
  const gl = glMap[market] || 'us';

  const resp = await fetch('[https://google.serper.dev/search](https://google.serper.dev/search)', {
    method: 'POST',
    headers: {
      'X-API-KEY': serperKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ q: query, gl, hl: 'en', num })
  });

  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Serper API returned ${resp.status}: ${txt.slice(0, 180)}`);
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
    matchScore: Math.max(62, 88 - idx * 2),
    skillsMatched: [],
    matchReasons: [
      snippet ? snippet.slice(0, 160) : 'Matched live X-Ray sourcing query on LinkedIn.'
    ],
    personalizedOutreach: `Hi ${name.split(' ')[0]},\n\nI saw your profile as ${currentTitle}${currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}. We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that aligns closely with your background.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`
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
      message: 'SERPER_API_KEY is not configured yet in Vercel Environment Variables. Add your free Serper.dev key and redeploy.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, extraKeywords, recruiterName } = body;

    if (!roleTitle && !jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;

    // STEP 1: Ask Gemini to craft 2 sharp Google X-Ray queries (<24 words each)
    let queries = [];
    let activeModel = 'Local Parser';

    if (geminiKey) {
      const qPrompt = `You are an expert global sourcer. Create 2 distinct, high-yield Google X-Ray search queries for LinkedIn profiles (/in/) for the role below.
ROLE: ${roleTitle || 'Not specified'}
LOCATION: ${location || 'Not specified'}
MARKET: ${market || 'USA'}
EXTRA MUST-HAVE KEYWORDS: ${extraKeywords || 'None'}
JD: ${String(jdText || '').slice(0, 2200)}

RULES:
- Both queries MUST start with site:[linkedin.com/in/](https://linkedin.com/in/)
- Keep EACH query strictly under 24 words so Google does not truncate them.
- Query 1: Tight match (exact role synonyms + top 2-3 skills + city/nearby metro or state + -recruiter).
- Query 2: Slightly broader talent pool (adjacent titles + domain keywords + state/region + -recruiter).
- Works for ANY domain (IT, Engineering, Manufacturing, BIM/CAD, HR, Finance, Healthcare).

Return STRICT JSON:
{ "queries": ["query 1", "query 2"] }`;

      const qRes = await runGeminiJson(geminiKey, qPrompt, 600);
      if (qRes.ok && Array.isArray(qRes.data?.queries) && qRes.data.queries.length) {
        queries = qRes.data.queries.filter(q => typeof q === 'string' && q.includes('[linkedin.com/in')).slice(0](https://linkedin.com/in')).slice(0), 2);
        activeModel = qRes.model;
      }
    }

    if (!queries.length) {
      queries = [buildFallbackQuery(roleTitle, location, jdText, extraKeywords)];
    }

    // STEP 2: Fetch live LinkedIn profiles via Serper.dev
    let rawProfiles = [];
    const seenUrls = new Set();

    for (let i = 0; i < queries.length; i++) {
      const results = await searchSerper(queries[i], serperKey, market, i === 0 ? 20 : 10);
      for (const item of results) {
        const url = String(item.link || '').split('?')[0].replace(/\/+$/, '');
        if (!/linkedin\.com\/in\/[^/]+$/i.test(url)) continue;
        const norm = url.toLowerCase();
        if (seenUrls.has(norm)) continue;
        seenUrls.add(norm);
        rawProfiles.push({
          title: item.title || '',
          link: url,
          snippet: item.snippet || ''
        });
      }
      if (rawProfiles.length >= 22) break;
    }

    if (!rawProfiles.length) {
      return res.status(200).json({
        ok: true,
        mode: 'empty',
        model: activeModel,
        queriesUsed: queries,
        totalScanned: 0,
        candidates: [],
        message: 'No live LinkedIn profiles matched this exact location/keyword combination. Try broadening the city to the metro/state name.'
      });
    }

    // STEP 3: Ask Gemini to filter out recruiters/irrelevant profiles, rank Top 12, and write personalized outreach
    const batch = rawProfiles.slice(0, 22);
    let rankedCandidates = null;
    let rankingMode = 'local';

    if (geminiKey) {
      const rankPrompt = `You are a Principal Recruiter at SI IT Consulting & Staffing.
Evaluate these ${batch.length} live LinkedIn profiles fetched from Google against the Job Mandate below.
Filter out recruiters, HR managers (unless the role IS HR), staffing agency owners, or completely irrelevant profiles.
Select and rank the TOP ${Math.min(12, batch.length)} MOST ELIGIBLE candidates (best match first).

MANDATE:
- Role: ${roleTitle || 'Not specified'}
- Location: ${location || 'Not specified'}
- Market: ${market || 'Global'}
- Extra Keywords: ${extraKeywords || 'None'}
- JD / Requirements: ${String(jdText || '').slice(0, 2200)}

LIVE LINKEDIN PROFILES:
${batch.map((p, i) => `[#${i + 1}] URL: ${p.link}\nTITLE: ${p.title}\nSNIPPET: ${p.snippet}`).join('\n\n')}

INSTRUCTIONS:
- Extract real candidate full name, current job title, current company, and location accurately from the title/snippet.
- Score matchScore (0-100) honestly based on role alignment, domain relevance, and location proximity.
- List 2-5 short skillsMatched tags.
- Give 2 crisp matchReasons (mention any location/title verification needed if snippet is short).
- Write a warm, natural 3-line personalizedOutreach referencing their actual role/company, signed by "${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing".

Return STRICT JSON:
{
  "candidates": [
    {
      "rank": 1,
      "name": "Full Name",
      "currentTitle": "Current Role",
      "currentCompany": "Current Company",
      "location": "City, State/Country",
      "linkedinUrl": "exact URL from input",
      "matchScore": 89,
      "skillsMatched": ["Skill 1", "Skill 2", "Skill 3"],
      "matchReasons": ["Reason 1", "Reason 2"],
      "personalizedOutreach": "Short 3-line message"
    }
  ]
}`;

      const rRes = await runGeminiJson(geminiKey, rankPrompt, 5500);
      if (rRes.ok && Array.isArray(rRes.data?.candidates) && rRes.data.candidates.length) {
        activeModel = rRes.model;
        rankingMode = 'gemini';
        rankedCandidates = rRes.data.candidates
          .filter(c => c && c.linkedinUrl)
          .sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0))
          .slice(0, 12)
          .map((c, idx) => ({ ...c, rank: idx + 1 }));
      }
    }

    if (!rankedCandidates || !rankedCandidates.length) {
      rankedCandidates = batch.slice(0, 12).map((item, idx) =>
        parseLinkedinSnippetLocally(item, idx, roleTitle, location, recruiterName)
      );
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      queriesUsed: queries,
      totalScanned: batch.length,
      candidates: rankedCandidates
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: 'SERVER_ERROR',
      message: err.message || 'Auto-sourcing request failed.'
    });
  }
};
