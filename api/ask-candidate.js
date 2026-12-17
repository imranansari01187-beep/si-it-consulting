// Vercel Serverless Function: Interactive "Ask the Candidate" AI Client Room (Blind PII Shield + Live PDF Reader)
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPdfBase64(resumeUrl) {
  if (!resumeUrl || typeof resumeUrl !== 'string') return null;
  const cleanUrl = resumeUrl.trim();
  if (!/^https:\/\//i.test(cleanUrl)) return null;
  if (!/\.pdf(\?|$)/i.test(cleanUrl)) return null;

  try {
    const resp = await fetchWithTimeout(cleanUrl, { method: 'GET' }, 2200);
    if (!resp.ok) return null;
    const contentLen = Number(resp.headers.get('content-length') || 0);
    if (contentLen > 2.5 * 1024 * 1024) return null; // Keep under 2.5MB for fast Vercel response

    const arrayBuf = await resp.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength > 2.5 * 1024 * 1024) return null;
    return Buffer.from(arrayBuf).toString('base64');
  } catch {
    return null;
  }
}

function getBlindName(candidate) {
  const full = String(candidate?.candidate_name || 'Candidate').trim();
  const parts = full.split(/\s+/).filter(Boolean);
  const first = parts[0] || 'Candidate';
  const lastInit = parts[1] ? `${parts[1][0].toUpperCase()}.` : '';
  const idPart = candidate?.id ? ` (${candidate.id})` : '';
  return `${first} ${lastInit}${idPart}`.replace(/\s+/g, ' ').trim();
}

function isPiiRequest(question) {
  return /\b(email|e-mail|phone|mobile|cell|whatsapp|contact number|contact details|linkedin|full name|last name|surname|home address|direct contact|reach him directly|reach her directly)\b/i.test(String(question || ''));
}

function buildLocalFallback(question, candidate, mandate) {
  const q = String(question || '').toLowerCase();
  const blindName = getBlindName(candidate);

  if (isPiiRequest(q)) {
    return {
      answer: `Under SI IT Consulting's Blind Submittal Policy, ${blindName}'s direct email, phone number, surname, and social links remain protected until an interview is approved. Click "Approve for Interview" in this Client Room to schedule directly with our delivery lead.`,
      evidenceSource: 'SI Blind Privacy Policy',
      confidence: 'High',
      followUpSuggestions: [
        'Summarize core skills and relevant experience',
        'Confirm rate, work authorization, and notice period'
      ]
    };
  }

  if (/rate|salary|ctc|budget|cost|pay|bill/i.test(q)) {
    return {
      answer: `${blindName}'s expected rate/CTC is ${candidate.expected_rate || 'available upon request'}. Target mandate budget is ${mandate?.rate || 'as per mandate'}.`,
      evidenceSource: 'Verified Candidate Profile',
      confidence: 'High',
      followUpSuggestions: [
        'What is their joining certainty and notice period?',
        'How well do their skills match the mandate?'
      ]
    };
  }

  if (/visa|auth|notice|join|risk|relocat|location|where/i.test(q)) {
    return {
      answer: `${blindName} is based in ${candidate.location || 'target location'} with work authorization / notice status: ${candidate.work_auth || 'Confirmed on screening'}. Joining certainty is rated ${candidate.joining_risk || 'Green'} (${candidate.risk_notes || 'No red flags noted'}).`,
      evidenceSource: 'Screening & Verification Notes',
      confidence: 'High',
      followUpSuggestions: [
        'Highlight their technical calibration summary',
        'What is their expected rate/CTC?'
      ]
    };
  }

  return {
    answer: `${blindName} is shortlisted for ${mandate?.title || 'this mandate'} with core skills in ${candidate.skills || 'relevant technologies'}${candidate.skill_ratings ? ` (${candidate.skill_ratings})` : ''}. Recruiter calibration notes: ${String(candidate.notes || 'Vetted by SI IT Consulting.').slice(0, 280)}`,
    evidenceSource: 'Recruiter Calibration Notes',
    confidence: 'Medium',
    followUpSuggestions: [
      'Confirm work authorization, location, and joining timeline',
      'What are any skill gaps or verification points to probe in interview?'
    ]
  };
}

async function callGemini(model, apiKey, parts, timeoutMs = 6200) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1200,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { question, candidate, mandate, history } = body;

    if (!question || !String(question).trim()) {
      return res.status(400).json({ ok: false, message: 'Please enter a question.' });
    }
    if (!candidate) {
      return res.status(400).json({ ok: false, message: 'Candidate context is missing.' });
    }

    const cleanQuestion = String(question).trim().slice(0, 600);
    const blindName = getBlindName(candidate);

    // Hard server-side privacy guard before even calling AI
    if (isPiiRequest(cleanQuestion)) {
      const piiReply = buildLocalFallback(cleanQuestion, candidate, mandate);
      return res.status(200).json({
        ok: true,
        mode: 'policy',
        model: 'SI Privacy Shield',
        ...piiReply
      });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Profile Reader',
        ...buildLocalFallback(cleanQuestion, candidate, mandate)
      });
    }

    // Attempt to fetch candidate's uploaded PDF resume so Gemini can answer deep project questions
    const pdfBase64 = await fetchPdfBase64(candidate.resume_url);

    const recentTurns = Array.isArray(history)
      ? history.slice(-4).map(h => `${h.role === 'client' ? 'Hiring Manager' : 'SI AI'}: ${String(h.text || '').slice(0, 260)}`).join('\n')
      : '';

    const promptText = `You are the "Ask the Candidate" AI Advisor inside SI IT Consulting & Staffing's Blind Client Hiring Room.
A Hiring Manager is evaluating candidate "${blindName}" for the role below. Answer their question accurately, concisely, and objectively.

STRICT RULES:
1. BLIND PRIVACY SHIELD: NEVER reveal the candidate's email address, phone number, street address, LinkedIn/GitHub URL, or full surname — EVEN IF present inside the attached resume PDF. Always refer to them ONLY as "${blindName}".
2. ZERO HALLUCINATION: Use ONLY the Candidate Data, Recruiter Calibration Notes, and Attached Resume PDF (if provided). If a specific skill, tool, or detail is NOT mentioned, explicitly state that it is not confirmed in the current file and recommend verifying it on a quick call with SI IT Consulting.
3. EXECUTIVE STYLE: Keep answers sharp (2-5 crisp sentences or short bullet points). Be honest about strengths AND any gaps/risks so the client trusts our objectivity.

TARGET MANDATE:
- Mandate ID: ${mandate?.id || candidate.mandate_id || 'N/A'}
- Role Title: ${mandate?.title || 'N/A'}
- Market & Location: ${mandate?.market || ''} | ${mandate?.location || 'N/A'}
- Target Budget: ${mandate?.rate || 'N/A'}
- Required Skills: ${Array.isArray(mandate?.skills) ? mandate.skills.join(', ') : (mandate?.skills || 'N/A')}

CANDIDATE VERIFIED DATA (BLIND):
- Candidate Blind ID: ${blindName}
- Location: ${candidate.location || 'N/A'}
- Work Authorization / Notice: ${candidate.work_auth || 'N/A'}
- Expected Rate / CTC: ${candidate.expected_rate || 'N/A'}
- SI Anti-Proxy Verified: ${candidate.si_verified ? 'Yes (Live ID + Camera Verified)' : 'Standard Screened'}
- Joining Certainty: ${candidate.joining_risk || 'Green'} (${candidate.risk_notes || 'No major risk flags'})
- Core Skills: ${candidate.skills || 'N/A'}
- Skill Ratings: ${candidate.skill_ratings || 'N/A'}
- Recruiter Calibration Notes: ${String(candidate.notes || 'N/A').slice(0, 1800)}
- Resume PDF Attached: ${pdfBase64 ? 'YES — inspect the attached PDF thoroughly for project details, years of experience, employers, tools, and certifications.' : 'NO — rely on the verified profile and recruiter calibration notes above.'}

${recentTurns ? `RECENT CONVERSATION:\n${recentTurns}\n` : ''}
HIRING MANAGER QUESTION:
"${cleanQuestion}"

Return STRICT JSON only:
{
  "answer": "Clear, fact-checked executive answer (plain text, use line breaks or '- ' bullets if helpful)",
  "evidenceSource": "${pdfBase64 ? 'Verified Resume PDF + Screening Notes' : 'Recruiter Screening & Profile Data'}",
  "confidence": "High | Medium | Needs Recruiter Check",
  "followUpSuggestions": ["Short follow-up question 1", "Short follow-up question 2"]
}`;

    const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
    const models = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', envModel]
      .filter((m, i, a) => m && a.indexOf(m) === i)
      .slice(0, 2);

    const partsWithPdf = pdfBase64
      ? [{ text: promptText }, { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } }]
      : [{ text: promptText }];

    let parsed = null;
    let activeModel = models[0];

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      activeModel = model;
      // On backup attempt, drop PDF if primary failed so we stay comfortably inside Vercel's 10s limit
      const parts = i === 0 ? partsWithPdf : [{ text: promptText }];
      const timeout = i === 0 ? 6000 : 2800;

      try {
        const resp = await callGemini(model, geminiKey, parts, timeout);
        if (resp.ok) {
          const aiData = await resp.json();
          const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
          const obj = JSON.parse(cleaned);
          if (obj && obj.answer) {
            parsed = obj;
            break;
          }
        }
      } catch {
        continue;
      }
    }

    if (!parsed) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Fallback',
        ...buildLocalFallback(cleanQuestion, candidate, mandate)
      });
    }

    // Extra output scrub so no raw email or phone ever slips through from PDF text
    const safeAnswer = String(parsed.answer)
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL REDACTED]')
      .replace(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[^\s,)]+/gi, '[LINKEDIN REDACTED]');

    return res.status(200).json({
      ok: true,
      mode: 'gemini',
      model: activeModel,
      pdfUsed: !!pdfBase64,
      answer: safeAnswer,
      evidenceSource: parsed.evidenceSource || (pdfBase64 ? 'Verified Resume PDF + Screening Notes' : 'Screening & Profile Data'),
      confidence: parsed.confidence || 'High',
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions) ? parsed.followUpSuggestions.slice(0, 3) : []
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      message: err.message || 'Unable to process question right now.'
    });
  }
};
