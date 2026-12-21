// Vercel Serverless Function: Stage 5 — Candidate Interview Prep Brief & Counter-Offer Shield
// Actions: 1) prep_brief (Tailored technical questions, gap defense, WhatsApp brief & PDF data)
//          2) offer_shield (Fall-off risk audit, 5 pre-close questions, counter-offer script & notice warm-up)
// Powered by Shared Bulletproof Engine (Gemini + Groq Failover)

const { runAi } = require('./_ai-engine');

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

function buildLocalPrepBrief(input) {
  const first = input.candidateName ? input.candidateName.split(/\s+/)[0] : 'Candidate';
  const role = input.roleTitle || 'Technical Specialist';
  const clientLabel = input.hideClientName ? 'our enterprise client' : (input.clientName || 'our client');
  const skills = String(input.mandateSkills || input.candidateSkills || 'core stack')
    .split(/[,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const top1 = skills[0] || 'Core Architecture';
  const top2 = skills[1] || 'Production Delivery';
  const top3 = skills[2] || 'Troubleshooting & Scale';

  return {
    roleFocus: `For this ${input.interviewRound} with ${clientLabel}, the panel will verify hands-on ownership in ${skills.slice(0, 4).join(', ') || role} rather than textbook definitions. Expect deep follow-ups on real production trade-offs, recent project architecture, and how quickly you can ramp up.`,
    likelyQuestions: [
      {
        topic: top1,
        question: `Walk us through the most complex production problem you solved recently using ${top1}. What broke, and what exact fix did you ship?`,
        whatPanelLooksFor: 'Clear root-cause thinking, metrics/impact, and hands-on ownership ("I built" vs "we did").',
        watchOut: 'Avoid giving a high-level 10-minute overview without concrete technical decisions.'
      },
      {
        topic: top2,
        question: `How have you structured ${top2} alongside ${top1} in your last project, and what trade-offs did you have to manage?`,
        whatPanelLooksFor: 'Real architectural judgment, scalability awareness, and edge-case handling.',
        watchOut: 'Do not claim tools you only observed — stay grounded in what you personally touched.'
      },
      {
        topic: top3,
        question: `If you join on Day 1 and inherit a brittle ${top3} workflow with tight deadlines, how would you triage your first 2 weeks?`,
        whatPanelLooksFor: 'Structured onboarding discipline, risk prioritization, and low-ego collaboration.',
        watchOut: 'Avoid criticizing past teams; focus on measurable stabilization steps.'
      },
      {
        topic: 'Code / Design Review & Quality',
        question: `Tell us about a time a production change or deliverable went sideways. How did you detect it and prevent recurrence?`,
        whatPanelLooksFor: 'Accountability, testing/validation habits, and calm communication under pressure.',
        watchOut: 'Never say "nothing has ever gone wrong in my projects."'
      },
      {
        topic: 'Cross-Team Delivery',
        question: `How do you handle unclear requirements or shifting priorities from product/project stakeholders mid-sprint?`,
        whatPanelLooksFor: 'Proactive clarification, written alignment, and deadline transparency.',
        watchOut: 'Keep the answer brief (90 seconds) using a real example.'
      },
      {
        topic: 'Logistics & Role Alignment',
        question: `Why does this ${role} engagement (${input.engagementType || input.market}) fit your next step right now?`,
        whatPanelLooksFor: 'Genuine commitment to the work model, rate/budget alignment, and clean availability.',
        watchOut: 'Keep compensation and contract logistics aligned with what you already confirmed with SI IT Consulting.'
      }
    ],
    gapDefenseTips: [
      'Use the 90-second STAR structure (Situation, Action, Measurable Result) — stop talking once you land the outcome so the interviewer can probe.',
      'If asked about a secondary tool you have lighter hands-on depth in, acknowledge it directly and pivot to the closest equivalent you shipped in production.',
      'Keep camera steady, good lighting, clear audio, and avoid reading off notes — panels immediately reward natural, direct answers.'
    ],
    smartQuestionsToAsk: [
      `What does a strong first 60 days look like for the person stepping into this ${role} seat?`,
      `What is the biggest technical or delivery bottleneck your team wants solved first?`,
      `How does the team measure success and handle collaboration across stakeholders?`
    ],
    whatsappPrepMsg: `Hi ${first}, quick prep checklist for your ${input.interviewRound} for ${role}:\n\n1. Focus Areas: ${skills.slice(0, 4).join(', ') || role} — keep 2 concrete production examples ready with numbers.\n2. Format: Keep answers crisp (60–90 sec) using real "I built / I fixed" ownership.\n3. Tech Check: Join 5 mins early, clean audio & camera on.\n4. Closing: Ask what a great first 60 days looks like.\n\nCall me right after the round for a 2-min debrief — all the best!\n- ${input.recruiterName || 'SI IT Consulting Team'}`
  };
}

function buildLocalOfferShield(input) {
  const first = input.candidateName ? input.candidateName.split(/\s+/)[0] : 'the candidate';
  const role = input.roleTitle || 'this role';
  const market = input.market || 'USA';
  const riskText = `${input.joiningRisk || ''} ${input.workAuth || ''} ${input.riskNotes || ''} ${input.notes || ''}`.toLowerCase();

  let riskLevel = 'Low';
  if (/red|counter|competing|offer|90\s*days|no buyout/i.test(riskText)) riskLevel = 'High';
  else if (/amber|60\s*days|relocat|h1b|noc|hesitant/i.test(riskText)) riskLevel = 'Moderate';

  const marketWatch = /india/i.test(market)
    ? 'India notice-period shopping & retention counter-offers (verify resignation email + LWD confirmation within 48h of offer).'
    : (/dubai|uae/i.test(market)
      ? 'UAE NOC release, visa cancellation timing, and end-of-service clearance.'
      : 'US competing vendor submittals, H1B/W2/C2C onboarding docs, and last-minute rate shopping.');

  return {
    riskLevel,
    riskSummary: `Current fall-off risk is ${riskLevel}. Primary watch area for ${market}: ${marketWatch}${input.riskNotes ? ' Logged note: ' + input.riskNotes : ''}`,
    preCloseQuestions: [
      `If ${input.hideClientName ? 'the client' : (input.clientName || 'the client')} releases the offer at ${input.expectedRate || 'our confirmed rate'} this week, is there anything that would stop you from signing within 24 hours?`,
      `Who else is part of this decision (spouse, family, current employer/vendor)? Have you already aligned with them on the ${input.location || 'work model'} and start timeline?`,
      `When you put in your resignation / notice, if your current manager matches or beats this offer by 10–15% on the spot, how will you handle that conversation?`,
      `Are you in final rounds or holding any other offers right now? Let's put them on the table honestly so we don't get surprised later.`,
      `What exact documents or approvals (${/india/i.test(market) ? 'relieving letter, buyout approval' : (/dubai|uae/i.test(market) ? 'NOC, Emirates ID, visa status' : 'RTR, MSA/COI or W2/I-9 & visa transfer docs')}) do we need ready today so onboarding doesn't slip?`
    ],
    counterOfferScript: `"${first}, before you resign, let's role-play one thing that happens in 70% of good hires. The moment you hand in notice, your current manager may panic and offer you a sudden raise or remote flexibility to keep you. Remember why you took our call in the first place — counter-offers fix payroll for 30 days, not the real growth or project reason you wanted to leave, and trust rarely goes back to 100%. When that happens, keep your resignation polite and firm: 'I appreciate everything here, I've already given my commitment and signed, so let's focus on a smooth handover.' Does that feel comfortable to you?"`,
    touchpoints: [
      {
        timing: 'Offer Day (Day 0)',
        goal: 'Lock verbal + written acceptance before candidate tells current boss',
        message: `Congrats ${first}! Offer for ${role} is out at ${input.expectedRate || 'our agreed terms'}. Let's hop on a quick 5-min call to review every line together before you submit notice.`
      },
      {
        timing: 'Resignation Check (Day 2–3)',
        goal: 'Confirm notice submitted + exact Last Working Day (LWD)',
        message: `Hi ${first}, checking in — how did the resignation conversation go? Drop me a quick line once your exact Last Working Day is confirmed so we lock your onboarding kickoff.`
      },
      {
        timing: 'Mid-Notice Warm-Up (Halfway)',
        goal: 'Spot hidden counter-offers or competing interviews early',
        message: `Hey ${first}, hope handover is going smoothly! The team is excited to have you start on ${role}. Any questions on Day-1 logistics, laptop/access, or anything from your current exit?`
      },
      {
        timing: 'T-3 Days Before Joining',
        goal: 'Eliminate Day-1 no-show / ghosting risk',
        message: `Hi ${first}, 3 days to go for your ${role} kickoff! Confirming you're all set with onboarding details and start-time logistics. Ping me if you need anything at all before Monday.`
      }
    ]
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || 'prep_brief').trim();

    const input = {
      candidateName: String(body.candidateName || '').trim(),
      roleTitle: String(body.roleTitle || '').trim(),
      clientName: String(body.clientName || '').trim(),
      hideClientName: body.hideClientName !== false,
      market: String(body.market || 'USA').trim(),
      location: String(body.location || '').trim(),
      engagementType: String(body.engagementType || '').trim(),
      mandateSkills: String(body.mandateSkills || '').trim(),
      candidateSkills: String(body.candidateSkills || '').trim(),
      skillRatings: String(body.skillRatings || '').trim(),
      workAuth: String(body.workAuth || '').trim(),
      expectedRate: String(body.expectedRate || '').trim(),
      joiningRisk: String(body.joiningRisk || 'Green').trim(),
      riskNotes: String(body.riskNotes || '').trim(),
      notes: String(body.notes || '').trim().slice(0, 2500),
      interviewRound: String(body.interviewRound || 'Round 1: Technical Screen').trim(),
      extraContext: String(body.extraContext || '').trim().slice(0, 1200),
      recruiterName: String(body.recruiterName || 'SI IT Consulting Team').trim()
    };

    if (!input.roleTitle && !input.candidateName) {
      return res.status(400).json({ ok: false, message: 'Select a candidate or enter Role Title first.' });
    }

    // =========================================================================
    // ACTION 1: CANDIDATE INTERVIEW PREP BRIEF
    // =========================================================================
    if (action === 'prep_brief') {
      const clientDisplay = input.hideClientName ? 'Confidential Client (DO NOT mention client company name)' : (input.clientName || 'Client');

      const promptText = `You are a Senior Technical Interview Coach at SI IT Consulting & Staffing (serving USA, Dubai/UAE, and India).
Create a sharp, practical, candidate-facing Interview Prep Brief tailored to this exact candidate and mandate so they perform cleanly and pass the round.

CONTEXT:
- Candidate Name: ${input.candidateName || 'Candidate'}
- Target Role: ${input.roleTitle || 'Technical Specialist'}
- Client Name Policy: ${clientDisplay}
- Market & Location: ${input.market} | ${input.location || 'Not specified'}
- Engagement Terms: ${input.engagementType || 'Not specified'}
- Interview Round: ${input.interviewRound}
- Mandate Must-Have Skills: ${input.mandateSkills || 'Not specified'}
- Candidate Skills: ${input.candidateSkills || 'Not specified'}
- Candidate Skill Ratings: ${input.skillRatings || 'Not specified'}
- Recruiter Calibration Notes: ${input.notes || 'None'}
- Extra Interview Focus / Panel Notes: ${input.extraContext || 'None'}
- Recruiter Sign-off: ${input.recruiterName}

RULES:
1. ${input.hideClientName ? 'STRICTLY NEVER mention the client company name anywhere in the output.' : 'You may reference the client name naturally.'}
2. Identify real gaps between Mandate Skills and Candidate Skills/Ratings and build questions + honest gap-defense advice around them.
3. Questions must be realistic, hands-on production/scenario questions for "${input.interviewRound}" — NOT generic textbook trivia.
4. Keep prose crisp, warm, natural, and motivating (no robotic AI fluff).
5. "whatsappPrepMsg" must be 70–110 words, formatted cleanly for WhatsApp/SMS.

Return STRICT JSON only:
{
  "roleFocus": "2-3 crisp sentences on what the panel is really testing in this round",
  "likelyQuestions": [
    {
      "topic": "Short Skill / Area Tag",
      "question": "Realistic interview question the panel is likely to ask",
      "whatPanelLooksFor": "1 concise sentence on what separates a strong answer from a weak one",
      "watchOut": "1 concise red-flag pitfall to avoid"
    }
  ],
  "gapDefenseTips": ["3 crisp tactical tips tailored to this candidate's profile & gaps"],
  "smartQuestionsToAsk": ["3 sharp questions the candidate should ask the interviewer"],
  "whatsappPrepMsg": "70-110 word ready-to-send WhatsApp/SMS prep message signed off by recruiter"
}`;

      const aiRes = await runAi({
        prompt: promptText,
        json: true,
        temperature: 0.35,
        maxTokens: 2000,
        timeoutMs: 7000,
        totalBudgetMs: 16000
      });

      const d = aiRes.ok && aiRes.data && Array.isArray(aiRes.data.likelyQuestions) ? aiRes.data : null;
      if (!d) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          model: 'Local Interview Coach',
          brief: buildLocalPrepBrief(input)
        });
      }

      return res.status(200).json({
        ok: true,
        mode: 'ai',
        model: aiRes.model,
        brief: {
          roleFocus: String(d.roleFocus || ''),
          likelyQuestions: d.likelyQuestions.slice(0, 6).map(q => ({
            topic: String(q.topic || 'Core Skill'),
            question: String(q.question || ''),
            whatPanelLooksFor: String(q.whatPanelLooksFor || ''),
            watchOut: String(q.watchOut || '')
          })).filter(q => q.question),
          gapDefenseTips: (Array.isArray(d.gapDefenseTips) ? d.gapDefenseTips : []).map(String).filter(Boolean).slice(0, 4),
          smartQuestionsToAsk: (Array.isArray(d.smartQuestionsToAsk) ? d.smartQuestionsToAsk : []).map(String).filter(Boolean).slice(0, 4),
          whatsappPrepMsg: String(d.whatsappPrepMsg || '')
        }
      });
    }

    // =========================================================================
    // ACTION 2: OFFER PRE-CLOSE & COUNTER-OFFER / FALL-OFF SHIELD
    // =========================================================================
    if (action === 'offer_shield') {
      const promptText = `You are a Principal Staffing Account Director & Offer-Closing Specialist at SI IT Consulting & Staffing (operating across USA W2/C2C/1099/C2H, Dubai/UAE, and India).
Build an internal Recruiter Offer-Closing & Counter-Offer / Fall-Off Shield playbook for this specific candidate so the placement actually starts on Day 1 without ghosting, backout, or counter-offer loss.

CANDIDATE & DEAL PROFILE:
- Candidate Name: ${input.candidateName || 'Candidate'}
- Role: ${input.roleTitle || 'Target Role'}
- Market & Location: ${input.market} | ${input.location || 'Not specified'}
- Engagement Terms: ${input.engagementType || 'Not specified'}
- Work Auth / Notice / Visa: ${input.workAuth || 'Not specified'}
- Expected Rate / CTC: ${input.expectedRate || 'Not specified'}
- Current Joining Risk Tag: ${input.joiningRisk}
- Logged Risk Notes: ${input.riskNotes || 'None'}
- Recruiter Calibration Notes: ${input.notes || 'None'}
- Extra Closing Context: ${input.extraContext || 'None'}

MARKET-SPECIFIC REALITIES TO FACTOR IN:
- USA: Competing vendor submissions, rate bumps, W2 vs C2C/1099 confusion, H1B transfer/EAD paperwork, background/drug check delays.
- Dubai / UAE: Employer NOC release, visa cancellation/grace period, housing/relocation timing, EOSB settlement.
- India: 60-90 day notice period offer-shopping, retention counter-offers on resignation day, buyout ambiguity, relieving letter risk.

Return STRICT JSON only:
{
  "riskLevel": "High | Moderate | Low",
  "riskSummary": "2-3 crisp sentences diagnosing the real fall-off/counter-offer risk for this specific candidate",
  "preCloseQuestions": [
    "5 sharp, natural verbal questions the recruiter MUST ask before offer release to expose hidden blockers"
  ],
  "counterOfferScript": "A natural 80-120 word word-for-word verbal script to inoculate the candidate against a counter-offer BEFORE they resign",
  "touchpoints": [
    {
      "timing": "e.g., Offer Day (Day 0)",
      "goal": "Short tactical objective",
      "message": "30-50 word natural WhatsApp/SMS check-in message"
    }
  ]
}`;

      const aiRes = await runAi({
        prompt: promptText,
        json: true,
        temperature: 0.35,
        maxTokens: 1800,
        timeoutMs: 7000,
        totalBudgetMs: 16000
      });

      const d = aiRes.ok && aiRes.data && Array.isArray(aiRes.data.preCloseQuestions) ? aiRes.data : null;
      if (!d) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          model: 'Local Closing Playbook',
          shield: buildLocalOfferShield(input)
        });
      }

      const lvl = ['High', 'Moderate', 'Low'].includes(d.riskLevel) ? d.riskLevel : 'Moderate';
      return res.status(200).json({
        ok: true,
        mode: 'ai',
        model: aiRes.model,
        shield: {
          riskLevel: lvl,
          riskSummary: String(d.riskSummary || ''),
          preCloseQuestions: d.preCloseQuestions.map(String).filter(Boolean).slice(0, 6),
          counterOfferScript: String(d.counterOfferScript || ''),
          touchpoints: (Array.isArray(d.touchpoints) ? d.touchpoints : []).slice(0, 5).map(t => ({
            timing: String(t.timing || ''),
            goal: String(t.goal || ''),
            message: String(t.message || '')
          })).filter(t => t.message)
        }
      });
    }

    return res.status(400).json({ ok: false, message: 'Unknown action.' });
  } catch (err) {
    return res.status(200).json({ ok: false, message: safeErr(err.message) || 'Interview Shield failed.' });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
