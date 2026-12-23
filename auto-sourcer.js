// SI IT Consulting — 1-Click AI Auto-Sourcing Engine (Frontend v2 — High-Yield 15-20+ + 3-Tier Filter UI)
// Pairs seamlessly with /api/auto-source (Multi-Wave Parallel Search + Auto-Relaxation + 3-Tier AI Ranking)
(function () {
  let cfg = null;
  let sourcedList = [];
  let activeTierFilter = 'ALL';
  let resultSearchQuery = '';
  let savedUrls = new Set();

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function getTierCode(c) {
    const t = String(c?.tier || '').toUpperCase();
    if (t.includes('TIER A')) return 'A';
    if (t.includes('TIER B')) return 'B';
    if (t.includes('TIER C')) return 'C';
    const sc = Number(c?.matchScore) || 70;
    if (sc >= 85) return 'A';
    if (sc >= 72) return 'B';
    return 'C';
  }

  function getTierMeta(code) {
    if (code === 'A') {
      return {
        label: 'Tier A — Direct Hit',
        short: 'Tier A',
        badgeCls: 'bg-emerald-50 border-emerald-200 text-emerald-800',
        dotCls: 'bg-emerald-500'
      };
    }
    if (code === 'B') {
      return {
        label: 'Tier B — Strong Fit',
        short: 'Tier B',
        badgeCls: 'bg-sky-50 border-sky-200 text-corp-navy',
        dotCls: 'bg-sky-500'
      };
    }
    return {
      label: 'Tier C — Relocatable / Backup',
      short: 'Tier C',
      badgeCls: 'bg-amber-50 border-amber-200 text-amber-900',
      dotCls: 'bg-amber-500'
    };
  }

  function renderUI() {
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;

    mount.innerHTML = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">Live Talent Discovery &bull; High-Yield v2</div>
            <h2 class="font-display text-lg font-bold text-corp-navy mt-0.5">1-Click AI Auto-Sourcing Engine (15&ndash;20+ Candidates)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Select any active mandate or paste any JD (US IT, Engineering, Manufacturing, Dubai BIM/EPC, India Tech) to run parallel multi-wave discovery and auto-rank 15&ndash;20+ live LinkedIn candidates across Tier A, B &amp; C.</p>
          </div>
          <span id="asEngineBadge" class="px-3 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">Multi-Wave AI Ready</span>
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
                <input id="asTitle" type="text" placeholder="e.g., Sr. Java Full Stack / BIM Engineer" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Target Location *</label>
                <input id="asLocation" type="text" placeholder="e.g., Dallas, TX / Dubai / Bengaluru" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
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
                <input id="asKeywords" type="text" placeholder="e.g., AWS, Kubernetes, Python" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
            </div>
          </div>

          <div class="lg:col-span-7 flex flex-col justify-between space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Job Description &amp; Requirements *</label>
              <textarea id="asJdText" rows="5" placeholder="Paste JD summary, domain, tools, and years of experience..." class="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal"></textarea>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <span class="text-[11px] text-slate-500">Zero LinkedIn login risk &bull; Parallel Multi-Wave Search + 3-Tier AI Ranking</span>
              <button type="button" id="asRunBtn" class="px-6 py-2.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold shadow-sm transition">
                Auto-Source 15+ Candidates
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- STATUS + TIER FILTERS + RESULTS -->
      <div id="asResultsWrap" class="hidden space-y-4">
        <div id="asStatusBox" class="p-4 rounded-xl border text-xs space-y-2"></div>

        <div id="asFilterBar" class="hidden bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div id="asTierTabs" class="flex flex-wrap items-center gap-1.5"></div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="asResultSearch" type="text" placeholder="Filter results by name, skill, city..." class="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-corp-teal w-52" />
            <button type="button" id="asBulkSaveBtn" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] shadow-sm transition">
              + Save All Tier A
            </button>
          </div>
        </div>

        <div id="asCardsGrid" class="grid md:grid-cols-2 gap-4"></div>
      </div>
    `;

    document.getElementById('asMandateSelect').addEventListener('change', (e) => fillFromMandate(e.target.value, false));
    document.getElementById('asRunBtn').addEventListener('click', runAutoSource);
    document.getElementById('asResultSearch').addEventListener('input', (e) => {
      resultSearchQuery = String(e.target.value || '').trim().toLowerCase();
      renderCards();
    });
    document.getElementById('asBulkSaveBtn').addEventListener('click', bulkSaveFilteredTier);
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
    document.getElementById('asKeywords').value = skills.split(',').slice(0, 5).map(s => s.trim()).filter(Boolean).join(', ');
    document.getElementById('asJdText').value = [
      `Role: ${m.title}`,
      `Division: ${m.division} (${m.market})`,
      `Location: ${m.location}`,
      `Budget: ${m.rate}`,
      m.engagement_type ? `Engagement: ${m.engagement_type}` : '',
      m.work_auth ? `Work Auth: ${m.work_auth}` : '',
      `Core Skills: ${skills}`,
      m.market_pulse ? `Details: ${m.market_pulse}` : ''
    ].filter(Boolean).join('\n');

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
    const filterBar = document.getElementById('asFilterBar');
    const grid = document.getElementById('asCardsGrid');

    activeTierFilter = 'ALL';
    resultSearchQuery = '';
    const searchEl = document.getElementById('asResultSearch');
    if (searchEl) searchEl.value = '';

    btn.disabled = true;
    btn.textContent = 'Running Multi-Wave AI Sourcing...';
    badge.textContent = 'Scanning 3+ Parallel Waves...';
    badge.className = 'px-3 py-1 rounded-lg bg-sky-50 border border-sky-200 text-corp-teal text-[11px] font-semibold';

    wrap.classList.remove('hidden');
    filterBar.classList.add('hidden');
    statusBox.className = 'p-4 rounded-xl border border-sky-200 bg-sky-50/70 text-corp-navy text-xs flex items-center gap-3';
    statusBox.innerHTML = `<span class="inline-block w-4 h-4 border-2 border-corp-teal border-t-transparent rounded-full animate-spin shrink-0"></span><span>Running parallel multi-wave discovery (Exact &rarr; Role Synonyms &rarr; Country-Wide) and ranking 15&ndash;20+ eligible candidates with AI...</span>`;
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
      btn.textContent = 'Auto-Source 15+ Candidates';

      if (!data || !data.ok) {
        const isKeyErr = data?.reason === 'NO_SERPER_KEY' || data?.reason === 'NO_SEARCH_KEYS';
        badge.textContent = isKeyErr ? 'Setup Needed' : 'Error';
        badge.className = 'px-3 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold';
        statusBox.className = 'p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
        statusBox.innerHTML = `<strong>Auto-Sourcing Paused:</strong> ${esc(data?.message || 'Unable to fetch profiles right now.')}`;
        return;
      }

      sourcedList = (data.candidates || []).map((c, idx) => ({
        ...c,
        __idx: idx,
        __tierCode: getTierCode(c)
      }));

      badge.textContent = data.mode === 'gemini' ? `Live AI Active (${data.model})` : `Multi-Wave Rank (${data.searchProvider || 'Live'})`;
      badge.className = data.mode === 'gemini'
        ? 'px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold'
        : 'px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold';

      if (!sourcedList.length) {
        statusBox.className = 'p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs space-y-1.5';
        statusBox.innerHTML = `<div><strong>0 profiles found for this exact filter.</strong> ${esc(data.message || '')}</div>
          <div class="text-[11px] font-mono text-amber-800 break-all">Queries tried: ${esc((data.queriesUsed || []).join(' | '))}</div>`;
        return;
      }

      const secs = data.elapsedMs ? `${(data.elapsedMs / 1000).toFixed(1)}s` : '';
      const providerTxt = data.searchProvider || 'Multi-API';
      const tierCounts = countTiers(sourcedList);

      statusBox.className = 'p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 text-xs space-y-2';
      statusBox.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Found ${sourcedList.length} Eligible Live Candidates</strong>
            <span class="text-emerald-800">(scanned ${data.totalScanned || sourcedList.length} unique profiles${secs ? ' in ' + secs : ''} via ${esc(providerTxt)} &bull; ${esc(data.model)})</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">Tier A: ${tierCounts.A}</span>
            <span class="px-2 py-0.5 rounded bg-sky-100 text-corp-navy border border-sky-200">Tier B: ${tierCounts.B}</span>
            <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">Tier C: ${tierCounts.C}</span>
          </div>
        </div>
        <details class="text-[10.5px] text-emerald-900/80">
          <summary class="cursor-pointer font-semibold hover:underline select-none">View ${(data.queriesUsed || []).length} Multi-Wave Search Queries &amp; Sourcing Tip</summary>
          <div class="mt-1.5 p-2.5 rounded-lg bg-white/80 border border-emerald-200/70 space-y-1 font-mono text-[10px] text-slate-700 break-all">
            ${(data.queriesUsed || []).map(q => `<div>&bull; ${esc(q)}</div>`).join('')}
          </div>
          <div class="mt-1 text-[11px] text-emerald-800 font-medium">Tip: Open LinkedIn profiles with Apollo / ContactOut / Lusha to grab direct email &amp; phone after saving to Pipeline.</div>
        </details>`;

      filterBar.classList.remove('hidden');
      renderTierTabs();
      renderCards();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Auto-Source 15+ Candidates';
      badge.textContent = 'Connection Error';
      badge.className = 'px-3 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold';
      statusBox.className = 'p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
      statusBox.innerHTML = `<strong>Request Error:</strong> ${esc(err.message || 'Check network connection.')}`;
    }
  }

  function countTiers(list) {
    return list.reduce((acc, c) => {
      acc[c.__tierCode] = (acc[c.__tierCode] || 0) + 1;
      return acc;
    }, { A: 0, B: 0, C: 0 });
  }

  function getFilteredCandidates() {
    return sourcedList.filter(c => {
      if (activeTierFilter !== 'ALL' && c.__tierCode !== activeTierFilter) return false;
      if (resultSearchQuery) {
        const hay = `${c.name || ''} ${c.currentTitle || ''} ${c.currentCompany || ''} ${c.location || ''} ${(c.skillsMatched || []).join(' ')} ${(c.matchReasons || []).join(' ')}`.toLowerCase();
        if (!hay.includes(resultSearchQuery)) return false;
      }
      return true;
    });
  }

  function renderTierTabs() {
    const tabsEl = document.getElementById('asTierTabs');
    const bulkBtn = document.getElementById('asBulkSaveBtn');
    if (!tabsEl) return;

    const counts = countTiers(sourcedList);
    const tabs = [
      { id: 'ALL', label: `All Candidates (${sourcedList.length})` },
      { id: 'A', label: `Tier A • Direct Hit (${counts.A})` },
      { id: 'B', label: `Tier B • Strong Fit (${counts.B})` },
      { id: 'C', label: `Tier C • Backup (${counts.C})` }
    ];

    tabsEl.innerHTML = tabs.map(t => {
      const isAct = activeTierFilter === t.id;
      const cls = isAct
        ? 'bg-corp-navy text-white border-corp-navy shadow-sm'
        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200';
      return `<button type="button" onclick="window.__asSetTier('${t.id}')" class="px-3 py-1.5 rounded-lg border font-semibold text-[11px] transition ${cls}">${esc(t.label)}</button>`;
    }).join('');

    if (bulkBtn) {
      const targetTier = activeTierFilter === 'ALL' ? (counts.A > 0 ? 'A' : 'ALL') : activeTierFilter;
      const unsaved = sourcedList.filter(c => (targetTier === 'ALL' || c.__tierCode === targetTier) && !savedUrls.has(c.linkedinUrl)).length;
      if (unsaved === 0) {
        bulkBtn.disabled = true;
        bulkBtn.textContent = targetTier === 'ALL' ? 'All Saved' : `All Tier ${targetTier} Saved`;
        bulkBtn.className = 'px-3.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px] cursor-default';
      } else {
        bulkBtn.disabled = false;
        bulkBtn.textContent = targetTier === 'ALL' ? `+ Save All Visible (${unsaved})` : `+ Save All Tier ${targetTier} (${unsaved})`;
        bulkBtn.className = 'px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] shadow-sm transition';
      }
    }
  }

  function renderCards() {
    const grid = document.getElementById('asCardsGrid');
    const visible = getFilteredCandidates();

    if (!visible.length) {
      grid.innerHTML = `<div class="col-span-full bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        No candidates match the selected tier or keyword filter. <button type="button" onclick="window.__asSetTier('ALL')" class="text-corp-teal font-semibold hover:underline ml-1">Show All (${sourcedList.length})</button>
      </div>`;
      return;
    }

    grid.innerHTML = visible.map(c => {
      const idx = c.__idx;
      const score = Number(c.matchScore) || 75;
      const scoreCls = score >= 85
        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
        : (score >= 72 ? 'bg-sky-50 border-sky-200 text-corp-navy' : 'bg-amber-50 border-amber-200 text-amber-900');
      const tierMeta = getTierMeta(c.__tierCode);
      const isSaved = savedUrls.has(c.linkedinUrl);

      // Strip redundant leading [Tier X ...] prefix from reason bullets since card displays a clean tier badge
      const cleanReasons = (c.matchReasons || [])
        .map(r => String(r || '').replace(/^\[Tier\s+[ABC]\s*[—\-–]\s*[^\]]+\]\s*/i, '').trim())
        .filter(Boolean);

      return `
        <article class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4 text-xs">
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-corp-navy text-white text-[10px] font-bold">#${c.rank || idx + 1}</span>
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded border ${tierMeta.badgeCls} text-[10px] font-bold">
                    <span class="w-1.5 h-1.5 rounded-full ${tierMeta.dotCls}"></span>${esc(tierMeta.label)}
                  </span>
                </div>
                <h3 class="font-display text-sm font-bold text-corp-navy truncate mt-1.5">${esc(c.name)}</h3>
                <div class="text-[11px] font-semibold text-slate-700 mt-0.5">${esc(c.currentTitle || '')}</div>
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

            ${cleanReasons.length ? `
              <ul class="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
                ${cleanReasons.map(r => `<li>${esc(r)}</li>`).join('')}
              </ul>` : ''}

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
            <button type="button" data-save-idx="${idx}" onclick="window.__asSavePipeline(${idx}, this)" ${isSaved ? 'disabled' : ''} class="px-4 py-1.5 rounded-lg ${isSaved ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 cursor-default' : 'bg-corp-navy hover:bg-corp-teal text-white'} font-semibold text-[11px] transition">
              ${isSaved ? 'Saved to Pipeline' : '+ Save to Pipeline'}
            </button>
          </div>
        </article>`;
    }).join('');
  }

  function buildPipelineRow(c, offset) {
    const mandates = (cfg.getMandates && cfg.getMandates()) || [];
    const selectedMandate = document.getElementById('asMandateSelect').value || (mandates[0] ? mandates[0].id : 'SI-IT-101');
    const me = cfg.getUser ? cfg.getUser() : null;
    const slug = String(c.name || 'candidate').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'sourced';
    const stamp = String(Date.now() + (offset || 0));
    const tierMeta = getTierMeta(c.__tierCode);

    return {
      id: 'CN-' + stamp.slice(-5),
      mandate_id: selectedMandate,
      candidate_name: c.name || 'Sourced Candidate',
      candidate_email: `${slug}.${stamp.slice(-3)}@linkedin.pending`,
      candidate_phone: 'Enrich via Apollo/Call',
      location: c.location || document.getElementById('asLocation').value.trim() || 'Verify on LinkedIn',
      work_auth: 'Verify on screening call',
      expected_rate: 'Confirm on screening call',
      skills: (Array.isArray(c.skillsMatched) && c.skillsMatched.length ? c.skillsMatched.join(', ') : c.currentTitle) || 'Auto-Sourced',
      skill_ratings: `AI Auto-Source Match: ${c.matchScore || 75}% (${tierMeta.short})`,
      joining_risk: 'Amber',
      risk_notes: 'Freshly auto-sourced from LinkedIn — confirm availability, rate, and resume on call.',
      stage: 'Sourced',
      notes: `LinkedIn Profile: ${c.linkedinUrl}\nCurrent Role: ${c.currentTitle || ''} at ${c.currentCompany || ''}\nTier: ${tierMeta.label}\n\nMatch Reasons:\n- ${(c.matchReasons || []).join('\n- ')}`,
      recruiter_email: me ? me.email : '',
      source: 'AI Auto-Sourcer'
    };
  }

  async function bulkSaveFilteredTier() {
    if (!cfg || !cfg.sb || !sourcedList.length) return;
    const counts = countTiers(sourcedList);
    const targetTier = activeTierFilter === 'ALL' ? (counts.A > 0 ? 'A' : 'ALL') : activeTierFilter;
    const toSave = sourcedList.filter(c => (targetTier === 'ALL' || c.__tierCode === targetTier) && !savedUrls.has(c.linkedinUrl));
    if (!toSave.length) return;

    const bulkBtn = document.getElementById('asBulkSaveBtn');
    bulkBtn.disabled = true;
    bulkBtn.textContent = `Saving ${toSave.length}...`;

    const rows = toSave.map((c, i) => buildPipelineRow(c, i * 17));
    const { error } = await cfg.sb.from('pipeline').insert(rows);
    if (error) {
      bulkBtn.disabled = false;
      renderTierTabs();
      return alert('Bulk save error: ' + error.message);
    }

    toSave.forEach(c => savedUrls.add(c.linkedinUrl));
    renderTierTabs();
    renderCards();
    if (cfg.onSaved) cfg.onSaved();
  }

  window.__asSetTier = function (tierId) {
    activeTierFilter = tierId || 'ALL';
    renderTierTabs();
    renderCards();
  };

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

    btn.disabled = true;
    btn.textContent = 'Saving...';

    const row = buildPipelineRow(c, 0);
    const { error } = await cfg.sb.from('pipeline').insert(row);
    if (error) {
      btn.disabled = false;
      btn.textContent = '+ Save to Pipeline';
      return alert('Error saving candidate: ' + error.message);
    }

    savedUrls.add(c.linkedinUrl);
    btn.textContent = 'Saved to Pipeline';
    btn.className = 'px-4 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[11px] cursor-default';
    renderTierTabs();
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
