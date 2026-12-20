// Vercel Serverless Function: AI Recruiter Copilot
// Actions: 1) parse_notes (Voice/Rough Hinglish-English -> Structured Candidate Fields)
//          2) outreach_kit (LinkedIn Connect, InMail, Cold Email, WhatsApp/SMS, Day-2 & Day-5 Follow-ups)
//          3) rebuttal (Live Call Verbal Script + Copy-Paste Reply + Negotiation Angle)
// Powered by Shared Bulletproof Engine (Gemini + Groq Failover)

const { runAi } = require('./_ai-engine');

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

function buildLocalParsedNotes(raw, mandate) {
  const txt = String(raw || '').trim();
  const emailMatch = txt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = txt.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/);
  const rateMatch = txt.match(/(\$\s?\d+(?:\.\d+)?(?:\s?[-–]\s?\$?\d+)?\s?(?:\/hr|hr|k|K)?|\b\d+(?:\.\d+)?\s?(?:LPA|lpa|lakhs?|AED\s?[\d,]+))/i);

  const authHits = [];
  if (/\busc\b|us citizen/i.test(txt)) authHits.push('USC');
  if (/\bgc\b|green card/i.test(txt)) authHits.push('Green Card (GC)');
  if (/gc-?ead/i.test(txt)) authHits.push('GC-EAD');
  if (/h1b/i.test(txt)) authHits.push('H1B');
  if (/h4-?ead/i.test(txt)) authHits.push('H4-EAD');
  if (/l2-?ead/i.test(txt)) authHits.push('L2-EAD');
  if (/opt|stem-?opt/i.test(txt)) authHits.push('OPT / STEM-OPT');
  if (/golden visa/i.test(txt)) authHits.push('UAE Golden Visa');
  if (/residence visa|noc/i.test(txt)) authHits.push('UAE Residence Visa (NOC)');
  if (/\bw2\b/i.test(txt)) authHits.push('W2');
  if (/\bc2c\b/i.test(txt)) authHits.push('C2C');
  if (/\b1099\b/i.test(txt)) authHits.push('1099');
  if (/\bc2h\b|contract[- ]to[- ]hire/i.test(txt)) authHits.push('C2H');
  const noticeMatch = txt.match(/(\bimmediate\b|\d+\s*(?:days?|weeks?|months?)\s*notice|\d+\s*(?:days?|weeks?))/i);
  if (noticeMatch) authHits.push(noticeMatch[0]);

  let risk = 'Green';
  const riskNotes = [];
  if (/offer|competing|counter|proxy|lag|camera/i.test(txt)) {
    risk = 'Red';
    riskNotes.push('Competing offer, counter-offer, or verification risk flagged during call.');
  } else if (/60\s*days|90\s*days|no buyout|relocat|hybrid|onsite issue|hesitant/i.test(txt)) {
    risk = 'Amber';
    riskNotes.push('Notice period, relocation, or work-model flexibility needs closer pre-closing.');
  } else {
    riskNotes.push('Availability, rate alignment, and joining intent look stable.');
  }

  const cleanedNotes = txt
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g, m => (m.replace(/\D/g, '').length >= 10 ? '[REDACTED]' : m));

  return {
    candidate_name: '',
    candidate_email: emailMatch ? emailMatch[0].toLowerCase() : '',
    candidate_phone: phoneMatch && phoneMatch[0].replace(/\D/g, '').length >= 10 ? phoneMatch[0].trim() : '',
    location: '',
    work_auth: [...new Set(authHits)].join(' • '),
    expected_rate: rateMatch ? rateMatch[0].trim() : '',
    skills: mandate.skills || '',
    skill_ratings: '',
    joining_risk: risk,
    risk_notes: riskNotes.join(' '),
    notes: `Screening Calibration (${mandate.roleTitle || 'Target Role'}):\n${cleanedNotes.slice(0, 420)}`
  };
}

function buildLocalOutreach(input) {
  const first = input.candidateName ? input.candidateName.split(/\s+/)[0] : 'there';
  const role = input.roleTitle || 'Technical Specialist';
  const loc = input.location || input.market || 'Target Location';
  const rate = input.rate || 'Competitive Market Rate';
  const eng = input.engagementType || 'Contract / Full-Time';
  const auth = input.workAuth || 'Authorized Talent';
  const skills = input.skills || 'core domain skills';
  const hook = input.candidateHook ? ` Noticed your background in ${input.candidateHook}.` : '';
  const sender = input.recruiterName || 'SI IT Consulting & Staffing';

  const liConn = `Hi ${first}, hiring a ${role} (${loc} | ${eng} | ${rate}).${hook} Would love to connect and share quick details if you are open.`;

  return {
    linkedinConnect: liConn.slice(0, 290),
    linkedinInmail: `Hi ${first},\n\nReaching out directly — we have an active client mandate for a ${role} in ${loc} (${eng} | Budget: ${rate} | Auth: ${auth}).${hook}\n\nKey stack: ${skills}.\n\nAre you open to a quick 10-minute calibration call today or tomorrow? Happy to share the full JD and client timeline right away.\n\nBest,\n${sender}`,
    coldEmail: {
      subject: `${role} — ${loc} (${eng} | ${rate})`,
      body: `Hi ${first},\n\nWe are actively shortlisting for a ${role} mandate in ${loc}.${hook}\n\nQuick Snapshot:\n- Engagement: ${eng}\n- Target Budget / Rate: ${rate}\n- Work Auth: ${auth}\n- Core Stack: ${skills}\n\nOur client is reviewing shortlists this week with fast interview turnarounds. Reply with your updated resume and a good 10-minute window to connect, or let me know if you'd like the full JD first.\n\nBest regards,\n${sender}\nSI IT Consulting & Staffing`
    },
    whatsappSms: `Hi ${first}, ${sender} from SI IT Consulting. Hiring for ${role} (${loc} | ${eng} | ${rate}). Key skills: ${skills}. Open for a quick 5-min call today?`,
    followUpDay2: `Hi ${first}, quick bump on the ${role} role (${loc} | ${rate}). Client is locking initial interview slots this week — worth a 5-min chat before we close this batch?`,
    followUpDay5: `Hi ${first}, last note on the ${role} (${loc}) role so I don't clutter your inbox. If the timing or rate isn't right, no worries at all — let me know what target role/rate you'd move for and I'll keep you posted.`
  };
}

function buildLocalRebuttal(input) {
  const obj = String(input.objection || '').toLowerCase();
  const role = input.roleTitle || 'this role';
  const rate = input.rate || 'the current band';
  const eng = input.engagementType || 'the mandate terms';

  if (/rate|salary|budget|low|pay|ctc/i.test(obj)) {
    return {
      verbalScript: `Totally fair, I respect your target rate. Right now the client band is around ${rate} (${eng}), and I don't want to under-sell your profile. If your hands-on match is 9/10 on their top 3 skills, let me submit you with a clear rate justification note — what is the realistic floor where you'd actually say yes to an interview?`,
      whatsappEmailReply: `Appreciate your transparency on compensation. The current client band for ${role} is ${rate} (${eng}), though they occasionally stretch for standout hands-on profiles. If we present your exact rate upfront with a strong technical calibration summary, would you be open to exploring it at your floor number?`,
      negotiationAngle: 'Separate "ideal wish rate" from "walk-away floor", confirm tax term (W2 vs C2C/1099), and never submit without locking the exact number in writing.'
    };
  }
  if (/remote|onsite|hybrid|commute|relocat/i.test(obj)) {
    return {
      verbalScript: `Makes complete sense — commute and flexibility matter. Right now the hiring manager is asking for ${input.location || 'onsite/hybrid presence'} for team ramp-up. If we check whether they can offer extra hybrid flexibility after the first 60 days or a slight rate bump to cover travel, would that make it worth a quick conversation?`,
      whatsappEmailReply: `Understood on the work-model preference. The client currently requires ${input.location || 'hybrid/onsite'} for ${role}, mainly during initial onboarding. Let me know if a slight rate adjustment or post-ramp hybrid flexibility would make this workable — otherwise I will flag you only for 100% remote roles going forward.`,
      negotiationAngle: 'Confirm whether remote is a hard dealbreaker before investing screening time; if hard no, tag them as a Silver Medalist for future remote mandates.'
    };
  }
  return {
    verbalScript: `I completely understand your concern, and I'd rather be 100% transparent upfront than waste your time. For ${role} (${rate}, ${eng}), let's clarify that exact point with the hiring lead before moving forward — if we can align on this, would you be comfortable taking a quick 15-minute intro round?`,
    whatsappEmailReply: `Thanks for flagging that upfront — appreciate the honesty. Let me check directly with the delivery lead on ${role} (${eng} | ${rate}) to see what flexibility we have on this point and get back to you quickly.`,
    negotiationAngle: 'Acknowledge the objection calmly, avoid defensive pushing, and ask one conditional closing question ("If we solve X, are you ready to move forward?").'
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || '').trim();

    // =========================================================================
    // ACTION 1: VOICE / MESSY CALL NOTES -> AUTO-FILL STRUCTURED CANDIDATE
    // =========================================================================
    if (action === 'parse_notes') {
      const rawNotes = String(body.rawNotes || '').trim().slice(0, 4500);
      if (!rawNotes) {
        return res.status(400).json({ ok: false, message: 'Paste rough call notes or record voice first.' });
      }

      const mandate = {
        roleTitle: String(body.roleTitle || '').trim(),
        market: String(body.market || 'USA').trim(),
        location: String(body.location || '').trim(),
        rate: String(body.rate || '').trim(),
        engagementType: String(body.engagementType || '').trim(),
        workAuth: String(body.workAuth || '').trim(),
        skills: String(body.skills || '').trim()
      };

      const promptText = `You are a Principal Technical Recruiting Operations Specialist at SI IT Consulting & Staffing (USA, Dubai/UAE, and India).
Convert the recruiter's messy call notes or voice transcript (may contain English, Hinglish, Hindi-English mix, or shorthand) into clean, structured ATS pipeline fields.

TARGET MANDATE CONTEXT:
- Role: ${mandate.roleTitle || 'Not specified'}
- Market: ${mandate.market}
- Location: ${mandate.location || 'Not specified'}
- Budget / Rate: ${mandate.rate || 'Not specified'}
- Engagement Terms: ${mandate.engagementType || 'Not specified'}
- Allowed Work Auth: ${mandate.workAuth || 'Open'}
- Required Skills: ${mandate.skills || 'Not specified'}

RECRUITER RAW NOTES / VOICE TRANSCRIPT:
${rawNotes}

STRICT EXTRACTION RULES:
1. NEVER invent candidate name, email, phone, or experience that is not in the notes. Leave empty string "" if not mentioned.
2. Normalize "work_auth" cleanly with visa + tax term + notice if mentioned (e.g., "H1B • C2C • 2 Weeks Notice", "USC • W2 • Immediate", "UAE Golden Visa • 30 Days", "Indian Citizen • 30 Days Notice").
3. Normalize "expected_rate" cleanly in local currency (e.g., "$72/hr C2C", "$65/hr W2", "AED 20,000/mo", "18 LPA").
4. Assess "joining_risk" honestly:
   - "Red": Competing offers, counter-offer risk, proxy/camera red flag, or refuses work model/rate.
   - "Amber": 60-90 day notice without confirmed buyout, relocation hesitation, or minor rate gap.
   - "Green": Clear notice/availability, rate aligned, strong intent.
5. "notes" MUST be a polished, natural, client-ready 3-4 line Technical Calibration Note in crisp professional English — ZERO email addresses, ZERO phone numbers, ZERO LinkedIn URLs, ZERO robotic buzzwords.
6. "skill_ratings" should be compact like "AWS: 9/10, Terraform: 8/10, Kubernetes: 6/10" based strictly on what notes indicate (or "" if no proficiency detail mentioned).

Return STRICT JSON only:
{
  "candidate_name": "",
  "candidate_email": "",
  "candidate_phone": "",
  "location": "",
  "work_auth": "",
  "expected_rate": "",
  "skills": "comma-separated core skills mentioned",
  "skill_ratings": "Skill: X/10, ...",
  "joining_risk": "Green | Amber | Red",
  "risk_notes": "1 crisp sentence on notice, buyout, offers, or relocation certainty",
  "notes": "Polished 3-4 line client-ready blind technical calibration summary"
}`;

      const aiRes = await runAi({
        prompt: promptText,
        json: true,
        temperature: 0.2,
        maxTokens: 1200,
        timeoutMs: 6000,
        totalBudgetMs: 14000
      });

      const d = aiRes.ok && aiRes.data && typeof aiRes.data === 'object' ? aiRes.data : null;
      if (!d) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          model: 'Local Smart Parser',
          parsed: buildLocalParsedNotes(rawNotes, mandate)
        });
      }

      const riskVal = ['Green', 'Amber', 'Red'].includes(d.joining_risk) ? d.joining_risk : 'Green';
      return res.status(200).json({
        ok: true,
        mode: 'ai',
        model: aiRes.model,
        parsed: {
          candidate_name: String(d.candidate_name || '').trim(),
          candidate_email: String(d.candidate_email || '').trim().toLowerCase(),
          candidate_phone: String(d.candidate_phone || '').trim(),
          location: String(d.location || '').trim(),
          work_auth: String(d.work_auth || '').trim(),
          expected_rate: String(d.expected_rate || '').trim(),
          skills: String(d.skills || '').trim(),
          skill_ratings: String(d.skill_ratings || '').trim(),
          joining_risk: riskVal,
          risk_notes: String(d.risk_notes || '').trim(),
          notes: String(d.notes || '').trim()
        }
      });
    }

    // =========================================================================
    // ACTION 2: MULTI-CHANNEL OUTREACH KIT
    // =========================================================================
    if (action === 'outreach_kit') {
      const input = {
        mandateId: String(body.mandateId || '').trim(),
        roleTitle: String(body.roleTitle || '').trim(),
        clientName: String(body.clientName || '').trim(),
        market: String(body.market || 'USA').trim(),
        location: String(body.location || '').trim(),
        rate: String(body.rate || '').trim(),
        engagementType: String(body.engagementType || '').trim(),
        workAuth: String(body.workAuth || '').trim(),
        skills: String(body.skills || '').trim(),
        candidateName: String(body.candidateName || '').trim(),
        candidateHook: String(body.candidateHook || '').trim(),
        recruiterName: String(body.recruiterName || 'SI IT Consulting Team').trim()
      };

      if (!input.roleTitle) {
        return res.status(400).json({ ok: false, message: 'Role Title is required to generate outreach.' });
      }

      const promptText = `You are a Top-1% Headhunter & Recruiting Copywriter at SI IT Consulting & Staffing (operating in USA, Dubai/UAE, and India).
Write a high-reply, zero-fluff Multi-Channel Candidate Outreach Kit for the mandate below.

MANDATE DETAILS:
- Role Title: ${input.roleTitle}
- Market: ${input.market}
- Location / Work Model: ${input.location || 'Not specified'}
- Rate / Budget: ${input.rate || 'Competitive'}
- Engagement / Tax Terms: ${input.engagementType || 'Not specified'}
- Work Authorization: ${input.workAuth || 'Open'}
- Core Skills: ${input.skills || 'Not specified'}
- Candidate First Name (optional): ${input.candidateName || '[First Name]'}
- Candidate Personalization Hook (optional): ${input.candidateHook || 'None'}
- Recruiter Sign-off: ${input.recruiterName}

COPYWRITING RULES:
1. Sound like a sharp, respectful peer recruiter — NEVER use "I hope this email finds you well", "exciting opportunity", "rockstar", "ninja", or spammy ALL CAPS.
2. Put concrete facts upfront: role, location/hybrid, tax term (W2/C2C/1099/C2H or Permanent), and rate/CTC band.
3. NEVER disclose confidential client name (${input.clientName ? 'keep client confidential / describe by domain only' : 'no client name needed'}).
4. "linkedinConnect" MUST be strictly under 285 characters (LinkedIn limit is 300).
5. "whatsappSms" must be short, crisp (35-55 words), natural for WhatsApp or US SMS.
6. "followUpDay2" and "followUpDay5" must be short, human bumps that get replies without begging.

Return STRICT JSON only:
{
  "linkedinConnect": "Under 285 chars connection note",
  "linkedinInmail": "75-110 word direct LinkedIn DM / InMail",
  "coldEmail": {
    "subject": "Crisp specific subject line with role + location/rate",
    "body": "100-145 word scannable cold email with bullets and easy CTA"
  },
  "whatsappSms": "35-55 word punchy WhatsApp / SMS pitch",
  "followUpDay2": "25-45 word Day-2 follow-up bump",
  "followUpDay5": "25-45 word Day-5 polite breakup/door-open bump"
}`;

      const aiRes = await runAi({
        prompt: promptText,
        json: true,
        temperature: 0.45,
        maxTokens: 1600,
        timeoutMs: 6000,
        totalBudgetMs: 14000
      });

      const d = aiRes.ok && aiRes.data && dIsOutreach(aiRes.data) ? aiRes.data : null;
      if (!d) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          model: 'Local Outreach Engine',
          kit: buildLocalOutreach(input)
        });
      }

      return res.status(200).json({
        ok: true,
        mode: 'ai',
        model: aiRes.model,
        kit: {
          linkedinConnect: String(d.linkedinConnect || '').slice(0, 295),
          linkedinInmail: String(d.linkedinInmail || ''),
          coldEmail: {
            subject: String(d.coldEmail?.subject || `${input.roleTitle} (${input.location || input.market})`),
            body: String(d.coldEmail?.body || '')
          },
          whatsappSms: String(d.whatsappSms || ''),
          followUpDay2: String(d.followUpDay2 || ''),
          followUpDay5: String(d.followUpDay5 || '')
        }
      });
    }

    // =========================================================================
    // ACTION 3: LIVE OBJECTION REBUTTAL COPILOT
    // =========================================================================
    if (action === 'rebuttal') {
      const input = {
        objection: String(body.objection || '').trim().slice(0, 600),
        roleTitle: String(body.roleTitle || '').trim(),
        market: String(body.market || 'USA').trim(),
        location: String(body.location || '').trim(),
        rate: String(body.rate || '').trim(),
        engagementType: String(body.engagementType || '').trim(),
        workAuth: String(body.workAuth || '').trim(),
        skills: String(body.skills || '').trim()
      };

      if (!input.objection) {
        return res.status(400).json({ ok: false, message: 'Enter or select a candidate objection first.' });
      }

      const promptText = `You are a Principal Staffing Account Director & Negotiation Coach at SI IT Consulting & Staffing (USA, Dubai/UAE, India).
A candidate just raised an objection during screening or outreach. Give the recruiter an instant, diplomatic, high-trust rebuttal that protects agency margin and keeps the candidate engaged without sounding pushy.

MANDATE CONTEXT:
- Role: ${input.roleTitle || 'Target Role'}
- Market: ${input.market}
- Location: ${input.location || 'Not specified'}
- Rate / Budget: ${input.rate || 'Not specified'}
- Engagement / Tax Terms: ${input.engagementType || 'Not specified'}
- Allowed Work Auth: ${input.workAuth || 'Open'}
- Core Skills: ${input.skills || 'Not specified'}

CANDIDATE OBJECTION:
"${input.objection}"

RULES:
- Never lie or promise unapproved client rate hikes or remote exceptions.
- Sound calm, transparent, and consultative.
- Account for real market mechanics (US W2 vs C2C/1099 burden, VMS rules, UAE visa/NOC, India 60-90d notice & counter-offer traps).

Return STRICT JSON only:
{
  "verbalScript": "2-4 natural spoken sentences the recruiter can say live on the phone right now",
  "whatsappEmailReply": "50-85 word crisp written reply ready to copy-paste into WhatsApp, LinkedIn, or Email",
  "negotiationAngle": "1-2 sharp tactical sentences telling the recruiter what exact question to ask next or when to walk away"
}`;

      const aiRes = await runAi({
        prompt: promptText,
        json: true,
        temperature: 0.35,
        maxTokens: 1000,
        timeoutMs: 6000,
        totalBudgetMs: 14000
      });

      const d = aiRes.ok && aiRes.data && aiRes.data.verbalScript ? aiRes.data : null;
      if (!d) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          model: 'Local Rebuttal Playbook',
          rebuttal: buildLocalRebuttal(input)
        });
      }

      return res.status(200).json({
        ok: true,
        mode: 'ai',
        model: aiRes.model,
        rebuttal: {
          verbalScript: String(d.verbalScript || ''),
          whatsappEmailReply: String(d.whatsappEmailReply || ''),
          negotiationAngle: String(d.negotiationAngle || '')
        }
      });
    }

    return res.status(400).json({ ok: false, message: 'Unknown copilot action.' });
  } catch (err) {
    return res.status(200).json({ ok: false, message: safeErr(err.message) || 'Recruiter Copilot failed.' });
  }
}

function dIsOutreach(d) {
  return d && (d.linkedinConnect || d.linkedinInmail || d.coldEmail?.body);
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
