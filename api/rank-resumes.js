// Vercel Serverless Function: Deep Resume Ranking, AI Forensic Audit & Anti-Proxy Trap Questions
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(model, apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 8192,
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

    // Only allow standard numbered text Flash / Flash-Lite models (excludes omni, image, audio, tts, exp)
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
      // Prefer non-lite first, then lite
      return (ma[2] ? 1 : 0) - (mb[2] ? 1 : 0);
    });

    return list.slice(0, 3);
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
      message: 'GEMINI_API_KEY is not configured in Vercel Environment Variables.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, budget, jdText, resumes, topN } = body;

    if (!jdText || !Array.isArray(resumes) || resumes.length === 0) {
      return res.status(400).json({ error: 'Job description and at least one resume are required.' });
    }

    const candidatesPayload = resumes.slice(0, 15).map((r, idx) => ({
      index: idx + 1,
      fileName: String(r.fileName || `Resume_${idx + 1}`).slice(0, 120),
      text: String(r.text || '').slice(0, 3500)
    }));

    const targetCount = Math.min(Math.max(1, Number(topN) || 10), candidatesPayload.length);
    const currentYear = new Date().getFullYear();

    const prompt = `You are a Principal Technical Recruiter & Anti-Fraud Delivery Lead for SI IT Consulting & Staffing (operating across USA C2C/W2, Dubai/UAE BIM/EPC & IT, and Pan-India Corporate hiring). Today's year is ${currentYear}.

Analyze the provided candidate resumes against the Job Description below, run a strict FORENSIC AUTHENTICITY AUDIT on each resume, and select the TOP ${targetCount} candidates (ordered best to worst overall).

JOB DETAILS:
- Role Title: ${roleTitle || 'Not specified'}
- Target Location / Mode: ${location || 'Not specified'}
- Target Rate / Budget: ${budget || 'Not specified'}
- Job Description & Must-Haves:
${String(jdText).slice(0, 3500)}

CANDIDATE RESUMES (${candidatesPayload.length} pre-filtered):
${candidatesPayload.map(c => `--- RESUME #${c.index} | FILE: ${c.fileName} ---\n${c.text}`).join('\n\n')}

EVALUATION & ANTI-FRAUD RULES:
1. Client Shortlist Probability (0-100): Score real hands-on project depth (heavily penalize empty keyword stuffing), exact core stack/tool match, domain relevance, and tenure stability.
2. Candidate Satisfaction & Joining Probability (0-100): Score whether this role is a genuine career progression (not a downgrade or overqualification risk), location/relocation feasibility, and skill-growth alignment.
3. AI Resume Authenticity Audit (authenticityScore 0-100 & authenticityStatus: "Genuine" | "Suspect" | "High Fraud Risk"):
   Check closely for:
   - Impossible tech timelines (e.g., claiming years of experience in a tool longer than it has existed, like >${currentYear - 2014} yrs Kubernetes, >${currentYear - 2018} yrs AWS EKS/FastAPI, >${currentYear - 2022} yrs GenAI/LangChain).
   - Verbatim JD keyword stuffing or ChatGPT/AI-generated fluff with zero concrete metrics, scale, or architectural details.
   - Overlapping full-time "Present" jobs, unexplained timeline contradictions, or copy-pasted identical bullets across different employers.
   - Location/work-auth vs. phone/history mismatches (e.g., claims US local C2C/W2 while showing conflicting offshore clues).
   Provide 1 to 3 concise entries in "fraudFlags". If clean, include 1 entry with severity "Clean".
4. Risk Level: "Green" (strong, authentic, low-risk), "Amber" (manageable concern OR Suspect authenticity), or "Red" (major gap, job hopping, OR High Fraud Risk).
5. Anti-Proxy Trap Questions (EXACTLY 3 per candidate):
   - Anchor each question to a SPECIFIC project, employer, tool, or claim actually written in that candidate's resume.
   - Design them as live debugging, failure-mode, or architectural trade-off questions that a fake/proxy candidate or AI-teleprompter user will stumble on.
   - Include a crisp 1-line "passSignal" (what a real engineer explains) and "proxyRedFlag" (how a fake/script-reader gets exposed) so even a non-technical recruiter can spot proxies in 2 minutes.
6. Blind Summary: Crisp 4-line client-facing calibration note WITHOUT any phone number, email, LinkedIn URL, or exact street address.

Return STRICT JSON matching this exact schema (no markdown, no extra text):
{
  "results": [
    {
      "rank": 1,
      "fileName": "exact fileName from input",
      "candidateName": "Full Name extracted from resume",
      "extractedEmail": "email if present else empty string",
      "extractedPhone": "phone if present else empty string",
      "extractedLocation": "City, Country if present else Not listed",
      "extractedSkills": "comma-separated top 6 verified skills",
      "overallScore": 88,
      "clientFitProb": 90,
      "clientFitReasons": ["reason 1", "reason 2", "reason 3"],
      "candidateSatProb": 84,
      "candidateSatReasons": ["reason 1", "reason 2"],
      "riskLevel": "Green",
      "riskNotes": "concise 1-line risk or stability summary",
      "authenticityScore": 91,
      "authenticityStatus": "Genuine",
      "fraudFlags": [
        {
          "severity": "Clean",
          "title": "Consistent Project & Timeline Proof",
          "detail": "Project dates, stack versions, and measurable outcomes align naturally."
        }
      ],
      "trapQuestions": [
        {
          "question": "Specific debugging/trade-off question referencing their actual resume project/company",
          "passSignal": "What a genuine hands-on engineer will mention",
          "proxyRedFlag": "How a fake or AI-prompted candidate typically fails this question"
        }
      ],
      "blindSummary": "4-line client-ready blind assessment note"
    }
  ]
}`;

    const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
    const candidateModels = [
      'gemini-3.8-flash',
      'gemini-3.8-flash-lite',
      envModel
    ].filter((m, i, arr) => m && arr.indexOf(m) === i);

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
      lastError = `Gemini API (${model}) returned ${aiResp.status}: ${errText.slice(0, 220)}`;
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
        const errText = await retryResp.text();
        lastError = `Gemini API (${backupModel}) returned ${retryResp.status}: ${errText.slice(0, 220)}`;
      }
    }

    if (!aiData) {
      return res.status(200).json({
        mode: 'fallback',
        reason: 'API_ERROR',
        message: lastError || 'Gemini API request failed.'
      });
    }

    const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();

    const parsed = JSON.parse(cleanedJson);

    if (!parsed || !Array.isArray(parsed.results)) {
      return res.status(200).json({
        mode: 'fallback',
        reason: 'PARSE_ERROR',
        message: 'Unexpected response format from Gemini API.'
      });
    }

    const sorted = parsed.results
      .sort((a, b) => (Number(b.overallScore) || 0) - (Number(a.overallScore) || 0))
      .slice(0, 10)
      .map((item, idx) => {
        const authScore = typeof item.authenticityScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(item.authenticityScore)))
          : 85;
        const authStatus = ['Genuine', 'Suspect', 'High Fraud Risk'].includes(item.authenticityStatus)
          ? item.authenticityStatus
          : (authScore >= 75 ? 'Genuine' : (authScore >= 50 ? 'Suspect' : 'High Fraud Risk'));

        return {
          ...item,
          rank: idx + 1,
          authenticityScore: authScore,
          authenticityStatus: authStatus,
          fraudFlags: Array.isArray(item.fraudFlags) ? item.fraudFlags : [],
          trapQuestions: Array.isArray(item.trapQuestions) ? item.trapQuestions.slice(0, 3) : []
        };
      });

    return res.status(200).json({
      mode: 'gemini',
      model: activeModel,
      analyzedCount: candidatesPayload.length,
      results: sorted
    });
  } catch (err) {
    return res.status(200).json({
      mode: 'fallback',
      reason: 'SERVER_ERROR',
      message: err.message || 'Server error while ranking resumes.'
    });
  }
};
