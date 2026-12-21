// SI IT Consulting — AI VMS / Blind Branded Resume Re-Formatter Modal & PDF Exporter
(function () {
  let cfg = null;
  let lastFormatted = null;
  let lastPiiStats = null;
  let lastMeta = { siVerified: false, mandateId: '', engagementType: '', rate: '' };
  let libsLoading = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  function getMandates() {
    return cfg && typeof cfg.getMandates === 'function' ? (cfg.getMandates() || []) : [];
  }

  function getPipeline() {
    return cfg && typeof cfg.getPipeline === 'function' ? (cfg.getPipeline() || []) : [];
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  async function ensureParsersLoaded() {
    if (!libsLoading) {
      libsLoading = Promise.all([
        window.pdfjsLib ? Promise.resolve() : loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'),
        window.mammoth ? Promise.resolve() : loadScriptOnce('https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js')
      ]).then(() => {
        if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        }
      });
    }
    return libsLoading;
  }

  async function extractTextFromArrayBuffer(buf, fileName) {
    const lower = String(fileName || '').toLowerCase();
    if (lower.endsWith('.txt')) {
      return new TextDecoder('utf-8').decode(buf);
    }
    await ensureParsersLoaded();
    if (lower.endsWith('.pdf')) {
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      let out = '';
      const maxPages = Math.min(pdf.numPages, 10);
      for (let i = 1; i <= maxPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        out += content.items.map(it => it.str).join(' ') + '\n';
      }
      return out.trim();
    }
    if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      return (res.value || '').trim();
    }
    throw new Error('Unsupported file format. Please upload PDF, DOCX, or TXT.');
  }

  function ensureModalDom() {
    if (document.getElementById('siResumeFormatterModal')) return;

    const modal = document.createElement('div');
    modal.id = 'siResumeFormatterModal';
    modal.className = 'fixed inset-0 z-50 hidden bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-6xl w-full max-h-[94vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <!-- Header -->
        <div class="px-5 py-3.5 bg-[#0B1638] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-sky-400/20 text-sky-300 text-[10px] font-bold uppercase tracking-wider">AI VMS &amp; Blind Resume Formatter</span>
              <span id="siRfModelBadge" class="px-2 py-0.5 rounded bg-white/10 text-emerald-300 text-[10px] font-semibold">SI Letterhead Ready</span>
            </div>
            <div class="text-sm sm:text-base font-bold text-white truncate mt-0.5">1-Click PII Redaction + JD-Aligned Branded Resume PDF</div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="siRfCopyBtn" onclick="window.siRfCopyPlainText(this)" class="hidden px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition">Copy Text</button>
            <button type="button" id="siRfPrintBtn" onclick="window.siRfExportPdf()" class="hidden px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-sm transition">Export SI Branded PDF</button>
            <button type="button" onclick="window.closeResumeFormatter()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none">&times;</button>
          </div>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto bg-slate-50/70 p-5 grid lg:grid-cols-12 gap-5 text-xs">
          <!-- LEFT INPUT COLUMN -->
          <div class="lg:col-span-5 space-y-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">1. Candidate &amp; Mandate Context</div>
              <div class="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Load Pipeline Candidate</label>
                  <select id="siRfCandSelect" onchange="window.siRfPickCandidate(this.value)" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"></select>
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Target Mandate (For JD Alignment)</label>
                  <select id="siRfMandateSelect" onchange="window.siRfPickMandate(this.value)" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium"></select>
                </div>
              </div>

              <div class="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Candidate Name</label>
                  <input id="siRfCandName" type="text" placeholder="e.g., Rahul Sharma" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Submittal Header Mode</label>
                  <select id="siRfDisplayMode" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0F2156]">
                    <option value="blind">Blind (First + Initial + ID)</option>
                    <option value="vms_name">VMS Standard (Full Name, No Contacts)</option>
                  </select>
                </div>
              </div>

              <div class="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">City / Region (No Street)</label>
                  <input id="siRfLocation" type="text" placeholder="e.g., Dallas, TX / Dubai / Bengaluru" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Work Auth / Availability</label>
                  <input id="siRfWorkAuth" type="text" placeholder="e.g., H1B C2C • 2 Weeks Notice" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div class="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Target Role Title</label>
                  <input id="siRfRoleTitle" type="text" placeholder="e.g., Senior AWS DevOps Engineer" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Target Must-Have Skills</label>
                  <input id="siRfMandateSkills" type="text" placeholder="AWS, Kubernetes, Terraform, Python" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <label class="inline-flex items-center gap-2 font-semibold text-emerald-800 cursor-pointer pt-1">
                <input id="siRfIncludeVerified" type="checkbox" checked class="w-3.5 h-3.5 accent-emerald-600" />
                <span>Show SI Anti-Proxy Vetted &amp; Work-Auth Strip on PDF</span>
              </label>
            </div>

            <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">2. Source Resume (PDF / DOCX / Paste)</span>
                <button type="button" id="siRfLoadStoredBtn" onclick="window.siRfFetchStoredResume()" class="hidden px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0F2156] text-[10px] font-bold">Auto-Read Stored PDF</button>
              </div>
              <input id="siRfFileInput" type="file" accept=".pdf,.docx,.doc,.txt" onchange="window.siRfHandleFile(event)" class="w-full px-3 py-2 border border-dashed border-slate-300 rounded-lg bg-slate-50 text-[11px] cursor-pointer" />
              <div id="siRfExtractStatus" class="text-[11px] text-slate-500">Upload PDF/DOCX or paste raw resume text below. Zero fake experience is ever added.</div>
              <textarea id="siRfRawText" rows="8" placeholder="Raw candidate resume text appears here after file upload, or paste directly..." class="w-full px-3 py-2 border border-slate-300 rounded-lg text-[11px] font-mono leading-relaxed"></textarea>
              <button type="button" id="siRfRunBtn" onclick="window.siRfGenerate()" class="w-full py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold shadow-sm transition">
                Reformat &amp; Scrub PII on SI Letterhead
              </button>
            </div>
          </div>

          <!-- RIGHT LIVE PREVIEW COLUMN -->
          <div class="lg:col-span-7 flex flex-col">
            <div id="siRfPreviewArea" class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8 flex-1 overflow-y-auto">
              <div class="py-20 text-center space-y-2 text-slate-400">
                <div class="text-sm font-bold text-[#0F2156]">SI IT Consulting Branded Blind Resume Preview</div>
                <p class="text-xs max-w-md mx-auto">Upload a candidate's raw PDF/DOCX on the left (or select a candidate from your pipeline) and click <strong>Reformat &amp; Scrub PII</strong> to preview and export a clean VMS/Blind PDF.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeResumeFormatter();
    });

    document.body.appendChild(modal);
  }

  function renderPreviewCard(f, stats) {
    const showVetted = document.getElementById('siRfIncludeVerified')?.checked;
    const redactionCount = stats ? stats.total : 0;

    return `
      <div class="space-y-5 text-slate-800">
        <!-- Redaction Confirmation Banner (Screen Only) -->
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900">
          <div><strong>PII Scrubber Passed:</strong> ${redactionCount} contact artifact(s) stripped (${stats?.emails || 0} email, ${stats?.phones || 0} phone, ${stats?.links || 0} link) &bull; ${esc(f.redactionNotes)}</div>
          <button type="button" onclick="window.siRfExportPdf()" class="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] shrink-0">Download Branded PDF</button>
        </div>

        <!-- Branded Letterhead Preview -->
        <div class="border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div class="bg-[#0B1638] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4 border-b-4 border-[#0E7490]">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400">SI IT Consulting &amp; Staffing &bull; Official Submittal Copy</div>
              <h2 class="font-display text-2xl font-extrabold text-white mt-1">${esc(f.displayName)}</h2>
              <div class="text-xs text-slate-200 font-medium mt-0.5">${esc(f.headline)}</div>
            </div>
            <div class="text-right text-[11px] space-y-1">
              ${f.locationBadge ? `<div class="text-slate-200 font-semibold">${esc(f.locationBadge)}</div>` : ''}
              ${f.experienceYears ? `<div class="text-sky-300 font-bold">${esc(f.experienceYears)} Experience</div>` : ''}
              <div class="text-[10px] text-slate-400">Direct Contacts Protected &bull; Via SI Delivery Desk</div>
            </div>
          </div>

          ${showVetted ? `
            <div class="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div class="flex flex-wrap items-center gap-3">
                <span><strong class="text-[#0F2156]">Work Auth / Availability:</strong> ${esc(f.workAuthBadge)}</span>
                ${lastMeta.mandateId ? `<span><strong class="text-[#0F2156]">Mandate Ref:</strong> ${esc(lastMeta.mandateId)}</span>` : ''}
              </div>
              <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">${lastMeta.siVerified ? 'SI Anti-Proxy Verified' : 'SI Screened & Formatted'}</span>
            </div>
          ` : ''}

          <div class="p-6 space-y-5 text-xs">
            <!-- Executive Summary -->
            <div>
              <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] border-b border-slate-200 pb-1 mb-2">Executive Summary</h3>
              <p class="text-slate-700 leading-relaxed">${esc(f.executiveSummary)}</p>
            </div>

            <!-- JD Alignment Matrix -->
            ${f.jdAlignment && f.jdAlignment.length ? `
              <div>
                <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] border-b border-slate-200 pb-1 mb-2">Role Alignment Matrix</h3>
                <div class="overflow-x-auto border border-slate-200 rounded-lg">
                  <table class="w-full text-left text-[11px]">
                    <thead class="bg-slate-50 text-slate-500 uppercase text-[10px] border-b border-slate-200">
                      <tr><th class="px-3 py-2 font-bold">Required Skill</th><th class="px-3 py-2 font-bold">Fit</th><th class="px-3 py-2 font-bold">Resume Evidence</th></tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${f.jdAlignment.map(r => `
                        <tr>
                          <td class="px-3 py-2 font-semibold text-[#0F2156]">${esc(r.skill)}</td>
                          <td class="px-3 py-2"><span class="px-2 py-0.5 rounded text-[10px] font-bold ${r.matchLevel === 'Strong' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : (r.matchLevel === 'Gap' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-amber-50 text-amber-800 border border-amber-200')}">${esc(r.matchLevel)}</span></td>
                          <td class="px-3 py-2 text-slate-600">${esc(r.evidence)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}

            <!-- Core Competencies -->
            ${f.coreCompetencies && f.coreCompetencies.length ? `
              <div>
                <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] border-b border-slate-200 pb-1 mb-2">Core Technical Competencies</h3>
                <div class="space-y-1.5">
                  ${f.coreCompetencies.map(g => `
                    <div class="flex flex-wrap gap-1.5 items-baseline">
                      <strong class="text-[#0F2156] min-w-[155px]">${esc(g.category)}:</strong>
                      <span class="text-slate-700 flex-1">${esc((g.items || []).join(', '))}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <!-- Work Experience -->
            <div>
              <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] border-b border-slate-200 pb-1 mb-3">Professional Experience</h3>
              <div class="space-y-4">
                ${(f.experience || []).map(exp => `
                  <div class="space-y-1.5">
                    <div class="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <strong class="text-sm text-[#0F2156]">${esc(exp.role)}</strong>
                        <span class="text-[#0E7490] font-semibold"> &bull; ${esc(exp.company)}</span>
                      </div>
                      <div class="text-[11px] font-semibold text-slate-500">${esc(exp.duration)}${exp.location ? ' | ' + esc(exp.location) : ''}</div>
                    </div>
                    <ul class="list-disc pl-5 space-y-1 text-slate-700 leading-relaxed">
                      ${(exp.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}
                    </ul>
                  </div>
                `).join('')}
              </div>
            </div>

            <!-- Education & Certifications -->
            ${(f.education?.length || f.certifications?.length) ? `
              <div class="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                ${f.education?.length ? `
                  <div>
                    <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] mb-1.5">Education</h3>
                    <div class="space-y-1">
                      ${f.education.map(ed => `<div class="text-[11px]"><strong class="text-slate-800">${esc(ed.degree)}</strong> — ${esc(ed.institution)}${ed.year ? ' (' + esc(ed.year) + ')' : ''}</div>`).join('')}
                    </div>
                  </div>
                ` : ''}
                ${f.certifications?.length ? `
                  <div>
                    <h3 class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F2156] mb-1.5">Certifications</h3>
                    <ul class="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                      ${f.certifications.map(ct => `<li>${esc(ct)}</li>`).join('')}
                    </ul>
                  </div>
                ` : ''}
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // INTERACTIVE HANDLERS
  // =========================================================================
  window.openResumeFormatter = function (candidateId = '', mandateId = '') {
    ensureModalDom();
    const cands = getPipeline();
    const mandates = getMandates();

    const cSel = document.getElementById('siRfCandSelect');
    cSel.innerHTML = `<option value="">-- Fresh / Standalone Resume --</option>` +
      cands.map(c => `<option value="${esc(c.id)}">${esc(c.candidate_name)} (${esc(c.mandate_id || c.id)})</option>`).join('');

    const mSel = document.getElementById('siRfMandateSelect');
    mSel.innerHTML = `<option value="">-- General / No Mandate Selected --</option>` +
      mandates.map(m => `<option value="${esc(m.id)}">${esc(m.id)} (${esc(m.market)}) — ${esc(m.title)}</option>`).join('');

    document.getElementById('siRfFileInput').value = '';
    document.getElementById('siRfLoadStoredBtn').classList.add('hidden');
    lastMeta = { siVerified: false, mandateId: '', engagementType: '', rate: '', resumeUrl: '' };

    if (candidateId) {
      cSel.value = candidateId;
      window.siRfPickCandidate(candidateId);
    } else if (mandateId) {
      mSel.value = mandateId;
      window.siRfPickMandate(mandateId);
    }

    document.getElementById('siResumeFormatterModal').classList.remove('hidden');
  };

  window.closeResumeFormatter = function () {
    const m = document.getElementById('siResumeFormatterModal');
    if (m) m.classList.add('hidden');
  };

  window.siRfPickCandidate = function (candId) {
    const btn = document.getElementById('siRfLoadStoredBtn');
    const c = getPipeline().find(x => String(x.id) === String(candId));
    if (!c) {
      if (btn) btn.classList.add('hidden');
      return;
    }
    document.getElementById('siRfCandName').value = c.candidate_name || '';
    document.getElementById('siRfLocation').value = c.location || '';
    document.getElementById('siRfWorkAuth').value = c.work_auth || '';
    lastMeta.siVerified = !!c.si_verified;
    lastMeta.rate = c.expected_rate || '';
    lastMeta.resumeUrl = c.resume_url || '';

    if (c.mandate_id) {
      document.getElementById('siRfMandateSelect').value = c.mandate_id;
      window.siRfPickMandate(c.mandate_id);
    }

    if (btn) {
      if (c.resume_url) {
        btn.classList.remove('hidden');
        document.getElementById('siRfExtractStatus').textContent = 'Stored resume found! Click "Auto-Read Stored PDF" or upload a newer file.';
      } else {
        btn.classList.add('hidden');
      }
    }
  };

  window.siRfPickMandate = function (mandateId) {
    const m = getMandates().find(x => String(x.id) === String(mandateId));
    if (!m) return;
    document.getElementById('siRfRoleTitle').value = m.title || '';
    document.getElementById('siRfMandateSkills').value = Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || '');
    lastMeta.mandateId = m.id || '';
    lastMeta.engagementType = m.engagement_type || '';
  };

  window.siRfHandleFile = async function (e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const st = document.getElementById('siRfExtractStatus');
    st.textContent = `Reading ${f.name}...`;
    try {
      const buf = await f.arrayBuffer();
      const text = await extractTextFromArrayBuffer(buf, f.name);
      if (!text || text.length < 30) {
        throw new Error('Could not extract selectable text (file may be a scanned image PDF). Paste text manually.');
      }
      document.getElementById('siRfRawText').value = text;
      st.innerHTML = `<span class="text-emerald-700 font-semibold">Extracted ${text.length.toLocaleString()} characters from ${esc(f.name)}. Ready to format!</span>`;
    } catch (err) {
      st.innerHTML = `<span class="text-rose-700 font-semibold">${esc(err.message || 'File read error.')}</span>`;
    }
  };

  window.siRfFetchStoredResume = async function () {
    const url = lastMeta.resumeUrl;
    if (!url) return alert('No stored resume URL for this candidate.');
    const st = document.getElementById('siRfExtractStatus');
    st.textContent = 'Downloading & reading candidate resume from cloud storage...';
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Storage fetch failed (' + resp.status + ').');
      const buf = await resp.arrayBuffer();
      const cleanPath = url.split('?')[0];
      const text = await extractTextFromArrayBuffer(buf, cleanPath);
      if (!text || text.length < 30) throw new Error('PDF appears image-only. Please paste text or upload DOCX.');
      document.getElementById('siRfRawText').value = text;
      st.innerHTML = `<span class="text-emerald-700 font-semibold">Auto-loaded ${text.length.toLocaleString()} characters from stored resume!</span>`;
    } catch (err) {
      st.innerHTML = `<span class="text-rose-700 font-semibold">${esc(err.message || 'Could not auto-read stored resume. Upload file directly.')}</span>`;
    }
  };

  window.siRfGenerate = async function () {
    const resumeText = (document.getElementById('siRfRawText')?.value || '').trim();
    if (resumeText.length < 40) {
      return alert('Pehle candidate ka PDF/DOCX upload karo ya resume text paste karo.');
    }

    const btn = document.getElementById('siRfRunBtn');
    const preview = document.getElementById('siRfPreviewArea');
    const badge = document.getElementById('siRfModelBadge');
    const candId = document.getElementById('siRfCandSelect')?.value || '';
    const mandateId = document.getElementById('siRfMandateSelect')?.value || '';
    const m = getMandates().find(x => String(x.id) === String(mandateId));

    btn.disabled = true; btn.textContent = 'Scrubbing PII & Formatting...';
    if (badge) badge.textContent = 'Formatting...';
    preview.innerHTML = `<div class="py-20 text-center space-y-3"><div class="w-9 h-9 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Stripping PII, aligning competencies to JD &amp; building SI Letterhead...</div></div>`;

    try {
      const resp = await fetch('/api/resume-formatter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeText,
          candidateName: (document.getElementById('siRfCandName')?.value || '').trim(),
          candidateId: candId || ('SI-' + Date.now().toString().slice(-4)),
          location: (document.getElementById('siRfLocation')?.value || '').trim(),
          workAuth: (document.getElementById('siRfWorkAuth')?.value || '').trim(),
          rate: lastMeta.rate || '',
          mandateTitle: (document.getElementById('siRfRoleTitle')?.value || '').trim(),
          mandateMarket: m?.market || 'USA',
          mandateSkills: (document.getElementById('siRfMandateSkills')?.value || '').trim(),
          engagementType: m?.engagement_type || '',
          displayMode: document.getElementById('siRfDisplayMode')?.value || 'blind'
        })
      });

      const data = await resp.json();
      if (!data || !data.ok || !data.formatted) {
        throw new Error(data?.message || 'Resume formatting failed.');
      }

      lastFormatted = data.formatted;
      lastPiiStats = data.piiStats || { emails: 0, phones: 0, links: 0, total: 0 };
      if (badge) badge.textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Local Scrubber';
      document.getElementById('siRfCopyBtn').classList.remove('hidden');
      document.getElementById('siRfPrintBtn').classList.remove('hidden');
      preview.innerHTML = renderPreviewCard(lastFormatted, lastPiiStats);
    } catch (err) {
      preview.innerHTML = `<div class="p-6 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">${esc(err.message || 'Formatting error.')}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Reformat & Scrub PII on SI Letterhead';
    }
  };

  window.siRfCopyPlainText = function (btn) {
    if (!lastFormatted) return;
    const f = lastFormatted;
    const lines = [
      `SI IT CONSULTING & STAFFING — BLIND SUBMITTAL RESUME`,
      `${f.displayName} | ${f.headline}`,
      `${f.locationBadge}${f.experienceYears ? ' | ' + f.experienceYears : ''}${f.workAuthBadge ? ' | ' + f.workAuthBadge : ''}`,
      ``,
      `EXECUTIVE SUMMARY`,
      f.executiveSummary,
      ``
    ];
    if (f.coreCompetencies?.length) {
      lines.push(`CORE COMPETENCIES`);
      f.coreCompetencies.forEach(g => lines.push(`- ${g.category}: ${(g.items || []).join(', ')}`));
      lines.push(``);
    }
    lines.push(`PROFESSIONAL EXPERIENCE`);
    (f.experience || []).forEach(exp => {
      lines.push(`${exp.role} — ${exp.company} (${exp.duration}${exp.location ? ', ' + exp.location : ''})`);
      (exp.bullets || []).forEach(b => lines.push(`  • ${b}`));
      lines.push(``);
    });
    if (f.education?.length) {
      lines.push(`EDUCATION`);
      f.education.forEach(ed => lines.push(`- ${ed.degree}, ${ed.institution}${ed.year ? ' (' + ed.year + ')' : ''}`));
      lines.push(``);
    }
    if (f.certifications?.length) {
      lines.push(`CERTIFICATIONS`);
      f.certifications.forEach(ct => lines.push(`- ${ct}`));
    }
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = old; }, 1500);
    });
  };

  window.siRfExportPdf = function () {
    if (!lastFormatted) return alert('Generate the formatted resume first.');
    const f = lastFormatted;
    const showVetted = document.getElementById('siRfIncludeVerified')?.checked;
    const w = window.open('', '_blank', 'width=880,height=980');
    if (!w) return alert('Please allow pop-ups in your browser to export the SI Branded PDF.');

    w.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>${esc(f.displayName)} — SI IT Consulting Submittal Resume</title>
  <style>
    @page { size: A4; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #1E293B; margin: 0; padding: 0; background: #FFFFFF; font-size: 11px; line-height: 1.5; }
    .hdr { background: #0B1638; color: #FFFFFF; padding: 20px 24px; border-bottom: 4px solid #0E7490; display: flex; justify-content: space-between; align-items: center; border-radius: 8px 8px 0 0; }
    .brand { font-size: 10px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; color: #38BDF8; }
    .name { font-size: 22px; font-weight: 800; margin: 4px 0 2px; letter-spacing: -0.3px; }
    .headline { font-size: 12px; color: #E2E8F0; font-weight: 500; }
    .meta { text-align: right; font-size: 11px; color: #CBD5E1; }
    .meta strong { color: #FFFFFF; display: block; font-size: 12px; }
    .strip { background: #F8FAFC; border: 1px solid #E2E8F0; border-top: none; padding: 8px 24px; display: flex; justify-content: space-between; align-items: center; font-size: 10.5px; }
    .badge { background: #DCFCE7; color: #166534; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 10px; }
    .body { padding: 18px 24px 24px; border: 1px solid #E2E8F0; border-top: none; border-radius: 0 0 8px 8px; }
    h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #0F2156; border-bottom: 1.5px solid #0F2156; padding-bottom: 3px; margin: 16px 0 8px; }
    h3:first-child { margin-top: 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10.5px; }
    th { text-align: left; background: #F1F5F9; color: #334155; padding: 6px 8px; border: 1px solid #E2E8F0; font-size: 9.5px; text-transform: uppercase; }
    td { padding: 6px 8px; border: 1px solid #E2E8F0; vertical-align: top; }
    .fit-Strong { color: #166534; font-weight: 700; }
    .fit-Moderate { color: #92400E; font-weight: 700; }
    .fit-Gap { color: #991B1B; font-weight: 700; }
    .comp-row { margin-bottom: 4px; }
    .comp-cat { font-weight: 700; color: #0F2156; }
    .exp-block { margin-bottom: 12px; page-break-inside: avoid; }
    .exp-hdr { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; }
    .exp-role { font-size: 12px; font-weight: 700; color: #0F2156; }
    .exp-co { font-weight: 700; color: #0E7490; }
    .exp-dt { font-size: 10.5px; color: #64748B; font-weight: 600; }
    ul { margin: 4px 0 0; padding-left: 18px; }
    li { margin-bottom: 3px; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 12px; page-break-inside: avoid; }
    .foot { margin-top: 18px; padding-top: 10px; border-top: 1px solid #E2E8F0; font-size: 9.5px; color: #64748B; display: flex; justify-content: space-between; }
    .no-print { text-align: center; margin: 18px 0; }
    @media print { .no-print { display: none; } .body, .strip { border: none; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">SI IT Consulting &amp; Staffing &bull; Client Submittal Resume</div>
      <div class="name">${esc(f.displayName)}</div>
      <div class="headline">${esc(f.headline)}</div>
    </div>
    <div class="meta">
      <strong>${esc(f.locationBadge)}</strong>
      ${f.experienceYears ? `<div>${esc(f.experienceYears)} Experience</div>` : ''}
      <div>Direct Contacts Redacted</div>
    </div>
  </div>
  ${showVetted ? `
    <div class="strip">
      <div><strong>Work Auth / Availability:</strong> ${esc(f.workAuthBadge)}${lastMeta.mandateId ? ' &nbsp;&bull;&nbsp; <strong>Mandate:</strong> ' + esc(lastMeta.mandateId) : ''}</div>
      <span class="badge">${lastMeta.siVerified ? 'SI Anti-Proxy Verified' : 'SI Screened & Vetted'}</span>
    </div>
  ` : ''}
  <div class="body">
    <h3>Executive Summary</h3>
    <p style="margin:0;">${esc(f.executiveSummary)}</p>

    ${f.jdAlignment?.length ? `
      <h3>Mandate Alignment Matrix</h3>
      <table>
        <thead><tr><th style="width:26%;">Required Skill</th><th style="width:14%;">Fit</th><th>Verified Resume Evidence</th></tr></thead>
        <tbody>
          ${f.jdAlignment.map(r => `<tr><td><strong>${esc(r.skill)}</strong></td><td class="fit-${esc(r.matchLevel)}">${esc(r.matchLevel)}</td><td>${esc(r.evidence)}</td></tr>`).join('')}
        </tbody>
      </table>
    ` : ''}

    ${f.coreCompetencies?.length ? `
      <h3>Core Technical Competencies</h3>
      ${f.coreCompetencies.map(g => `<div class="comp-row"><span class="comp-cat">${esc(g.category)}:</span> ${esc((g.items || []).join(', '))}</div>`).join('')}
    ` : ''}

    <h3>Professional Experience</h3>
    ${(f.experience || []).map(exp => `
      <div class="exp-block">
        <div class="exp-hdr">
          <div><span class="exp-role">${esc(exp.role)}</span> <span class="exp-co">&bull; ${esc(exp.company)}</span></div>
          <div class="exp-dt">${esc(exp.duration)}${exp.location ? ' | ' + esc(exp.location) : ''}</div>
        </div>
        <ul>${(exp.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>
    `).join('')}

    ${(f.education?.length || f.certifications?.length) ? `
      <div class="two-col">
        <div>
          ${f.education?.length ? `<h3>Education</h3>${f.education.map(ed => `<div style="margin-bottom:4px;"><strong>${esc(ed.degree)}</strong><br/>${esc(ed.institution)}${ed.year ? ' (' + esc(ed.year) + ')' : ''}</div>`).join('')}` : ''}
        </div>
        <div>
          ${f.certifications?.length ? `<h3>Certifications</h3><ul>${f.certifications.map(ct => `<li>${esc(ct)}</li>`).join('')}</ul>` : ''}
        </div>
      </div>
    ` : ''}

    <div class="foot">
      <span>Prepared exclusively by SI IT Consulting &amp; Staffing &bull; Confidential Blind Submittal</span>
      <span>USA &bull; Dubai (UAE) &bull; India</span>
    </div>
  </div>
  <div class="no-print">
    <button onclick="window.print()" style="padding:10px 22px;background:#0F2156;color:#FFF;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Print / Save as PDF</button>
  </div>
</body>
</html>`);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 400);
  };

  window.initResumeFormatter = function (config) {
    cfg = config || {};
    ensureModalDom();
  };
})();
