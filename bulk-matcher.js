// SI IT Consulting — Bulk Resume Matcher (5 to 100 PDF/DOCX/TXT Resumes)
// Stage 1: Fast Browser Parser + Pre-Filter -> Stage 2: /api/rank-resumes (Gemini Flash) + Local Fallback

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

  function buildLocalFallbackResults(rankedDocs, roleTitle, location) {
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
      const riskLevel = clientProb >= 75 ? 'Green' : (clientProb >= 58 ? 'Amber' : 'Red');
      const topSkills = doc.matchedKeywords.slice(0, 6).join(', ') || 'General match';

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
        riskNotes: 'Local keyword mode used — verify depth, notice period, and rate expectations on a 10-min call.',
        verificationQuestions: [
          `Walk me through your most recent production project using ${doc.matchedKeywords.slice(0, 2).join(' and ') || 'the core stack'}.`,
          'Confirm your exact notice period / visa status, buyout flexibility, and expected rate or CTC.'
        ],
        blindSummary: `Pre-screened profile for ${roleTitle || 'target role'} matched on ${topSkills}.\n${yrsMatch ? `Shows ~${yrsMatch[1]}+ years of relevant industry exposure.` : 'Relevant project background identified in resume.'}\nLocation / work authorization and compensation band to be locked during live calibration call.\nPersonal contact details withheld pending client interview approval.`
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
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">Bulk Screening Desk</div>
            <h2 class="font-display text-lg font-bold text-corp-navy mt-0.5">Bulk Resume Matcher (5 to 100 Profiles)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Upload a batch of PDF or DOCX resumes against any JD to rank the Top 5 client-ready candidates with shortlist probability, satisfaction fit, risk audit, and 1-click pipeline sync.</p>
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
                <input id="bmRoleTitle" type="text" placeholder="e.g., Senior Revit BIM Coordinator" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Location &amp; Budget</label>
                <input id="bmLocBudget" type="text" placeholder="e.g., Dubai Onsite | AED 18,000/mo" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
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
                <div class="text-[11px] text-slate-500 mt-1">Select 5, 25, or up to 100 PDF/DOCX files at once (Ctrl+A inside your resume folder)</div>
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
                Analyze Batch &amp; Rank Top 5 Candidates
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
    btn.textContent = 'Processing Resumes...';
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
      btn.textContent = 'Analyze Batch & Rank Top 5 Candidates';
      setProgress(false, 0, '');
      return alert('Could not extract selectable text from the uploaded files. Ensure resumes are text-based PDFs or DOCX files (not scanned images).');
    }

    // Stage 1: Fast Pre-Filter (100 -> Top 12)
    setProgress(true, 62, `Stage 1 complete: shortlisting top ${Math.min(12, parsedDocs.length)} of ${parsedDocs.length} resumes for deep evaluation...`);
    const [locPart, budgetPart] = locBudget.split('|').map(x => (x || '').trim());
    const preRanked = preFilterResumes(parsedDocs, jdText, roleTitle, locPart);
    const stage2Batch = preRanked.slice(0, 12).map(d => ({ fileName: d.fileName, text: d.text.slice(0, 3500) }));

    // Stage 2: Deep Analysis via Vercel /api/rank-resumes (Gemini Flash)
    setProgress(true, 78, `Stage 2: Running deep evaluation on top ${stage2Batch.length} profiles...`);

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
          resumes: stage2Batch
        })
      });
      const data = await resp.json();
      if (data && data.mode === 'gemini' && Array.isArray(data.results) && data.results.length) {
        mode = 'gemini';
        results = data.results;
        infoMsg = `Deep evaluation completed (${data.model}) — screened ${parsedDocs.length} resume(s), analyzed top ${data.analyzedCount}, ranked Top ${results.length}.${skippedScanned ? ` (${skippedScanned} image-only file skipped)` : ''}`;
      } else {
        results = buildLocalFallbackResults(preRanked, roleTitle, locPart);
        infoMsg = data && data.reason === 'NO_API_KEY'
          ? `Ranked Top ${results.length} from ${parsedDocs.length} resume(s) using Local Scorer. Add GEMINI_API_KEY in Vercel Project Settings to activate deep Gemini Flash reasoning.`
          : `Ranked Top ${results.length} using Local Fallback Scorer (${data?.message || 'API unavailable'}).`;
      }
    } catch (err) {
      results = buildLocalFallbackResults(preRanked, roleTitle, locPart);
      infoMsg = `Ranked Top ${results.length} from ${parsedDocs.length} resume(s) using Local Fallback Scorer.`;
    }

    setProgress(true, 100, 'Ranking complete.');
    setTimeout(() => setProgress(false, 0, ''), 500);

    btn.disabled = false;
    btn.textContent = 'Analyze Batch & Rank Top 5 Candidates';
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

  function renderResults(mode, infoMsg, results) {
    const wrap = document.getElementById('bmResultsWrap');
    const banner = document.getElementById('bmStatusBanner');
    const grid = document.getElementById('bmResultsGrid');
    const engineBadge = document.getElementById('bmEngineBadge');

    wrap.classList.remove('hidden');
    engineBadge.textContent = mode === 'gemini' ? 'Gemini Flash Active' : 'Local Scorer Mode';
    engineBadge.className = mode === 'gemini'
      ? 'px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold'
      : 'px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold';

    banner.className = mode === 'gemini'
      ? 'p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs flex flex-wrap items-center justify-between gap-2'
      : 'p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2';
    banner.innerHTML = `<div><strong>Top ${results.length} Client-Ready Shortlist:</strong> ${esc(infoMsg)}</div>`;

    grid.innerHTML = results.map((r, idx) => `
      <article class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5 text-xs">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded bg-corp-navy text-white text-[11px] font-bold">Rank #${r.rank}</span>
              <h3 class="font-display text-base font-bold text-corp-navy">${esc(r.candidateName)}</h3>
              ${riskBadge(r.riskLevel)}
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

        <!-- RISK + CALL QUESTIONS + BLIND SUMMARY -->
        <div class="grid md:grid-cols-2 gap-4">
          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Risk Audit &amp; Call Verification</div>
            <p class="text-[11px] text-slate-700"><strong>Risk Check:</strong> ${esc(r.riskNotes || 'Standard screening check')}</p>
            <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500 pt-1">Ask on 10-Min Screening Call:</div>
            <ul class="space-y-1 text-[11px] text-slate-600 list-decimal pl-4">
              ${(r.verificationQuestions || []).map(q => `<li>${esc(q)}</li>`).join('')}
            </ul>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Client-Safe Blind Summary</div>
            <p class="text-[11px] text-slate-700 leading-relaxed whitespace-pre-line">${esc(r.blindSummary || '')}</p>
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
    `).join('');
  }

  window.__bmCopySummary = function (idx, btn) {
    const r = latestResults[idx];
    if (!r) return;
    const text = `Candidate: ${r.candidateName} (Match: ${r.overallScore}/100 | Client Fit: ${r.clientFitProb}% | Candidate Fit: ${r.candidateSatProb}%)\nSkills: ${r.extractedSkills}\nRisk: ${r.riskLevel} — ${r.riskNotes}\n\nCalibration Summary:\n${r.blindSummary}`;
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
      skill_ratings: `Overall Match: ${r.overallScore}/100, Client Fit: ${r.clientFitProb}%, Candidate Fit: ${r.candidateSatProb}%`,
      joining_risk: ['Green', 'Amber', 'Red'].includes(r.riskLevel) ? r.riskLevel : 'Amber',
      risk_notes: r.riskNotes || 'Ranked via Bulk Resume Matcher',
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
