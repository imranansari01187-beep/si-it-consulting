// Vercel Serverless Function: AI VMS / Blind Branded Resume Re-Formatter
// Strips all PII & legacy vendor watermarks, aligns executive summary & skills matrix
// to target mandate without fabricating experience.
// Powered by Shared Bulletproof Engine (Gemini + Groq Failover)

const { runAi } = require('./_ai-engine');

function safeErr(msg) {
  return String(msg || 'error')
    .replace(/key=[^\s&)"']+/gi, 'key=***')
    .slice(0, 90);
}

function scrubPiiWithStats(rawText) {
  let text = String(rawText || '');
  let emails = 0;
  let phones = 0;
  let links = 0;

  text = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, () => {
    emails++;
    return '[EMAIL REDACTED]';
  });

  text = text.replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|linktr\.ee)\/[^\s,;)>]+/gi, () => {
    links++;
    return '[PROFILE LINK REDACTED]';
  });

  text = text.replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 15) {
      phones++;
      return '[PHONE REDACTED]';
    }
    return match;
  });

  return {
    cleanedText: text,
    stats: { emails, phones, links, total: emails + phones + links }
  };
}

function sanitizeOut(str) {
  return String(str || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '')
    .replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com)\/[^\s,;)>]+/gi, '')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g, (m) => {
      const d = m.replace(/\D/g, '');
      return d.length >= 10 && d.length <= 15 ? '' : m;
    })
    .trim();
}

function formatDisplayName(fullName, candidateId, displayMode) {
  const clean = String(fullName || '').replace(/[^a-zA-Z\s.-]/g, '').trim();
  const idTag = candidateId ? String(candidateId).trim() : 'SI-VETTED';
  if (!clean) return `Candidate (${idTag})`;
  if (displayMode === 'vms_name') return clean;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return `${parts[0]} (${idTag})`;
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}. (${idTag})`;
}

function buildLocalFallback(cleanedText, input, displayName) {
  const lines = cleanedText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const bulletLines = lines
    .filter(l => l.length > 25 && !/\[.*REDACTED.*\]/.test(l))
    .slice(0, 12);

  const skillList = String(input.mandateSkills || '')
    .split(/[,;]+/)
    .map(s => s.trim())
    .filter(Boolean);

  return {
    displayName,
    headline: input.mandateTitle || 'Technical & Engineering Specialist',
    locationBadge: input.location || input.mandateMarket || 'Available on Request',
    workAuthBadge: input.workAuth || 'Verified by SI IT Consulting',
    experienceYears: 'Verified',
    executiveSummary: `Experienced ${input.mandateTitle || 'technical'} professional pre-screened by SI IT Consulting & Staffing. Core background aligns with ${input.mandateSkills || 'enterprise delivery requirements'}. All personal contact identifiers have been redacted for blind client evaluation.`,
    coreCompetencies: [
      {
        category: 'Target Stack & Core Skills',
        items: skillList.length ? skillList : ['Refer to experience highlights below']
      }
    ],
    jdAlignment: skillList.slice(0, 6).map(sk => ({
      skill: sk,
      matchLevel: new RegExp(sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(cleanedText) ? 'Strong' : 'Review',
      evidence: new RegExp(sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(cleanedText)
        ? 'Present in candidate resume text'
        : 'Confirm depth during technical round'
    })),
    experience: [
      {
        role: input.mandateTitle || 'Professional Experience Highlights',
        company: 'Extracted Career History',
        duration: 'See Details',
        location: input.location || '',
        bullets: bulletLines.length ? bulletLines : ['Please review original resume or retry AI formatting for full timeline parsing.']
      }
    ],
    education: [],
    certifications: [],
    redactionNotes: 'Personal contacts stripped via SI IT local fallback scrubber.'
  };
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawResume = String(body.resumeText || '').trim().slice(0, 16000);

    if (rawResume.length < 40) {
      return res.status(400).json({ ok: false, message: 'Upload a PDF/DOCX resume or paste at least a few lines of resume text.' });
    }

    const input = {
      candidateName: String(body.candidateName || '').trim(),
      candidateId: String(body.candidateId || '').trim(),
      location: String(body.location || '').trim(),
      workAuth: String(body.workAuth || '').trim(),
      rate: String(body.rate || '').trim(),
      mandateTitle: String(body.mandateTitle || '').trim(),
      mandateMarket: String(body.mandateMarket || 'USA').trim(),
      mandateSkills: String(body.mandateSkills || '').trim(),
      engagementType: String(body.engagementType || '').trim(),
      displayMode: body.displayMode === 'vms_name' ? 'vms_name' : 'blind'
    };

    const { cleanedText, stats } = scrubPiiWithStats(rawResume);
    const displayName = formatDisplayName(input.candidateName, input.candidateId, input.displayMode);

    const promptText = `You are a Principal VMS & Blind Resume Formatter at SI IT Consulting & Staffing (serving USA, Dubai/UAE, and India enterprise clients).
Reformat the candidate's raw resume below into a crisp, client-ready, ATS/VMS-compliant structured JSON resume on SI IT Consulting's blind submittal standard.

TARGET MANDATE CONTEXT:
- Target Role: ${input.mandateTitle || 'General Technical Role'}
- Market: ${input.mandateMarket}
- Engagement Terms: ${input.engagementType || 'Not specified'}
- Must-Have Skills: ${input.mandateSkills || 'Extract from resume'}
- Candidate City/Region (if known): ${input.location || 'Extract city/state only — NO street address'}
- Candidate Work Auth / Notice: ${input.workAuth || 'Not specified'}

STRICT COMPLIANCE & INTEGRITY RULES:
1. ZERO FABRICATION: NEVER invent companies, job titles, dates, metrics, degrees, certifications, or skills not actually present in the candidate's resume text.
2. COMPLETE PII REDACTION: Output MUST contain ZERO email addresses, ZERO phone/WhatsApp numbers, ZERO street/zip addresses (City + State/Country only), ZERO LinkedIn/GitHub/portfolio URLs, ZERO date of birth, ZERO passport/SSN/visa numbers, and ZERO legacy staffing agency headers or footers.
3. EXECUTIVE SUMMARY: Write a sharp 3–4 sentence executive summary tailored to the Target Role, grounded strictly in the candidate's real background. Natural professional English, zero buzzword fluff.
4. CORE COMPETENCIES: Group the candidate's REAL skills into 3–5 clean categories (e.g., "Cloud & Infrastructure", "Languages & Frameworks", "Data / BIM Tools", "Compliance & Delivery").
5. JD ALIGNMENT MATRIX: If Must-Have Skills are given, map up to 6 key mandate skills against the candidate's resume with honest matchLevel ("Strong", "Moderate", or "Gap") and a crisp 6–12 word factual evidence note.
6. WORK EXPERIENCE: Preserve exact chronological history (most recent first) with real company names, titles, dates, and 3–6 crisp, clean, impact-focused bullet points per role (rewritten cleanly for readability without changing factual scope).
7. Also extract "candidateDetectedName" (from resume if user didn't supply one) ONLY so our system can build the anonymized display name; do NOT put full personal contacts anywhere else.

CANDIDATE RESUME TEXT (PRE-SCRUBBED):
${cleanedText}

Return STRICT JSON only:
{
  "candidateDetectedName": "",
  "headline": "Crisp role headline (e.g., Senior AWS Cloud & DevOps Engineer)",
  "locationBadge": "City, State/Country only",
  "experienceYears": "e.g., 8+ Years",
  "executiveSummary": "3-4 crisp factual sentences aligned to target role",
  "coreCompetencies": [
    { "category": "Category Name", "items": ["Skill 1", "Skill 2"] }
  ],
  "jdAlignment": [
    { "skill": "Required Skill", "matchLevel": "Strong | Moderate | Gap", "evidence": "Short factual evidence from resume" }
  ],
  "experience": [
    {
      "role": "Job Title",
      "company": "Company Name",
      "duration": "Mon YYYY - Mon YYYY",
      "location": "City, Country",
      "bullets": ["Clean factual achievement bullet 1", "Bullet 2"]
    }
  ],
  "education": [
    { "degree": "Degree Name", "institution": "University / Institute", "year": "YYYY" }
  ],
  "certifications": ["Cert 1", "Cert 2"],
  "redactionNotes": "1 short line noting what PII/vendor artifacts were removed"
}`;

    const aiRes = await runAi({
      prompt: promptText,
      json: true,
      temperature: 0.2,
      maxTokens: 3200,
      timeoutMs: 8500,
      totalBudgetMs: 18000
    });

    const d = aiRes.ok && aiRes.data && Array.isArray(aiRes.data.experience) ? aiRes.data : null;

    if (!d) {
      return res.status(200).json({
        ok: true,
        mode: 'local',
        model: 'Local Blind Scrubber',
        piiStats: stats,
        formatted: buildLocalFallback(cleanedText, input, displayName)
      });
    }

    const finalName = formatDisplayName(
      input.candidateName || d.candidateDetectedName || '',
      input.candidateId,
      input.displayMode
    );

    const formatted = {
      displayName: finalName,
      headline: sanitizeOut(d.headline || input.mandateTitle || 'Technical Specialist'),
      locationBadge: sanitizeOut(d.locationBadge || input.location || input.mandateMarket),
      workAuthBadge: sanitizeOut(input.workAuth || 'Verified by SI IT Consulting'),
      experienceYears: sanitizeOut(d.experienceYears || ''),
      executiveSummary: sanitizeOut(d.executiveSummary || ''),
      coreCompetencies: (Array.isArray(d.coreCompetencies) ? d.coreCompetencies : [])
        .map(g => ({
          category: sanitizeOut(g.category || 'Core Skills'),
          items: (Array.isArray(g.items) ? g.items : []).map(sanitizeOut).filter(Boolean)
        }))
        .filter(g => g.items.length > 0),
      jdAlignment: (Array.isArray(d.jdAlignment) ? d.jdAlignment : [])
        .slice(0, 8)
        .map(row => ({
          skill: sanitizeOut(row.skill || ''),
          matchLevel: ['Strong', 'Moderate', 'Gap'].includes(row.matchLevel) ? row.matchLevel : 'Moderate',
          evidence: sanitizeOut(row.evidence || '')
        }))
        .filter(r => r.skill),
      experience: (Array.isArray(d.experience) ? d.experience : [])
        .map(exp => ({
          role: sanitizeOut(exp.role || 'Role'),
          company: sanitizeOut(exp.company || 'Organization'),
          duration: sanitizeOut(exp.duration || ''),
          location: sanitizeOut(exp.location || ''),
          bullets: (Array.isArray(exp.bullets) ? exp.bullets : []).map(sanitizeOut).filter(Boolean)
        }))
        .filter(e => e.role || e.bullets.length),
      education: (Array.isArray(d.education) ? d.education : [])
        .map(ed => ({
          degree: sanitizeOut(ed.degree || ''),
          institution: sanitizeOut(ed.institution || ''),
          year: sanitizeOut(ed.year || '')
        }))
        .filter(ed => ed.degree || ed.institution),
      certifications: (Array.isArray(d.certifications) ? d.certifications : [])
        .map(sanitizeOut)
        .filter(Boolean),
      redactionNotes: sanitizeOut(d.redactionNotes || 'All personal contact details and third-party vendor identifiers redacted.')
    };

    return res.status(200).json({
      ok: true,
      mode: 'ai',
      model: aiRes.model,
      piiStats: stats,
      formatted
    });
  } catch (err) {
    return res.status(200).json({ ok: false, message: safeErr(err.message) || 'Resume Formatter failed.' });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
