// Vercel Serverless Function: Hiring Manager 15-Minute Interview Battlecard
// Powered by Shared Bulletproof Engine (Auto-Discovered Gemini + Groq Failover + PDF Reader + Blind Shield)

const { runAi } = require('./_ai-engine');

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

async function fetchPdfBase64(resumeUrl) {
  if (!resumeUrl || typeof resumeUrl !== 'string') return null;
  const cleanUrl = resumeUrl.trim();
  if (!cleanUrl.toLowerCase().startsWith('https:')) return null;
  if (!/\.pdf(\?|$)/i.test(cleanUrl)) return null;

  try {
    const resp = await fetchWithTimeout(cleanUrl, { method: 'GET' }, 2200);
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

function scrubPiiText(text) {
  return String(text || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL REDACTED]')
    .replace(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[^\s,)]+/gi, '[LINKEDIN REDACTED]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g, '[PHONE REDACTED]');
}

function scrubDeep(val) {
  if (typeof val === 'string') return scrubPiiText(val);
  if (Array.isArray(val)) return val.map(scrubDeep);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val)) out[k] = scrubDeep(val[k]);
    return out;
  }
  return val;
}

function buildLocalBattlecard(candidate, mandate, reason = '') {
  const blindName = getBlindName(candidate);
  const role = mandate?.title || 'Target Role';
  const skills = String(candidate.skills || 'core technical skills')
    .split(/[,;|]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const s1 = skills[0] || 'Primary Technical Stack';
  const s2 = skills[1] || 'Production Troubleshooting';
  const s3 = skills[2] || 'Quality & Compliance Standards';

  return {
    verdictHeadline: `Strong ${role} contender — verify hands-on depth in ${s1} and environment fit within 15 minutes.`,
    mustVerifyOneThing: `Confirm ${blindName} personally executed ${s1} & ${s2} deliverables rather than only observing or supporting a team.`,
    agenda: [
      { window: '00–02 min', focus: 'Role Context & Day-1 Expectations' },
      { window: '02–10 min', focus: '4 Targeted Hands-On Probe Questions' },
      { window: '10–13 min', focus: 'Gap & Joining-Risk Stress Test' },
      { window: '13–15 min', focus: 'Logistics, Start Date & Next Steps' }
    ],
    weakSpots: [
      {
        area: 'Hands-On Depth vs. Resume Claims',
        whyItMatters: `Verify independent ownership of ${s1} workflows under real deadlines.`,
        quickCheck: 'Ask for exact metrics, tools, and one failure they resolved solo.'
      },
      {
        area: 'Role Transition & Joining Certainty',
        whyItMatters: `Current status: ${candidate.joining_risk || 'Green'} — ${candidate.risk_notes || 'confirm notice, commute/location, and competing offers'}.`,
        quickCheck: `Re-confirm availability (${candidate.work_auth || 'verify notice'}) and alignment with ${candidate.expected_rate || 'agreed rate'}.`
      }
    ],
    questions: [
      {
        topic: s1,
        timebox: '2.5 min',
        question: `Walk me through the most complex ${s1} issue you personally owned in your last role. What broke, what exact tools did you use, and what changed after your fix?`,
        strongSignal: 'Names specific tools, root cause steps, measurable outcome, and trade-offs without hesitation.',
        redFlag: 'Speaks only in "we", gives textbook definitions, or cannot recall specific parameters/edge cases.'
      },
      {
        topic: s2,
        timebox: '2.5 min',
        question: `In ${s2}, tell me about a time a defect or bottleneck slipped past initial checks. How did you detect, document, and prevent recurrence?`,
        strongSignal: 'Describes structured root-cause analysis, concrete corrective action, and stakeholder communication.',
        redFlag: 'Blames other teams, skips documentation details, or gives a generic rehearsed story.'
      },
      {
        topic: s3,
        timebox: '2 min',
        question: `How do you prioritize speed vs. compliance when working with ${s3} under tight production or delivery deadlines?`,
        strongSignal: 'Balances throughput with non-negotiable standards and cites a real escalation example.',
        redFlag: 'Either ignores compliance under pressure or offers a purely theoretical answer.'
      },
      {
        topic: 'Day-1 Ramp & Gap Check',
        timebox: '2 min',
        question: `Looking at our ${role} mandate (${mandate?.location || candidate.location || 'target site'}), which part of the role will you nail on Day 1, and where will you need ramp-up?`,
        strongSignal: 'Honest self-assessment that aligns with our recruiter calibration notes and shows fast ramp strategy.',
        redFlag: 'Claims 10/10 mastery on everything with zero learning curve or dodges known gaps.'
      }
    ],
    closingChecklist: [
      `Location / Commute: ${candidate.location || 'Confirm on call'}`,
      `Work Auth / Notice: ${candidate.work_auth || 'Confirm on call'}`,
      `Pre-Negotiated Rate: ${candidate.expected_rate || 'Confirm with SI IT'}`,
      `Joining Certainty: ${candidate.joining_risk || 'Green'}`
    ],
    closingQuestion: `If we move forward within 48 hours at our aligned terms, is there anything (notice, buyout, commute, or another interview) that could stop you from starting on schedule?`,
    sourceNote: reason ? `Structured Local Battlecard (${safeErr(reason)})` : 'Structured Local Battlecard'
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { candidate, mandate } = body;

    if (!candidate) {
      return res.status(400).json({ ok: false, message: 'Candidate details are required.' });
    }

    const blindName = getBlindName(candidate);
    const pdfBase64 = await fetchPdfBase64(candidate.resume_url);

    const proofEval = candidate.skill_proof_data?.evaluation;
    const proofLine = proofEval
      ? `- 90-Sec Anti-Proxy Skill-Proof: Depth ${proofEval.depthScore ?? 'N/A'}/100 | Verdict: ${proofEval.verdict || 'Completed'} | Summary: ${String(proofEval.summary || '').slice(0, 240)}`
      : '';

    const promptText = `You are a Principal Technical Hiring Advisor at SI IT Consulting & Staffing.
Build a razor-sharp, 1-page "Hiring Manager 15-Minute Interview Battlecard" for candidate "${blindName}" against the target mandate below.

STRICT RULES:
1. BLIND PRIVACY SHIELD: NEVER include the candidate's email, phone, street address, LinkedIn URL, or full surname — EVEN IF present in the attached PDF. Refer to them ONLY as "${blindName}".
2. HYPER-SPECIFIC (NO GENERIC QUESTIONS): Every weak spot and every interview question MUST reference specific skills, gaps, ratings, or project details from the candidate's calibration notes, skill ratings, mandate requirements, and attached resume PDF (if provided).
3. ANTI-PROXY DESIGN: Each question must have a crisp "strongSignal" (what a real practitioner says) and "redFlag" (rehearsed/vague/proxy warning signs).
4. CONCISE EXECUTIVE FORMAT: Fits cleanly on a 1-page screen/PDF. No fluff.

TARGET MANDATE:
- Mandate ID: ${mandate?.id || candidate.mandate_id || 'N/A'}
- Role Title: ${mandate?.title || 'N/A'}
- Market & Location: ${mandate?.market || ''} | ${mandate?.location || 'N/A'}
- Target Budget: ${mandate?.rate || 'N/A'}
- Required Skills: ${Array.isArray(mandate?.skills) ? mandate.skills.join(', ') : (mandate?.skills || 'N/A')}
- Market Pulse / Context: ${String(mandate?.market_pulse || 'N/A').slice(0, 600)}

CANDIDATE VERIFIED PROFILE (BLIND):
- Candidate Blind ID: ${blindName}
- Location: ${candidate.location || 'N/A'}
- Work Auth / Notice: ${candidate.work_auth || 'N/A'}
- Expected Rate / CTC: ${candidate.expected_rate || 'N/A'}
- SI Anti-Proxy Verified: ${candidate.si_verified ? 'Yes (Live ID + Camera Checked)' : 'Standard Screened'}
- Joining Certainty: ${candidate.joining_risk || 'Green'} (${candidate.risk_notes || 'Standard check'})
- Core Skills: ${candidate.skills || 'N/A'}
- Skill Ratings: ${candidate.skill_ratings || 'N/A'}
${proofLine}
- Recruiter Calibration Notes: ${String(candidate.notes || 'N/A').slice(0, 1800)}
- Resume PDF Attached: ${pdfBase64 ? 'YES — mine the attached PDF for exact tools, project claims, career transitions, and potential gaps.' : 'NO — base strictly on the verified profile and calibration notes above.'}

Return STRICT JSON matching this exact schema:
{
  "verdictHeadline": "1 punchy executive sentence summarizing fit and primary focus for the 15-min call",
  "mustVerifyOneThing": "1 single make-or-break technical or practical proof point the manager must confirm",
  "agenda": [
    { "window": "00-02 min", "focus": "Short label" },
    { "window": "02-10 min", "focus": "Short label" },
    { "window": "10-13 min", "focus": "Short label" },
    { "window": "13-15 min", "focus": "Short label" }
  ],
  "weakSpots": [
    {
      "area": "Specific gap or risk area (e.g., Limited AOI Exposure)",
      "whyItMatters": "1 crisp sentence on impact to this exact mandate",
      "quickCheck": "1 crisp 60-second way to probe it"
    },
    {
      "area": "Second specific area or risk to verify",
      "whyItMatters": "1 crisp sentence",
      "quickCheck": "1 crisp probe tactic"
    }
  ],
  "questions": [
    {
      "topic": "Specific skill/gap tag",
      "timebox": "2.5 min",
      "question": "Specific, scenario-based technical or hands-on question tailored to this candidate",
      "strongSignal": "Concrete details a real hands-on expert will mention",
      "redFlag": "Specific vague/rehearsed/proxy warning sign"
    }
  ],
  "closingChecklist": [
    "Short verified bullet 1 (Location/Commute)",
    "Short verified bullet 2 (Work Auth/Notice)",
    "Short verified bullet 3 (Rate/Budget)",
    "Short verified bullet 4 (Joining Certainty)"
  ],
  "closingQuestion": "1 direct closing question to test commitment before advancing"
}
Provide EXACTLY 4 items in "questions" and EXACTLY 2 items in "weakSpots".`;

    const partsWithPdf = pdfBase64
      ? [{ text: promptText }, { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } }]
      : [{ text: promptText }];

    const aiRes = await runAi({
      prompt: promptText,
      parts: partsWithPdf,
      json: true,
      temperature: 0.25,
      maxTokens: 2048,
      timeoutMs: 5500,
      totalBudgetMs: 14500
    });

    const parsed = aiRes.ok && aiRes.data && Array.isArray(aiRes.data.questions) && aiRes.data.questions.length >= 2
      ? aiRes.data
      : null;

    if (!parsed) {
      const reason = aiRes.errors?.slice(0, 2).join(' | ') || 'AI_UNAVAILABLE';
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Battlecard Engine',
        pdfUsed: false,
        battlecard: scrubDeep(buildLocalBattlecard(candidate, mandate, reason))
      });
    }

    const usedPdf = !!pdfBase64 && aiRes.provider === 'gemini';

    return res.status(200).json({
      ok: true,
      mode: 'gemini',
      model: aiRes.model,
      pdfUsed: usedPdf,
      battlecard: scrubDeep({
        ...parsed,
        sourceNote: usedPdf
          ? 'AI Tailored from Resume PDF + Calibration Notes'
          : 'AI Tailored from Verified Profile + Calibration Notes'
      })
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      message: safeErr(err.message) || 'Failed to build Interview Battlecard.'
    });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
