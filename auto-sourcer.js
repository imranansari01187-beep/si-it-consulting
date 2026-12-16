// SI IT Consulting — 1-Click AI Auto-Sourcing Engine (Live LinkedIn Profiles -> Ranked Shortlist -> 1-Click Pipeline Save)
(function () {
  let cfg = null;
  let sourcedList = [];
  let savedUrls = new Set();

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function renderUI() {
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;

    mount.innerHTML = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">Live Talent Discovery</div>
            <h2 class="font-display text-lg font-bold text-corp-navy mt-0.5">1-Click AI Auto-Sourcing Engine</h2>
            <p class="text-xs text-slate-500 mt-0.5">Select any active mandate or paste any JD (IT, Engineering, Manufacturing, BIM/EPC, HR, Finance) to automatically fetch, filter, and rank eligible live LinkedIn candidates right inside your workspace.</p>
          </div>
          <span id="asEngineBadge" class="px-3 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">Serper + Gemini Ready</span>
        </div>

        <div class="grid lg:grid-cols-12 gap-5 text-xs">
          <div class="lg:col-span-5 space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Load From Active Mandate (Optional)</label>
              <select id="asMandateSelect" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal">
                <option value="">-- Custom JD / Select Active Mandate --</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Role Title *</label>
                <input id="asTitle" type="text" placeholder="e.g., Quality Control Technician" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Target Location *</label>
                <input id="asLocation" type="text" placeholder="e.g., Pittsburgh, PA" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Target Market</label>
                <select id="asMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal">
                  <option value="USA">USA</option>
                  <option value="Dubai">Dubai / UAE</option>
                  <option value="India">India</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Must-Have Keywords (Optional)</label>
                <input id="asKeywords" type="text" placeholder="e.g., QMS, Inverter, ISO" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
            </div>
          </div>

          <div class="lg:col-span-7 flex flex-col justify-between space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Job Description &amp; Requirements *</label>
              <textarea id="asJdText" rows="5" placeholder="Paste JD summary, domain, tools, and years of experience..." class="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal"></textarea>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <span class="text-[11px] text-slate-500">Zero LinkedIn login risk &bull; Uses live Google X-Ray + Gemini AI ranking</span>
              <button type="button" id="asRunBtn" class="px-6 py-2.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold shadow-sm transition">
                Auto-Source Eligible Candidates
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- STATUS + RESULTS -->
      <div id="asResultsWrap" class="hidden space-y-4">
        <div id="asStatusBox" class="p-4 rounded-xl border text-xs space-y-1.5"></div>
        <div id="asCardsGrid" class="grid md:grid-cols-2 gap-4"></div>
      </div>
    `;

    document.getElementById('asMandateSelect').addEventListener('change', (e) => fillFromMandate(e.target.value, false));
    document.getElementById('asRunBtn').addEventListener('click', runAutoSource);
    populateMandates();
  }

  function populateMandates() {
    const sel = document.getElementById('asMandateSelect');
    if (!sel || !cfg || !cfg.getMandates) return;
    const list = cfg.getMandates() || [];
    const cur = sel.value;
    sel.innerHTML = `<option value="">-- Custom JD / Select Active Mandate --</option>` +
      list.map(m => `<option value="${esc(m.id)}">${esc(m.id)} — ${esc(m.title)} (${esc(m.market)})</option>`).join('');
    if (cur) sel.value = cur;
  }

  function fillFromMandate(mandateId, autoRun) {
    if (!mandateId || !cfg || !cfg.getMandates) return;
    const m = (cfg.getMandates() || []).find(x => x.id === mandateId);
    if (!m) return;

    const sel = document.getElementById('asMandateSelect');
    if (sel) sel.value = m.id;
    document.getElementById('asTitle').value = m.title || '';
    document.getElementById('asLocation').value = (m.location || m.market || '').replace(/\(.*?\)/g, '').trim();
    document.getElementById('asMarket').value = ['USA', 'Dubai', 'India'].includes(m.market) ? m.market : 'USA';

    const skills = Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || '');
    document.getElementById('asKeywords').value = skills.split(',').slice(0, 3).map(s => s.trim()).join(', ');
    document.getElementById('asJdText').value =
      `Role: ${m.title}\nDivision: ${m.division} (${m.market})\nLocation: ${m.location}\nBudget: ${m.rate}\nCore Skills: ${skills}${m.market_pulse ? '\nDetails: ' + m.market_pulse : ''}`;

    if (autoRun) runAutoSource();
  }

  async function runAutoSource() {
    const roleTitle = document.getElementById('asTitle').value.trim();
    const location = document.getElementById('asLocation').value.trim();
    const market = document.getElementById('asMarket').value;
    const extraKeywords = document.getElementById('asKeywords').value.trim();
    const jdText = document.getElementById('asJdText').value.trim();

    if (!roleTitle && !jdText) return alert('Please select a mandate or enter Role Title / JD first.');

    const btn = document.getElementById('asRunBtn');
    const badge = document.getElementById('asEngineBadge');
    const wrap = document.getElementById('asResultsWrap');
    const statusBox = document.getElementById('asStatusBox');
    const grid = document.getElementById('asCardsGrid');

    btn.disabled = true;
    btn.textContent = 'Sourcing Live Profiles...';
    badge.textContent = 'Scanning Live Profiles...';
    badge.className = 'px-3 py-1 rounded-lg bg-sky-50 border border-sky-200 text-corp-teal text-[11px] font-semibold';

    wrap.classList.remove('hidden');
    statusBox.className = 'p-4 rounded-xl border border-sky-200 bg-sky-50/70 text-corp-navy text-xs flex items-center gap-3';
    statusBox.innerHTML = `<span class="inline-block w-4 h-4 border-2 border-corp-teal border-t-transparent rounded-full animate-spin shrink-0"></span><span>Running live X-Ray sourcing via Serper.dev and ranking eligible profiles with Gemini AI...</span>`;
    grid.innerHTML = '';

    const me = cfg.getUser ? cfg.getUser() : null;
    const recruiterName = me ? me.full_name : 'SI IT Talent Desk';

    try {
      const resp = await fetch('/api/auto-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleTitle, location, market, jdText, extraKeywords, recruiterName })
      });
      const data = await resp.json();

      btn.disabled = false;
      btn.textContent = 'Auto-Source Eligible Candidates';

      if (!data || !data.ok) {
        badge.textContent = data?.reason === 'NO_SERPER_KEY' ? 'Setup Needed' : 'Error';
        badge.className = 'px-3 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold';
        statusBox.className = 'p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
        statusBox.innerHTML = `<strong>Auto-Sourcing Paused:</strong> ${esc(data?.message || 'Unable to fetch profiles right now.')}`;
        return;
      }

      sourcedList = data.candidates || [];
      badge.textContent = data.mode === 'gemini' ? `Live AI Active (${data.model})` : 'Live Search (Local Rank)';
      badge.className = data.mode === 'gemini'
        ? 'px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold'
        : 'px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold';

      if (!sourcedList.length) {
        statusBox.className = 'p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs space-y-1';
        statusBox.innerHTML = `<div><strong>0 profiles found for this exact filter.</strong> ${esc(data.message || '')}</div>
          <div class="text-[11px] font-mono text-amber-800">Query tried: ${esc((data.queriesUsed || []).join(' | '))}</div>`;
        return;
      }

      statusBox.className = 'p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 text-xs space-y-1';
      statusBox.innerHTML = `
        <div class="flex flex-wrap justify-between gap-2">
          <span><strong>Found ${sourcedList.length} Eligible Live Candidates</strong> (filtered from ${data.totalScanned} live LinkedIn profiles via Serper + ${esc(data.model)})</span>
          <span class="text-[11px] text-emerald-800 font-semibold">Tip: Use Apollo/ContactOut on LinkedIn for direct email/phone</span>
        </div>
        <div class="text-[10px] font-mono text-emerald-800/90 break-all">X-Ray Queries: ${esc((data.queriesUsed || []).join('   |   '))}</div>`;

      renderCards();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Auto-Source Eligible Candidates';
      badge.textContent = 'Connection Error';
      badge.className = 'px-3 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold';
      statusBox.className = 'p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
      statusBox.innerHTML = `<strong>Request Error:</strong> ${esc(err.message || 'Check network connection.')}`;
    }
  }

  function renderCards() {
    const grid = document.getElementById('asCardsGrid');
    grid.innerHTML = sourcedList.map((c, idx) => {
      const score = Number(c.matchScore) || 75;
      const scoreCls = score >= 82 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : (score >= 68 ? 'bg-sky-50 border-sky-200 text-corp-navy' : 'bg-amber-50 border-amber-200 text-amber-900');
      const isSaved = savedUrls.has(c.linkedinUrl);

      return `
        <article class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4 text-xs">
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-corp-navy text-white text-[10px] font-bold">#${c.rank || idx + 1}</span>
                  <h3 class="font-display text-sm font-bold text-corp-navy truncate">${esc(c.name)}</h3>
                </div>
                <div class="text-[11px] font-semibold text-slate-700 mt-1">${esc(c.currentTitle || '')}</div>
                <div class="text-[11px] text-slate-500">${esc(c.currentCompany || '')} &bull; ${esc(c.location || 'Verify on LinkedIn')}</div>
              </div>
              <div class="px-2.5 py-1.5 rounded-lg border ${scoreCls} text-center shrink-0">
                <div class="text-[9px] uppercase font-bold opacity-80">Match</div>
                <div class="text-base font-extrabold leading-tight">${score}%</div>
              </div>
            </div>

            ${Array.isArray(c.skillsMatched) && c.skillsMatched.length ? `
              <div class="flex flex-wrap gap-1.5">
                ${c.skillsMatched.map(s => `<span class="px-2 py-0.5 rounded bg-slate-100 text-corp-navy text-[10px] font-semibold">${esc(s)}</span>`).join('')}
              </div>` : ''}

            <ul class="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
              ${(c.matchReasons || []).map(r => `<li>${esc(r)}</li>`).join('')}
            </ul>

            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div class="flex justify-between items-center">
                <span class="text-[10px] font-bold uppercase tracking-wider text-corp-teal">Personalized Outreach Draft</span>
                <button type="button" onclick="window.__asCopyMsg(${idx}, this)" class="text-[11px] font-semibold text-corp-navy hover:underline">Copy Message</button>
              </div>
              <p class="text-[11px] text-slate-700 whitespace-pre-line leading-relaxed">${esc(c.personalizedOutreach || '')}</p>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <a href="${esc(c.linkedinUrl)}" target="_blank" rel="noopener" class="px-3.5 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-corp-navy font-semibold text-[11px] transition">
              Open LinkedIn Profile &rarr;
            </a>
            <button type="button" onclick="window.__asSavePipeline(${idx}, this)" ${isSaved ? 'disabled' : ''} class="px-4 py-1.5 rounded-lg ${isSaved ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 cursor-default' : 'bg-corp-navy hover:bg-corp-teal text-white'} font-semibold text-[11px] transition">
              ${isSaved ? 'Saved to Pipeline' : '+ Save to Pipeline'}
            </button>
          </div>
        </article>`;
    }).join('');
  }

  window.__asCopyMsg = function (idx, btn) {
    const c = sourcedList[idx];
    if (!c) return;
    navigator.clipboard.writeText(c.personalizedOutreach || '').then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1500);
    });
  };

  window.__asSavePipeline = async function (idx, btn) {
    const c = sourcedList[idx];
    if (!c || !cfg || !cfg.sb) return;

    const mandates = (cfg.getMandates && cfg.getMandates()) || [];
    const selectedMandate = document.getElementById('asMandateSelect').value || (mandates[0] ? mandates[0].id : 'SI-IT-101');
    const me = cfg.getUser ? cfg.getUser() : null;
    const slug = String(c.name || 'candidate').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'sourced';

    btn.disabled = true;
    btn.textContent = 'Saving...';

    const row = {
      id: 'CN-' + Date.now().toString().slice(-5),
      mandate_id: selectedMandate,
      candidate_name: c.name || 'Sourced Candidate',
      candidate_email: `${slug}.${Date.now().toString().slice(-3)}@linkedin.pending`,
      candidate_phone: 'Enrich via Apollo/Call',
      location: c.location || document.getElementById('asLocation').value.trim() || 'Verify on LinkedIn',
      work_auth: 'Verify on screening call',
      expected_rate: 'Confirm on screening call',
      skills: (Array.isArray(c.skillsMatched) && c.skillsMatched.length ? c.skillsMatched.join(', ') : c.currentTitle) || 'Auto-Sourced',
      skill_ratings: `AI Auto-Source Match: ${c.matchScore || 75}%`,
      joining_risk: 'Amber',
      risk_notes: 'Freshly auto-sourced from LinkedIn — confirm availability, rate, and resume on call.',
      stage: 'Sourced',
      notes: `LinkedIn Profile: ${c.linkedinUrl}\nCurrent Role: ${c.currentTitle || ''} at ${c.currentCompany || ''}\n\nMatch Reasons:\n- ${(c.matchReasons || []).join('\n- ')}`,
      recruiter_email: me ? me.email : '',
      source: 'AI Auto-Sourcer'
    };

    const { error } = await cfg.sb.from('pipeline').insert(row);
    if (error) {
      btn.disabled = false;
      btn.textContent = '+ Save to Pipeline';
      return alert('Error saving candidate: ' + error.message);
    }

    savedUrls.add(c.linkedinUrl);
    btn.textContent = 'Saved to Pipeline';
    btn.className = 'px-4 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px] cursor-default';
    if (cfg.onSaved) cfg.onSaved();
  };

  window.initAutoSourcer = function (config) {
    cfg = config;
    renderUI();
  };

  window.refreshAutoSourcerMandates = function () {
    populateMandates();
  };

  window.loadMandateIntoAutoSourcer = function (mandateId) {
    populateMandates();
    fillFromMandate(mandateId, true);
  };
})();
