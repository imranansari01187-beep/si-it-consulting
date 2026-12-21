// Vercel Serverless Function: Founder AI Cold BD & Split-Desk Pitch Engine
// Generates high-conversion client acquisition & prime-vendor split-desk kits
// Powered by Shared Bulletproof Engine (Gemini + Groq Failover)

const { runAi } = require('./_ai-engine');

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

function buildLocalBdKit(input) {
  const dm = input.decisionMaker ? input.decisionMaker.split(/\s+/)[0] : 'there';
  const company = input.companyName || 'your team';
  const role = input.roleTitle || 'your open technical mandate';
  const market = input.market || 'USA';
  const sender = input.senderName || 'Imran Ansari';
  const senderRole = input.senderTitle || 'Co-Founder, SI IT Consulting & Staffing';

  const isSplit = /split|vendor|msp|vms/i.test(input.pitchMode || '');
  const marketTag = market === 'Dubai / UAE'
    ? 'Dubai BIM/EPC & Enterprise Tech'
    : (market === 'India' ? 'Pan-India IT & Engineering' : 'US IT (W2 / C2C / 1099 / C2H)');

  const liConn = isSplit
    ? `Hi ${dm}, saw ${company} is hiring for ${role}. We run a 48h vetted ${marketTag} sourcing desk with anti-proxy Skill-Proof & zero-login Client Rooms. Open to a quick split-desk chat?`
    : `Hi ${dm}, noticed ${role} at ${company} has been active. Ran a quick local comp & talent-supply audit for it — happy to send the 1-page PDF over, no strings attached.`;

  return {
    wedgeSummary: `Lead with value, not a generic agency pitch. Use a 1-page Day-1 JD & Salary Audit for "${role}" plus a 90-second preview of SI IT Consulting's Blind Client Hiring Room (with anti-proxy Skill-Proof) so ${company} immediately sees you are not a resume-spamming shop.`,
    coldEmail: {
      subject: isSplit
        ? `48h Vetted Shortlist Support — ${role} (${company})`
        : `Quick local comp & supply audit for ${role} at ${company}`,
      body: isSplit
        ? `Hi ${dm},\n\nSaw ${company} is actively working on ${role} (${market}).\n\nWe run a dedicated ${marketTag} delivery desk at SI IT Consulting & Staffing built specifically for high-velocity partner support:\n- 48-hour vetted shortlist SLA (3–5 calibrated profiles, never resume dumps)\n- Every candidate completes a 90-second Anti-Proxy AI Skill-Proof + live ID/camera check\n- Clean W2 / C2C / 1099 / C2H & work-auth compliance with locked Digital RTRs\n\nIf you have overflow reqs or tough roles sitting open past 2 weeks, I'd love to take one as a zero-risk test role on a clean split-desk basis.\n\nWorth a 10-minute intro this week?\n\nBest,\n${sender}\n${senderRole}`
        : `Hi ${dm},\n\nNoticed ${company} is hiring for ${role} (${market}). Roles with this exact stack have been tight locally lately, so I ran a quick 1-page Day-1 JD & Salary Reality Audit showing current market rate bands and where candidate drop-off usually happens.\n\nInstead of flooding your inbox with 20 unvetted PDFs, we deliver 3–5 pre-vetted finalists inside a zero-login Client Hiring Room — complete with a 90-second Anti-Proxy Skill-Proof score and an auto-generated 15-minute technical interview guide.\n\nHappy to share the 1-page market audit PDF for ${role} right here if useful — no obligation.\n\nBest regards,\n${sender}\n${senderRole}`
    },
    linkedinConnect: liConn.slice(0, 285),
    linkedinDm: `Hi ${dm},\n\nThanks for connecting. Saw ${company} is hiring for ${role} (${market}).\n\nWe built SI IT Consulting specifically to fix the two biggest headaches in ${marketTag} hiring: proxy candidates and inbox resume spam. Every shortlist we send comes inside a 1-click blind Client Hiring Room with a 90-second hands-on Skill-Proof check.\n\nIf ${role} is still open (or if you have a tough req you want a second set of eyes on), happy to share a quick market salary & supply check — zero commitment.\n\nBest,\n${sender}`,
    splitDeskPitch: `Hi ${dm},\n\nReaching out partner-to-partner — we support ${marketTag} prime vendors and boutique staffing firms with 48-hour delivery on hard-to-fill roles like ${role}.\n\nWhat makes our submittals easy for your account managers to push to end clients:\n1. Anti-Proxy Verified: 90-sec AI technical depth check + live video calibration.\n2. Client-Safe Blind Packs: Zero PII leaks, Digital RTR locked, and full W2/C2C/1099/work-auth alignment.\n3. Margin Transparency: Clean split-desk terms with zero backdoor solicitation.\n\nSend us one stuck req this week as a trial — if we don't beat your current shortlist quality in 48 hours, you owe us nothing.\n\nBest,\n${sender}\n${senderRole}`,
    loomScript90Sec: `[0:00–0:15 Hook — Show ${company}'s ${role} job posting on screen]\n"Hi ${dm}, ${sender} from SI IT Consulting. Saw ${role} is open at ${company}, so I recorded this quick 90-second walkthrough instead of sending a generic agency email."\n\n[0:15–0:40 Value — Switch tab to your 1-Page Day-1 JD & Salary Audit PDF]\n"First, I ran your stack through our Day-1 Market Auditor — here's the exact local rate band and the 2 skill bottlenecks that usually make this role drag past 30 days."\n\n[0:40–1:15 Proof — Switch tab to your Live Client Hiring Room]\n"Second, when we deliver candidates, we don't spam your inbox with 15 PDFs. You get this zero-login Client Hiring Room: blind profiles, a 90-second Anti-Proxy Skill-Proof score, an Ask-AI bar to interrogate any resume instantly, and when you click Approve, your panel gets a custom 15-minute interview guide."\n\n[1:15–1:30 Soft CTA]\n"If ${role} is still a priority, reply 'Audit' and I'll send over the PDF plus 2 blind sample profiles from our bench. Thanks ${dm}!"`,
    followUpDay3: `Hi ${dm}, quick bump on the 1-page local rate & talent supply audit I put together for ${role} at ${company}. Still happy to send it over if you're calibrating this search — just say the word.`,
    followUpDay7: `Hi ${dm}, closing the loop so I don't clutter your inbox. If ${role} is already covered, awesome — if you ever need a fast 48h backup desk for ${marketTag} roles with anti-proxy vetted shortlists, feel free to ping me anytime.`
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = {
      companyName: String(body.companyName || '').trim(),
      decisionMaker: String(body.decisionMaker || '').trim(),
      dmTitle: String(body.dmTitle || '').trim(),
      market: String(body.market || 'USA').trim(),
      pitchMode: String(body.pitchMode || 'Direct Client Acquisition').trim(),
      roleTitle: String(body.roleTitle || '').trim(),
      jobContext: String(body.jobContext || '').trim().slice(0, 3500),
      senderName: String(body.senderName || 'Imran Ansari').trim(),
      senderTitle: String(body.senderTitle || 'Co-Founder, SI IT Consulting & Staffing').trim()
    };

    if (!input.companyName && !input.roleTitle) {
      return res.status(400).json({ ok: false, message: 'Enter at least Prospect Company Name or Target Role Title.' });
    }

    const promptText = `You are a B2B Staffing Growth Strategist & Executive Copywriter helping the Co-Founders of SI IT Consulting & Staffing win clients and prime-vendor split-desk partnerships across USA (W2/C2C/1099/C2H), Dubai/UAE (BIM/EPC & Enterprise Tech), and India.

SI IT CONSULTING'S REAL UNFAIR ADVANTAGES (use naturally, never sound hypey):
1. Day-1 JD Feasibility & Salary Reality Audit (1-page PDF showing local market comp bands & purple-squirrel risks before sourcing starts).
2. 90-Second Anti-Proxy AI Skill-Proof + live ID/camera verification (eliminates proxy/bait-and-switch candidates).
3. Zero-Login Interactive Client Hiring Room (blind PII-protected profiles, "Ask AI" per candidate, and 1-click Approve unlocks a custom 15-Min Interview Guide for the client's panel).
4. Fast 48-hour calibrated shortlist SLA (3–5 high-signal profiles instead of 20 unvetted resumes).

PROSPECT BRIEF:
- Prospect Company: ${input.companyName || 'Target Client'}
- Decision-Maker Name: ${input.decisionMaker || '[First Name]'}
- Decision-Maker Title: ${input.dmTitle || 'Hiring Manager / Talent Lead'}
- Market: ${input.market}
- Outreach Angle / Mode: ${input.pitchMode}
- Open / Stuck Role Title: ${input.roleTitle || 'Technical Mandate'}
- Job Context / JD / Notes: ${input.jobContext || 'Standard hard-to-fill technical role'}
- Sender Sign-off: ${input.senderName} (${input.senderTitle})

STRICT COPYWRITING RULES:
1. Sound like a sharp, grounded founder speaking peer-to-peer — NEVER use "I hope this finds you well", "we are a leading staffing firm", "synergy", "rockstar", "unlock potential", or spammy clichés.
2. Lead with a concrete observation about their specific role/market and offer a zero-friction value hook (free 1-page Day-1 Market Audit PDF or 90-sec Client Room walkthrough).
3. "linkedinConnect" MUST be strictly under 285 characters.
4. "coldEmail.body" must be crisp (110–150 words), easy to scan on a phone, with a low-friction CTA.
5. "loomScript90Sec" must have clear time-stamped cues ([0:00–0:15], [0:15–0:40], [0:40–1:15], [1:15–1:30]) telling the founder what tab to show on screen and exact natural lines to speak.
6. "splitDeskPitch" must be tailored to US Prime Vendors / MSP / Boutique Agencies looking for a reliable 48h C2C/W2/1099 delivery partner with zero backdoor solicitation.

Return STRICT JSON only:
{
  "wedgeSummary": "2-3 crisp sentences explaining the strongest BD wedge for this exact prospect",
  "coldEmail": {
    "subject": "Specific, non-spammy subject line (under 65 chars)",
    "body": "110-150 word high-reply cold email"
  },
  "linkedinConnect": "Under 285 chars LinkedIn connection request note",
  "linkedinDm": "80-115 word post-connection DM or InMail",
  "splitDeskPitch": "100-140 word partner-to-partner split-desk / prime-vendor pitch",
  "loomScript90Sec": "Time-stamped 90-second personalized Loom video walkthrough script",
  "followUpDay3": "30-45 word Day-3 value bump",
  "followUpDay7": "30-45 word Day-7 polite breakup / open-door bump"
}`;

    const aiRes = await runAi({
      prompt: promptText,
      json: true,
      temperature: 0.45,
      maxTokens: 2000,
      timeoutMs: 6500,
      totalBudgetMs: 15000
    });

    const d = aiRes.ok && aiRes.data && aiRes.data.coldEmail?.body ? aiRes.data : null;
    if (!d) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local BD Playbook',
        kit: buildLocalBdKit(input)
      });
    }

    return res.status(200).json({
      ok: true,
      mode: 'ai',
      model: aiRes.model,
      kit: {
        wedgeSummary: String(d.wedgeSummary || ''),
        coldEmail: {
          subject: String(d.coldEmail?.subject || `Quick audit for ${input.roleTitle || input.companyName}`),
          body: String(d.coldEmail?.body || '')
        },
        linkedinConnect: String(d.linkedinConnect || '').slice(0, 290),
        linkedinDm: String(d.linkedinDm || ''),
        splitDeskPitch: String(d.splitDeskPitch || ''),
        loomScript90Sec: String(d.loomScript90Sec || ''),
        followUpDay3: String(d.followUpDay3 || ''),
        followUpDay7: String(d.followUpDay7 || '')
      }
    });
  } catch (err) {
    return res.status(200).json({ ok: false, message: safeErr(err.message) || 'BD Engine failed.' });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
