// SI IT Consulting — Hiring Manager 15-Minute Interview Guide Modal (Live Scoring + 1-Page PDF Export)
(function () {
  let cfg = null;
  let activeCandidateId = null;
  const battlecardCache = {};
  const liveScores = {}; // { [candId]: { [qIdx]: 'Strong' | 'Mixed' | 'RedFlag' } }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function getBlindName(c) {
    const raw = String(c?.candidate_name || '').trim();
    if (!raw || /https?:\/\/|linkedin\.com|www\.|@/i.test(raw)) {
      return `Verified Candidate (${c?.id || 'SI'})`;
    }
    const parts = raw.split(/\s+/).filter(Boolean);
    const first = parts[0] || 'Candidate';
    const lastInit = parts[1] ? `${parts[1][0].toUpperCase()}.` : '';
    return `${first} ${lastInit} (${c?.id || 'SI'})`.replace(/\s+/g, ' ').trim();
  }

  function findCandidate(id) {
    if (!cfg || !cfg.getCandidates) return null;
    return (cfg.getCandidates() || []).find(c => String(c.id) === String(id)) || null;
  }

  function ensureModalDom() {
    if (document.getElementById('siBattlecardModal')) return;

    const modal = document.createElement('div');
    modal.id = 'siBattlecardModal';
    modal.className = 'fixed inset-0 z-50 hidden bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-4xl w-full max-h-[93vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <!-- Sticky Top Action Bar (Hidden on Print) -->
        <div class="no-print px-5 py-3.5 bg-[#0B1638] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold uppercase tracking-wider">15-Min Interview Guide</span>
              <span id="bcSourceBadge" class="px-2 py-0.5 rounded bg-white/10 text-sky-300 text-[10px] font-semibold">Ready</span>
            </div>
            <div id="bcHeaderTitle" class="text-sm sm:text-base font-bold text-white truncate mt-0.5">Interview Runbook</div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="bcRegenBtn" onclick="window.regenerateBattlecard()" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition">Regenerate</button>
            <button type="button" id="bcCopyBtn" onclick="window.copyBattlecardText()" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition">Copy Notes</button>
            <button type="button" onclick="window.print()" class="px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-sky-600 text-white text-xs font-semibold transition">Export 1-Page PDF</button>
            <button type="button" id="bcApproveBtn" class="hidden px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition">Approve</button>
            <button type="button" onclick="window.closeInterviewBattlecard()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none">&times;</button>
          </div>
        </div>

        <!-- Scrollable Printable Body -->
        <div id="siBattlecardPrintArea" class="flex-1 overflow-y-auto p-5 sm:p-7 bg-white text-slate-800 space-y-5 text-xs"></div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeInterviewBattlecard();
    });

    document.body.appendChild(modal);
  }

  function renderLoading(c) {
    const body = document.getElementById('siBattlecardPrintArea');
    const blindName = getBlindName(c);
    document.getElementById('bcHeaderTitle').textContent = `${blindName} — Building Interview Guide...`;
    document.getElementById('bcSourceBadge').textContent = 'Analyzing Profile & Fit...';

    body.innerHTML = `
      <div class="py-16 text-center space-y-4">
        <div class="w-10 h-10 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div>
        <div class="text-sm font-bold text-[#0F2156]">Building Tailored 15-Minute Interview Guide...</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          Cross-checking ${esc(blindName)}'s skills, calibration notes${c.resume_url ? ', and resume PDF' : ''} against your mandate to highlight 2 key areas to validate and 4 targeted technical questions.
        </p>
      </div>
    `;
  }

  function renderBattlecard(c, mandate, payload) {
    const body = document.getElementById('siBattlecardPrintArea');
    const bc = payload.battlecard;
    const blindName = getBlindName(c);
    const scores = liveScores[c.id] || {};

    document.getElementById('bcHeaderTitle').textContent = `${blindName} • ${mandate?.title || c.mandate_id || 'Interview Guide'}`;
    document.getElementById('bcSourceBadge').textContent = payload.pdfUsed
      ? 'Resume PDF + Calibration Indexed'
      : (payload.mode === 'gemini' ? 'AI Tailored Guide' : 'Structured Guide');

    const scoredValues = Object.values(scores);
    const strongCnt = scoredValues.filter(v => v === 'Strong').length;
    const mixedCnt = scoredValues.filter(v => v === 'Mixed').length;
    const redCnt = scoredValues.filter(v => v === 'RedFlag').length;

    body.innerHTML = `
      <!-- PRINTABLE CORPORATE HEADER -->
      <div class="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0F2156] pb-4">
        <div>
          <div class="text-lg font-extrabold text-[#0F2156] tracking-tight">SI IT <span class="text-[#0E7490]">CONSULTING &amp; STAFFING</span></div>
          <div class="text-[10px] font-bold uppercase tracking-widest text-slate-500 mt-0.5">Hiring Manager 15-Minute Interview Guide &bull; Blind Profile</div>
        </div>
        <div class="text-right">
          <div class="font-bold text-[#0F2156] text-sm">${esc(blindName)}</div>
          <div class="text-[11px] text-slate-500">${esc(mandate?.title || c.mandate_id)} &bull; ${esc(c.expected_rate || '')}</div>
          <div class="text-[10px] text-[#0E7490] font-semibold mt-0.5">${esc(bc.sourceNote || 'SI IT Interview Intelligence')}</div>
        </div>
      </div>

      <!-- EXECUTIVE VERDICT + 15-MIN AGENDA -->
      <div class="grid md:grid-cols-12 gap-4">
        <div class="md:col-span-7 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0F2156]">Executive Calibration Snapshot</div>
          <p class="text-xs font-semibold text-slate-800 leading-relaxed">${esc(bc.verdictHeadline)}</p>
          <div class="p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-[#0F2156]">
            <strong>#1 Must-Verify Proof Point:</strong> ${esc(bc.mustVerifyOneThing)}
          </div>
        </div>
        <div class="md:col-span-5 p-4 rounded-xl bg-[#0B1638] text-white space-y-2">
          <div class="text-[10px] font-bold uppercase tracking-wider text-sky-300">15-Minute Time-Boxed Agenda</div>
          <div class="space-y-1.5">
            ${(bc.agenda || []).map(a => `
              <div class="flex items-center justify-between gap-2 text-[11px] border-b border-white/10 pb-1 last:border-0 last:pb-0">
                <span class="font-mono text-sky-300 font-semibold shrink-0">${esc(a.window)}</span>
                <span class="text-slate-200 text-right">${esc(a.focus)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- 2 KEY AREAS TO VALIDATE ON THIS CALL -->
      <div class="space-y-2.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-[#0E7490]">2 Key Areas to Validate on This Call</div>
        <div class="grid md:grid-cols-2 gap-3.5">
          ${(bc.weakSpots || []).map((w, idx) => `
            <div class="p-4 rounded-xl bg-sky-50/50 border border-sky-200/90 space-y-1.5">
              <div class="font-bold text-[#0F2156] text-xs">${idx + 1}. ${esc(w.area)}</div>
              <p class="text-[11px] text-slate-700 leading-snug"><strong>Why it matters:</strong> ${esc(w.whyItMatters)}</p>
              <p class="text-[11px] text-slate-700 leading-snug"><strong>60-Sec Validation:</strong> ${esc(w.quickCheck)}</p>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 4 TAILORED TECHNICAL VALIDATION QUESTIONS -->
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-[#0F2156]">4 Targeted Technical &amp; Depth Validation Questions</div>
          <div class="no-print text-[11px] font-semibold text-slate-600 flex items-center gap-2">
            <span>Live Call Score:</span>
            <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Strong: ${strongCnt}</span>
            <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Mixed: ${mixedCnt}</span>
            <span class="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">Red Flag: ${redCnt}</span>
          </div>
        </div>

        <div class="space-y-3">
          ${(bc.questions || []).map((q, i) => {
            const picked = scores[i] || '';
            return `
              <div class="p-4 rounded-xl border border-slate-200 bg-white shadow-sm space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="px-2 py-0.5 rounded bg-[#0F2156] text-white text-[10px] font-bold">Q${i + 1}</span>
                    <span class="font-bold text-[#0F2156] text-xs">${esc(q.topic)}</span>
                    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">${esc(q.timebox || '2.5 min')}</span>
                  </div>
                  <div class="no-print flex items-center gap-1.5 text-[10px] font-semibold">
                    <button type="button" onclick="window.scoreBattlecardQ(${i}, 'Strong')" class="px-2.5 py-1 rounded border transition ${picked === 'Strong' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'}">Strong</button>
                    <button type="button" onclick="window.scoreBattlecardQ(${i}, 'Mixed')" class="px-2.5 py-1 rounded border transition ${picked === 'Mixed' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'}">Mixed</button>
                    <button type="button" onclick="window.scoreBattlecardQ(${i}, 'RedFlag')" class="px-2.5 py-1 rounded border transition ${picked === 'RedFlag' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'}">Red Flag</button>
                  </div>
                </div>
                <p class="text-xs font-semibold text-slate-900 leading-relaxed">"${esc(q.question)}"</p>
                <div class="grid sm:grid-cols-2 gap-2.5 pt-1">
                  <div class="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950 leading-snug">
                    <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-800 mb-0.5">Strong Answer Signal</div>
                    ${esc(q.strongSignal)}
                  </div>
                  <div class="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200 text-[11px] text-rose-950 leading-snug">
                    <div class="text-[10px] font-bold uppercase tracking-wider text-rose-800 mb-0.5">Watch-Out / Proxy Signal</div>
                    ${esc(q.redFlag)}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- FINAL 2-MIN LOGISTICS & CLOSING QUESTION -->
      <div class="grid md:grid-cols-12 gap-4 pt-1">
        <div class="md:col-span-6 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0F2156]">Pre-Verified Logistics Checklist</div>
          <ul class="space-y-1 text-[11px] text-slate-700">
            ${(bc.closingChecklist || []).map(item => `<li>&bull; ${esc(item)}</li>`).join('')}
          </ul>
        </div>
        <div class="md:col-span-6 p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1.5">
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Final 2-Minute Alignment Question</div>
          <p class="text-xs font-semibold text-[#0F2156] leading-relaxed">"${esc(bc.closingQuestion)}"</p>
        </div>
      </div>
    `;
  }

  async function fetchBattlecard(c, forceRefresh = false) {
    if (!forceRefresh && battlecardCache[c.id]) {
      renderBattlecard(c, cfg.getMandate ? cfg.getMandate() : null, battlecardCache[c.id]);
      return;
    }

    renderLoading(c);
    const regenBtn = document.getElementById('bcRegenBtn');
    if (regenBtn) regenBtn.disabled = true;

    const mandate = cfg.getMandate ? cfg.getMandate() : null;
    const blindCandidate = {
      id: c.id,
      mandate_id: c.mandate_id,
      candidate_name: c.candidate_name,
      location: c.location,
      work_auth: c.work_auth,
      expected_rate: c.expected_rate,
      skills: c.skills,
      skill_ratings: c.skill_ratings,
      si_verified: c.si_verified,
      joining_risk: c.joining_risk,
      risk_notes: c.risk_notes,
      notes: c.notes,
      resume_url: c.resume_url,
      skill_proof_data: c.skill_proof_data || null
    };

    try {
      const resp = await fetch('/api/interview-battlecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate: blindCandidate,
          mandate: mandate ? {
            id: mandate.id,
            title: mandate.title,
            market: mandate.market,
            location: mandate.location,
            rate: mandate.rate,
            skills: mandate.skills,
            market_pulse: mandate.market_pulse
          } : null
        })
      });

      const data = await resp.json();
      if (!data || !data.ok || !data.battlecard) {
        throw new Error(data?.message || 'Unable to generate Interview Guide.');
      }
      battlecardCache[c.id] = data;
      renderBattlecard(c, mandate, data);
    } catch (err) {
      document.getElementById('siBattlecardPrintArea').innerHTML = `
        <div class="p-6 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
          <div class="font-bold">Could not load Interview Guide</div>
          <p>${esc(err.message || 'Network error.')}</p>
          <button type="button" onclick="window.regenerateBattlecard()" class="px-3.5 py-1.5 rounded-lg bg-rose-700 text-white font-semibold">Retry</button>
        </div>
      `;
    } finally {
      if (regenBtn) regenBtn.disabled = false;
    }
  }

  window.openInterviewBattlecard = function (candidateId) {
    ensureModalDom();
    activeCandidateId = candidateId;
    const c = findCandidate(candidateId);
    if (!c) return;

    const approveBtn = document.getElementById('bcApproveBtn');
    if (approveBtn) {
      if (cfg && typeof cfg.onApprove === 'function' && c.client_decision !== 'Approved for Interview') {
        approveBtn.classList.remove('hidden');
        approveBtn.onclick = () => {
          window.closeInterviewBattlecard();
          cfg.onApprove(c.id);
        };
      } else {
        approveBtn.classList.add('hidden');
      }
    }

    document.getElementById('siBattlecardModal').classList.remove('hidden');
    fetchBattlecard(c, false);
  };

  window.regenerateBattlecard = function () {
    const c = findCandidate(activeCandidateId);
    if (!c) return;
    fetchBattlecard(c, true);
  };

  window.scoreBattlecardQ = function (qIdx, verdict) {
    const c = findCandidate(activeCandidateId);
    if (!c || !battlecardCache[c.id]) return;
    if (!liveScores[c.id]) liveScores[c.id] = {};
    liveScores[c.id][qIdx] = liveScores[c.id][qIdx] === verdict ? '' : verdict;
    renderBattlecard(c, cfg.getMandate ? cfg.getMandate() : null, battlecardCache[c.id]);
  };

  window.copyBattlecardText = function () {
    const c = findCandidate(activeCandidateId);
    const payload = c ? battlecardCache[c.id] : null;
    if (!c || !payload || !payload.battlecard) return;
    const bc = payload.battlecard;
    const mandate = cfg.getMandate ? cfg.getMandate() : null;
    const scores = liveScores[c.id] || {};

    const lines = [
      `SI IT CONSULTING — 15-MIN INTERVIEW GUIDE`,
      `Candidate: ${getBlindName(c)} | Mandate: ${mandate?.title || c.mandate_id} | Rate: ${c.expected_rate || ''}`,
      ``,
      `SNAPSHOT: ${bc.verdictHeadline}`,
      `MUST-VERIFY: ${bc.mustVerifyOneThing}`,
      ``,
      `2 KEY AREAS TO VALIDATE:`,
      ...(bc.weakSpots || []).map((w, i) => `${i + 1}. ${w.area} — ${w.whyItMatters} (Check: ${w.quickCheck})`),
      ``,
      `4 TARGETED VALIDATION QUESTIONS:`,
      ...(bc.questions || []).map((q, i) =>
        `Q${i + 1} [${q.topic} | ${q.timebox}]${scores[i] ? ` [CALL SCORE: ${scores[i]}]` : ''}\nAsk: ${q.question}\n+ Strong Signal: ${q.strongSignal}\n- Watch-Out: ${q.redFlag}\n`
      ),
      `CLOSING QUESTION: ${bc.closingQuestion}`
    ].join('\n');

    navigator.clipboard.writeText(lines).then(() => {
      const btn = document.getElementById('bcCopyBtn');
      if (btn) {
        const old = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => btn.textContent = old, 1500);
      }
    });
  };

  window.closeInterviewBattlecard = function () {
    const modal = document.getElementById('siBattlecardModal');
    if (modal) modal.classList.add('hidden');
  };

  window.initInterviewBattlecard = function (config) {
    cfg = config;
    ensureModalDom();
  };
})();
