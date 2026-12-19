// Vercel Serverless Function: Day-1 JD Feasibility & Salary Reality Auditor
// Powered by Shared Bulletproof Engine (Auto-Discovered Gemini + Groq Failover)
// Supports USA (W2/C2C/1099/C2H/FTE), Dubai/UAE, and India Engagement & Work Auth Benchmarking

const { runAi } = require('./_ai-engine');

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

function clampScore(v, fallback = 65) {
  const n = Number(v);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function buildLocalAudit(input, reason = '') {
  const role = input.roleTitle || 'Target Role';
  const loc = input.location || input.market || 'Target Market';
  const rate = input.rate || 'Not specified';
  const eng = input.employmentType || input.workModel || 'Not specified';
  const auth = input.workAuth || 'Open / Not specified';
  const isOnsite = /on-?site/i.test(`${input.workModel} ${loc} ${input.jdText}`);
  const isRemote = /remote/i.test(`${input.workModel} ${loc}`);

  const score = isOnsite ? 58 : (isRemote ? 78 : 68);
  const verdict = score >= 75
    ? 'Realistic'
    : (score >= 55 ? 'Tight - Needs Calibration' : 'High Stall Risk');

  return {
    feasibilityScore: score,
    verdict,
    estimatedTimeToFill: isOnsite ? '25–40 Days' : '14–24 Days',
    talentPoolSize: isOnsite ? 'Moderate to Scarce' : 'Moderate',
    executiveSummary: `${role} in ${loc} (${eng} | Auth: ${auth}) is fillable, but sourcing velocity will depend on aligning the ${rate} budget with local availability and separating strict must-haves from nice-to-haves.`,
    salaryReality: {
      clientOffer: rate,
      marketRange: 'Verify against live local W2/C2C/1099 or CTC comps',
      status: rate === 'Not specified' ? 'Needs Verification' : 'Needs Calibration',
      gapNote: isOnsite
        ? 'Onsite mandates typically command a 10–15% commute/relocation premium over remote benchmarks; confirm tax term (W2/C2C/1099/C2H) burden.'
        : `Confirm whether ${rate} reflects ${eng} gross bill rate, W2 burden, or all-inclusive C2C/1099/CTC terms.`,
      suggestedTarget: rate === 'Not specified'
        ? 'Lock a clear top-of-band budget before launching full sourcing'
        : `Keep 10–15% flexibility above ${rate} for immediate-joiner senior talent`
    },
    redFlags: [
      {
        issue: isOnsite ? 'Localized Onsite Supply Bottleneck' : 'Must-Have vs. Nice-to-Have Overlap',
        severity: 'High',
        impact: isOnsite
          ? `Requiring full onsite presence in ${loc} shrinks the reachable passive pool significantly.`
          : 'Long unprioritized skill lists cause strong 80%-match candidates to get rejected prematurely.'
      },
      {
        issue: 'Engagement Model & Work Auth Alignment',
        severity: 'Medium',
        impact: `Confirming exact ${eng} terms and work authorization (${auth}) upfront prevents offer-stage drop-offs.`
      }
    ],
    calibrationLevers: [
      {
        lever: isOnsite ? 'Open 2–3 day Hybrid or nearby metro relocation stipend' : 'Lock top 3 non-negotiable skills and move rest to Nice-to-Have',
        poolExpansionImpact: 'Expands qualified shortlist pool by ~2x–3x and cuts time-to-submit by 40%.'
      },
      {
        lever: 'Allow flexible engagement terms (e.g., W2 + C2C/1099 or C2H) and confirm max budget ceiling',
        poolExpansionImpact: 'Unlocks senior independent contractors and prevents candidate drop-off to faster offers.'
      },
      {
        lever: 'Accept strong adjacent-industry experience with 2-week tool ramp-up',
        poolExpansionImpact: 'Unlocks immediate-availability passive candidates without inflating rate.'
      }
    ],
    clientPushbackEmail: {
      subject: `Day-1 Market Calibration & Sourcing Plan — ${role} (${loc})`,
      body: `Hi Team,\n\nWe have kicked off our intake calibration for the ${role} role (${loc} | ${eng} | Auth: ${auth} | Budget: ${rate}). Before we run full sourcing, two quick market realities will help us deliver a strong shortlist within 72 hours:\n\n1. Priority Skills: Let us lock the top 3 Day-1 non-negotiables and treat secondary tools as trainable ramp-up items.\n2. Rate & Engagement Flexibility: Confirming top-of-band flexibility${isOnsite ? ' or a hybrid option for nearby talent' : ''} will double our active pool of verified candidates.\n\nReply with a quick thumbs-up on these two points and our first blind shortlist will be live in your Client Hiring Room shortly.\n\nBest regards,\nSI IT Consulting & Staffing`
    },
    clientRoomPulse: `Active market calibration for ${role} in ${loc} (${eng}, ${rate}). Local passive talent is selective; SI IT Consulting is prioritizing verified hands-on specialists with confirmed work authorization (${auth}) and rate alignment.`,
    sourceNote: reason ? `Structured Local Audit (${safeErr(reason)})` : 'Structured Local Audit'
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = {
      mandateId: String(body.mandateId || '').trim(),
      clientName: String(body.clientName || '').trim(),
      roleTitle: String(body.roleTitle || '').trim(),
      market: String(body.market || 'USA').trim(),
      location: String(body.location || '').trim(),
      rate: String(body.rate || '').trim(),
      workModel: String(body.workModel || '').trim(),
      employmentType: String(body.employmentType || '').trim(),
      workAuth: String(body.workAuth || '').trim(),
      skills: Array.isArray(body.skills) ? body.skills.join(', ') : String(body.skills || '').trim(),
      jdText: String(body.jdText || '').trim().slice(0, 3500)
    };

    if (!input.roleTitle && !input.jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required for Day-1 audit.' });
    }

    const promptText = `You are a Principal Staffing Delivery Director & Compensation Benchmarking Expert at SI IT Consulting & Staffing (operating across USA, India, and Dubai/UAE markets).
Conduct a brutally honest, data-grounded "Day-1 JD Feasibility & Salary Reality Audit" for the client requirement below. Your goal is to protect recruiters from wasting 3 weeks on unfillable "purple squirrel" roles and arm the account lead with a diplomatic, executive Day-1 calibration plan.

MANDATE / JD INPUT:
- Mandate ID: ${input.mandateId || 'New Intake'}
- Client: ${input.clientName || 'Enterprise Client'}
- Role Title: ${input.roleTitle || 'Extract from JD'}
- Target Market: ${input.market}
- Location: ${input.location || 'Extract from JD'}
- Engagement / Tax Terms: ${input.employmentType || 'Extract from JD (W2 / C2C / 1099 / C2H / FTE)'}
- Allowed Work Authorization / Visa: ${input.workAuth || 'Extract from JD (or Open)'}
- Work Model / Schedule: ${input.workModel || 'Extract from JD (Onsite/Hybrid/Remote)'}
- Client Budget / Offered Rate / CTC: ${input.rate || 'Not specified'}
- Listed Core Skills: ${input.skills || 'Extract from JD'}
- Full JD / Notes:
${input.jdText || 'No additional JD text provided.'}

STRICT BENCHMARKING RULES:
1. CURRENCY, TAX-TERM & WORK-AUTH ACCURACY:
   - USA: Use USD ($/hr for W2, C2C, 1099, C2H; $K/yr for FTE). Explicitly account for W2 payroll burden (~12-18%) vs all-inclusive C2C/1099 rates, C2H conversion expectations, and visa impact (e.g., USC-only or No-C2C restricts supply and commands higher W2 rates; opening C2C/1099/H1B/GC-EAD/H4-EAD expands pool).
   - Dubai / UAE: Use AED/month (tax-free). Account for UAE Golden Visa / Residence Visa NOC / Freelance Visa vs Overseas relocation & sponsorship timelines.
   - India: Use INR (LPA for FTE or ₹/month for Contract/C2H/Third-Party Payroll). Account for 60-90 day notice periods, buyouts, and OCI/work-auth rules.
2. SPOT REAL RECRUITING TRAPS:
   - Below-market rate for the specified tax term (W2 vs C2C vs 1099 vs C2H) and seniority
   - Restrictive work authorization (e.g., USC-only at low rate, or UAE local-only for scarce skills)
   - Onsite 5 days in a small/tier-2 town without relocation
   - Combining 2-3 separate job families into 1 JD ("Purple Squirrel")
   - Hybrid vs Remote contradictions or unclear travel/conversion terms
3. EXECUTIVE PUSHBACK TONE: The "clientPushbackEmail" must sound like a seasoned, high-trust staffing partner — zero complaining, pure market data + concrete trade-off options so the client says "yes" to better terms on Day 1.
4. CONCISE & PUNCHY: Fit cleanly on a 1-page executive audit report.

Return STRICT JSON only matching this exact schema:
{
  "feasibilityScore": 72,
  "verdict": "Realistic | Tight - Needs Calibration | High Stall Risk",
  "estimatedTimeToFill": "e.g., 18–25 Days",
  "talentPoolSize": "Deep | Moderate | Scarce | Very Scarce",
  "executiveSummary": "2 crisp executive sentences summarizing real-world fillability and the #1 bottleneck.",
  "salaryReality": {
    "clientOffer": "Restate client offer & tax term clearly or 'Not Specified'",
    "marketRange": "Realistic current market band in local currency & tax term (e.g., $65–$78/hr W2 or $75–$88/hr C2C/1099)",
    "status": "Below Market | Tight / Lower Quartile | Market Aligned | Competitive | Needs Verification",
    "gapNote": "1-2 sharp sentences explaining exact rate gap, W2/C2C/1099/C2H spread impact, or visa/onsite premium.",
    "suggestedTarget": "Concrete recommended rate/CTC target to unlock A-grade candidates fast"
  },
  "redFlags": [
    {
      "issue": "Short 4-7 word red flag title",
      "severity": "High | Medium",
      "impact": "1 crisp sentence on how this stalls sourcing or causes offer drop-offs"
    }
  ],
  "calibrationLevers": [
    {
      "lever": "Specific requirement/rate/tax-term/work-auth/location adjustment to propose to the client",
      "poolExpansionImpact": "Concrete expected impact (e.g., expands local pool ~2.5x, cuts sourcing cycle by 10 days)"
    }
  ],
  "clientPushbackEmail": {
    "subject": "Crisp executive email subject line",
    "body": "Ready-to-send 110-160 word consultative email to the hiring manager/client presenting the market reality and 2-3 quick calibration asks. Sign off as SI IT Consulting & Staffing."
  },
  "clientRoomPulse": "2 crisp, client-facing executive sentences suitable for the 'Market Reality Pulse' box in the Client Hiring Room (professional, transparent, zero internal jargon)."
}
Provide 2 to 4 items in "redFlags" and EXACTLY 3 items in "calibrationLevers".`;

    const aiRes = await runAi({
      prompt: promptText,
      json: true,
      temperature: 0.25,
      maxTokens: 2048,
      timeoutMs: 6000,
      totalBudgetMs: 15000
    });

    const d = aiRes.ok && aiRes.data && aiRes.data.salaryReality ? aiRes.data : null;

    if (!d) {
      const reason = aiRes.errors?.slice(0, 2).join(' | ') || 'AI_UNAVAILABLE';
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Audit Engine',
        audit: buildLocalAudit(input, reason)
      });
    }

    const score = clampScore(d.feasibilityScore, 68);
    const verdict = d.verdict || (score >= 75 ? 'Realistic' : (score >= 55 ? 'Tight - Needs Calibration' : 'High Stall Risk'));

    return res.status(200).json({
      ok: true,
      mode: 'gemini',
      model: aiRes.model,
      audit: {
        feasibilityScore: score,
        verdict,
        estimatedTimeToFill: String(d.estimatedTimeToFill || '18–28 Days'),
        talentPoolSize: String(d.talentPoolSize || 'Moderate'),
        executiveSummary: String(d.executiveSummary || ''),
        salaryReality: {
          clientOffer: String(d.salaryReality?.clientOffer || input.rate || 'Not Specified'),
          marketRange: String(d.salaryReality?.marketRange || 'Verify local comps'),
          status: String(d.salaryReality?.status || 'Needs Verification'),
          gapNote: String(d.salaryReality?.gapNote || ''),
          suggestedTarget: String(d.salaryReality?.suggestedTarget || '')
        },
        redFlags: Array.isArray(d.redFlags) ? d.redFlags.slice(0, 4) : [],
        calibrationLevers: Array.isArray(d.calibrationLevers) ? d.calibrationLevers.slice(0, 3) : [],
        clientPushbackEmail: {
          subject: String(d.clientPushbackEmail?.subject || `Day-1 Calibration — ${input.roleTitle || 'Mandate'}`),
          body: String(d.clientPushbackEmail?.body || '')
        },
        clientRoomPulse: String(d.clientRoomPulse || ''),
        sourceNote: `AI Market Audit (${aiRes.model})`
      }
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      message: safeErr(err.message) || 'JD Feasibility Audit failed.'
    });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
