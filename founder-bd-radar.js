// SI IT Consulting — Founder Live Revenue & SLA Leak Radar + AI Cold BD Pitch Engine
(function () {
  let cfg = null;
  let activeSubTab = 'radar';
  let lastBdKit = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  function getDb() {
    return cfg && typeof cfg.getDb === 'function'
      ? (cfg.getDb() || { profiles: [], mandates: [], pipeline: [], inquiries: [] })
      : { profiles: [], mandates: [], pipeline: [], inquiries: [] };
  }

  function getUser() {
    return cfg && typeof cfg.getUser === 'function' ? cfg.getUser() : null;
  }

  function hoursSince(iso) {
    if (!iso) return 0;
    const t = new Date(iso).getTime();
    if (isNaN(t)) return 0;
    return Math.max(0, (Date.now() - t) / 3600000);
  }

  function fmtAge(hrs) {
    if (hrs < 24) return `${Math.round(hrs)}h`;
    const d = Math.floor(hrs / 24);
    const rem = Math.round(hrs % 24);
    return rem ? `${d}d ${rem}h` : `${d}d`;
  }

  // Estimate agency fee / 6-month spread from candidate/mandate rate string
  function estimateAgencyDeal(rateStr, marketStr) {
    const raw = String(rateStr || '').trim();
    const mkt = String(marketStr || '').toLowerCase();
    const nums = (raw.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []).map(x => parseFloat(x.replace(/,/g, ''))).filter(n => !isNaN(n) && n > 0);
    const val = nums.length >= 2 ? (nums[0] + nums[1]) / 2 : (nums[0] || 0);

    // UAE / Dubai (AED)
    if (mkt.includes('dubai') || mkt.includes('uae') || /\baed\b/i.test(raw)) {
      if (!val) return { currency: 'AED', amount: 18000, inr: 18000 * 23 };
      const feeAed = val <= 100000 ? val : (val * 0.0833); // ~1 month salary (8.33% annual)
      return { currency: 'AED', amount: Math.round(feeAed), inr: Math.round(feeAed * 23) };
    }

    // India (INR)
    if (mkt.includes('india') || /\blpa\b|lakh|inr|₹/i.test(raw)) {
      if (!val) return { currency: 'INR', amount: 125000, inr: 125000 };
      let annualInr = val;
      if (/\blpa\b|lakh/i.test(raw) || val <= 100) annualInr = val * 100000;
      else if (val <= 400000) annualInr = val * 12;
      const feeInr = Math.round(annualInr * 0.0833);
      return { currency: 'INR', amount: feeInr, inr: feeInr };
    }

    // USA (USD) default
    if (!val) return { currency: 'USD', amount: 12000, inr: Math.round(12000 * 84.5) };
    let usd = 0;
    if (/k\b/i.test(raw) && val <= 500) {
      usd = val * 1000 * 0.15; // Perm 15%
    } else if (val > 500) {
      usd = val * 0.15; // Annual perm salary
    } else {
      // Hourly rate: ~18% agency net spread over 6-month (960h) contract
      usd = val * 0.18 * 960;
    }
    return { currency: 'USD', amount: Math.round(usd), inr: Math.round(usd * 84.5) };
  }

  function renderShell() {
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;
    const db = getDb();

    const staleCount = computeSlaLeaks(db).length;

    const tabBtn = (id, label, badge = '') => `
      <button type="button" onclick="window.siBdSwitchTab('${id}')" class="px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-2 ${activeSubTab === id ? 'bg-[#0F2156] text-white shadow-sm' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'}">
        <span>${label}</span>
        ${badge ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeSubTab === id ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-800'}">${badge}</span>` : ''}
      </button>
    `;

    mount.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            ${tabBtn('radar', '1. Live Revenue & SLA Leak Radar', staleCount ? String(staleCount) : '')}
            ${tabBtn('bd', '2. AI Cold BD & Split-Desk Pitch Engine')}
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="window.openJdAuditor && window.openJdAuditor('')" class="px-3.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-semibold transition">Open Day-1 JD Audit PDF</button>
            <button type="button" onclick="window.refreshFounderBdRadar()" class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition">Refresh Radar</button>
          </div>
        </div>

        <div id="siBdActivePanel"></div>
      </div>
    `;

    const panel = document.getElementById('siBdActivePanel');
    if (activeSubTab === 'radar') renderRevenueRadar(panel, db);
    else renderBdEngine(panel, db);
  }

  function computeSlaLeaks(db) {
    const leaks = [];
    (db.mandates || []).forEach(m => {
      const cands = (db.pipeline || []).filter(c => c.mandate_id === m.id);
      const subs = cands.filter(c => ['Submitted', 'Interview', 'Placed'].includes(c.stage));
      const ageHrs = hoursSince(m.created_at);
      const isUrgent = /urgent|48h/i.test(m.priority || '');

      if (cands.length === 0) {
        leaks.push({
          severity: isUrgent || ageHrs >= 24 ? 'Critical' : 'Warning',
          reason: `Zero candidates sourced (${fmtAge(ageHrs)} old)`,
          mandate: m,
          ageHrs
        });
      } else if (subs.length === 0 && ageHrs >= 48) {
        leaks.push({
          severity: isUrgent ? 'Critical' : 'Warning',
          reason: `${cands.length} sourced, 0 client submittals after 48h SLA (${fmtAge(ageHrs)})`,
          mandate: m,
          ageHrs
        });
      }
    });
    return leaks.sort((a, b) => (a.severity === 'Critical' ? -1 : 1) - (b.severity === 'Critical' ? -1 : 1) || b.ageHrs - a.ageHrs);
  }

  // =========================================================================
  // SUB-TAB 1: LIVE REVENUE & SLA LEAK RADAR
  // =========================================================================
  function renderRevenueRadar(panel, db) {
    const mandates = db.mandates || [];
    const pipeline = db.pipeline || [];
    const staff = (db.profiles || []).filter(p => p.role !== 'candidate');

    const STAGE_WEIGHT = { Submitted: 0.25, Interview: 0.60, Placed: 1.0 };
    const totals = {
      USD: { submitted: 0, interview: 0, placed: 0, weighted: 0 },
      AED: { submitted: 0, interview: 0, placed: 0, weighted: 0 },
      INR: { submitted: 0, interview: 0, placed: 0, weighted: 0 }
    };
    let combinedWeightedInr = 0;
    let combinedRealizedInr = 0;
    let activeMoneyDeals = 0;

    pipeline.forEach(c => {
      if (!STAGE_WEIGHT[c.stage]) return;
      const m = mandates.find(x => x.id === c.mandate_id);
      const est = estimateAgencyDeal(c.expected_rate || m?.rate || '', m?.market || 'USA');
      const w = STAGE_WEIGHT[c.stage];
      const bucket = totals[est.currency] || totals.USD;

      if (c.stage === 'Submitted') bucket.submitted += est.amount;
      if (c.stage === 'Interview') bucket.interview += est.amount;
      if (c.stage === 'Placed') {
        bucket.placed += est.amount;
        combinedRealizedInr += est.inr;
      }
      bucket.weighted += Math.round(est.amount * w);
      combinedWeightedInr += Math.round(est.inr * w);
      activeMoneyDeals++;
    });

    const leaks = computeSlaLeaks(db);

    // Client room bottlenecks (Submitted > 48h with Pending decision)
    const clientStuck = pipeline.filter(c => {
      if (c.stage !== 'Submitted') return false;
      if (c.client_decision && c.client_decision !== 'Pending') return false;
      return hoursSince(c.updated_at || c.created_at) >= 48;
    });

    // Recruiter conversion leaderboard
    const board = staff.map(p => {
      const em = (p.email || '').toLowerCase();
      const mine = pipeline.filter(c => (c.recruiter_email || '').toLowerCase() === em);
      const subs = mine.filter(c => ['Submitted', 'Interview', 'Placed'].includes(c.stage)).length;
      const ints = mine.filter(c => ['Interview', 'Placed'].includes(c.stage)).length;
      const placed = mine.filter(c => c.stage === 'Placed').length;
      const ver = mine.filter(c => c.si_verified).length;
      const conv = subs ? Math.round((ints / subs) * 100) : 0;
      const verPct = mine.length ? Math.round((ver / mine.length) * 100) : 0;
      return { p, total: mine.length, subs, ints, placed, conv, verPct };
    }).sort((a, b) => b.placed - a.placed || b.ints - a.ints || b.subs - a.subs);

    panel.innerHTML = `
      <div class="space-y-6 text-xs">
        <!-- TOP REVENUE STRIP -->
        <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-[#0B1638] text-white rounded-xl p-5 border border-slate-800 shadow-sm">
            <div class="text-[10px] font-bold uppercase tracking-wider text-sky-400">Weighted Pipeline Forecast</div>
            <div class="text-2xl font-extrabold text-white mt-1.5">&#8377;${combinedWeightedInr.toLocaleString('en-IN')}</div>
            <div class="text-[11px] text-slate-300 mt-1">${activeMoneyDeals} active deal(s) across 3 markets</div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">USA Weighted Spread (USD)</div>
            <div class="text-2xl font-extrabold text-[#0F2156] mt-1.5">$${totals.USD.weighted.toLocaleString()}</div>
            <div class="text-[11px] text-slate-500 mt-1">Placed: <strong>$${totals.USD.placed.toLocaleString()}</strong> &bull; Int: $${totals.USD.interview.toLocaleString()}</div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Dubai + India Weighted</div>
            <div class="text-xl font-extrabold text-[#0F2156] mt-1.5">AED ${totals.AED.weighted.toLocaleString()} <span class="text-slate-300 font-normal">/</span> &#8377;${totals.INR.weighted.toLocaleString('en-IN')}</div>
            <div class="text-[11px] text-slate-500 mt-1">Realized Closed (All): <strong class="text-emerald-700">&#8377;${combinedRealizedInr.toLocaleString('en-IN')}</strong></div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[10px] font-bold uppercase tracking-wider ${leaks.length ? 'text-rose-700' : 'text-emerald-700'}">48h SLA Leak Alerts</div>
            <div class="text-2xl font-extrabold ${leaks.length ? 'text-rose-700' : 'text-emerald-700'} mt-1.5">${leaks.length} Mandate(s)</div>
            <div class="text-[11px] text-slate-500 mt-1">${clientStuck.length} submittal(s) awaiting client feedback</div>
          </div>
        </div>

        <div class="text-[11px] text-slate-500 bg-sky-50/70 border border-sky-200 rounded-lg px-4 py-2.5">
          <strong>Forecast Formula:</strong> Submitted (25% probability) + Interview (60%) + Placed (100%). USA hourly roles estimated at ~18% agency spread &times; 6 months (960h); Perm roles at 15% (USA) / 8.33% (UAE &amp; India).
        </div>

        <!-- SLA LEAK ALERTS + CLIENT ROOM BOTTLENECKS -->
        <div class="grid lg:grid-cols-12 gap-6">
          <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="font-display font-bold text-[#0F2156] text-base">48-Hour SLA Leak &amp; Stale Mandate Radar</h3>
                <p class="text-[11px] text-slate-500">Mandates losing momentum — act now before the client fills them through a competing agency.</p>
              </div>
              <span class="px-2.5 py-1 rounded-full ${leaks.length ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'} font-bold text-[10px]">${leaks.length} Flagged</span>
            </div>
            <div class="space-y-3">
              ${leaks.map(x => `
                <div class="p-4 rounded-xl border ${x.severity === 'Critical' ? 'bg-rose-50/60 border-rose-200' : 'bg-amber-50/60 border-amber-200'} flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${x.severity === 'Critical' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}">${esc(x.severity)}</span>
                      <strong class="text-[#0F2156]">${esc(x.mandate.id)} &bull; ${esc(x.mandate.title)}</strong>
                    </div>
                    <div class="text-[11px] text-slate-700 mt-1">${esc(x.reason)} &bull; ${esc(x.mandate.client)} (${esc(x.mandate.market)})</div>
                  </div>
                  <div class="flex flex-wrap gap-1.5 shrink-0">
                    <button type="button" onclick="window.openAutoSourcerForMandate && window.openAutoSourcerForMandate('${esc(x.mandate.id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px]">Auto-Source</button>
                    <button type="button" onclick="window.openOutreachCopilot && window.openOutreachCopilot('${esc(x.mandate.id)}')" class="px-2.5 py-1.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold text-[11px]">Outreach</button>
                    <button type="button" onclick="window.openJdAuditor && window.openJdAuditor('${esc(x.mandate.id)}')" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-[11px]">JD Audit</button>
                  </div>
                </div>
              `).join('') || '<div class="py-10 text-center text-emerald-700 font-semibold bg-emerald-50/60 rounded-xl border border-emerald-200">Zero SLA leaks! Every active mandate has healthy candidate movement.</div>'}
            </div>
          </div>

          <!-- CLIENT ROOM STUCK SUBMITTALS -->
          <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">Client Room Feedback Bottlenecks</h3>
              <p class="text-[11px] text-slate-500">Submitted profiles sitting &gt;48h without a client decision — nudge the hiring manager before candidate cools off.</p>
            </div>
            <div class="space-y-3">
              ${clientStuck.map(c => {
                const m = mandates.find(x => x.id === c.mandate_id);
                const hrs = hoursSince(c.updated_at || c.created_at);
                return `
                  <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <strong class="text-[#0F2156]">${esc(c.candidate_name)}</strong>
                      <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">Waiting ${fmtAge(hrs)}</span>
                    </div>
                    <div class="text-[11px] text-slate-600">${esc(m ? m.title : c.mandate_id)} &bull; ${esc(m ? m.client : '')}</div>
                    <div class="text-[10px] text-[#0E7490] font-semibold">Rate: ${esc(c.expected_rate)} &bull; Risk: ${esc(c.joining_risk || 'Green')}</div>
                  </div>
                `;
              }).join('') || '<div class="py-10 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">No submittals stuck waiting over 48h in Client Rooms.</div>'}
            </div>
          </div>
        </div>

        <!-- RECRUITER CONVERSION LEADERBOARD -->
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="p-5 border-b border-slate-200 bg-slate-50/70">
            <h3 class="font-display font-bold text-[#0F2156] text-base">Recruiter Delivery &amp; Conversion Leaderboard</h3>
            <p class="text-[11px] text-slate-500">Tracks quality (Submittal &rarr; Interview ratio &amp; SI Verification), not just raw resume volume.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th class="px-5 py-3 font-semibold">Recruiter / Partner</th>
                  <th class="px-4 py-3 font-semibold">Sourced</th>
                  <th class="px-4 py-3 font-semibold">Submittals</th>
                  <th class="px-4 py-3 font-semibold">Interviews</th>
                  <th class="px-4 py-3 font-semibold">Placed</th>
                  <th class="px-4 py-3 font-semibold">Sub &rarr; Int %</th>
                  <th class="px-5 py-3 font-semibold text-right">SI Verified %</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${board.map(r => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-5 py-3.5">
                      <div class="font-bold text-[#0F2156]">${esc(r.p.full_name)} <span class="text-[10px] font-medium text-slate-400 capitalize">(${esc(r.p.role)})</span></div>
                      <div class="text-[10px] text-slate-500">${esc(r.p.desk || r.p.email)}</div>
                    </td>
                    <td class="px-4 py-3.5 font-semibold text-slate-700">${r.total}</td>
                    <td class="px-4 py-3.5 font-semibold text-[#0F2156]">${r.subs}</td>
                    <td class="px-4 py-3.5 font-bold text-[#0E7490]">${r.ints}</td>
                    <td class="px-4 py-3.5 font-bold text-emerald-700">${r.placed}</td>
                    <td class="px-4 py-3.5"><span class="px-2 py-0.5 rounded ${r.conv >= 35 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-700'} font-bold text-[11px]">${r.conv}%</span></td>
                    <td class="px-5 py-3.5 text-right font-semibold ${r.verPct >= 70 ? 'text-emerald-700' : 'text-amber-700'}">${r.verPct}%</td>
                  </tr>
                `).join('') || '<tr><td colspan="7" class="py-8 text-center text-slate-400">No staff data yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // SUB-TAB 2: AI COLD BD & SPLIT-DESK PITCH ENGINE
  // =========================================================================
  function renderBdEngine(panel, db) {
    const user = getUser();
    const inqs = db.inquiries || [];

    panel.innerHTML = `
      <div class="space-y-6 text-xs">
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Client Acquisition &amp; Partner Growth</div>
              <h2 class="font-display text-lg font-bold text-[#0F2156] mt-0.5">AI Cold BD &amp; Split-Desk Pitch Engine</h2>
              <p class="text-slate-500 mt-0.5">Paste any 30+ day stuck LinkedIn job, target US Prime Vendor, or Dubai/India client brief to generate value-first outreach + a 90-second Loom video demo script.</p>
            </div>
            <span id="siBdModelBadge" class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">Ready</span>
          </div>

          <!-- QUICK PRESETS -->
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[10px] font-bold uppercase text-slate-500">Quick Target Presets:</span>
            <button type="button" onclick="window.siBdApplyPreset('us_split')" class="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0F2156] font-semibold text-[11px]">US Prime Vendor (Split-Desk)</button>
            <button type="button" onclick="window.siBdApplyPreset('us_direct')" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 font-semibold text-[11px]">US Direct Client (30+ Day Stuck Job)</button>
            <button type="button" onclick="window.siBdApplyPreset('dubai_bim')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-semibold text-[11px]">Dubai BIM / EPC Firm</button>
            <button type="button" onclick="window.siBdApplyPreset('india_gcc')" class="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-semibold text-[11px]">India Tech / GCC Client</button>
            ${inqs.length ? `
              <select onchange="window.siBdLoadInquiry(this.value)" class="ml-auto px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-[11px] font-medium">
                <option value="">Load from Website Inquiry...</option>
                ${inqs.map(i => `<option value="${esc(i.id)}">${esc(i.company_name)} (${esc(i.market)})</option>`).join('')}
              </select>
            ` : ''}
          </div>

          <div class="grid sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Prospect Company / Prime Vendor *</label>
              <input id="siBdCompany" type="text" placeholder="e.g., Apex Systems / Emaar / FinTech Corp" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Decision-Maker Name (Optional)</label>
              <input id="siBdDmName" type="text" placeholder="e.g., Sarah Jenkins / Tariq Al-Mansoor" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Decision-Maker Title</label>
              <input id="siBdDmTitle" type="text" placeholder="e.g., VP Engineering / Account Manager / TA Head" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div class="grid sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Target Market</label>
              <select id="siBdMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                <option value="USA">USA (W2 / C2C / 1099 / C2H)</option>
                <option value="Dubai / UAE">Dubai / UAE (BIM / EPC / IT)</option>
                <option value="India">India (IT / GCC / Engineering)</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">BD Pitch Angle</label>
              <select id="siBdMode" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                <option value="30+ Day Stuck Job (Free Day-1 JD Audit Wedge)">30+ Day Stuck Job (Free Day-1 Audit Hook)</option>
                <option value="US Split-Desk / Prime Vendor Partnership">US Split-Desk / Prime Vendor Partnership</option>
                <option value="Direct Client Acquisition (Anti-Proxy Hiring Room)">Direct Client Acquisition (Client Room Hook)</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Open / Stuck Role Title *</label>
              <input id="siBdRole" type="text" placeholder="e.g., Senior AWS DevOps Engineer / BIM Manager" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div>
            <label class="block font-semibold text-slate-700 mb-1">Paste Job Description Snippet or Prospect Context (Optional)</label>
            <textarea id="siBdContext" rows="3" placeholder="Paste LinkedIn job summary, skills, location, how long it's been open, or why you are targeting this company..." class="w-full px-3 py-2 border border-slate-300 rounded-lg"></textarea>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="text-[11px] text-slate-500">Sign-off: <strong class="text-[#0F2156]">${esc(user?.full_name || 'Co-Founder')}</strong> (${esc(user?.title || 'Co-Founder, SI IT Consulting & Staffing')})</div>
            <div class="flex flex-wrap gap-2">
              <button type="button" onclick="window.siBdLaunchAuditFromInput()" class="px-4 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 font-semibold transition">Run Matching Day-1 JD Audit</button>
              <button type="button" id="siBdGenBtn" onclick="window.siGenerateBdKit()" class="px-5 py-2 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold shadow-sm transition">Generate Full Cold BD Kit</button>
            </div>
          </div>
        </div>

        <div id="siBdResults">
          ${lastBdKit ? renderBdKitCards(lastBdKit) : '<div class="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">Fill in a target prospect above and click <strong>Generate Full Cold BD Kit</strong> to get Cold Email, LinkedIn Connect/DM, Split-Desk Pitch, Follow-Ups &amp; your 90-Second Loom Video Script.</div>'}
        </div>
      </div>
    `;
  }

  function renderBdKitCards(kit) {
    const connLen = (kit.linkedinConnect || '').length;
    return `
      <div class="space-y-4">
        <div class="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Recommended BD Wedge Strategy</div>
          <p class="text-[#0F2156] font-medium leading-relaxed">${esc(kit.wedgeSummary)}</p>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0F2156] uppercase text-[10px]">1. Decision-Maker Cold Email</span>
              <button type="button" onclick="window.siBdCopy('coldEmail', this)" class="px-2.5 py-1 rounded bg-[#0F2156] hover:bg-[#0E7490] text-white text-[10px] font-semibold">Copy Email</button>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div class="font-bold text-[#0F2156]">Subject: ${esc(kit.coldEmail?.subject)}</div>
              <div class="text-slate-700 whitespace-pre-line leading-relaxed pt-1 border-t border-slate-200">${esc(kit.coldEmail?.body)}</div>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-emerald-800 uppercase text-[10px]">2. 90-Second Loom Demo Talk-Track</span>
              <button type="button" onclick="window.siBdCopy('loomScript90Sec', this)" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Copy Script</button>
            </div>
            <p class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.loomScript90Sec)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div>
                <span class="font-bold text-[#0E7490] uppercase text-[10px]">3. LinkedIn Connection Note</span>
                <span class="ml-1.5 px-1.5 py-0.5 rounded ${connLen <= 300 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'} text-[10px] font-bold">${connLen}/300 chars</span>
              </div>
              <button type="button" onclick="window.siBdCopy('linkedinConnect', this)" class="px-2.5 py-1 rounded bg-[#0E7490] hover:bg-[#0F2156] text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.linkedinConnect)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0E7490] uppercase text-[10px]">4. LinkedIn Post-Connect DM / InMail</span>
              <button type="button" onclick="window.siBdCopy('linkedinDm', this)" class="px-2.5 py-1 rounded bg-[#0E7490] hover:bg-[#0F2156] text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.linkedinDm)}</p>
          </div>

          <div class="md:col-span-2 bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-indigo-800 uppercase text-[10px]">5. US Prime Vendor / Boutique Agency Split-Desk Pitch</span>
              <button type="button" onclick="window.siBdCopy('splitDeskPitch', this)" class="px-2.5 py-1 rounded bg-indigo-700 hover:bg-[#0F2156] text-white text-[10px] font-semibold">Copy Split-Desk Pitch</button>
            </div>
            <p class="p-3 rounded-lg bg-indigo-50/40 border border-indigo-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.splitDeskPitch)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-700 uppercase text-[10px]">6. Day-3 Value Follow-Up</span>
              <button type="button" onclick="window.siBdCopy('followUpDay3', this)" class="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2156] text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.followUpDay3)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-700 uppercase text-[10px]">7. Day-7 Polite Breakup Bump</span>
              <button type="button" onclick="window.siBdCopy('followUpDay7', this)" class="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2156] text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(kit.followUpDay7)}</p>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // INTERACTIVE HANDLERS
  // =========================================================================
  window.siBdSwitchTab = function (tab) {
    activeSubTab = tab;
    renderShell();
  };

  window.siBdApplyPreset = function (key) {
    const presets = {
      us_split: {
        market: 'USA',
        mode: 'US Split-Desk / Prime Vendor Partnership',
        dmTitle: 'Account Manager / Delivery Director',
        role: 'Senior AWS Cloud / DevOps Engineer (W2 / C2C)',
        ctx: 'US prime vendor with high-volume MSP/VMS IT contract reqs needing 48h anti-proxy vetted C2C/W2/1099 shortlists.'
      },
      us_direct: {
        market: 'USA',
        mode: '30+ Day Stuck Job (Free Day-1 JD Audit Wedge)',
        dmTitle: 'VP of Engineering / Head of Talent',
        role: 'Staff Data Engineer (Snowflake, Python, AWS)',
        ctx: 'Role has been open on LinkedIn for 35+ days in Austin, TX (Hybrid). Leading with a free 1-page Day-1 Salary & Supply Audit.'
      },
      dubai_bim: {
        market: 'Dubai / UAE',
        mode: 'Direct Client Acquisition (Anti-Proxy Hiring Room)',
        dmTitle: 'Project Director / Head of Engineering',
        role: 'Lead BIM Coordinator (Revit, Navisworks, MEP)',
        ctx: 'Dubai EPC / Infrastructure consultancy hiring urgent UAE-ready BIM engineering talent.'
      },
      india_gcc: {
        market: 'India',
        mode: 'Direct Client Acquisition (Anti-Proxy Hiring Room)',
        dmTitle: 'Talent Acquisition Lead / Engineering Manager',
        role: 'Senior Full-Stack Engineer (React, Node.js, AWS)',
        ctx: 'Bengaluru/Hyderabad GCC struggling with 60-90 day notice period drop-offs and unvetted agency resumes.'
      }
    };
    const p = presets[key];
    if (!p) return;
    document.getElementById('siBdMarket').value = p.market;
    document.getElementById('siBdMode').value = p.mode;
    document.getElementById('siBdDmTitle').value = p.dmTitle;
    document.getElementById('siBdRole').value = p.role;
    document.getElementById('siBdContext').value = p.ctx;
  };

  window.siBdLoadInquiry = function (id) {
    if (!id) return;
    const inq = (getDb().inquiries || []).find(x => x.id === id);
    if (!inq) return;
    document.getElementById('siBdCompany').value = inq.company_name || '';
    document.getElementById('siBdDmName').value = inq.contact_name || '';
    document.getElementById('siBdRole').value = String(inq.role_details || '').split('\n')[0].trim().slice(0, 75);
    document.getElementById('siBdContext').value = inq.role_details || '';
    if (/india/i.test(inq.market || '')) document.getElementById('siBdMarket').value = 'India';
    else if (/dubai|uae/i.test(inq.market || '')) document.getElementById('siBdMarket').value = 'Dubai / UAE';
    else document.getElementById('siBdMarket').value = 'USA';
  };

  window.siBdLaunchAuditFromInput = function () {
    if (!window.openJdAuditor) return alert('JD Auditor module not loaded.');
    const role = (document.getElementById('siBdRole')?.value || '').trim();
    const mkt = document.getElementById('siBdMarket')?.value || 'USA';
    const ctx = (document.getElementById('siBdContext')?.value || '').trim();
    const comp = (document.getElementById('siBdCompany')?.value || '').trim();
    window.openJdAuditor('');
    const rEl = document.getElementById('jdInRole');
    const mEl = document.getElementById('jdInMarket');
    const tEl = document.getElementById('jdInText');
    if (rEl && role) rEl.value = role;
    if (mEl) mEl.value = mkt;
    if (tEl && (ctx || comp)) tEl.value = `${comp ? 'Target Client: ' + comp + '\n' : ''}${ctx}`;
  };

  window.siGenerateBdKit = async function () {
    const companyName = (document.getElementById('siBdCompany')?.value || '').trim();
    const roleTitle = (document.getElementById('siBdRole')?.value || '').trim();
    if (!companyName && !roleTitle) return alert('Prospect Company Name ya Open Role Title daalo pehle.');

    const btn = document.getElementById('siBdGenBtn');
    const out = document.getElementById('siBdResults');
    const badge = document.getElementById('siBdModelBadge');
    const user = getUser();

    btn.disabled = true; btn.textContent = 'Generating Pitch Kit...';
    if (badge) badge.textContent = 'Drafting...';
    out.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3"><div class="w-8 h-8 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Building tailored BD emails, split-desk pitch &amp; 90-sec Loom script...</div></div>`;

    try {
      const resp = await fetch('/api/founder-bd-engine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName,
          decisionMaker: (document.getElementById('siBdDmName')?.value || '').trim(),
          dmTitle: (document.getElementById('siBdDmTitle')?.value || '').trim(),
          market: document.getElementById('siBdMarket')?.value || 'USA',
          pitchMode: document.getElementById('siBdMode')?.value || 'Direct Client Acquisition',
          roleTitle,
          jobContext: (document.getElementById('siBdContext')?.value || '').trim(),
          senderName: user?.full_name || 'Imran Ansari',
          senderTitle: user?.title || 'Co-Founder, SI IT Consulting & Staffing'
        })
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.kit) throw new Error(data?.message || 'BD generation failed.');

      lastBdKit = data.kit;
      if (badge) badge.textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Playbook Kit';
      out.innerHTML = renderBdKitCards(lastBdKit);
    } catch (err) {
      out.innerHTML = `<div class="p-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">${esc(err.message || 'BD Pitch generation failed.')}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Generate Full Cold BD Kit';
    }
  };

  window.siBdCopy = function (key, btn) {
    if (!lastBdKit) return;
    let txt = '';
    if (key === 'coldEmail') {
      txt = `Subject: ${lastBdKit.coldEmail?.subject || ''}\n\n${lastBdKit.coldEmail?.body || ''}`;
    } else {
      txt = lastBdKit[key] || '';
    }
    navigator.clipboard.writeText(txt).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = old; }, 1500);
    });
  };

  window.refreshFounderBdRadar = function () {
    renderShell();
  };

  window.initFounderBdRadar = function (config) {
    cfg = config || {};
    renderShell();
  };
})();
