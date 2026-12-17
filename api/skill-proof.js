// Vercel Serverless Function: AI Anti-Proxy 90-Second Skill-Proof Engine (Question Generator + Live Answer Grader)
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
    const resp = await fetchWithTimeout(cleanUrl, { method: 'GET' }, 1800);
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

function parseJsonSafe(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned);
  } catch {}

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      return JSON.parse(match[0]);
    } catch {}
  }
  return null;
}

async function callGemini(model, apiKey, parts, timeoutMs = 4800) {
  const base = 'https:' + '//' + 'generativelanguage.googleapis.com' + '/v1beta/models/';
  const endpoint = base + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
}

function localGenerateQuestions(candidate, mandate) {
  const skills = String(candidate?.skills || 'your core technical domain')
    .split(/[,;|]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const s1 = skills[0] || mandate?.title || 'your primary technical skill';
  const s2 = skills[1] || 'production troubleshooting';

  return {
    questions: [
      {
        tag: s1,
        question: `In your most recent ${s1} project, describe one specific failure, defect, or bottleneck you personally caught—what exact tool/method did you use to diagnose and fix it?`
      },
      {
        tag: s2,
        question: `Walk through a concrete day-to-day workflow you ran with ${s2}: what measurements, checks, or standards did you own solo without escalating?`
      }
    ],
    expectedSignals: skills.slice(0, 5)
  };
}

function localEvaluateAnswer(transcript, durationSec, tabSwitches) {
  const words = String(transcript || '').trim().split(/\s+/).filter(Boolean).length;
  let score = 70;
  const flags = [];

  if (tabSwitches >= 2) {
    score -= 35;
    flags.push(`${tabSwitches} tab/window switches detected during live recording.`);
  } else if (tabSwitches === 1) {
    score -= 10;
    flags.push('1 brief window focus loss detected.');
  }

  if (durationSec < 20) {
    score -= 20;
    flags.push(`Very short recording (${durationSec}s).`);
  }

  if (words >= 65) score += 12;
  else if (words > 0 && words < 25) {
    score -= 15;
    flags.push('Brief spoken transcript captured.');
  } else if (words === 0) {
    flags.push('Live browser speech transcript unavailable — review video audio directly.');
  }

  score = Math.max(25, Math.min(92, score));
  const verdict = tabSwitches >= 2
    ? 'High Proxy Risk'
    : (score >= 68 ? 'Verified Authentic' : 'Needs Manual Review');

  return {
    depthScore: score,
    authenticityVerdict: verdict,
    clientSummary: words > 0
      ? `Completed a ${durationSec}s live camera-on skill verification (${words} words captured, ${tabSwitches} tab switches). Recruiter/client can watch the recorded proof clip directly.`
      : `Completed a ${durationSec}s live camera-on video verification (${tabSwitches} tab switches). Speech-to-text was unavailable on candidate's browser; review video clip directly.`,
    strengths: [
      tabSwitches === 0 ? 'Zero tab switches during timed response' : 'Completed live camera-on session',
      durationSec >= 35 ? 'Sustained real-time verbal explanation' : 'Concise video response uploaded'
    ],
    flags
  };
}

async function runGeminiChain(geminiKey, promptText, pdfBase64 = null) {
  const envModel = (process.env.GEMINI_MODEL || '').replace(/^models\//, '').trim();
  const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash', envModel]
    .filter((m, i, a) => m && a.indexOf(m) === i)
    .slice(0, 3);

  const partsWithPdf = pdfBase64
    ? [{ text: promptText }, { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } }]
    : [{ text: promptText }];

  let lastError = '';
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const parts = i === 0 ? partsWithPdf : [{ text: promptText }];
    const timeout = i === 0 ? 4800 : 2400;
    try {
      const resp = await callGemini(model, geminiKey, parts, timeout);
      if (resp.ok) {
        const aiData = await resp.json();
        const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const obj = parseJsonSafe(rawText);
        if (obj) return { ok: true, model, data: obj };
        lastError = `${model}: bad JSON`;
      } else {
        const txt = await resp.text();
        lastError = `${model}: HTTP ${resp.status} ${safeErr(txt)}`;
      }
    } catch (err) {
      lastError = `${model}: ${err.name === 'AbortError' ? 'timeout' : safeErr(err.message)}`;
    }
  }
  return { ok: false, error: lastError };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { action, candidate, mandate, questions, transcript, durationSec, tabSwitches } = body;
    const geminiKey = String(process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');

    if (action === 'generate') {
      if (!candidate) return res.status(400).json({ ok: false, message: 'Candidate details required.' });

      if (!geminiKey) {
        return res.status(200).json({ ok: true, mode: 'local', ...localGenerateQuestions(candidate, mandate) });
      }

      const pdfBase64 = await fetchPdfBase64(candidate.resume_url);
      const promptText = `You are an Anti-Proxy Technical Verifier for SI IT Consulting & Staffing.
Generate EXACTLY 2 short, razor-sharp, scenario-based cross-questions to verify that this candidate genuinely did the hands-on work claimed on their profile.

RULES:
1. Both questions together must be answerable verbally in 90 seconds total (~45s each).
2. NO textbook definitions (never ask "What is X?"). Ask for a real debugging step, failure case, tool parameter, or trade-off from their claimed skills/notes${pdfBase64 ? '/attached resume PDF' : ''}.
3. Keep each question under 28 words so the candidate can read it in 4 seconds on camera.

ROLE: ${mandate?.title || 'Specialist'} (${mandate?.location || ''})
CLAIMED SKILLS: ${candidate.skills || 'N/A'}
PROFILE NOTES: ${String(candidate.notes || '').slice(0, 1200)}

Return STRICT JSON only:
{
  "questions": [
    { "tag": "Short 2-3 word skill tag", "question": "Direct hands-on cross-question 1?" },
    { "tag": "Short 2-3 word skill tag", "question": "Direct hands-on cross-question 2?" }
  ],
  "expectedSignals": ["Concrete tool/term 1", "Concrete term 2", "Concrete term 3"]
}`;

      const result = await runGeminiChain(geminiKey, promptText, pdfBase64);
      if (result.ok && Array.isArray(result.data.questions) && result.data.questions.length >= 2) {
        return res.status(200).json({
          ok: true,
          mode: 'gemini',
          model: result.model,
          questions: result.data.questions.slice(0, 2),
          expectedSignals: Array.isArray(result.data.expectedSignals) ? result.data.expectedSignals.slice(0, 6) : []
        });
      }

      return res.status(200).json({ ok: true, mode: 'local', ...localGenerateQuestions(candidate, mandate) });
    }

    if (action === 'evaluate') {
      const cleanTranscript = String(transcript || '').trim().slice(0, 3000);
      const dur = Math.max(0, Number(durationSec) || 0);
      const switches = Math.max(0, Number(tabSwitches) || 0);

      if (!geminiKey || cleanTranscript.split(/\s+/).filter(Boolean).length < 12) {
        return res.status(200).json({
          ok: true,
          mode: 'local',
          evaluation: localEvaluateAnswer(cleanTranscript, dur, switches)
        });
      }

      const qList = Array.isArray(questions)
        ? questions.map((q, i) => `Q${i + 1} (${q.tag || 'Skill'}): ${q.question}`).join('\n')
        : 'Hands-on verification questions';

      const evalPrompt = `You are an Anti-Proxy Technical Evaluator for SI IT Consulting & Staffing.
Grade this candidate's live, unscripted 90-second verbal answer for genuine hands-on depth vs vague/rehearsed/proxy signals.

ROLE: ${mandate?.title || 'Specialist'}
CLAIMED SKILLS: ${candidate?.skills || 'N/A'}

QUESTIONS ASKED LIVE ON CAMERA:
${qList}

TELEMETRY:
- Recording Duration: ${dur} seconds
- Browser Tab / Window Focus Losses: ${switches} (Note: 2+ switches strongly suggests looking up AI/notes during a 90s answer)

SPOKEN TRANSCRIPT (auto-transcribed — ignore minor speech-to-text typos/grammar):
"${cleanTranscript}"

Return STRICT JSON only:
{
  "depthScore": 82,
  "authenticityVerdict": "Verified Authentic | Needs Manual Review | High Proxy Risk",
  "clientSummary": "2 crisp executive sentences summarizing technical specificity and authenticity for the Hiring Manager.",
  "strengths": ["Short strength 1", "Short strength 2"],
  "flags": ["Short risk/gap flag if any, or empty array"]
}`;

      const result = await runGeminiChain(geminiKey, evalPrompt, null);
      if (result.ok && typeof result.data.depthScore === 'number') {
        const d = result.data;
        let finalScore = Math.max(0, Math.min(100, Math.round(d.depthScore)));
        const flags = Array.isArray(d.flags) ? [...d.flags] : [];
        let verdict = d.authenticityVerdict || (finalScore >= 65 ? 'Verified Authentic' : 'Needs Manual Review');

        // Hard anti-proxy cap if candidate switched tabs repeatedly
        if (switches >= 2) {
          finalScore = Math.min(finalScore, 55);
          verdict = 'High Proxy Risk';
          if (!flags.some(f => /tab|switch|focus/i.test(f))) {
            flags.unshift(`${switches} browser tab/window switches detected during recording.`);
          }
        }

        return res.status(200).json({
          ok: true,
          mode: 'gemini',
          model: result.model,
          evaluation: {
            depthScore: finalScore,
            authenticityVerdict: verdict,
            clientSummary: String(d.clientSummary || 'Live 90-second skill verification evaluated.'),
            strengths: Array.isArray(d.strengths) ? d.strengths.slice(0, 3) : [],
            flags: flags.slice(0, 3)
          }
        });
      }

      return res.status(200).json({
        ok: true,
        mode: 'local',
        evaluation: localEvaluateAnswer(cleanTranscript, dur, switches)
      });
    }

    return res.status(400).json({ ok: false, message: 'Invalid action. Use generate or evaluate.' });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      message: safeErr(err.message) || 'Skill-Proof engine error.'
    });
  }
};
