// SI IT Consulting — Day-1 JD Feasibility & Salary Reality Auditor Modal
// Supports USA (W2/C2C/1099/C2H/FTE), Dubai/UAE & India Engagement + Full Work Authorization
(function () {
  let cfg = null;
  let activeMandateId = '';
  let lastAudit = null;
  let lastInput = null;
  const auditCache = {};

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function findMandate(id) {
    if (!id || !cfg || typeof cfg.getMandates !== 'function') return null;
    return (cfg.getMandates() || []).find(m => String(m.id) === String(id)) || null;
  }

  function injectPrintStyles() {
    if (document.getElementById('siJdAuditPrintStyles')) return;
    const style = document.createElement('style');
    style.id = 'siJdAuditPrintStyles';
    style.textContent = `
      @media print {
        body.si-printing-jd-audit * { visibility: hidden !important; }
        body.si-printing-jd-audit #siJdAuditPrintArea,
        body.si-printing-jd-audit #siJdAuditPrintArea * { visibility: visible !important; }
        body.si-printing-jd-audit #siJdAuditPrintArea {
          position: fixed !important;
          left: 0 !important;
          top: 0 !important;
          width: 100% !important;
          height: auto !important;
          overflow: visible !important;
          padding: 16px !important;
          background: #FFFFFF !important;
        }
        body.si-printing-jd-audit .jd-no-print { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureModalDom() {
    injectPrintStyles();
    if (document.getElementById('siJdAuditModal')) return;

    const modal = document.createElement('div');
    modal.id = 'siJdAuditModal';
    modal.className = 'fixed inset-0 z-50 hidden bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-5xl w-full max-h-[94vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <!-- Top Action Bar -->
        <div class="jd-no-print px-5 py-3.5 bg-[#0B1638] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-sky-400/20 text-sky-300 text-[10px] font-bold uppercase tracking-wider">Day-1 JD Feasibility &amp; Salary Reality Auditor</span>
              <span id="jdAuditModelBadge" class="px-2 py-0.5 rounded bg-white/10 text-emerald-300 text-[10px] font-semibold">Ready</span>
            </div>
            <div id="jdAuditHeaderTitle" class="text-sm sm:text-base font-bold text-white truncate mt-0.5">Mandate Intake Audit</div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="jdToggleFormBtn" onclick="window.toggleJdAuditForm()" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition">Edit JD Inputs</button>
            <button type="button" id="jdPrintBtn" onclick="window.printJdAuditReport()" class="hidden px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-sky-600 text-white text-xs font-semibold transition">Export 1-Page PDF</button>
            <button type="button" onclick="window.closeJdAuditor()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none">&times;</button>
          </div>
        </div>

        <!-- Scrollable Workspace -->
        <div class="flex-1 overflow-y-auto bg-slate-50/60">
          <!-- Collapsible Input Form -->
          <form id="jdAuditForm" onsubmit="window.runJdAuditSubmit(event)" class="jd-no-print p-5 bg-white border-b border-slate-200 space-y-3.5 text-xs">
            <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Role Title *</label>
                <input id="jdInRole" type="text" required placeholder="e.g., Supplier Quality Engineer" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Market</label>
                <select id="jdInMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none bg-white">
                  <option value="USA">USA</option>
                  <option value="India">India</option>
                  <option value="Dubai / UAE">Dubai / UAE</option>
                  <option value="Global / Remote">Global / Remote</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Location</label>
                <input id="jdInLocation" type="text" placeholder="e.g., Greenville, SC" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Client Budget / Rate / CTC</label>
                <input id="jdInRate" type="text" placeholder="e.g., $65/hr W2 or $75/hr C2C" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
            </div>
            <div class="grid sm:grid-cols-3 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Engagement / Tax Terms</label>
                <input id="jdInEngagement" type="text" placeholder="e.g., W2, C2C, 1099, C2H, FTE" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Allowed Work Authorization</label>
                <input id="jdInWorkAuth" type="text" placeholder="e.g., USC, GC, H1B, Golden Visa, Any" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Work Model / Schedule</label>
                <input id="jdInWorkModel" type="text" placeholder="e.g., Hybrid 3 days / Onsite / Remote" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
              </div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Core Skills (comma-separated)</label>
              <input id="jdInSkills" type="text" placeholder="e.g., PPAP, APQP, CNC Machining, Forging, GD&T" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Full Job Description / Client Intake Notes (optional — improves audit precision)</label>
              <textarea id="jdInText" rows="3" placeholder="Paste full client JD, years of experience, conversion rules, notice expectations, or client remarks..." class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none"></textarea>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span class="text-[11px] text-slate-500">Checks W2/C2C/1099/C2H rate reality, work-auth supply, purple-squirrel traps, and drafts a Day-1 client email.</span>
              <button id="jdRunBtn" type="submit" class="px-5 py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold shadow-sm transition">
                Run Day-1 Reality Audit
              </button>
            </div>
          </form>

          <!-- Printable Audit Output Area -->
          <div id="siJdAuditPrintArea" class="p-5 sm:p-7 space-y-5 text-xs"></div>
        </div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeJdAuditor();
    });

    document.body.appendChild(modal);
  }

  function scoreColors(score) {
    if (score >= 75) return { bg: 'bg-emerald-50 border-emerald-300 text-emerald-900', pill: 'bg-emerald-600 text-white', ring: 'text-emerald-700' };
    if (score >= 55) return { bg: 'bg-amber-50 border-amber-300 text-amber-950', pill: 'bg-amber-500 text-white', ring: 'text-amber-700' };
    return { bg: 'bg-rose-50 border-rose-300 text-rose-950', pill: 'bg-rose-600 text-white', ring: 'text-rose-700' };
  }

  function rateStatusBadge(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('below') || s.includes('tight')) return 'bg-rose-100 text-rose-800 border-rose-200';
    if (s.includes('aligned') || s.includes('competitive')) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    return 'bg-amber-100 text-amber-800 border-amber-200';
  }

  function renderLoading(roleTitle) {
    const area = document.getElementById('siJdAuditPrintArea');
    document.getElementById('jdAuditModelBadge').textContent = 'Auditing Market & Comp...';
    document.getElementById('jdPrintBtn').classList.add('hidden');
    area.innerHTML = `
      <div class="py-16 text-center space-y-4 bg-white rounded-xl border border-slate-200">
        <div class="w-10 h-10 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div>
        <div class="text-sm font-bold text-[#0F2156]">Running Day-1 Feasibility &amp; Salary Reality Audit...</div>
        <p class="text-xs text-slate-500 max-w-md mx-auto">
          Benchmarking <strong>${esc(roleTitle || 'this mandate')}</strong> against local compensation bands, tax terms, work-auth supply, and purple-squirrel traps.
        </p>
      </div>
    `;
  }

  function renderAudit(payload, input) {
    lastAudit = payload.audit;
    lastInput = input;
    const a = payload.audit;
    const c = scoreColors(a.feasibilityScore);
    const hasPulseSync = activeMandateId && cfg && typeof cfg.onApplyPulse === 'function';

    document.getElementById('jdAuditModelBadge').textContent = payload.mode === 'gemini'
      ? `Live AI (${payload.model})`
      : 'Structured Audit';
    document.getElementById('jdAuditHeaderTitle').textContent = `${input.roleTitle || 'Mandate'} • ${input.location || input.market}`;
    document.getElementById('jdPrintBtn').classList.remove('hidden');

    const metaParts = [input.market, input.location, input.employmentType, input.workAuth ? `Auth: ${input.workAuth}` : ''].filter(Boolean);

    const area = document.getElementById('siJdAuditPrintArea');
    area.innerHTML = `
      <!-- PRINTABLE HEADER -->
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0F2156] pb-3.5">
          <div>
            <div class="text-base font-extrabold text-[#0F2156] tracking-tight">SI IT <span class="text-[#0E7490]">CONSULTING &amp; STAFFING</span></div>
            <div class="text-[10px] font-bold uppercase tracking-widest text-slate-500 mt-0.5">Day-1 JD Feasibility &amp; Salary Reality Report</div>
          </div>
          <div class="text-right max-w-md">
            <div class="font-bold text-[#0F2156] text-sm">${esc(input.roleTitle)}${input.mandateId ? ` (${esc(input.mandateId)})` : ''}</div>
            <div class="text-[11px] text-slate-500">${esc(metaParts.join(' • '))}</div>
            <div class="text-[10px] text-[#0E7490] font-semibold mt-0.5">${esc(a.sourceNote || 'SI Market Intelligence')}</div>
          </div>
        </div>

        <!-- TOP KPI STRIP -->
        <div class="grid md:grid-cols-12 gap-4 items-stretch">
          <div class="md:col-span-4 p-4 rounded-xl border ${c.bg} flex flex-col justify-between">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-bold uppercase tracking-wider">Feasibility Score</span>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${c.pill}">${esc(a.verdict)}</span>
            </div>
            <div class="mt-2 flex items-baseline gap-1.5">
              <span class="text-4xl font-extrabold ${c.ring}">${esc(a.feasibilityScore)}</span>
              <span class="text-xs font-semibold opacity-70">/ 100</span>
            </div>
            <div class="mt-2 pt-2 border-t border-current/15 flex items-center justify-between text-[11px] font-semibold">
              <span>Est. Fill: ${esc(a.estimatedTimeToFill)}</span>
              <span>Pool: ${esc(a.talentPoolSize)}</span>
            </div>
          </div>

          <div class="md:col-span-8 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-3">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-[#0F2156] mb-1">Executive Reality Verdict</div>
              <p class="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">${esc(a.executiveSummary)}</p>
            </div>
            <div class="p-3 rounded-lg bg-white border border-slate-200 grid sm:grid-cols-3 gap-3 text-[11px]">
              <div>
                <div class="text-[10px] font-semibold uppercase text-slate-400">Client Budget</div>
                <div class="font-bold text-[#0F2156] mt-0.5">${esc(a.salaryReality?.clientOffer)}</div>
              </div>
              <div>
                <div class="text-[10px] font-semibold uppercase text-slate-400">True Market Band</div>
                <div class="font-bold text-[#0E7490] mt-0.5">${esc(a.salaryReality?.marketRange)}</div>
              </div>
              <div>
                <div class="text-[10px] font-semibold uppercase text-slate-400">Reality Check</div>
                <div class="mt-0.5"><span class="inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${rateStatusBadge(a.salaryReality?.status)}">${esc(a.salaryReality?.status)}</span></div>
              </div>
            </div>
            <div class="text-[11px] text-slate-700 leading-snug">
              <strong>Comp Gap Note:</strong> ${esc(a.salaryReality?.gapNote)}
              ${a.salaryReality?.suggestedTarget ? `<span class="block mt-1 text-[#0F2156]"><strong>Recommended Target:</strong> ${esc(a.salaryReality.suggestedTarget)}</span>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- RED FLAGS + CALIBRATION LEVERS -->
      <div class="grid md:grid-cols-2 gap-4">
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div class="text-[11px] font-bold uppercase tracking-wider text-rose-700">Purple-Squirrel &amp; Stall Red Flags</div>
          <div class="space-y-2.5">
            ${(a.redFlags || []).map(rf => `
              <div class="p-3.5 rounded-lg ${String(rf.severity).toLowerCase() === 'high' ? 'bg-rose-50/70 border-rose-200' : 'bg-amber-50/70 border-amber-200'} border space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-slate-900 text-xs">${esc(rf.issue)}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold ${String(rf.severity).toLowerCase() === 'high' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}">${esc(rf.severity || 'Medium')}</span>
                </div>
                <p class="text-[11px] text-slate-700 leading-snug">${esc(rf.impact)}</p>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div class="text-[11px] font-bold uppercase tracking-wider text-[#0E7490]">3 Calibration Levers to Fill 2x Faster</div>
          <div class="space-y-2.5">
            ${(a.calibrationLevers || []).map((lv, idx) => `
              <div class="p-3.5 rounded-lg bg-sky-50/60 border border-sky-200 space-y-1">
                <div class="font-bold text-[#0F2156] text-xs">${idx + 1}. ${esc(lv.lever)}</div>
                <p class="text-[11px] text-slate-700 leading-snug"><strong>Expected Impact:</strong> ${esc(lv.poolExpansionImpact)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- CLIENT PUSHBACK EMAIL + MARKET PULSE SYNC -->
      <div class="grid md:grid-cols-12 gap-4">
        <div class="md:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-[#0F2156]">Day-1 Client Calibration Email (Ready to Send)</div>
            <button type="button" id="jdCopyEmailBtn" onclick="window.copyJdPushbackEmail()" class="jd-no-print px-3 py-1 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white text-[11px] font-semibold transition">Copy Email</button>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
            <div class="font-bold text-[#0F2156]">Subject: ${esc(a.clientPushbackEmail?.subject)}</div>
            <div class="text-slate-700 whitespace-pre-line leading-relaxed pt-1 border-t border-slate-200">${esc(a.clientPushbackEmail?.body)}</div>
          </div>
        </div>

        <div class="md:col-span-5 bg-white rounded-xl border border-slate-200 border-l-4 border-l-[#0E7490] p-5 flex flex-col justify-between space-y-3">
          <div class="space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-[#0E7490]">Client Hiring Room — Market Reality Pulse</div>
            <p class="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">${esc(a.clientRoomPulse)}</p>
          </div>
          <div class="jd-no-print flex flex-wrap gap-2">
            <button type="button" id="jdCopyPulseBtn" onclick="window.copyJdMarketPulse()" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2156] text-[11px] font-semibold transition">Copy Pulse</button>
            ${hasPulseSync ? `<button type="button" id="jdSyncPulseBtn" onclick="window.syncJdMarketPulse()" class="flex-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold transition">Save to Client Room Pulse</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  async function executeAudit(input, forceRefresh = false) {
    const cacheKey = activeMandateId && !forceRefresh
      ? `${activeMandateId}:${input.roleTitle}:${input.rate}:${input.employmentType}:${input.workAuth}:${input.location}:${input.jdText.slice(0, 60)}`
      : '';

    if (cacheKey && auditCache[cacheKey]) {
      renderAudit(auditCache[cacheKey], input);
      return;
    }

    const btn = document.getElementById('jdRunBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Auditing...'; }
    renderLoading(input.roleTitle);

    try {
      const resp = await fetch('/api/jd-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.audit) {
        throw new Error(data?.message || 'Audit could not be completed.');
      }
      if (cacheKey) auditCache[cacheKey] = data;
      renderAudit(data, input);
      const form = document.getElementById('jdAuditForm');
      if (form) form.classList.add('hidden');
    } catch (err) {
      document.getElementById('siJdAuditPrintArea').innerHTML = `
        <div class="p-6 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
          <div class="font-bold">Could not run JD Reality Audit</div>
          <p>${esc(err.message || 'Network error.')}</p>
        </div>
      `;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Run Day-1 Reality Audit'; }
    }
  }

  window.openJdAuditor = function (mandateId = '') {
    ensureModalDom();
    activeMandateId = mandateId || '';
    const m = findMandate(activeMandateId);

    const form = document.getElementById('jdAuditForm');
    if (form) form.classList.remove('hidden');

    document.getElementById('jdInRole').value = m?.title || '';
    const mkt = String(m?.market || 'USA');
    const mktSel = document.getElementById('jdInMarket');
    if (/india/i.test(mkt)) mktSel.value = 'India';
    else if (/dubai|uae/i.test(mkt)) mktSel.value = 'Dubai / UAE';
    else if (/global|remote/i.test(mkt)) mktSel.value = 'Global / Remote';
    else mktSel.value = 'USA';

    document.getElementById('jdInLocation').value = m?.location || '';
    document.getElementById('jdInRate').value = m?.rate || '';
    document.getElementById('jdInEngagement').value = m?.engagement_type || m?.employment_type || '';
    document.getElementById('jdInWorkAuth').value = m?.work_auth || '';
    document.getElementById('jdInWorkModel').value = m?.work_model || '';
    document.getElementById('jdInSkills').value = Array.isArray(m?.skills) ? m.skills.join(', ') : (m?.skills || '');
    document.getElementById('jdInText').value = m?.description || m?.jd_text || m?.market_pulse || '';

    document.getElementById('jdAuditHeaderTitle').textContent = m
      ? `${m.id} • ${m.title}`
      : 'New Client JD — Day-1 Feasibility Audit';
    document.getElementById('jdAuditModelBadge').textContent = 'Ready';
    document.getElementById('jdPrintBtn').classList.add('hidden');
    document.getElementById('siJdAuditPrintArea').innerHTML = '';

    document.getElementById('siJdAuditModal').classList.remove('hidden');

    if (m && m.title) {
      const input = {
        mandateId: m.id,
        clientName: m.client || '',
        roleTitle: m.title,
        market: mktSel.value,
        location: m.location || '',
        rate: m.rate || '',
        employmentType: document.getElementById('jdInEngagement').value.trim(),
        workAuth: document.getElementById('jdInWorkAuth').value.trim(),
        workModel: document.getElementById('jdInWorkModel').value.trim(),
        skills: document.getElementById('jdInSkills').value.trim(),
        jdText: document.getElementById('jdInText').value.trim()
      };
      executeAudit(input, false);
    }
  };

  window.runJdAuditSubmit = function (e) {
    e.preventDefault();
    const m = findMandate(activeMandateId);
    const input = {
      mandateId: activeMandateId,
      clientName: m?.client || '',
      roleTitle: document.getElementById('jdInRole').value.trim(),
      market: document.getElementById('jdInMarket').value,
      location: document.getElementById('jdInLocation').value.trim(),
      rate: document.getElementById('jdInRate').value.trim(),
      employmentType: document.getElementById('jdInEngagement').value.trim(),
      workAuth: document.getElementById('jdInWorkAuth').value.trim(),
      workModel: document.getElementById('jdInWorkModel').value.trim(),
      skills: document.getElementById('jdInSkills').value.trim(),
      jdText: document.getElementById('jdInText').value.trim()
    };
    executeAudit(input, true);
  };

  window.toggleJdAuditForm = function () {
    const form = document.getElementById('jdAuditForm');
    if (form) form.classList.toggle('hidden');
  };

  window.copyJdPushbackEmail = function () {
    if (!lastAudit?.clientPushbackEmail) return;
    const txt = `Subject: ${lastAudit.clientPushbackEmail.subject}\n\n${lastAudit.clientPushbackEmail.body}`;
    navigator.clipboard.writeText(txt).then(() => {
      const btn = document.getElementById('jdCopyEmailBtn');
      if (btn) {
        const old = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = old; }, 1500);
      }
    });
  };

  window.copyJdMarketPulse = function () {
    if (!lastAudit?.clientRoomPulse) return;
    navigator.clipboard.writeText(lastAudit.clientRoomPulse).then(() => {
      const btn = document.getElementById('jdCopyPulseBtn');
      if (btn) {
        const old = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = old; }, 1500);
      }
    });
  };

  window.syncJdMarketPulse = async function () {
    if (!activeMandateId || !lastAudit?.clientRoomPulse || !cfg || typeof cfg.onApplyPulse !== 'function') return;
    const btn = document.getElementById('jdSyncPulseBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
      await cfg.onApplyPulse(activeMandateId, lastAudit.clientRoomPulse);
      if (btn) btn.textContent = 'Synced to Client Room!';
    } catch (err) {
      alert(err?.message || 'Failed to sync Market Pulse.');
      if (btn) { btn.disabled = false; btn.textContent = 'Save to Client Room Pulse'; }
    }
  };

  window.printJdAuditReport = function () {
    document.body.classList.add('si-printing-jd-audit');
    const cleanup = () => {
      document.body.classList.remove('si-printing-jd-audit');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  window.closeJdAuditor = function () {
    const modal = document.getElementById('siJdAuditModal');
    if (modal) modal.classList.add('hidden');
  };

  window.initJdAuditor = function (config) {
    cfg = config || {};
    ensureModalDom();
  };
})();
