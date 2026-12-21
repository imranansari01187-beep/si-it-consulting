// SI IT Consulting — Stage 5: Candidate Interview Prep Brief & Counter-Offer / Fall-Off Shield
(function () {
  let cfg = null;
  let activeTab = 'prep';
  let lastPrep = null;
  let lastShield = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  function getPipeline() {
    return cfg && typeof cfg.getPipeline === 'function' ? (cfg.getPipeline() || []) : [];
  }

  function getMandates() {
    return cfg && typeof cfg.getMandates === 'function' ? (cfg.getMandates() || []) : [];
  }

  function getUser() {
    return cfg && typeof cfg.getUser === 'function' ? cfg.getUser() : null;
  }

  function copyVal(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = old; }, 1500);
    });
  }

  function ensureModalDom() {
    if (document.getElementById('siInterviewShieldModal')) return;

    const modal = document.createElement('div');
    modal.id = 'siInterviewShieldModal';
    modal.className = 'fixed inset-0 z-50 hidden bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-5xl w-full max-h-[94vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <!-- Header -->
        <div class="px-5 py-3.5 bg-[#0B1638] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold uppercase tracking-wider">Interview Prep &amp; Counter-Offer Shield</span>
              <span id="siIsModelBadge" class="px-2 py-0.5 rounded bg-white/10 text-sky-300 text-[10px] font-semibold">Ready</span>
            </div>
            <div id="siIsHeaderTitle" class="text-sm sm:text-base font-bold text-white truncate mt-0.5">Candidate Interview Coach &amp; Fall-Off Protection</div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="siIsPdfBtn" onclick="window.siIsExportPrepPdf()" class="hidden px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-sm transition">Export Prep PDF</button>
            <button type="button" onclick="window.closeInterviewShield()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none">&times;</button>
          </div>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto bg-slate-50/70 p-5 space-y-5 text-xs">
          <!-- Candidate & Mandate Context Box -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div class="grid sm:grid-cols-3 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Select Pipeline Candidate</label>
                <select id="siIsCandSelect" onchange="window.siIsSyncCandidate(this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"></select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Interview Round / Stage</label>
                <select id="siIsRound" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-[#0F2156]">
                  <option value="Round 1: Technical Screen (30-45 Min)">Round 1: Technical Screen</option>
                  <option value="Round 2: Hiring Manager / Architecture Deep-Dive">Round 2: Hiring Manager / Architecture</option>
                  <option value="Final Round: Leadership Panel & Offer Close">Final Round: Panel &amp; Offer Close</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Market</label>
                <select id="siIsMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="USA">USA</option>
                  <option value="Dubai / UAE">Dubai / UAE</option>
                  <option value="India">India</option>
                </select>
              </div>
            </div>

            <div class="grid sm:grid-cols-4 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Candidate Name</label>
                <input id="siIsCandName" type="text" placeholder="e.g., Rahul Sharma" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Target Role *</label>
                <input id="siIsRole" type="text" placeholder="e.g., Senior AWS DevOps Engineer" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Work Auth / Notice</label>
                <input id="siIsWorkAuth" type="text" placeholder="e.g., H1B C2C / 60 Days Notice" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Rate / CTC &amp; Risk</label>
                <input id="siIsRate" type="text" placeholder="e.g., $72/hr C2C • Amber" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div class="grid sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Mandate Must-Have Skills</label>
                <input id="siIsMandateSkills" type="text" placeholder="AWS, Kubernetes, Terraform, Python" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Extra Panel Focus / Closing Notes (Optional)</label>
                <input id="siIsExtra" type="text" placeholder="e.g., Panel focuses heavily on Terraform modules; candidate has 1 competing offer" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label class="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input id="siIsBlindClient" type="checkbox" checked class="w-3.5 h-3.5 accent-[#0F2156]" />
                <span>Keep Client Company Name Confidential in Candidate Prep Brief</span>
              </label>
              <span id="siIsRiskPreview" class="text-[11px] font-semibold text-slate-500"></span>
            </div>
          </div>

          <!-- Sub-Tab Switcher -->
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap gap-2">
              <button type="button" id="siIsTab-prep" onclick="window.siIsSwitchTab('prep')" class="px-4 py-2 rounded-lg bg-[#0F2156] text-white font-semibold transition">1. Candidate Interview Prep Brief</button>
              <button type="button" id="siIsTab-shield" onclick="window.siIsSwitchTab('shield')" class="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition">2. Pre-Close &amp; Counter-Offer Shield</button>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" id="siIsGenPrepBtn" onclick="window.siIsGeneratePrep()" class="px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0F2156] text-white font-semibold shadow-sm transition">Generate Candidate Prep Brief</button>
              <button type="button" id="siIsGenShieldBtn" onclick="window.siIsGenerateShield()" class="hidden px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm transition">Generate Fall-Off &amp; Counter-Offer Shield</button>
            </div>
          </div>

          <!-- PANEL 1: INTERVIEW PREP BRIEF -->
          <div id="siIsPanel-prep">
            <div id="siIsPrepResults" class="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
              Select a candidate above and click <strong>Generate Candidate Prep Brief</strong> to get 6 tailored interview questions, gap-defense tips, WhatsApp summary &amp; a Branded Prep PDF.
            </div>
          </div>

          <!-- PANEL 2: COUNTER-OFFER SHIELD -->
          <div id="siIsPanel-shield" class="hidden">
            <div id="siIsShieldResults" class="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
              Click <strong>Generate Fall-Off &amp; Counter-Offer Shield</strong> to get 5 pre-close questions, a counter-offer inoculation script, and notice-period check-in messages.
            </div>
          </div>
        </div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeInterviewShield();
    });

    document.body.appendChild(modal);
  }

  function getSelectedRecords() {
    const candId = document.getElementById('siIsCandSelect')?.value || '';
    const cand = getPipeline().find(c => String(c.id) === String(candId)) || null;
    const mandate = cand && cand.mandate_id
      ? getMandates().find(m => String(m.id) === String(cand.mandate_id)) || null
      : null;
    return { cand, mandate };
  }

  window.siIsSwitchTab = function (tab) {
    activeTab = tab;
    ['prep', 'shield'].forEach(t => {
      const btn = document.getElementById('siIsTab-' + t);
      const panel = document.getElementById('siIsPanel-' + t);
      if (btn) {
        btn.className = t === tab
          ? 'px-4 py-2 rounded-lg bg-[#0F2156] text-white font-semibold transition'
          : 'px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition';
      }
      if (panel) panel.classList.toggle('hidden', t !== tab);
    });
    document.getElementById('siIsGenPrepBtn')?.classList.toggle('hidden', tab !== 'prep');
    document.getElementById('siIsGenShieldBtn')?.classList.toggle('hidden', tab !== 'shield');
  };

  window.siIsSyncCandidate = function (candId) {
    const cand = getPipeline().find(c => String(c.id) === String(candId));
    if (!cand) return;
    const m = getMandates().find(x => String(x.id) === String(cand.mandate_id));

    document.getElementById('siIsCandName').value = cand.candidate_name || '';
    document.getElementById('siIsRole').value = m?.title || cand.mandate_id || '';
    document.getElementById('siIsWorkAuth').value = cand.work_auth || '';
    document.getElementById('siIsRate').value = cand.expected_rate || '';
    document.getElementById('siIsMandateSkills').value = m
      ? (Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || ''))
      : (cand.skills || '');

    const mktSel = document.getElementById('siIsMarket');
    if (/india/i.test(m?.market || '')) mktSel.value = 'India';
    else if (/dubai|uae/i.test(m?.market || '')) mktSel.value = 'Dubai / UAE';
    else mktSel.value = 'USA';

    document.getElementById('siIsHeaderTitle').textContent = `${cand.candidate_name} • ${m ? m.title : cand.mandate_id}`;
    const rEl = document.getElementById('siIsRiskPreview');
    if (rEl) {
      const risk = cand.joining_risk || 'Green';
      rEl.innerHTML = `Pipeline Stage: <strong class="text-[#0F2156]">${esc(cand.stage)}</strong> &bull; Joining Risk: <strong class="${risk === 'Red' ? 'text-rose-700' : (risk === 'Amber' ? 'text-amber-700' : 'text-emerald-700')}">${esc(risk)}</strong>`;
    }
  };

  window.openInterviewShield = function (candidateId = '', defaultTab = 'prep') {
    ensureModalDom();
    const list = getPipeline();
    const sel = document.getElementById('siIsCandSelect');
    sel.innerHTML = `<option value="">-- Custom / Manual Candidate --</option>` +
      list.map(c => `<option value="${esc(c.id)}">${esc(c.candidate_name)} (${esc(c.mandate_id)} • ${esc(c.stage)})</option>`).join('');

    const targetId = candidateId || (list.find(c => c.stage === 'Interview')?.id || list[0]?.id || '');
    if (targetId) {
      sel.value = targetId;
      window.siIsSyncCandidate(targetId);
    }

    window.siIsSwitchTab(defaultTab);
    document.getElementById('siInterviewShieldModal').classList.remove('hidden');
  };

  window.closeInterviewShield = function () {
    const m = document.getElementById('siInterviewShieldModal');
    if (m) m.classList.add('hidden');
  };

  function collectPayload(action) {
    const { cand, mandate } = getSelectedRecords();
    const user = getUser();
    return {
      action,
      candidateName: (document.getElementById('siIsCandName')?.value || '').trim(),
      roleTitle: (document.getElementById('siIsRole')?.value || '').trim(),
      clientName: mandate?.client || '',
      hideClientName: !!document.getElementById('siIsBlindClient')?.checked,
      market: document.getElementById('siIsMarket')?.value || 'USA',
      location: cand?.location || mandate?.location || '',
      engagementType: mandate?.engagement_type || '',
      mandateSkills: (document.getElementById('siIsMandateSkills')?.value || '').trim(),
      candidateSkills: cand?.skills || '',
      skillRatings: cand?.skill_ratings || '',
      workAuth: (document.getElementById('siIsWorkAuth')?.value || '').trim(),
      expectedRate: (document.getElementById('siIsRate')?.value || '').trim(),
      joiningRisk: cand?.joining_risk || 'Green',
      riskNotes: cand?.risk_notes || '',
      notes: cand?.notes || '',
      interviewRound: document.getElementById('siIsRound')?.value || 'Round 1: Technical Screen',
      extraContext: (document.getElementById('siIsExtra')?.value || '').trim(),
      recruiterName: user?.full_name || 'SI IT Consulting Team'
    };
  }

  // =========================================================================
  // GENERATE TAB 1: CANDIDATE INTERVIEW PREP BRIEF
  // =========================================================================
  window.siIsGeneratePrep = async function () {
    const payload = collectPayload('prep_brief');
    if (!payload.roleTitle && !payload.candidateName) return alert('Candidate select karo ya Role Title daalo.');

    const btn = document.getElementById('siIsGenPrepBtn');
    const out = document.getElementById('siIsPrepResults');
    const badge = document.getElementById('siIsModelBadge');

    btn.disabled = true; btn.textContent = 'Building Prep Brief...';
    if (badge) badge.textContent = 'Coaching...';
    out.className = 'bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3';
    out.innerHTML = `<div class="w-8 h-8 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Mapping mandate skills vs. candidate profile &amp; building tailored interview prep...</div>`;

    try {
      const resp = await fetch('/api/interview-shield', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.brief) throw new Error(data?.message || 'Prep generation failed.');

      lastPrep = { brief: data.brief, meta: payload };
      if (badge) badge.textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Local Coach';
      document.getElementById('siIsPdfBtn')?.classList.remove('hidden');

      const b = data.brief;
      out.className = 'space-y-4 text-left';
      out.innerHTML = `
        <div class="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">What The Panel Is Testing (${esc(payload.interviewRound)})</div>
          <p class="text-[#0F2156] font-medium leading-relaxed">${esc(b.roleFocus)}</p>
        </div>

        <!-- WhatsApp Quick Prep Card -->
        <div class="bg-white rounded-xl border border-emerald-200 p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold text-emerald-800 uppercase text-[10px]">Ready-to-Send WhatsApp / SMS Prep Message</span>
            <div class="flex gap-1.5">
              <button type="button" onclick="window.siIsCopyPrepWhatsApp(this)" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold">Copy WhatsApp</button>
              <button type="button" onclick="window.siIsExportPrepPdf()" class="px-3 py-1 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white text-[10px] font-bold">Download Prep PDF</button>
            </div>
          </div>
          <p class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(b.whatsappPrepMsg)}</p>
        </div>

        <!-- 6 Likely Questions -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div class="font-display font-bold text-[#0F2156] text-sm">Likely Technical &amp; Scenario Questions (${b.likelyQuestions.length})</div>
          <div class="grid md:grid-cols-2 gap-3">
            ${b.likelyQuestions.map((q, idx) => `
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-full bg-[#0F2156] text-white text-[10px] font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                  <span class="px-2 py-0.5 rounded bg-sky-100 text-[#0F2156] text-[10px] font-bold">${esc(q.topic)}</span>
                </div>
                <div class="font-bold text-[#0F2156] leading-snug">${esc(q.question)}</div>
                <div class="text-[11px] text-emerald-800"><strong>Strong Answer:</strong> ${esc(q.whatPanelLooksFor)}</div>
                <div class="text-[11px] text-rose-700"><strong>Avoid:</strong> ${esc(q.watchOut)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Gap Defense & Smart Questions -->
        <div class="grid md:grid-cols-2 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-wider text-amber-800">Gap Defense &amp; Presentation Tips</div>
            <ul class="list-disc pl-4 space-y-1.5 text-slate-700 leading-relaxed">
              ${(b.gapDefenseTips || []).map(t => `<li>${esc(t)}</li>`).join('')}
            </ul>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Smart Questions Candidate Should Ask Panel</div>
            <ul class="list-disc pl-4 space-y-1.5 text-slate-700 leading-relaxed">
              ${(b.smartQuestionsToAsk || []).map(q => `<li>${esc(q)}</li>`).join('')}
            </ul>
          </div>
        </div>
      `;
    } catch (err) {
      out.className = 'p-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800';
      out.textContent = err.message || 'Could not build interview prep brief.';
    } finally {
      btn.disabled = false; btn.textContent = 'Generate Candidate Prep Brief';
    }
  };

  // =========================================================================
  // GENERATE TAB 2: COUNTER-OFFER & FALL-OFF SHIELD
  // =========================================================================
  window.siIsGenerateShield = async function () {
    const payload = collectPayload('offer_shield');
    if (!payload.roleTitle && !payload.candidateName) return alert('Candidate select karo ya Role Title daalo.');

    const btn = document.getElementById('siIsGenShieldBtn');
    const out = document.getElementById('siIsShieldResults');
    const badge = document.getElementById('siIsModelBadge');

    btn.disabled = true; btn.textContent = 'Analyzing Fall-Off Risk...';
    if (badge) badge.textContent = 'Building Shield...';
    out.className = 'bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3';
    out.innerHTML = `<div class="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Diagnosing counter-offer &amp; backout risks for ${esc(payload.market)}...</div>`;

    try {
      const resp = await fetch('/api/interview-shield', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.shield) throw new Error(data?.message || 'Shield generation failed.');

      lastShield = data.shield;
      if (badge) badge.textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Local Playbook';

      const s = data.shield;
      const riskBoxCls = s.riskLevel === 'High'
        ? 'bg-rose-50 border-rose-200 text-rose-900'
        : (s.riskLevel === 'Moderate' ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-emerald-50 border-emerald-200 text-emerald-900');

      out.className = 'space-y-4 text-left';
      out.innerHTML = `
        <div class="p-4 rounded-xl border ${riskBoxCls} flex flex-wrap items-start justify-between gap-3">
          <div class="space-y-1 max-w-3xl">
            <div class="text-[10px] font-bold uppercase tracking-wider">Fall-Off &amp; Counter-Offer Risk Diagnosis</div>
            <p class="font-medium leading-relaxed">${esc(s.riskSummary)}</p>
          </div>
          <span class="px-3 py-1 rounded-full bg-white/80 font-extrabold text-xs uppercase shrink-0">${esc(s.riskLevel)} Risk</span>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <!-- 5 Pre-Close Questions -->
          <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0F2156] uppercase text-[10px]">5 Must-Ask Pre-Close Questions (Before Offer)</span>
              <button type="button" onclick="window.siIsCopyPreClose(this)" class="px-2.5 py-1 rounded bg-[#0F2156] text-white text-[10px] font-semibold">Copy All</button>
            </div>
            <ol class="list-decimal pl-4 space-y-2 text-slate-700 leading-relaxed">
              ${(s.preCloseQuestions || []).map(q => `<li>${esc(q)}</li>`).join('')}
            </ol>
          </div>

          <!-- Counter-Offer Inoculation Script -->
          <div class="bg-white rounded-xl border border-slate-200 border-l-4 border-l-amber-500 p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-amber-900 uppercase text-[10px]">Counter-Offer Inoculation Script (Say Before Resignation)</span>
              <button type="button" onclick="window.siIsCopyCounterScript(this)" class="px-2.5 py-1 rounded bg-amber-600 text-white text-[10px] font-semibold">Copy Script</button>
            </div>
            <p class="p-3.5 rounded-lg bg-amber-50/60 border border-amber-200 text-slate-800 whitespace-pre-line leading-relaxed font-medium">${esc(s.counterOfferScript)}</p>
          </div>
        </div>

        <!-- Offer-to-Joining Warm-Up Touchpoints -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div class="font-display font-bold text-[#0F2156] text-sm">Offer-to-Day-1 Anti-Ghosting Check-In Cadence</div>
          <div class="grid md:grid-cols-2 gap-3">
            ${(s.touchpoints || []).map((t, idx) => `
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <div class="font-bold text-[#0F2156]">${esc(t.timing)}</div>
                    <div class="text-[10px] text-[#0E7490] font-semibold">${esc(t.goal)}</div>
                  </div>
                  <button type="button" onclick="window.siIsCopyTouchpoint(${idx}, this)" class="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[#0F2156] text-[10px] font-semibold shrink-0">Copy</button>
                </div>
                <p class="text-[11px] text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200 leading-relaxed">${esc(t.message)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } catch (err) {
      out.className = 'p-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800';
      out.textContent = err.message || 'Could not generate Counter-Offer Shield.';
    } finally {
      btn.disabled = false; btn.textContent = 'Generate Fall-Off & Counter-Offer Shield';
    }
  };

  window.siIsCopyPrepWhatsApp = function (btn) {
    if (!lastPrep?.brief) return;
    copyVal(lastPrep.brief.whatsappPrepMsg || '', btn);
  };

  window.siIsCopyPreClose = function (btn) {
    if (!lastShield?.preCloseQuestions) return;
    copyVal(lastShield.preCloseQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n'), btn);
  };

  window.siIsCopyCounterScript = function (btn) {
    if (!lastShield?.counterOfferScript) return;
    copyVal(lastShield.counterOfferScript, btn);
  };

  window.siIsCopyTouchpoint = function (idx, btn) {
    const t = lastShield?.touchpoints?.[idx];
    if (!t) return;
    copyVal(t.message || '', btn);
  };

  window.siIsExportPrepPdf = function () {
    if (!lastPrep?.brief) return alert('Generate the Candidate Prep Brief first.');
    const b = lastPrep.brief;
    const m = lastPrep.meta;
    const w = window.open('', '_blank', 'width=860,height=960');
    if (!w) return alert('Please allow pop-ups to export the Candidate Prep PDF.');

    w.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Interview Prep Brief — ${esc(m.candidateName || m.roleTitle)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #1E293B; margin: 0; font-size: 11px; line-height: 1.5; }
    .hdr { background: #0B1638; color: #FFFFFF; padding: 20px 24px; border-bottom: 4px solid #0E7490; border-radius: 8px 8px 0 0; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 10px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; color: #38BDF8; }
    .title { font-size: 20px; font-weight: 800; margin: 4px 0 2px; }
    .sub { font-size: 11.5px; color: #CBD5E1; }
    .body { padding: 20px 24px; border: 1px solid #E2E8F0; border-top: none; border-radius: 0 0 8px 8px; }
    .focus { background: #F0F9FF; border: 1px solid #BAE6FD; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; }
    h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #0F2156; border-bottom: 1.5px solid #0F2156; padding-bottom: 3px; margin: 16px 0 10px; }
    .qcard { border: 1px solid #E2E8F0; background: #F8FAFC; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
    .qtag { display: inline-block; background: #E0F2FE; color: #0F2156; font-weight: 700; font-size: 9.5px; padding: 2px 7px; border-radius: 4px; margin-bottom: 4px; }
    .qtxt { font-weight: 700; font-size: 11.5px; color: #0F2156; margin-bottom: 4px; }
    .good { color: #065F46; font-size: 10.5px; margin-bottom: 2px; }
    .bad { color: #9F1239; font-size: 10.5px; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; page-break-inside: avoid; }
    ul { margin: 4px 0 0; padding-left: 16px; }
    li { margin-bottom: 4px; }
    .foot { margin-top: 18px; padding-top: 10px; border-top: 1px solid #E2E8F0; font-size: 9.5px; color: #64748B; display: flex; justify-content: space-between; }
    .no-print { text-align: center; margin: 18px 0; }
    @media print { .no-print { display: none; } .body { border: none; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">SI IT Consulting &amp; Staffing &bull; Candidate Interview Prep</div>
      <div class="title">${esc(m.roleTitle || 'Technical Interview Preparation')}</div>
      <div class="sub">Prepared for ${esc(m.candidateName || 'Candidate')} &bull; ${esc(m.interviewRound)}</div>
    </div>
    <div style="text-align:right; font-size:11px; color:#CBD5E1;">
      <strong style="color:#FFF; display:block;">${esc(m.market)}</strong>
      <div>${esc(m.recruiterName)}</div>
    </div>
  </div>
  <div class="body">
    <div class="focus">
      <strong style="color:#0F2156; text-transform:uppercase; font-size:10px; display:block; margin-bottom:3px;">Round Focus &amp; Panel Expectations</strong>
      ${esc(b.roleFocus)}
    </div>

    <h3>Likely Technical &amp; Scenario Questions</h3>
    ${(b.likelyQuestions || []).map((q, i) => `
      <div class="qcard">
        <span class="qtag">Q${i + 1} &bull; ${esc(q.topic)}</span>
        <div class="qtxt">${esc(q.question)}</div>
        <div class="good"><strong>What Strong Answers Cover:</strong> ${esc(q.whatPanelLooksFor)}</div>
        <div class="bad"><strong>Watch Out For:</strong> ${esc(q.watchOut)}</div>
      </div>
    `).join('')}

    <div class="two">
      <div>
        <h3>Presentation &amp; Gap-Defense Tips</h3>
        <ul>${(b.gapDefenseTips || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
      <div>
        <h3>Smart Questions To Ask The Panel</h3>
        <ul>${(b.smartQuestionsToAsk || []).map(q => `<li>${esc(q)}</li>`).join('')}</ul>
      </div>
    </div>

    <div class="foot">
      <span>Prepared by ${esc(m.recruiterName)} &bull; SI IT Consulting &amp; Staffing</span>
      <span>Wishing you a strong interview!</span>
    </div>
  </div>
  <div class="no-print">
    <button onclick="window.print()" style="padding:10px 22px;background:#0F2156;color:#FFF;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Print / Save as PDF</button>
  </div>
</body>
</html>`);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 380);
  };

  window.initInterviewShield = function (config) {
    cfg = config || {};
    ensureModalDom();
  };
})();
