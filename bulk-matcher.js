// SI IT Consulting — Bulk Resume Matcher (5 to 100 PDF/DOCX/TXT Resumes)
// Stage 1: Fast Browser Parser + Forensic Pre-Check -> Stage 2: /api/rank-resumes (Gemini Flash) + Local Fallback

(function () {
  let cfg = null;
  let uploadedFiles = [];
  let latestResults = [];
  let libsReadyPromise = null;

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function ensureParsersLoaded() {
    if (!libsReadyPromise) {
      libsReadyPromise = Promise.all([
        loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'),
        loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js')
      ]).then(() => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
      });
    }
    return libsReadyPromise;
  }

  async function extractFileText(file) {
    const name = file.name || 'Resume';
    const lower = name.toLowerCase();

    if (lower.endsWith('.txt')) {
      return await file.text();
    }

    await ensureParsersLoaded();

    if (lower.endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      let fullText = '';
      const maxPages = Math.min(pdf.numPages, 6);
      for (let p = 1; p <= maxPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        fullText += content.items.map(it => it.str).join(' ') + '\n';
      }
      return fullText.replace(/\s+/g, ' ').trim();
    }

    if (lower.endsWith('.docx')) {
      const buf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      return (res.value || '').replace(/\s+/g, ' ').trim();
    }

    return '';
  }

  function extractKeywords(jdText, title) {
    const stop = new Set([
      'with','from','that','this','have','will','your','their','about','experience','years','year',
      'role','team','work','working','strong','good','skills','required','must','looking','candidate',
      'client','project','projects','using','ability','knowledge','understanding','position','company'
    ]);
    const combined = `${title || ''} ${jdText || ''}`.toLowerCase();
    const tokens = combined.match(/[a-z0-9.+#/-]{2,}/g) || [];
    const freq = {};
    tokens.forEach(t => {
      const clean = t.replace(/^[./-]+|[./-]+$/g, '');
      if (clean.length >= 2 && !stop.has(clean) && !/^\d+$/.test(clean)) {
        freq[clean] = (freq[clean] || 0) + 1;
      }
    });
    return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 22)
      .map(x => x[0]);
  }

  function preFilterResumes(parsedDocs, jdText, title, location) {
    const keywords = extractKeywords(jdText, title);
    const locTerms = (location || '').toLowerCase().split(/[,/\s]+/).filter(x => x.length > 2);

    const scored = parsedDocs.map(doc => {
      const lower = doc.text.toLowerCase();
      let matched = [];
      keywords.forEach(k => {
        if (lower.includes(k)) matched.push(k);
      });
      const locHit = locTerms.some(l => lower.includes(l)) ? 1 : 0;
      const score = keywords.length ? Math.round((matched.length / keywords.length) * 85) + (locHit * 15) : 50;
      return { ...doc, preScore: Math.min(99, score), matchedKeywords: matched };
    });

    return scored.sort((a, b) => b.preScore - a.preScore);
  }

  // Local Forensic Authenticity Engine (also enriches Gemini fallback or missing fields)
  function runLocalForensicAudit(resumeText, jdText, targetLocation, roleTitle, matchedKeywords) {
    const text = String(resumeText || '');
    const lower = text.toLowerCase();
    const currentYear = new Date().getFullYear();
    const flags = [];
    let score = 92;

    // 1. Impossible Tech Timeline Check
    const techRelease = {
      'kubernetes': 2014, 'k8s': 2014, 'eks': 2018, 'terraform': 2014, 'docker': 2013,
      'react': 2013, 'next.js': 2016, 'fastapi': 2018, 'langchain': 2022, 'chatgpt': 2022,
      'genai': 2022, 'snowflake': 2014, 'databricks': 2013, 'pytorch': 2016, 'graphql': 2015
    };
    const claimRegex = /(\d{1,2})\+?\s*(?:years?|yrs?)\s*(?:of\s*)?(?:hands-on\s*)?(?:experience\s*)?(?:in|with|on|using)\s+([a-z0-9.+#\s/-]{2,28})/gi;
    let m;
    while ((m = claimRegex.exec(lower)) !== null) {
      const yrs = parseInt(m[1], 10);
      const phrase = m[2];
      Object.entries(techRelease).forEach(([tech, relYear]) => {
        const maxPossible = currentYear - relYear + 1;
        if (phrase.includes(tech) && yrs > maxPossible) {
          flags.push({
            severity: 'High',
            title: 'Impossible Tech Timeline',
            detail: `Claims ${yrs}+ yrs in ${tech.toUpperCase()}, which has only existed ~${maxPossible} yrs (since ${relYear}).`
          });
          score -= 26;
        }
      });
    }

    // 2. Verbatim JD Copy-Paste / Keyword Stuffing Check
    const jdWords = String(jdText || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    let copiedPhrases = 0;
    const seenChunks = new Set();
    for (let i = 0; i <= jdWords.length - 6; i += 3) {
      const chunk = jdWords.slice(i, i + 6).join(' ');
      if (chunk.length > 26 && !seenChunks.has(chunk) && lower.includes(chunk)) {
        seenChunks.add(chunk);
        copiedPhrases++;
      }
    }
    if (copiedPhrases >= 3) {
      flags.push({
        severity: 'High',
        title: 'JD Copy-Paste / Keyword Stuffing',
        detail: `${copiedPhrases} multi-word phrases appear copied verbatim from the JD. High chance of tailored fake resume.`
      });
      score -= 24;
    }

    // 3. Overlapping "Present" Roles (Moonlighting / Fabricated Dates)
    const presentMatches = text.match(/\b(20\d{2})\s*[-–to]+\s*(present|current|till\s*date|now)\b/gi) || [];
    if (presentMatches.length >= 2) {
      flags.push({
        severity: 'Medium',
        title: 'Multiple Concurrent "Present" Roles',
        detail: `Found ${presentMatches.length} overlapping current roles. Verify employment dates and check for moonlighting.`
      });
      score -= 14;
    }

    // 4. AI-Generated Fluff Without Real Metrics
    const aiCliches = [
      'spearheaded', 'leveraged cutting-edge', 'synergized', 'orchestrated seamless',
      'results-driven professional', 'proven track record', 'dynamic environment',
      'robust and scalable', 'fostered cross-functional', 'delved'
    ];
    const clicheHits = aiCliches.filter(c => lower.includes(c));
    const hasMetrics = /(\d+%|\$\d+|\d+x\b|\d+\+?\s*(million|k\b|users|nodes|clusters|projects|clients|engineers|ms\b))/i.test(text);
    if (clicheHits.length >= 3 && !hasMetrics) {
      flags.push({
        severity: 'Medium',
        title: 'Generic AI Fluff Without Metrics',
        detail: `Heavy buzzword phrasing (${clicheHits.slice(0, 3).join(', ')}) with zero measurable project numbers.`
      });
      score -= 15;
    }

    // 5. Location / Phone Region Mismatch
    const claimsUS = /\b(dallas|austin|texas|new york|california|chicago|atlanta|seattle|h1b|us citizen|green card|opt|gc ead|c2c)\b/i.test(text);
    const hasIndiaPhone = /(\+91|91[-\s]?[6-9]\d{9})/.test(text);
    if (claimsUS && hasIndiaPhone) {
      flags.push({
        severity: 'Medium',
        title: 'Location vs. Phone Region Mismatch',
        detail: 'Resume references US location/work auth but lists a +91 phone number. Verify physical location & ID on camera.'
      });
      score -= 12;
    }

    score = Math.max(15, Math.min(98, score));
    const status = score >= 75 ? 'Genuine' : (score >= 50 ? 'Suspect' : 'High Fraud Risk');

    if (!flags.length) {
      flags.push({
        severity: 'Clean',
        title: 'No Structural Fraud Signals Detected',
        detail: 'Dates, phrasing, and contact markers passed automated forensic checks. Still run 2-min live camera + trap Qs.'
      });
    }

    const s1 = (matchedKeywords && matchedKeywords[0]) ? matchedKeywords[0].toUpperCase() : (roleTitle || 'core stack');
    const s2 = (matchedKeywords && matchedKeywords[1]) ? matchedKeywords[1].toUpperCase() : 'production architecture';
    const trapQuestions = [
      {
        question: `On your most recent ${s1} project, tell me about a real production failure or unexpected bottleneck you personally debugged — what broke first and what exact fix did you ship?`,
        passSignal: 'Names specific error logs, metrics, root-cause trade-offs, and rollback/fix steps without long pauses.',
        proxyRedFlag: 'Gives textbook definitions, stalls 5–8 seconds while looking off-screen/typing, or repeats generic resume bullets.'
      },
      {
        question: `Walk me through one architectural or design decision you made with ${s2} where you rejected an alternative tool/approach — why didn't you pick the other option?`,
        passSignal: 'Explains real constraints (cost, latency, team skill, licensing, or compliance) with concrete project context.',
        proxyRedFlag: 'Reads an AI-style pros/cons list without tying it to an actual employer, client, or deadline.'
      },
      {
        question: `What was the exact size of your last team, your direct manager's role, and one handoff/revision issue you had with another team before go-live?`,
        passSignal: 'Natural, conversational specifics about workflow, code/model reviews, and day-to-day collaboration.',
        proxyRedFlag: 'Vague answers, inconsistent timeline compared to resume dates, or visible lip-sync/audio lag on camera.'
      }
    ];

    return { authenticityScore: score, authenticityStatus: status, fraudFlags: flags, trapQuestions };
  }

  function buildLocalFallbackResults(rankedDocs, jdText, roleTitle, location) {
    return rankedDocs.slice(0, 10).map((doc, idx) => {
      const emailMatch = doc.text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      const phoneMatch = doc.text.match(/(\+?\d[\d\s\-()]{8,}\d)/);
      const yrsMatch = doc.text.match(/(\d{1,2})\+?\s*(years|yrs)/i);
      const cleanName = doc.fileName
        .replace(/\.(pdf|docx|txt)$/i, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\b(resume|cv|updated|final|2025|2026)\b/gi, '')
        .trim() || `Candidate ${idx + 1}`;

      const clientProb = Math.max(45, Math.min(94, doc.preScore));
      const locHit = location && doc.text.toLowerCase().includes(location.split(',')[0].trim().toLowerCase());
      const satProb = Math.max(55, Math.min(90, Math.round(clientProb * 0.85 + (locHit ? 10 : 0))));
      const topSkills = doc.matchedKeywords.slice(0, 6).join(', ') || 'General match';
      const forensic = runLocalForensicAudit(doc.text, jdText, location, roleTitle, doc.matchedKeywords);

      let riskLevel = clientProb >= 75 ? 'Green' : (clientProb >= 58 ? 'Amber' : 'Red');
      if (forensic.authenticityStatus === 'High Fraud Risk') riskLevel = 'Red';
      else if (forensic.authenticityStatus === 'Suspect' && riskLevel === 'Green') riskLevel = 'Amber';

      return {
        rank: idx + 1,
        fileName: doc.fileName,
        candidateName: cleanName,
        extractedEmail: emailMatch ? emailMatch[0] : '',
        extractedPhone: phoneMatch ? phoneMatch[0].trim() : '',
        extractedLocation: locHit ? location : 'Verify on call',
        extractedSkills: topSkills,
        overallScore: Math.round((clientProb * 0.65) + (satProb * 0.35)),
        clientFitProb: clientProb,
        clientFitReasons: [
          `Matched ${doc.matchedKeywords.length} JD keywords: ${topSkills}.`,
          yrsMatch ? `Resume indicates approximately ${yrsMatch[1]}+ years of experience.` : 'Experience duration should be confirmed during screening.',
          'Passed Stage 1 relevance ranking across uploaded batch.'
        ],
        candidateSatProb: satProb,
        candidateSatReasons: [
          locHit ? `Location alignment detected for ${location}.` : 'Confirm relocation or remote flexibility on call.',
          `Core skills align with the ${roleTitle || 'target'} mandate scope.`
        ],
        riskLevel,
        riskNotes: 'Local forensic + keyword mode used — verify depth, notice period, and rate expectations on a live video call.',
        authenticityScore: forensic.authenticityScore,
        authenticityStatus: forensic.authenticityStatus,
        fraudFlags: forensic.fraudFlags,
        trapQuestions: forensic.trapQuestions,
        blindSummary: `Pre-screened profile for ${roleTitle || 'target role'} matched on ${topSkills}.\n${yrsMatch ? `Shows ~${yrsMatch[1]}+ years of relevant industry exposure.` : 'Relevant project background identified in resume.'}\nAuthenticity Check: ${forensic.authenticityStatus} (${forensic.authenticityScore}/100).\nLocation / work authorization and compensation band to be locked during live calibration call.`
      };
    });
  }

  // Ensures Gemini results always have Authenticity & Trap Q fields even if API is older
  function normalizeGeminiResults(apiResults, preRanked, jdText, roleTitle, locPart) {
    return apiResults.slice(0, 10).map((r, idx) => {
      const doc = preRanked.find(d => d.fileName === r.fileName) || preRanked[idx];
      const localForensic = runLocalForensicAudit(
        doc ? doc.text : '',
        jdText,
        locPart,
        roleTitle,
        doc ? doc.matchedKeywords : []
      );

      const trapQuestions = Array.isArray(r.trapQuestions) && r.trapQuestions.length
        ? r.trapQuestions
        : (Array.isArray(r.verificationQuestions) && r.verificationQuestions.length
          ? r.verificationQuestions.map(q => ({
              question: q,
              passSignal: 'Concrete project metrics, architecture trade-offs, and direct ownership.',
              proxyRedFlag: 'Generic textbook answers, long pauses, or reading off a screen.'
            }))
          : localForensic.trapQuestions);

      return {
        ...r,
        rank: r.rank || idx + 1,
        authenticityScore: typeof r.authenticityScore === 'number' ? r.authenticityScore : localForensic.authenticityScore,
        authenticityStatus: r.authenticityStatus || localForensic.authenticityStatus,
        fraudFlags: Array.isArray(r.fraudFlags) && r.fraudFlags.length ? r.fraudFlags : localForensic.fraudFlags,
        trapQuestions
      };
    });
  }

  function renderUI() {
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;

    mount.innerHTML = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">AI Bulk Screening &amp; Anti-Fraud Desk</div>
            <h2 class="font-display text-lg font-bold text-corp-navy mt-0.5">Bulk Resume Matcher + Authenticity Audit (Top 10)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Upload 5 to 100 PDF/DOCX resumes to rank the Top 10 profiles with Forensic Fraud Detection, Anti-Proxy Trap Questions, and 1-click pipeline sync.</p>
          </div>
          <span id="bmEngineBadge" class="px-3 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">Ready</span>
        </div>

        <div class="grid lg:grid-cols-12 gap-6">
          <!-- LEFT: JD & MANDATE INPUTS -->
          <div class="lg:col-span-6 space-y-3.5 text-xs">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Load From Active Mandate (Optional)</label>
              <select id="bmMandateSelect" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal">
                <option value="">-- Custom JD / Select Active Mandate --</option>
              </select>
            </div>
            <div class="grid sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Role Title *</label>
                <input id="bmRoleTitle" type="text" placeholder="e.g., Senior AWS Cloud Architect" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Location &amp; Budget</label>
                <input id="bmLocBudget" type="text" placeholder="e.g., Dallas TX | $75/hr C2C" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Job Description &amp; Must-Have Skills *</label>
              <textarea id="bmJdText" rows="6" placeholder="Paste the client JD, mandatory tools/skills, minimum years of experience, visa/notice requirements, and industry preferences..." class="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal"></textarea>
            </div>
          </div>

          <!-- RIGHT: BULK RESUME UPLOADER -->
          <div class="lg:col-span-6 flex flex-col justify-between space-y-4 text-xs">
            <div class="space-y-3">
              <label class="block font-semibold text-slate-700">Upload Resumes (PDF, DOCX, TXT &mdash; Up to 100 Files)</label>
              <label for="bmFileInput" class="block border-2 border-dashed border-slate-300 hover:border-corp-teal rounded-xl p-6 text-center cursor-pointer bg-slate-50/70 hover:bg-slate-50 transition">
                <svg class="w-8 h-8 mx-auto text-corp-navy/70 mb-2" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
                </svg>
                <div class="font-semibold text-corp-navy text-sm">Click to select multiple resumes</div>
                <div class="text-[11px] text-slate-500 mt-1">Hold Ctrl to select multiple PDF/DOCX files at once (or Ctrl+A inside folder)</div>
                <input id="bmFileInput" type="file" multiple accept=".pdf,.docx,.txt" class="hidden" />
              </label>

              <div id="bmFileSummary" class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 flex items-center justify-between">
                <span>No files selected yet.</span>
                <button type="button" id="bmClearFiles" class="hidden text-rose-700 font-semibold hover:underline">Clear Batch</button>
              </div>
            </div>

            <div class="space-y-2.5">
              <div id="bmProgressWrap" class="hidden space-y-1.5">
                <div class="flex justify-between text-[11px] font-medium text-slate-600">
                  <span id="bmProgressLabel">Reading resumes...</span>
                  <span id="bmProgressPct">0%</span>
                </div>
                <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div id="bmProgressBar" class="h-full bg-corp-teal transition-all duration-300" style="width: 0%"></div>
                </div>
              </div>

              <button type="button" id="bmRunBtn" class="w-full py-3 rounded-lg bg-corp-navy hover:bg-corp-teal text-white text-xs font-semibold tracking-wide shadow-sm transition">
                Analyze Batch, Run Fraud Audit &amp; Rank Top 10
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- RESULTS CONTAINER -->
      <div id="bmResultsWrap" class="hidden space-y-4">
        <div id="bmStatusBanner" class="p-4 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2"></div>
        <div id="bmResultsGrid" class="space-y-4"></div>
      </div>
    `;

    document.getElementById('bmMandateSelect').addEventListener('change', handleMandatePick);
    document.getElementById('bmFileInput').addEventListener('change', handleFileSelection);
    document.getElementById('bmClearFiles').addEventListener('click', clearBatch);
    document.getElementById('bmRunBtn').addEventListener('click', runBatchRanking);

    populateMandates();
  }

  function populateMandates() {
    const sel = document.getElementById('bmMandateSelect');
    if (!sel || !cfg || !cfg.getMandates) return;
    const list = cfg.getMandates() || [];
    const current = sel.value;
    sel.innerHTML = `<option value="">-- Custom JD / Select Active Mandate --</option>` +
      list.map(m => `<option value="${esc(m.id)}">${esc(m.id)} — ${esc(m.title)} (${esc(m.market)})</option>`).join('');
    if (current) sel.value = current;
  }

  function handleMandatePick(e) {
    const mid = e.target.value;
    if (!mid) return;
    const m = (cfg.getMandates() || []).find(x => x.id === mid);
    if (!m) return;
    document.getElementById('bmRoleTitle').value = m.title || '';
    document.getElementById('bmLocBudget').value = `${m.location || m.market} | ${m.rate || ''}`.trim();
    const skills = Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || '');
    document.getElementById('bmJdText').value =
      `Role: ${m.title}\nDivision: ${m.division} (${m.market})\nLocation: ${m.location}\nTarget Rate/Budget: ${m.rate}\nMust-Have Skills: ${skills}\n${m.market_pulse ? 'Market Calibration: ' + m.market_pulse : ''}`;
  }

  function handleFileSelection(e) {
    const files = Array.from(e.target.files || []).slice(0, 100);
    uploadedFiles = files;
    const summary = document.getElementById('bmFileSummary');
    const clearBtn = document.getElementById('bmClearFiles');
    if (!files.length) {
      summary.querySelector('span').textContent = 'No files selected yet.';
      clearBtn.classList.add('hidden');
      return;
    }
    const preview = files.slice(0, 3).map(f => f.name).join(', ');
    summary.querySelector('span').innerHTML =
      `<strong class="text-corp-navy">${files.length} resume(s) ready</strong> — ${esc(preview)}${files.length > 3 ? ` + ${files.length - 3} more` : ''}`;
    clearBtn.classList.remove('hidden');
  }

  function clearBatch() {
    uploadedFiles = [];
    document.getElementById('bmFileInput').value = '';
    document.getElementById('bmFileSummary').querySelector('span').textContent = 'No files selected yet.';
    document.getElementById('bmClearFiles').classList.add('hidden');
  }

  function setProgress(show, pct, label) {
    const wrap = document.getElementById('bmProgressWrap');
    wrap.classList.toggle('hidden', !show);
    if (show) {
      document.getElementById('bmProgressPct').textContent = `${pct}%`;
      document.getElementById('bmProgressBar').style.width = `${pct}%`;
      document.getElementById('bmProgressLabel').textContent = label;
    }
  }

  async function runBatchRanking() {
    const roleTitle = document.getElementById('bmRoleTitle').value.trim();
    const locBudget = document.getElementById('bmLocBudget').value.trim();
    const jdText = document.getElementById('bmJdText').value.trim();

    if (!jdText) return alert('Please paste a Job Description or select an active mandate first.');
    if (!uploadedFiles.length) return alert('Please select at least 1 PDF, DOCX, or TXT resume.');

    const btn = document.getElementById('bmRunBtn');
    btn.disabled = true;
    btn.textContent = 'Running Forensic Audit & AI Ranking...';
    setProgress(true, 8, `Reading ${uploadedFiles.length} resume(s) in browser...`);

    const parsedDocs = [];
    let skippedScanned = 0;

    for (let i = 0; i < uploadedFiles.length; i++) {
      const f = uploadedFiles[i];
      try {
        const txt = await extractFileText(f);
        if (txt && txt.length >= 40) {
          parsedDocs.push({ fileName: f.name, text: txt, fileObj: f });
        } else {
          skippedScanned++;
        }
      } catch (err) {
        skippedScanned++;
      }
      const pct = Math.min(50, Math.round(((i + 1) / uploadedFiles.length) * 45) + 5);
      setProgress(true, pct, `Extracted ${i + 1} of ${uploadedFiles.length} file(s)...`);
    }

    if (!parsedDocs.length) {
      btn.disabled = false;
      btn.textContent = 'Analyze Batch, Run Fraud Audit & Rank Top 10';
      setProgress(false, 0, '');
      return alert('Could not extract selectable text from the uploaded files. Ensure resumes are text-based PDFs or DOCX files (not scanned images).');
    }

    // Stage 1: Fast Pre-Filter (100 -> Top 15)
    setProgress(true, 62, `Stage 1 complete: shortlisting top ${Math.min(15, parsedDocs.length)} of ${parsedDocs.length} resumes for forensic AI audit...`);
    const [locPart, budgetPart] = locBudget.split('|').map(x => (x || '').trim());
    const preRanked = preFilterResumes(parsedDocs, jdText, roleTitle, locPart);
    const stage2Batch = preRanked.slice(0, 15).map(d => ({ fileName: d.fileName, text: d.text.slice(0, 3500) }));

    // Stage 2: Deep Analysis + Authenticity Audit via Vercel /api/rank-resumes (Gemini Flash)
    setProgress(true, 78, `Stage 2: Running Gemini Authenticity Audit & Anti-Proxy Trap Generator on top ${stage2Batch.length} profiles...`);

    let mode = 'fallback';
    let infoMsg = '';
    let results = [];

    try {
      const resp = await fetch('/api/rank-resumes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roleTitle,
          location: locPart || '',
          budget: budgetPart || '',
          jdText,
          topN: 10,
          resumes: stage2Batch
        })
      });
      const data = await resp.json();
      if (data && data.mode === 'gemini' && Array.isArray(data.results) && data.results.length) {
        mode = 'gemini';
        results = normalizeGeminiResults(data.results, preRanked, jdText, roleTitle, locPart);
        infoMsg = `Gemini Forensic Audit completed (${data.model}) — screened ${parsedDocs.length} resume(s), deep-audited top ${data.analyzedCount}, ranked Top ${results.length}.${skippedScanned ? ` (${skippedScanned} image-only file skipped)` : ''}`;
      } else {
        results = buildLocalFallbackResults(preRanked, jdText, roleTitle, locPart);
        infoMsg = data && data.reason === 'NO_API_KEY'
          ? `Ranked Top ${results.length} from ${parsedDocs.length} resume(s) using Local Forensic Scorer. Add GEMINI_API_KEY in Vercel Settings + Redeploy to activate Gemini Flash deep reasoning.`
          : `Ranked Top ${results.length} using Local Forensic Fallback (${data?.message || 'API unavailable'}).`;
      }
    } catch (err) {
      results = buildLocalFallbackResults(preRanked, jdText, roleTitle, locPart);
      infoMsg = `Ranked Top ${results.length} from ${parsedDocs.length} resume(s) using Local Forensic Fallback.`;
    }

    setProgress(true, 100, 'Ranking & Authenticity Audit complete.');
    setTimeout(() => setProgress(false, 0, ''), 500);

    btn.disabled = false;
    btn.textContent = 'Analyze Batch, Run Fraud Audit & Rank Top 10';
    latestResults = results;
    renderResults(mode, infoMsg, results);
  }

  function riskBadge(level) {
    if (level === 'Red') {
      return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>High Risk</span>`;
    }
    if (level === 'Amber') {
      return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Moderate Risk</span>`;
    }
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Low Risk</span>`;
  }

  function authBadge(status, score) {
    const sc = Number(score) || 0;
    if (status === 'High Fraud Risk' || sc < 50) {
      return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold">Fraud Alert (${sc}/100)</span>`;
    }
    if (status === 'Suspect' || sc < 75) {
      return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">Suspect Profile (${sc}/100)</span>`;
    }
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-bold">Authenticity: ${sc}/100</span>`;
  }

  function renderResults(mode, infoMsg, results) {
    const wrap = document.getElementById('bmResultsWrap');
    const banner = document.getElementById('bmStatusBanner');
    const grid = document.getElementById('bmResultsGrid');
    const engineBadge = document.getElementById('bmEngineBadge');

    wrap.classList.remove('hidden');
    engineBadge.textContent = mode === 'gemini' ? 'Gemini Flash Forensic Active' : 'Local Forensic Mode';
    engineBadge.className = mode === 'gemini'
      ? 'px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold'
      : 'px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold';

    banner.className = mode === 'gemini'
      ? 'p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-2'
      : 'p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2';
    banner.innerHTML = `<div><strong>Top ${results.length} Client-Ready Shortlist:</strong> ${esc(infoMsg)}</div>`;

    grid.innerHTML = results.map((r, idx) => {
      const flags = Array.isArray(r.fraudFlags) ? r.fraudFlags : [];
      const traps = Array.isArray(r.trapQuestions) ? r.trapQuestions : [];
      const authScore = Number(r.authenticityScore ?? 85);
      const authStatus = r.authenticityStatus || (authScore >= 75 ? 'Genuine' : (authScore >= 50 ? 'Suspect' : 'High Fraud Risk'));

      return `
      <article class="bg-white rounded-xl border ${authStatus === 'High Fraud Risk' ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'} shadow-sm p-6 space-y-5 text-xs">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2.5 py-0.5 rounded bg-corp-navy text-white text-[11px] font-bold">Rank #${r.rank}</span>
              <h3 class="font-display text-base font-bold text-corp-navy">${esc(r.candidateName)}</h3>
              ${riskBadge(r.riskLevel)}
              ${authBadge(authStatus, authScore)}
            </div>
            <div class="text-[11px] text-slate-500">
              File: <span class="font-medium text-slate-700">${esc(r.fileName)}</span> &bull; Location: ${esc(r.extractedLocation || 'Verify on call')}
            </div>
            <div class="text-[11px] text-corp-teal font-medium">${esc(r.extractedSkills || '')}</div>
          </div>
          <div class="text-right bg-slate-50 border border-slate-200 rounded-lg px-4 py-2">
            <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Overall Match</div>
            <div class="text-2xl font-bold text-corp-navy">${Number(r.overallScore) || 0}<span class="text-xs font-normal text-slate-400">/100</span></div>
          </div>
        </div>

        <!-- PROBABILITY BARS -->
        <div class="grid md:grid-cols-2 gap-4">
          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div class="flex justify-between items-center">
              <span class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Client Shortlist Probability</span>
              <span class="text-sm font-bold text-corp-teal">${Number(r.clientFitProb) || 0}%</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div class="h-full bg-corp-teal" style="width:${Math.min(100, Number(r.clientFitProb) || 0)}%"></div>
            </div>
            <ul class="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
              ${(r.clientFitReasons || []).map(x => `<li>${esc(x)}</li>`).join('')}
            </ul>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div class="flex justify-between items-center">
              <span class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Candidate Satisfaction &amp; Fit</span>
              <span class="text-sm font-bold text-emerald-700">${Number(r.candidateSatProb) || 0}%</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div class="h-full bg-emerald-600" style="width:${Math.min(100, Number(r.candidateSatProb) || 0)}%"></div>
            </div>
            <ul class="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
              ${(r.candidateSatReasons || []).map(x => `<li>${esc(x)}</li>`).join('')}
            </ul>
          </div>
        </div>

        <!-- FORENSIC AUTHENTICITY AUDIT + BLIND SUMMARY -->
        <div class="grid md:grid-cols-2 gap-4">
          <div class="p-4 rounded-lg ${authStatus === 'High Fraud Risk' ? 'bg-rose-50/70 border border-rose-200' : (authStatus === 'Suspect' ? 'bg-amber-50/70 border border-amber-200' : 'bg-slate-50 border border-slate-200/80')} space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">AI Resume Authenticity Audit</span>
              <span class="text-[11px] font-bold ${authScore < 50 ? 'text-rose-700' : (authScore < 75 ? 'text-amber-800' : 'text-emerald-700')}">${esc(authStatus)} (${authScore}/100)</span>
            </div>
            <div class="space-y-1.5">
              ${flags.map(f => {
                const cls = f.severity === 'High'
                  ? 'bg-rose-100/80 border-rose-200 text-rose-900'
                  : (f.severity === 'Medium' ? 'bg-amber-100/80 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900');
                return `<div class="p-2 rounded border ${cls} text-[11px]"><strong>[${esc(f.severity || 'Info')}] ${esc(f.title)}:</strong> ${esc(f.detail)}</div>`;
              }).join('')}
            </div>
            <p class="text-[11px] text-slate-600 pt-1"><strong>Risk Note:</strong> ${esc(r.riskNotes || 'Verify depth on live video call.')}</p>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Client-Safe Blind Summary</div>
            <p class="text-[11px] text-slate-700 leading-relaxed whitespace-pre-line">${esc(r.blindSummary || '')}</p>
          </div>
        </div>

        <!-- ANTI-PROXY TRAP QUESTIONS + RECRUITER CHEAT-SHEET -->
        <div class="p-4 rounded-xl bg-slate-900 text-slate-100 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-widest text-sky-400">Anti-Proxy Screening Shield</div>
              <div class="text-xs font-bold text-white">3 Project-Specific Trap Questions &amp; Recruiter Cheat-Sheet</div>
            </div>
            <button type="button" onclick="window.__bmCopyTraps(${idx}, this)" class="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-sky-200 text-[11px] font-semibold transition">Copy Trap Qs</button>
          </div>
          <div class="space-y-2.5">
            ${traps.map((t, qIdx) => `
              <div class="p-3 rounded-lg bg-white/[0.05] border border-white/10 space-y-1.5 text-[11px]">
                <div class="font-semibold text-white">Q${qIdx + 1}. ${esc(typeof t === 'string' ? t : t.question)}</div>
                ${typeof t === 'object' && t.passSignal ? `<div class="text-emerald-300"><strong>Genuine Pass Signal:</strong> ${esc(t.passSignal)}</div>` : ''}
                ${typeof t === 'object' && t.proxyRedFlag ? `<div class="text-rose-300"><strong>Fake / Proxy Red Flag:</strong> ${esc(t.proxyRedFlag)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>

        <!-- ACTIONS -->
        <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div class="text-[11px] text-slate-500">
            ${r.extractedEmail ? `Email: <strong class="text-slate-700">${esc(r.extractedEmail)}</strong>` : 'Email: Verify on call'}
            ${r.extractedPhone ? ` &bull; Phone: <strong class="text-slate-700">${esc(r.extractedPhone)}</strong>` : ''}
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="window.__bmCopySummary(${idx}, this)" class="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition">Copy Blind Summary</button>
            <button type="button" onclick="window.__bmSaveCandidate(${idx}, this)" class="px-4 py-1.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold transition">Save to Pipeline</button>
          </div>
        </div>
      </article>
    `;
    }).join('');
  }

  window.__bmCopySummary = function (idx, btn) {
    const r = latestResults[idx];
    if (!r) return;
    const text = `Candidate: ${r.candidateName} (Match: ${r.overallScore}/100 | Authenticity: ${r.authenticityScore ?? 85}/100 ${r.authenticityStatus || 'Genuine'})\nSkills: ${r.extractedSkills}\nRisk: ${r.riskLevel} — ${r.riskNotes}\n\nCalibration Summary:\n${r.blindSummary}`;
    navigator.clipboard.writeText(text).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1500);
    });
  };

  window.__bmCopyTraps = function (idx, btn) {
    const r = latestResults[idx];
    if (!r || !Array.isArray(r.trapQuestions)) return;
    const text = `ANTI-PROXY TRAP QUESTIONS — ${r.candidateName}\nAuthenticity: ${r.authenticityStatus || 'Genuine'} (${r.authenticityScore ?? 85}/100)\n\n` +
      r.trapQuestions.map((t, i) => `Q${i + 1}: ${t.question || t}\n  - Pass Signal: ${t.passSignal || ''}\n  - Proxy Red Flag: ${t.proxyRedFlag || ''}`).join('\n\n');
    navigator.clipboard.writeText(text).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1500);
    });
  };

  window.__bmSaveCandidate = async function (idx, btn) {
    const r = latestResults[idx];
    if (!r || !cfg || !cfg.sb) return;
    const mandates = (cfg.getMandates && cfg.getMandates()) || [];
    const selectedMandate = document.getElementById('bmMandateSelect').value || (mandates[0] ? mandates[0].id : 'SI-IT-101');
    const roleBudget = document.getElementById('bmLocBudget').value.split('|')[1]?.trim() || 'To be locked on call';

    btn.disabled = true;
    btn.textContent = 'Saving...';

    const authSummary = `Authenticity: ${r.authenticityStatus || 'Genuine'} (${r.authenticityScore ?? 85}/100)`;
    const flagSummary = (r.fraudFlags || []).filter(f => f.severity !== 'Clean').map(f => `${f.title}`).join('; ');

    const row = {
      id: 'CN-' + Date.now().toString().slice(-5),
      mandate_id: selectedMandate,
      candidate_name: r.candidateName || 'Screened Candidate',
      candidate_email: (r.extractedEmail || `candidate.${Date.now().toString().slice(-4)}@pending.local`).toLowerCase(),
      candidate_phone: r.extractedPhone || 'Verify on call',
      location: r.extractedLocation || 'Verify on call',
      work_auth: 'Verify on screening call',
      expected_rate: roleBudget,
      skills: r.extractedSkills || 'Matched via Bulk Resume Matcher',
      skill_ratings: `Match: ${r.overallScore}/100, Client Fit: ${r.clientFitProb}%, ${authSummary}`,
      joining_risk: ['Green', 'Amber', 'Red'].includes(r.riskLevel) ? r.riskLevel : 'Amber',
      risk_notes: flagSummary ? `${authSummary} — Flags: ${flagSummary}` : `${authSummary} — ${r.riskNotes || 'Screened'}`,
      stage: 'Screened',
      notes: r.blindSummary || '',
      recruiter_email: (cfg.getUserEmail && cfg.getUserEmail()) || '',
      source: 'Bulk Resume Matcher'
    };

    const { error } = await cfg.sb.from('pipeline').insert(row);
    if (error) {
      btn.disabled = false;
      btn.textContent = 'Save to Pipeline';
      return alert('Error saving candidate: ' + error.message);
    }

    btn.textContent = 'Saved to Pipeline';
    btn.className = 'px-4 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold cursor-default';
    if (cfg.onSaved) cfg.onSaved();
  };

  window.initBulkMatcher = function (config) {
    cfg = config;
    renderUI();
  };

  window.refreshBulkMatcherMandates = function () {
    populateMandates();
  };
})();
