// Vercel Serverless Function: Deep Resume Ranking via Gemini Flash API
module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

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
    const { roleTitle, location, budget, jdText, resumes } = body;

    if (!jdText || !Array.isArray(resumes) || resumes.length === 0) {
      return res.status(400).json({ error: 'Job description and at least one resume are required.' });
    }

    const candidatesPayload = resumes.slice(0, 12).map((r, idx) => ({
      index: idx + 1,
      fileName: String(r.fileName || `Resume_${idx + 1}`).slice(0, 120),
      text: String(r.text || '').slice(0, 3500)
    }));

    const prompt = `You are a Principal Technical Recruiter & Delivery Lead for SI IT Consulting & Staffing (operating across USA C2C/W2, Dubai/UAE BIM/EPC & IT, and Pan-India Corporate hiring).

Analyze the provided candidate resumes against the Job Description below and select the TOP ${Math.min(5, candidatesPayload.length)} best candidates to submit to the client.

JOB DETAILS:
- Role Title: ${roleTitle || 'Not specified'}
- Target Location / Mode: ${location || 'Not specified'}
- Target Rate / Budget: ${budget || 'Not specified'}
- Job Description & Must-Haves:
${String(jdText).slice(0, 3500)}

CANDIDATE RESUMES (${candidatesPayload.length} pre-filtered):
${candidatesPayload.map(c => `--- RESUME #${c.index} | FILE: ${c.fileName} ---\n${c.text}`).join('\n\n')}

EVALUATION RULES:
1. Client Shortlist Probability (0-100): Score real project depth (penalize empty keyword stuffing), exact core stack/tool match, domain relevance, and tenure stability.
2. Candidate Satisfaction & Joining Probability (0-100): Score whether this role looks like a genuine career progression (not a downgrade or overqualification risk), location/relocation feasibility, and skill-growth alignment. Be realistic—note what must be verified on a call (rate, notice period, competing offers).
3. Risk Level: "Green" (strong, low-risk), "Amber" (manageable concern like relocation, short tenure, or missing secondary skill), or "Red" (major gap, frequent job hopping, mismatch, or overqualification).
4. Blind Summary: Write a crisp 4-line client-facing calibration note WITHOUT any candidate phone number, email, LinkedIn URL, or exact street address.
5. Verification Questions: Give 2 sharp, specific screening questions tailored to this candidate's resume to verify real hands-on depth and joining certainty.

Return STRICT JSON matching this exact schema:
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
      "overallScore": 91,
      "clientFitProb": 93,
      "clientFitReasons": ["reason 1", "reason 2", "reason 3"],
      "candidateSatProb": 86,
      "candidateSatReasons": ["reason 1", "reason 2"],
      "riskLevel": "Green",
      "riskNotes": "concise 1-line risk or stability summary",
      "verificationQuestions": ["question 1", "question 2"],
      "blindSummary": "4-line client-ready blind assessment note"
    }
  ]
}`;

    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const aiResp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!aiResp.ok) {
      const errText = await aiResp.text();
      return res.status(200).json({
        mode: 'fallback',
        reason: 'API_ERROR',
        message: `Gemini API returned ${aiResp.status}: ${errText.slice(0, 220)}`
      });
    }

    const aiData = await aiResp.json();
    const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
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
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    return res.status(200).json({
      mode: 'gemini',
      model,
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
