// Vercel Serverless Function: AI Boolean & Sourcing Kit (Gemini 3.8 Flash + Smart Failover)
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(model, apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 2048,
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

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      mode: 'fallback',
      reason: 'NO_API_KEY',
      message: 'GEMINI_API_KEY is not configured in Vercel.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, recruiterName } = body;

    if (!jdText && !roleTitle) {
      return res.status(400).json({ error: 'Role title or Job Description is required.' });
    }

    const prompt = `You are a Principal Global Technical & Non-IT Sourcing Lead at SI IT Consulting & Staffing (hiring across USA, Dubai/UAE, and India for IT, Cloud, BIM/EPC, Engineering, Manufacturing, and Corporate roles).

Analyze the Job Details below and build a precision Boolean Sourcing & Screening Kit.

JOB DETAILS:
- Role Title: ${roleTitle || 'Not specified'}
- Target Location: ${location || 'Not specified'}
- Market: ${market || 'Global'}
- Job Description / Core Skills:
${String(jdText || '').slice(0, 3500)}

STRICT BOOLEAN SYNTAX RULES (CRITICAL):
1. "linkedinNative" (FOR LINKEDIN SEARCH BAR DIRECTLY):
   - NEVER include "site:linkedin.com/in/" and NEVER use minus "-" signs.
   - NEVER include city/state/country location inside this string (LinkedIn's Location filter handles that).
   - Use ONLY uppercase AND, OR, NOT and parentheses.
   - Keep it compact (2 to 3 parenthesized groups max, under 180 characters) so Free LinkedIn accepts it without throwing 0 results.
   - Include smart real-world job title synonyms (e.g., ("Quality Control Technician" OR "QC Technician" OR "Quality Inspector") AND ("QMS" OR "Dimensional Inspection" OR "Manufacturing") NOT Recruiter).
2. "linkedinLocationFilter":
   - Give the exact LinkedIn People -> Locations filter to apply (include the nearest major metro area if it's a small town, e.g., for Findlay, PA suggest "Pittsburgh, Pennsylvania or Pennsylvania, United States").
3. "googleXray" (FOR GOOGLE.COM X-RAY SEARCH):
   - MUST start with site:linkedin.com/in/
   - MUST stay strictly under 28 words total (Google ignores words past 32).
   - Include role title synonyms, core skills/domain terms, location/nearby metro/state, and end with -recruiter
4. "diceNaukriBoolean":
   - Clean Boolean string for Dice / Monster / Naukri / Indeed with core must-have skills AND domain keywords.
5. "screeningQuestions":
   - EXACTLY 5 sharp, practical screening questions tailored strictly to this exact industry/domain (if manufacturing/QC ask about inspection gauges, NCR/CAPA, audits; if BIM ask about LOD/Navisworks; if IT ask about production debugging; always include 1 logistics/rate/auth question).
6. "outreachMessage":
   - Short, natural 4-line candidate outreach message (LinkedIn InMail / WhatsApp / Email ready) signed by "${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing".

Return STRICT JSON matching this exact schema (no markdown, no extra text):
{
  "mustHaveSkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
  "goodToHaveSkills": ["Skill 5", "Skill 6"],
  "linkedinNative": "(\"Title 1\" OR \"Title 2\") AND (\"Skill 1\" OR \"Skill 2\") NOT Recruiter",
  "linkedinLocationFilter": "Exact metro / state filter to pick in LinkedIn People search",
  "googleXray": "site:linkedin.com/in/ (\"Title 1\" OR \"Title 2\") (\"Skill 1\" OR \"Skill 2\") (\"City\" OR \"State\") -recruiter",
  "diceNaukriBoolean": "(\"Skill 1\" AND \"Skill 2\") AND (\"Domain 1\" OR \"Domain 2\")",
  "screeningQuestions": ["Q1", "Q2", "Q3", "Q4", "Q5"],
  "outreachMessage": "Short outreach message"
}`;

    const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
    const candidateModels = [
      'gemini-3.8-flash',
      'gemini-3.8-flash-lite',
      envModel
    ].filter((m, i, a) => m && a.indexOf(m) === i);

    let aiData = null;
    let activeModel = candidateModels[0];
    let lastError = '';
    let shouldFailover = false;
    const tried = [];

    for (const model of candidateModels) {
      activeModel = model;
      tried.push(model);
      let aiResp = await callGemini(model, apiKey, prompt);

      if (aiResp.status === 503) {
        await sleep(800);
        aiResp = await callGemini(model, apiKey, prompt);
      }

      if (aiResp.ok) {
        aiData = await aiResp.json();
        break;
      }

      const errText = await aiResp.text();
      lastError = `Gemini API (${model}) returned ${aiResp.status}: ${errText.slice(0, 200)}`;
      if ([400, 404, 429, 503].includes(aiResp.status)) {
        shouldFailover = true;
      } else {
        break;
      }
    }

    if (!aiData && shouldFailover) {
      const backups = await discoverStandardFlashModels(apiKey, tried);
      for (const backupModel of backups) {
        activeModel = backupModel;
        const retryResp = await callGemini(backupModel, apiKey, prompt);
        if (retryResp.ok) {
          aiData = await retryResp.json();
          break;
        }
      }
    }

    if (!aiData) {
      return res.status(200).json({ mode: 'fallback', reason: 'API_ERROR', message: lastError });
    }

    const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    if (!parsed || !parsed.linkedinNative || !parsed.googleXray) {
      return res.status(200).json({ mode: 'fallback', reason: 'PARSE_ERROR', message: 'Invalid JSON structure.' });
    }

    return res.status(200).json({
      mode: 'gemini',
      model: activeModel,
      kit: parsed
    });
  } catch (err) {
    return res.status(200).json({
      mode: 'fallback',
      reason: 'SERVER_ERROR',
      message: err.message || 'Server error generating Boolean kit.'
    });
  }
};
