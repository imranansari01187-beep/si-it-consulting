// Vercel Serverless Function: 1-Click AI Skills Matrix & Client Submittal Pack (Gemini 3.8 Flash)
async function callGemini(model, apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json'
      }
    })
  });
}

async function discoverFlashModel(apiKey, triedModels) {
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!resp.ok) return null;
    const data = await resp.json();
    const list = (data.models || [])
      .filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /gemini.*flash/i.test(m.name || '')
      )
      .map(m => String(m.name).replace(/^models\//, ''))
      .filter(name => !triedModels.includes(name));

    list.sort((a, b) => {
      const rank = n => (n.includes('lite') ? 0 : 2) + (n.includes('exp') || n.includes('preview') ? 0 : 1);
      if (rank(b) !== rank(a)) return rank(b) - rank(a);
      return b.localeCompare(a, undefined, { numeric: true });
    });
    return list[0] || null;
  } catch {
    return null;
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
    const { candidate, mandate, resumeText, recruiterName } = body;

    if (!candidate) {
      return res.status(400).json({ error: 'Candidate details are required.' });
    }

    const parts = String(candidate.candidate_name || 'Candidate').trim().split(/\s+/);
    const blindName = `${parts[0]}${parts[1] ? ' ' + parts[1][0].toUpperCase() + '.' : ''} (${candidate.id || 'SI'})`;
    const mandateSkills = Array.isArray(mandate?.skills)
      ? mandate.skills.join(', ')
      : String(mandate?.skills || '');
    const currentYear = new Date().getFullYear();

    const prompt = `You are a Principal Account Manager & Technical Delivery Lead at SI IT Consulting & Staffing (serving US IT C2C/W2, Dubai BIM/EPC & IT, and India Tech clients). Today's year is ${currentYear}.

Generate a sharp, client-ready BLIND SUBMITTAL PACK and SKILLS MATRIX TABLE for the candidate below.

MANDATE DETAILS:
- Mandate ID: ${mandate?.id || candidate.mandate_id || 'Open Role'}
- Role Title: ${mandate?.title || 'Technical Specialist'}
- Client / Prime Vendor: ${mandate?.client || 'Hiring Partner'}
- Market & Location: ${mandate?.market || 'Global'} | ${mandate?.location || candidate.location || 'TBD'}
- Target Budget: ${mandate?.rate || candidate.expected_rate || 'TBD'}
- Required Skills: ${mandateSkills || candidate.skills || 'Not specified'}

CANDIDATE PROFILE (USE BLIND NAME ONLY — STRICTLY ZERO PII):
- Blind Candidate Label: ${blindName}
- Location: ${candidate.location || 'Verify on call'}
- Work Auth / Notice: ${candidate.work_auth || 'Confirmed'}
- Locked Rate / CTC: ${candidate.expected_rate || 'Within budget'}
- SI Verified Status: ${candidate.si_verified ? 'SI Verified (ID + Live Video Checked)' : 'Recruiter Screened'}
- Digital RTR Status: ${candidate.rtr_status === 'Signed' ? 'Exclusive Digital RTR Signed & Locked' : 'In Progress'}
- Joining Certainty: ${candidate.joining_risk || 'Green'} (${candidate.risk_notes || 'Standard'})
- Listed Skills: ${candidate.skills || ''}
- Skill Ratings: ${candidate.skill_ratings || ''}
- Recruiter Calibration Notes:
${String(candidate.notes || '').slice(0, 1800)}

${resumeText ? `RAW RESUME EXCERPT:\n${String(resumeText).slice(0, 4500)}` : 'RAW RESUME EXCERPT: Not attached — build matrix accurately from recruiter notes & listed skills, marking unverified durations cleanly as "Confirm on call" rather than fabricating fake years.'}

STRICT RULES:
1. NEVER include candidate email, phone number, full last name, LinkedIn URL, or street address anywhere in the output.
2. Skills Matrix: Include 5 to 8 rows prioritizing the Mandate's Required Skills first, followed by candidate's strongest matching tools.
   - "yearsExp": realistic years from resume/notes (e.g., "6+ yrs", "4 yrs", or "Hands-on (verify yrs)").
   - "lastUsed": e.g., "${currentYear} (Current)", "${currentYear - 1}", or "Recent".
   - "projectProof": 1 crisp, concrete sentence of actual project usage (no generic fluff).
3. Executive Pitch: Exactly 4 concise, punchy lines/sentences suitable for a busy US/Dubai/India hiring manager email body. Highlight verification, RTR, rate/auth alignment, and immediate interview availability. Sign off from "${recruiterName || 'Delivery Desk'} | SI IT Consulting & Staffing".
4. WhatsApp / Teams Pitch: Short 4-line bullet/ping version for instant vendor/manager follow-up.
5. Do not invent fake employer names or fake certifications if no resume text is provided.

Return STRICT JSON matching this exact schema:
{
  "blindTagline": "Senior Role Title | X+ Yrs | Location | Work Auth | SI Verified",
  "emailSubject": "Blind Submittal: [Blind Name] — [Role Title] ([Mandate ID]) | [Location]",
  "executivePitch": "4-line crisp client email pitch",
  "whatsappPitch": "short WhatsApp/Teams ping",
  "keyHighlights": ["highlight 1", "highlight 2", "highlight 3"],
  "skillsMatrix": [
    {
      "skill": "AWS EKS / Kubernetes",
      "yearsExp": "5+ yrs",
      "lastUsed": "${currentYear} (Current)",
      "projectProof": "Managed multi-region EKS clusters with Terraform and GitHub Actions CI/CD."
    }
  ]
}`;

    const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
    const candidateModels = ['gemini-3.8-flash', envModel].filter((m, i, a) => m && a.indexOf(m) === i);

    let aiData = null;
    let activeModel = candidateModels[0];
    let lastError = '';
    const tried = [];

    for (const model of candidateModels) {
      activeModel = model;
      tried.push(model);
      const aiResp = await callGemini(model, apiKey, prompt);
      if (aiResp.ok) {
        aiData = await aiResp.json();
        break;
      }
      const errText = await aiResp.text();
      lastError = `Gemini API (${model}) returned ${aiResp.status}: ${errText.slice(0, 200)}`;
      if (aiResp.status !== 404 && aiResp.status !== 400) break;
    }

    if (!aiData && lastError.includes('404')) {
      const discovered = await discoverFlashModel(apiKey, tried);
      if (discovered) {
        activeModel = discovered;
        const retryResp = await callGemini(discovered, apiKey, prompt);
        if (retryResp.ok) aiData = await retryResp.json();
      }
    }

    if (!aiData) {
      return res.status(200).json({ mode: 'fallback', reason: 'API_ERROR', message: lastError });
    }

    const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    if (!parsed || !Array.isArray(parsed.skillsMatrix)) {
      return res.status(200).json({ mode: 'fallback', reason: 'PARSE_ERROR', message: 'Invalid JSON structure.' });
    }

    return res.status(200).json({
      mode: 'gemini',
      model: activeModel,
      pack: parsed
    });
  } catch (err) {
    return res.status(200).json({
      mode: 'fallback',
      reason: 'SERVER_ERROR',
      message: err.message || 'Server error generating submittal pack.'
    });
  }
};
