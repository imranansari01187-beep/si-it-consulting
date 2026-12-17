// Vercel Serverless Function: Interactive "Ask the Candidate" AI Client Room (Fast Gemini + Blind PII Shield + Live PDF Reader)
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
    const resp = await fetchWithTimeout(cleanUrl, { method: 'GET' }, 2000);
    if (!resp.ok) return null;
    const contentLen = Number(resp.headers.get('content-length') || 0);
    if (contentLen > 2.5 * 1024 * 1024) return null;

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
  return /\b(email|e-mail|phone|mobile|cell|whatsapp|contact number|contact details|linkedin|full name|last name|surname|poora naam|pura naam|number de|home address|direct contact|reach him directly|reach her directly)\b/i.test(String(question || ''));
}

function scrubPii(text) {
  return String(text || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL REDACTED]')
    .replace(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[^\s,)]+/gi, '[LINKEDIN REDACTED]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g, '[PHONE REDACTED]');
}

function parseGeminiResponse(rawText, pdfUsed) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  if (!cleaned) return null;

  // 1. Direct JSON parse
  try {
    const obj = JSON.parse(cleaned);
    if (obj && obj.answer) return obj;
  } catch {}

  // 2. Extract JSON object block if wrapped in extra text
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]);
      if (obj && obj.answer) return obj;
    } catch {}
  }

  // 3. Fallback to clean plain text if Gemini returned a direct answer without JSON
  return {
    answer: cleaned,
    evidenceSource: pdfUsed ? 'Verified Resume PDF + Screening Notes' : 'Recruiter Screening & Profile Data',
    confidence: 'High',
    followUpSuggestions: [
      'Confirm rate, work auth, and joining timeline',
      'What skill gaps should we probe in interview?'
    ]
  };
}

function buildLocalFallback(question, candidate, mandate, debugReason = '') {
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

  const tag = debugReason ? `Local Fallback (${debugReason})` : 'Local Profile Reader';

  if (/rate|salary|ctc|budget|cost|pay|bill/i.test(q)) {
    return {
      answer: `${blindName}'s expected rate/CTC is ${candidate.expected_rate || 'available upon request'}. Target mandate budget is ${mandate?.rate || 'as per mandate'}.`,
      evidenceSource: tag,
      confidence: 'Medium',
      followUpSuggestions: ['What is their joining certainty and notice period?']
    };
  }

  return {
    answer: `${blindName} is shortlisted for ${mandate?.title || 'this mandate'} with core skills in ${candidate.skills || 'relevant technologies'}. Recruiter notes: ${String(candidate.notes || 'Vetted by SI IT Consulting.').slice(0, 350)}`,
    evidenceSource: tag,
    confidence: 'Needs Recruiter Check',
    followUpSuggestions: ['Confirm work authorization, location, and joining timeline']
  };
}

async function callGemini(model, apiKey, parts, timeoutMs = 4800) {
  const endpoint = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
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

    // Hard server-side privacy guard before calling AI
    if (isPiiRequest(cleanQuestion)) {
      const piiReply = buildLocalFallback(cleanQuestion, candidate, mandate);
      return res.status(200).json({
        ok: true,
        mode: 'policy',
        model: 'SI Privacy Shield',
        ...piiReply
      });
    }

    const geminiKey = String(process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
    if (!geminiKey) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Profile Reader',
        ...buildLocalFallback(cleanQuestion, candidate, mandate, 'NO_GEMINI_KEY')
      });
    }

    const pdfBase64 = await fetchPdfBase64(candidate.resume_url);

    const recentTurns = Array.isArray(history)
      ? history.slice(-4).map(h => `${h.role === 'client' ? 'Hiring Manager' : 'SI AI'}: ${String(h.text || '').slice(0, 240)}`).join('\n')
      : '';

    const promptText = `You are the "Ask the Candidate" AI Advisor inside SI IT Consulting & Staffing's Blind Client Hiring Room.
A Hiring Manager is evaluating candidate "${blindName}" for the role below. Answer their exact question directly, concisely, and honestly.

STRICT RULES:
1. BLIND PRIVACY SHIELD: NEVER reveal the candidate's email address, phone number, street address, LinkedIn/GitHub URL, or full surname — EVEN IF present inside the attached resume PDF. Always refer to them ONLY as "${blindName}".
2. ZERO HALLUCINATION: Use ONLY the Candidate Data, Recruiter Calibration Notes, and Attached Resume PDF (if provided). If a specific skill, tool, or experience asked by the Hiring Manager (e.g., Python, SAP, etc.) is NOT present in the profile or PDF, clearly say "No — not mentioned/confirmed in the current profile or resume" and set confidence to "Needs Recruiter Check".
3. LANGUAGE & TONE: Answer directly in crisp executive English (if asked in Hinglish, keep it super clear and natural). Keep answers 2-4 concise sentences or short bullet points.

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
- Resume PDF Attached: ${pdfBase64 ? 'YES — inspect the attached PDF for employers, education, tools, and projects.' : 'NO — rely on the verified profile and recruiter notes above.'}

${recentTurns ? `RECENT CONVERSATION:\n${recentTurns}\n` : ''}
HIRING MANAGER QUESTION:
"${cleanQuestion}"

Return STRICT JSON only:
{
  "answer": "Direct, fact-checked answer to the exact question asked",
  "evidenceSource": "${pdfBase64 ? 'Verified Resume PDF + Screening Notes' : 'Recruiter Screening & Profile Data'}",
  "confidence": "High | Medium | Needs Recruiter Check",
  "followUpSuggestions": ["Short follow-up question 1", "Short follow-up question 2"]
}`;

    const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', envModel]
      .filter((m, i, a) => m && a.indexOf(m) === i)
      .slice(0, 3);

    const partsWithPdf = pdfBase64
      ? [{ text: promptText }, { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } }]
      : [{ text: promptText }];

    let parsed = null;
    let activeModel = models[0];
    let lastError = '';

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      activeModel = model;
      const parts = i === 0 ? partsWithPdf : [{ text: promptText }];
      const timeout = i === 0 ? 4800 : 2500;

      try {
        const resp = await callGemini(model, geminiKey, parts, timeout);
        if (resp.ok) {
          const aiData = await resp.json();
          const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const obj = parseGeminiResponse(rawText, !!pdfBase64 && i === 0);
          if (obj && obj.answer) {
            parsed = obj;
            break;
          }
          lastError = `${model}: empty response`;
        } else {
          const errTxt = await resp.text();
          lastError = `${model}: HTTP ${resp.status} ${errTxt.slice(0, 60)}`;
        }
      } catch (err) {
        lastError = `${model}: ${err.name === 'AbortError' ? 'timeout' : (err.message || 'fetch error')}`;
      }
    }

    if (!parsed) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Fallback',
        ...buildLocalFallback(cleanQuestion, candidate, mandate, lastError || 'AI_UNAVAILABLE')
      });
    }

    return res.status(200).json({
      ok: true,
      mode: 'gemini',
      model: activeModel,
      pdfUsed: !!pdfBase64,
      answer: scrubPii(parsed.answer),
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
