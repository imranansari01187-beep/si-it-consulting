// SI IT Consulting — Unified Employee Self-Service (ESS) & Founder Ops Hub
// 4 Modules: 1) Monthly Target vs Achievement & Commission Slabs
//            2) Holiday Calendar (USA/UAE/India) & Offer Letter / Policy Vault
//            3) Expense & Reimbursement Claims (with Receipt Upload)
//            4) Assigned Assets & IT Helpdesk Tickets
(function () {
  let cfg = null;
  let activeTab = 'targets';
  let selectedMonth = new Date().toISOString().slice(0, 7);
  let holidayFilter = 'ALL';
  let expenseFilter = 'ALL';
  let essData = { targets: [], holidays: [], docs: [], expenses: [], assets: [], tickets: [] };
  let isLoading = false;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  const currSym = c => c === 'USD' ? '$' : (c === 'AED' ? 'AED ' : '&#8377;');

  function fmtMoney(amount, currency) {
    const n = Math.round(Number(amount || 0));
    const locale = currency === 'INR' ? 'en-IN' : 'en-US';
    return `${currSym(currency)}${n.toLocaleString(locale)}`;
  }

  function isFounder() {
    return cfg && cfg.mode === 'founder';
  }

  function getUser() {
    return cfg && typeof cfg.getUser === 'function' ? cfg.getUser() : null;
  }

  function getStaff() {
    const list = cfg && typeof cfg.getProfiles === 'function' ? (cfg.getProfiles() || []) : [];
    return list.filter(p => p.role !== 'candidate');
  }

  function getPipeline() {
    return cfg && typeof cfg.getPipeline === 'function' ? (cfg.getPipeline() || []) : [];
  }

  function getLogs() {
    return cfg && typeof cfg.getLogs === 'function' ? (cfg.getLogs() || []) : [];
  }

  async function loadEssData() {
    if (!cfg || !cfg.sb || !getUser()) return;
    isLoading = true;
    try {
      const [tRes, hRes, dRes, eRes, aRes, tkRes] = await Promise.all([
        cfg.sb.from('recruiter_targets').select('*').order('target_month', { ascending: false }),
        cfg.sb.from('company_holidays').select('*').order('holiday_date', { ascending: true }),
        cfg.sb.from('employee_documents').select('*').order('created_at', { ascending: false }),
        cfg.sb.from('expense_claims').select('*').order('created_at', { ascending: false }),
        cfg.sb.from('company_assets').select('*').order('created_at', { ascending: false }),
        cfg.sb.from('it_tickets').select('*').order('created_at', { ascending: false })
      ]);
      essData = {
        targets: tRes.data || [],
        holidays: hRes.data || [],
        docs: dRes.data || [],
        expenses: eRes.data || [],
        assets: aRes.data || [],
        tickets: tkRes.data || []
      };
    } catch (err) {
      console.error('ESS load error:', err);
    } finally {
      isLoading = false;
      renderShell();
    }
  }

  function computeMonthlyActuals(email, monthStr) {
    const em = String(email || '').toLowerCase();
    const pipe = getPipeline().filter(c => {
      if (String(c.recruiter_email || '').toLowerCase() !== em) return false;
      const dt = String(c.updated_at || c.created_at || '').slice(0, 7);
      return dt === monthStr;
    });
    const logs = getLogs().filter(l => {
      if (String(l.recruiter_email || '').toLowerCase() !== em) return false;
      return String(l.log_date || '').slice(0, 7) === monthStr;
    });

    const calls = logs.reduce((acc, l) => acc + Number(l.calls || 0), 0);
    const submittals = Math.max(
      pipe.filter(c => ['Submitted', 'Interview', 'Placed'].includes(c.stage)).length,
      logs.reduce((acc, l) => acc + Number(l.submittals || 0), 0)
    );
    const interviews = Math.max(
      pipe.filter(c => ['Interview', 'Placed'].includes(c.stage)).length,
      logs.reduce((acc, l) => acc + Number(l.interviews || 0), 0)
    );
    const placements = pipe.filter(c => c.stage === 'Placed').length;
    return { calls, submittals, interviews, placements };
  }

  function renderShell() {
    if (!cfg || !cfg.containerId) return;
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;
    const user = getUser();
    if (!user) return;

    const pendingExp = essData.expenses.filter(x => x.status === 'Pending').length;
    const openTix = essData.tickets.filter(x => x.status !== 'Resolved').length;

    const tabBtn = (id, label, badge = '') => `
      <button type="button" onclick="window.siEssSwitchTab('${id}')" class="px-3.5 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-2 ${activeTab === id ? 'bg-[#0F2156] text-white shadow-sm' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'}">
        <span>${label}</span>
        ${badge ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'}">${badge}</span>` : ''}
      </button>
    `;

    mount.innerHTML = `
      <div class="space-y-6 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            ${tabBtn('targets', '1. Monthly Targets & Slabs')}
            ${tabBtn('docs', '2. Holidays & Docs Vault')}
            ${tabBtn('expenses', '3. Expense Claims', pendingExp ? String(pendingExp) : '')}
            ${tabBtn('it', '4. Assets & IT Helpdesk', openTix ? String(openTix) : '')}
          </div>
          <button type="button" onclick="window.refreshEmployeeEss()" class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition">
            ${isLoading ? 'Syncing...' : 'Refresh Data'}
          </button>
        </div>

        <div id="siEssPanelBody"></div>
      </div>
    `;

    const panel = document.getElementById('siEssPanelBody');
    if (activeTab === 'targets') renderTargetsTab(panel, user);
    else if (activeTab === 'docs') renderDocsTab(panel, user);
    else if (activeTab === 'expenses') renderExpensesTab(panel, user);
    else renderItTab(panel, user);
  }

  function progressBar(actual, target, colorCls) {
    const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 0;
    return `
      <div class="space-y-1">
        <div class="flex justify-between text-[11px] font-semibold">
          <span class="text-[#0F2156]">${actual} / ${target}</span>
          <span class="${pct >= 100 ? 'text-emerald-700' : 'text-slate-500'}">${pct}%</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
          <div class="h-full rounded-full ${pct >= 100 ? 'bg-emerald-500' : colorCls}" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // TAB 1: MONTHLY TARGET VS ACHIEVEMENT & COMMISSION SLABS
  // =========================================================================
  function renderTargetsTab(panel, user) {
    const founderMode = isFounder();
    const staff = getStaff();

    if (!founderMode) {
      const myTarget = essData.targets.find(
        t => String(t.employee_email || '').toLowerCase() === String(user.email || '').toLowerCase() && t.target_month === selectedMonth
      ) || {
        calls_target: 300,
        submittals_target: 25,
        interviews_target: 8,
        placements_target: 2,
        commission_slab: '1-2 Placements: INR 15,000/each | 3+ Placements: INR 22,000/each',
        per_placement_bonus: 15000,
        currency: 'INR',
        notes: 'Default desk quota. Your lead can customize targets anytime.'
      };
      const act = computeMonthlyActuals(user.email, selectedMonth);
      const estCommission = act.placements * Number(myTarget.per_placement_bonus || 0);

      panel.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Live Performance Tracker</div>
              <h2 class="font-display text-lg font-bold text-[#0F2156]">My Monthly Quota vs. Achievement</h2>
              <p class="text-slate-500 mt-0.5">Auto-synced from your Pipeline stages and Daily EOD logs.</p>
            </div>
            <div class="flex items-center gap-2">
              <label class="font-semibold text-slate-600">Month:</label>
              <input type="month" value="${esc(selectedMonth)}" onchange="window.siEssChangeMonth(this.value)" class="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0F2156]" />
            </div>
          </div>

          <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-2.5">
              <div class="text-[10px] font-bold uppercase text-slate-500">Outreach Calls</div>
              ${progressBar(act.calls, myTarget.calls_target, 'bg-sky-500')}
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-2.5">
              <div class="text-[10px] font-bold uppercase text-slate-500">Client Submittals</div>
              ${progressBar(act.submittals, myTarget.submittals_target, 'bg-indigo-600')}
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-2.5">
              <div class="text-[10px] font-bold uppercase text-slate-500">Interviews Booked</div>
              ${progressBar(act.interviews, myTarget.interviews_target, 'bg-amber-500')}
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-2.5">
              <div class="text-[10px] font-bold uppercase text-slate-500">Confirmed Placements</div>
              ${progressBar(act.placements, myTarget.placements_target, 'bg-emerald-600')}
            </div>
          </div>

          <div class="bg-[#0B1638] text-white rounded-xl p-6 border border-slate-800 grid md:grid-cols-12 gap-5 items-center">
            <div class="md:col-span-8 space-y-1.5">
              <div class="text-[10px] font-bold uppercase tracking-wider text-sky-400">Active Commission &amp; Incentive Slab (${esc(selectedMonth)})</div>
              <div class="text-sm sm:text-base font-bold text-white">${esc(myTarget.commission_slab)}</div>
              ${myTarget.notes ? `<p class="text-[11px] text-slate-300">${esc(myTarget.notes)}</p>` : ''}
            </div>
            <div class="md:col-span-4 bg-white/10 rounded-xl p-4 text-right border border-white/10">
              <div class="text-[10px] uppercase font-bold text-sky-300">Estimated Placement Bonus</div>
              <div class="text-2xl font-extrabold text-emerald-300 mt-1">${fmtMoney(estCommission, myTarget.currency)}</div>
              <div class="text-[10px] text-slate-300 mt-0.5">${act.placements} placement(s) &times; ${fmtMoney(myTarget.per_placement_bonus, myTarget.currency)}</div>
            </div>
          </div>
        </div>
      `;
      return;
    }

    // FOUNDER MODE: Team Target Board + Assign Quota Form
    const rows = staff.map(p => {
      const t = essData.targets.find(
        x => String(x.employee_email || '').toLowerCase() === String(p.email || '').toLowerCase() && x.target_month === selectedMonth
      );
      const act = computeMonthlyActuals(p.email, selectedMonth);
      return { p, t, act };
    });

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">Team Target vs. Achievement</h3>
              <p class="text-[11px] text-slate-500">Live scorecards auto-calculated from Pipeline &amp; EOD logs.</p>
            </div>
            <input type="month" value="${esc(selectedMonth)}" onchange="window.siEssChangeMonth(this.value)" class="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-[#0F2156]" />
          </div>
          <div class="divide-y divide-slate-100">
            ${rows.map(r => {
              const ct = r.t?.calls_target || 300;
              const st = r.t?.submittals_target || 25;
              const it = r.t?.interviews_target || 8;
              const pt = r.t?.placements_target || 2;
              const bonus = r.act.placements * Number(r.t?.per_placement_bonus || 0);
              return `
                <div class="p-5 space-y-3 hover:bg-slate-50/60">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong class="text-[#0F2156] text-sm">${esc(r.p.full_name)}</strong>
                      <span class="text-[11px] text-slate-500 ml-1.5">${esc(r.p.desk || r.p.email)}</span>
                    </div>
                    <div class="text-right">
                      <span class="px-2.5 py-0.5 rounded ${r.t ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-500'} text-[10px] font-bold">
                        ${r.t ? 'Quota Active • Est. Bonus: ' + fmtMoney(bonus, r.t.currency) : 'Default Quota'}
                      </span>
                    </div>
                  </div>
                  <div class="grid sm:grid-cols-4 gap-3">
                    <div><div class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Calls</div>${progressBar(r.act.calls, ct, 'bg-sky-500')}</div>
                    <div><div class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Submittals</div>${progressBar(r.act.submittals, st, 'bg-indigo-600')}</div>
                    <div><div class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Interviews</div>${progressBar(r.act.interviews, it, 'bg-amber-500')}</div>
                    <div><div class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Placements</div>${progressBar(r.act.placements, pt, 'bg-emerald-600')}</div>
                  </div>
                  ${r.t?.commission_slab ? `<div class="text-[11px] text-[#0E7490] font-medium">Slab: ${esc(r.t.commission_slab)}</div>` : ''}
                </div>
              `;
            }).join('') || '<div class="p-8 text-center text-slate-400">No staff accounts found.</div>'}
          </div>
        </div>

        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h3 class="font-display font-bold text-[#0F2156] text-base mb-1">Set Monthly Quota &amp; Commission Slab</h3>
          <p class="text-[11px] text-slate-500 mb-4">Visible live on the recruiter's workspace for ${esc(selectedMonth)}.</p>
          <form onsubmit="window.siEssSaveTarget(event)" class="space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Select Recruiter *</label>
              <select name="employee_email" required class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                ${staff.map(p => `<option value="${esc(p.email)}">${esc(p.full_name)} (${esc(p.role)})</option>`).join('')}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-semibold text-slate-700 mb-1">Calls Target</label><input type="number" name="calls_target" value="300" min="0" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">Submittals Target</label><input type="number" name="submittals_target" value="25" min="0" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">Interviews Target</label><input type="number" name="interviews_target" value="8" min="0" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">Placements Target</label><input type="number" name="placements_target" value="2" min="0" required class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Currency</label>
                <select name="currency" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="INR">INR (&#8377;)</option>
                  <option value="USD">USD ($)</option>
                  <option value="AED">AED</option>
                </select>
              </div>
              <div><label class="block font-semibold text-slate-700 mb-1">Bonus / Placement</label><input type="number" name="per_placement_bonus" value="15000" min="0" step="500" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            </div>
            <div><label class="block font-semibold text-slate-700 mb-1">Commission Slab Rule</label><input type="text" name="commission_slab" value="1-2 Placements: ₹15,000/each | 3+ Placements: ₹22,000/each" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            <div><label class="block font-semibold text-slate-700 mb-1">Manager Note (Optional)</label><input type="text" name="notes" placeholder="e.g., Focus on US AWS & Dubai BIM reqs" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            <button type="submit" class="w-full py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Save Monthly Target</button>
          </form>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // TAB 2: HOLIDAY CALENDAR & COMPANY DOCS / OFFER LETTER VAULT
  // =========================================================================
  function renderDocsTab(panel, user) {
    const founderMode = isFounder();
    const staff = getStaff();

    const holidays = essData.holidays.filter(h => holidayFilter === 'ALL' || h.market === holidayFilter || h.market === 'All');
    const docs = essData.docs;

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        <!-- LEFT: HOLIDAY CALENDAR -->
        <div class="lg:col-span-5 space-y-4">
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-[#0F2156] text-base">Holiday Calendar</h3>
                <p class="text-[11px] text-slate-500">USA, Dubai &amp; India office holidays.</p>
              </div>
              <select onchange="window.siEssFilterHolidays(this.value)" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px] font-semibold">
                <option value="ALL" ${holidayFilter === 'ALL' ? 'selected' : ''}>All Markets</option>
                <option value="India" ${holidayFilter === 'India' ? 'selected' : ''}>India</option>
                <option value="USA" ${holidayFilter === 'USA' ? 'selected' : ''}>USA</option>
                <option value="Dubai / UAE" ${holidayFilter === 'Dubai / UAE' ? 'selected' : ''}>Dubai / UAE</option>
              </select>
            </div>

            ${founderMode ? `
              <form onsubmit="window.siEssAddHoliday(event)" class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-bold uppercase text-[#0E7490]">Add Holiday</span>
                  <button type="button" onclick="window.siEssSeedHolidays()" class="text-[10px] font-bold text-[#0F2156] hover:underline">+ Auto-Load 2027 Key Holidays</button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input type="date" name="holiday_date" required class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" />
                  <select name="market" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                    <option value="India">India</option>
                    <option value="USA">USA</option>
                    <option value="Dubai / UAE">Dubai / UAE</option>
                    <option value="All">All Offices</option>
                  </select>
                </div>
                <div class="flex gap-2">
                  <input type="text" name="title" required placeholder="e.g., Republic Day / Independence Day (US)" class="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" />
                  <button type="submit" class="px-3.5 py-1.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold">Add</button>
                </div>
              </form>
            ` : ''}

            <div class="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              ${holidays.map(h => `
                <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold text-[#0F2156]">${esc(h.title)}</div>
                    <div class="text-[11px] text-slate-500">${esc(h.holiday_date)} &bull; <span class="font-semibold text-[#0E7490]">${esc(h.market)}</span></div>
                  </div>
                  ${founderMode ? `<button type="button" onclick="window.siEssDeleteRow('company_holidays','${esc(h.id)}')" class="px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">Del</button>` : `<span class="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">${esc(h.holiday_type || 'Holiday')}</span>`}
                </div>
              `).join('') || '<div class="py-8 text-center text-slate-400">No holidays added yet.</div>'}
            </div>
          </div>
        </div>

        <!-- RIGHT: COMPANY POLICIES & PERSONAL DOCS VAULT -->
        <div class="lg:col-span-7 space-y-4">
          ${founderMode ? `
            <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div>
                <h3 class="font-display font-bold text-[#0F2156] text-base">Upload Policy or Employee Document</h3>
                <p class="text-[11px] text-slate-500">Issue Offer Letters, NDAs, or company-wide WFH/Leave policies (upload PDF/DOCX or paste Drive link).</p>
              </div>
              <form onsubmit="window.siEssAddDoc(event)" class="space-y-3">
                <div class="grid sm:grid-cols-3 gap-2.5">
                  <div>
                    <label class="block font-semibold text-slate-700 mb-1">Visibility / Recipient</label>
                    <select name="employee_email" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                      <option value="ALL">All Staff (Company Policy)</option>
                      ${staff.map(p => `<option value="${esc(p.email)}">Private: ${esc(p.full_name)}</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-700 mb-1">Document Category</label>
                    <select name="category" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="Offer Letter">Offer Letter</option>
                      <option value="NDA / Agreement">NDA / Agreement</option>
                      <option value="Company Policy">Company Policy (WFH / Leave)</option>
                      <option value="SOP / Playbook">Recruiting SOP / Playbook</option>
                      <option value="Appraisal / Bonus">Appraisal / Increment Letter</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-700 mb-1">Document Title *</label>
                    <input type="text" name="title" required placeholder="e.g., WFH & Shift Policy 2027" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div class="grid sm:grid-cols-2 gap-2.5">
                  <div>
                    <label class="block font-semibold text-slate-700 mb-1">Upload PDF / DOCX (Optional)</label>
                    <input id="siEssDocFile" type="file" accept=".pdf,.doc,.docx,.png,.jpg" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 text-[11px]" />
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-700 mb-1">Or Paste Document Link (Drive / PDF URL)</label>
                    <input type="url" name="file_url" placeholder="https://drive.google.com/..." class="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div class="flex gap-2">
                  <input type="text" name="notes" placeholder="Short note (optional)..." class="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg" />
                  <button type="submit" id="siEssDocBtn" class="px-5 py-2 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Publish Document</button>
                </div>
              </form>
            </div>
          ` : ''}

          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">${founderMode ? 'Published Policies & Employee Vault' : 'My Offer Letter, NDA & Company Policies'}</h3>
              <p class="text-[11px] text-slate-500">All official HR documents and recruiting policies in one place.</p>
            </div>
            <div class="space-y-2.5">
              ${docs.map(d => {
                const isCompany = String(d.employee_email || '').toUpperCase() === 'ALL';
                return `
                  <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${isCompany ? 'bg-sky-100 text-[#0F2156]' : 'bg-emerald-100 text-emerald-800'}">${esc(d.category)}</span>
                        <strong class="text-[#0F2156]">${esc(d.title)}</strong>
                      </div>
                      <div class="text-[11px] text-slate-500 mt-1">
                        ${isCompany ? 'Company-Wide Policy' : 'Private Vault: ' + esc(d.employee_name || d.employee_email)}
                        ${d.notes ? ' &bull; ' + esc(d.notes) : ''}
                      </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <a href="${esc(d.file_url)}" target="_blank" class="px-3 py-1.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white text-[11px] font-semibold">Open / Download</a>
                      ${founderMode ? `<button type="button" onclick="window.siEssDeleteRow('employee_documents','${esc(d.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">Delete</button>` : ''}
                    </div>
                  </div>
                `;
              }).join('') || '<div class="py-10 text-center text-slate-400">No documents uploaded yet.</div>'}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // TAB 3: EXPENSE & REIMBURSEMENT CLAIMS
  // =========================================================================
  function renderExpensesTab(panel, user) {
    const founderMode = isFounder();
    const list = essData.expenses.filter(x => expenseFilter === 'ALL' || x.status === expenseFilter);

    const statusBadge = st => {
      if (st === 'Paid') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      if (st === 'Approved') return 'bg-sky-100 text-sky-900 border-sky-200';
      if (st === 'Rejected') return 'bg-rose-100 text-rose-800 border-rose-200';
      return 'bg-amber-100 text-amber-900 border-amber-200';
    };

    const formHtml = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div>
          <h3 class="font-display font-bold text-[#0F2156] text-base">Submit Expense / Reimbursement Claim</h3>
          <p class="text-[11px] text-slate-500">Claim broadband, phone recharge, software tools, or approved travel with receipt proof.</p>
        </div>
        <form onsubmit="window.siEssSubmitExpense(event)" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Category *</label>
              <select name="category" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="Broadband / Wi-Fi">Broadband / Wi-Fi</option>
                <option value="Phone / Calling Credits">Phone / Calling Credits</option>
                <option value="Software / Portal Tool">Software / Portal Tool</option>
                <option value="Travel / Conveyance">Travel / Conveyance</option>
                <option value="Desk / Ergonomics">Desk / Ergonomics</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Expense Date *</label>
              <input type="date" name="expense_date" value="${new Date().toISOString().slice(0, 10)}" required class="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Currency</label>
              <select name="currency" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="INR">INR (&#8377;)</option>
                <option value="USD">USD ($)</option>
                <option value="AED">AED</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Amount *</label>
              <input type="number" name="amount" min="1" step="0.01" required placeholder="e.g., 1200" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-semibold" />
            </div>
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Details / Purpose *</label>
            <input type="text" name="description" required placeholder="e.g., Dec 2026 Airtel Fiber monthly broadband bill" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Attach Bill / Receipt (PDF / Image)</label>
            <input id="siEssReceiptFile" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-slate-50 text-[11px]" />
          </div>
          <button type="submit" id="siEssExpBtn" class="w-full py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Submit Claim for Approval</button>
        </form>
      </div>
    `;

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        ${!founderMode ? `<div class="lg:col-span-5">${formHtml}</div>` : ''}
        <div class="${founderMode ? 'lg:col-span-12' : 'lg:col-span-7'} bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">${founderMode ? 'Team Expense & Reimbursement Approvals' : 'My Submitted Claims'}</h3>
              <p class="text-[11px] text-slate-500">${founderMode ? 'Review bills, approve claims, or mark reimbursed.' : 'Track live approval and payout status of your bills.'}</p>
            </div>
            <select onchange="window.siEssFilterExpenses(this.value)" class="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px] font-semibold">
              <option value="ALL" ${expenseFilter === 'ALL' ? 'selected' : ''}>All Statuses</option>
              <option value="Pending" ${expenseFilter === 'Pending' ? 'selected' : ''}>Pending</option>
              <option value="Approved" ${expenseFilter === 'Approved' ? 'selected' : ''}>Approved</option>
              <option value="Paid" ${expenseFilter === 'Paid' ? 'selected' : ''}>Paid</option>
              <option value="Rejected" ${expenseFilter === 'Rejected' ? 'selected' : ''}>Rejected</option>
            </select>
          </div>

          <div class="space-y-3">
            ${list.map(x => `
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-3">
                <div class="space-y-1 max-w-xl">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="px-2 py-0.5 rounded border text-[10px] font-bold ${statusBadge(x.status)}">${esc(x.status)}</span>
                    <strong class="text-[#0F2156] text-sm">${fmtMoney(x.amount, x.currency)}</strong>
                    <span class="text-slate-500">&bull; ${esc(x.category)} &bull; ${esc(x.expense_date)}</span>
                  </div>
                  ${founderMode ? `<div class="text-[11px] font-semibold text-[#0E7490]">Submitted by: ${esc(x.employee_name)} (${esc(x.employee_email)})</div>` : ''}
                  <div class="text-slate-700">${esc(x.description)}</div>
                  ${x.admin_note ? `<div class="text-[11px] text-slate-500 italic">Note: ${esc(x.admin_note)}</div>` : ''}
                  ${x.receipt_url ? `<a href="${esc(x.receipt_url)}" target="_blank" class="inline-block text-[11px] font-bold text-[#0E7490] hover:underline mt-1">View Attached Receipt &rarr;</a>` : ''}
                </div>
                ${founderMode ? `
                  <div class="flex flex-wrap gap-1.5 shrink-0">
                    ${x.status === 'Pending' ? `<button type="button" onclick="window.siEssUpdateExpense('${esc(x.id)}','Approved')" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold">Approve</button>` : ''}
                    ${x.status !== 'Paid' && x.status !== 'Rejected' ? `<button type="button" onclick="window.siEssUpdateExpense('${esc(x.id)}','Paid')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold">Mark Paid</button>` : ''}
                    ${x.status === 'Pending' ? `<button type="button" onclick="window.siEssUpdateExpense('${esc(x.id)}','Rejected')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-semibold">Reject</button>` : ''}
                    <button type="button" onclick="window.siEssDeleteRow('expense_claims','${esc(x.id)}')" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold">Del</button>
                  </div>
                ` : ''}
              </div>
            `).join('') || '<div class="py-10 text-center text-slate-400">No expense claims found.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // TAB 4: ASSETS & IT HELPDESK TICKETS
  // =========================================================================
  function renderItTab(panel, user) {
    const founderMode = isFounder();
    const staff = getStaff();

    const prioBadge = pr => {
      if (pr === 'Urgent') return 'bg-rose-100 text-rose-800';
      if (pr === 'High') return 'bg-amber-100 text-amber-900';
      return 'bg-slate-200 text-slate-700';
    };

    const tixBadge = st => {
      if (st === 'Resolved') return 'bg-emerald-100 text-emerald-800';
      if (st === 'In Progress') return 'bg-sky-100 text-sky-800';
      return 'bg-amber-100 text-amber-900';
    };

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        <!-- LEFT: ASSIGNED ASSETS (HARDWARE & PORTAL SEATS) -->
        <div class="lg:col-span-5 space-y-4">
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">${founderMode ? 'Company Assets & Paid Seats Register' : 'My Assigned Hardware & Portal Seats'}</h3>
              <p class="text-[11px] text-slate-500">Tracks laptops, headsets, dialer seats, and job-portal logins.</p>
            </div>

            ${founderMode ? `
              <form onsubmit="window.siEssAddAsset(event)" class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="text-[10px] font-bold uppercase text-[#0E7490]">Assign New Asset / Seat</div>
                <div class="grid grid-cols-2 gap-2">
                  <select name="employee_email" required class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                    ${staff.map(p => `<option value="${esc(p.email)}">${esc(p.full_name)}</option>`).join('')}
                  </select>
                  <select name="asset_type" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                    <option value="Laptop">Laptop / PC</option>
                    <option value="Headset / Monitor">Headset / Monitor</option>
                    <option value="Job Portal Seat">Job Portal Seat (Dice/LI/Naukri)</option>
                    <option value="VoIP / Dialer">VoIP / US Dialer Seat</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input type="text" name="asset_name" required placeholder="e.g., Dell Latitude 5430 / OpenPhone Seat" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" />
                  <input type="text" name="serial_tag" placeholder="Serial # / Seat ID" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono" />
                </div>
                <button type="submit" class="w-full py-2 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold">Assign Asset</button>
              </form>
            ` : ''}

            <div class="space-y-2.5">
              ${essData.assets.map(a => `
                <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-bold">${esc(a.asset_type)}</span>
                      <strong class="text-[#0F2156]">${esc(a.asset_name)}</strong>
                    </div>
                    <span class="px-2 py-0.5 rounded text-[10px] font-bold ${a.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">${esc(a.status)}</span>
                  </div>
                  <div class="text-[11px] text-slate-500">
                    ${founderMode ? `Assigned to: <strong>${esc(a.employee_name)}</strong> &bull; ` : ''}
                    ${a.serial_tag ? `Tag: <code class="font-mono text-[#0F2156]">${esc(a.serial_tag)}</code> &bull; ` : ''}
                    Since ${esc(a.assigned_date || '')}
                  </div>
                  ${founderMode ? `
                    <div class="flex gap-1.5 pt-1">
                      <select onchange="window.siEssUpdateAssetStatus('${esc(a.id)}', this.value)" class="px-2 py-1 rounded border border-slate-300 bg-white text-[10px] font-semibold">
                        ${['Active', 'Maintenance', 'Returned'].map(st => `<option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                      </select>
                      <button type="button" onclick="window.siEssDeleteRow('company_assets','${esc(a.id)}')" class="px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">Remove</button>
                    </div>
                  ` : ''}
                </div>
              `).join('') || '<div class="py-8 text-center text-slate-400">No assets or portal seats logged yet.</div>'}
            </div>
          </div>
        </div>

        <!-- RIGHT: IT & OPS HELPDESK TICKETS -->
        <div class="lg:col-span-7 space-y-4">
          ${!founderMode ? `
            <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div>
                <h3 class="font-display font-bold text-[#0F2156] text-base">Raise IT / Ops Support Ticket</h3>
                <p class="text-[11px] text-slate-500">Report dialer issues, portal login lockouts, hardware glitches, or HR/payroll queries.</p>
              </div>
              <form onsubmit="window.siEssRaiseTicket(event)" class="space-y-3">
                <div class="grid sm:grid-cols-3 gap-2.5">
                  <select name="category" class="px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="Dialer / VoIP / Calling">Dialer / VoIP / Calling</option>
                    <option value="Portal / ATS / Email">Portal / ATS / Email</option>
                    <option value="Laptop / Hardware">Laptop / Hardware</option>
                    <option value="HR / Payroll Query">HR / Payroll Query</option>
                  </select>
                  <select name="priority" class="px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                    <option value="Medium">Priority: Medium</option>
                    <option value="High">Priority: High</option>
                    <option value="Urgent">Priority: Urgent (Desk Blocked)</option>
                    <option value="Low">Priority: Low</option>
                  </select>
                  <input type="text" name="subject" required placeholder="Short issue title *" class="px-2.5 py-2 border border-slate-300 rounded-lg" />
                </div>
                <textarea name="details" rows="2" required placeholder="Describe the issue clearly so leadership/IT can fix it fast..." class="w-full px-3 py-2 border border-slate-300 rounded-lg"></textarea>
                <button type="submit" class="px-5 py-2 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Submit Support Ticket</button>
              </form>
            </div>
          ` : ''}

          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-base">${founderMode ? 'Team IT & Ops Helpdesk Queue' : 'My Support Tickets'}</h3>
              <p class="text-[11px] text-slate-500">Live issue tracking with resolution updates.</p>
            </div>
            <div class="space-y-2.5">
              ${essData.tickets.map(t => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold ${tixBadge(t.status)}">${esc(t.status)}</span>
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold ${prioBadge(t.priority)}">${esc(t.priority)}</span>
                      <strong class="text-[#0F2156]">${esc(t.subject)}</strong>
                    </div>
                    <span class="text-[10px] text-slate-400">${esc(String(t.created_at || '').slice(0, 10))}</span>
                  </div>
                  <div class="text-[11px] text-slate-500">${esc(t.category)}${founderMode ? ' &bull; Raised by: <strong>' + esc(t.employee_name) + '</strong>' : ''}</div>
                  <p class="text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200">${esc(t.details)}</p>
                  ${t.resolution_note ? `<div class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2"><strong>Resolution:</strong> ${esc(t.resolution_note)}</div>` : ''}
                  ${founderMode ? `
                    <div class="flex flex-wrap gap-1.5 pt-1">
                      ${t.status === 'Open' ? `<button type="button" onclick="window.siEssUpdateTicket('${esc(t.id)}','In Progress')" class="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-semibold">Mark In Progress</button>` : ''}
                      ${t.status !== 'Resolved' ? `<button type="button" onclick="window.siEssUpdateTicket('${esc(t.id)}','Resolved')" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Resolve Ticket</button>` : ''}
                      <button type="button" onclick="window.siEssDeleteRow('it_tickets','${esc(t.id)}')" class="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[10px] font-semibold">Delete</button>
                    </div>
                  ` : ''}
                </div>
              `).join('') || '<div class="py-10 text-center text-slate-400">No support tickets raised yet.</div>'}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MUTATION HANDLERS
  // =========================================================================
  window.siEssSwitchTab = function (tab) {
    activeTab = tab;
    renderShell();
  };

  window.siEssChangeMonth = function (val) {
    if (val) selectedMonth = val;
    renderShell();
  };

  window.siEssFilterHolidays = function (val) {
    holidayFilter = val;
    renderShell();
  };

  window.siEssFilterExpenses = function (val) {
    expenseFilter = val;
    renderShell();
  };

  window.siEssSaveTarget = async function (e) {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const emp = getStaff().find(p => p.email === fd.employee_email);
    const { error } = await cfg.sb.from('recruiter_targets').upsert({
      employee_email: fd.employee_email.toLowerCase(),
      employee_name: emp ? emp.full_name : fd.employee_email,
      target_month: selectedMonth,
      calls_target: Number(fd.calls_target || 0),
      submittals_target: Number(fd.submittals_target || 0),
      interviews_target: Number(fd.interviews_target || 0),
      placements_target: Number(fd.placements_target || 0),
      currency: fd.currency || 'INR',
      per_placement_bonus: Number(fd.per_placement_bonus || 0),
      commission_slab: (fd.commission_slab || '').trim(),
      notes: (fd.notes || '').trim(),
      updated_at: new Date().toISOString()
    }, { onConflict: 'employee_email,target_month' });
    if (error) return alert('Target save error: ' + error.message);
    await loadEssData();
  };

  window.siEssAddHoliday = async function (e) {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const { error } = await cfg.sb.from('company_holidays').insert({
      holiday_date: fd.holiday_date,
      title: fd.title.trim(),
      market: fd.market || 'India'
    });
    if (error) return alert('Holiday error: ' + error.message);
    e.target.reset();
    await loadEssData();
  };

  window.siEssSeedHolidays = async function () {
    if (!confirm('Add standard 2027 key holidays (India, USA, Dubai/UAE)?')) return;
    const rows = [
      { holiday_date: '2027-01-01', title: "New Year's Day", market: 'All' },
      { holiday_date: '2027-01-26', title: 'Republic Day', market: 'India' },
      { holiday_date: '2027-05-31', title: 'Memorial Day', market: 'USA' },
      { holiday_date: '2027-07-04', title: 'Independence Day (US)', market: 'USA' },
      { holiday_date: '2027-08-15', title: 'Independence Day (India)', market: 'India' },
      { holiday_date: '2027-10-02', title: 'Gandhi Jayanti', market: 'India' },
      { holiday_date: '2027-11-25', title: 'Thanksgiving Day', market: 'USA' },
      { holiday_date: '2027-12-02', title: 'UAE National Day', market: 'Dubai / UAE' },
      { holiday_date: '2027-12-25', title: 'Christmas Day', market: 'All' }
    ];
    const { error } = await cfg.sb.from('company_holidays').insert(rows);
    if (error) return alert('Seed error: ' + error.message);
    await loadEssData();
  };

  window.siEssAddDoc = async function (e) {
    e.preventDefault();
    const btn = document.getElementById('siEssDocBtn');
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const fi = document.getElementById('siEssDocFile');
    let fileUrl = (fd.file_url || '').trim();

    if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
    try {
      if (fi && fi.files && fi.files[0]) {
        const f = fi.files[0];
        const safe = `ess-docs/${Date.now()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error: upErr } = await cfg.sb.storage.from('resumes').upload(safe, f);
        if (upErr) throw new Error(upErr.message);
        fileUrl = cfg.sb.storage.from('resumes').getPublicUrl(safe).data.publicUrl;
      }
      if (!fileUrl) throw new Error('Upload a PDF/DOCX file or paste a Document Link.');

      const isAll = fd.employee_email === 'ALL';
      const emp = isAll ? null : getStaff().find(p => p.email === fd.employee_email);
      const { error } = await cfg.sb.from('employee_documents').insert({
        employee_email: isAll ? 'ALL' : fd.employee_email.toLowerCase(),
        employee_name: isAll ? 'All Staff' : (emp ? emp.full_name : fd.employee_email),
        category: fd.category,
        title: fd.title.trim(),
        file_url: fileUrl,
        notes: (fd.notes || '').trim(),
        uploaded_by: getUser()?.full_name || 'Founder'
      });
      if (error) throw new Error(error.message);
      e.target.reset();
      await loadEssData();
    } catch (err) {
      alert('Document upload error: ' + (err.message || err));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Publish Document'; }
    }
  };

  window.siEssSubmitExpense = async function (e) {
    e.preventDefault();
    const btn = document.getElementById('siEssExpBtn');
    const user = getUser();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const fi = document.getElementById('siEssReceiptFile');
    let receiptUrl = '';

    if (btn) { btn.disabled = true; btn.textContent = 'Submitting...'; }
    try {
      if (fi && fi.files && fi.files[0]) {
        const f = fi.files[0];
        const safe = `ess-receipts/${Date.now()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error: upErr } = await cfg.sb.storage.from('resumes').upload(safe, f);
        if (!upErr) receiptUrl = cfg.sb.storage.from('resumes').getPublicUrl(safe).data.publicUrl;
      }
      const { error } = await cfg.sb.from('expense_claims').insert({
        employee_email: user.email.toLowerCase(),
        employee_name: user.full_name,
        expense_date: fd.expense_date,
        category: fd.category,
        currency: fd.currency || 'INR',
        amount: Number(fd.amount || 0),
        description: fd.description.trim(),
        receipt_url: receiptUrl,
        status: 'Pending'
      });
      if (error) throw new Error(error.message);
      e.target.reset();
      await loadEssData();
    } catch (err) {
      alert('Claim error: ' + (err.message || err));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Submit Claim for Approval'; }
    }
  };

  window.siEssUpdateExpense = async function (id, status) {
    const note = prompt(`Optional remark for marking this claim as "${status}":`, '') ?? '';
    const { error } = await cfg.sb.from('expense_claims').update({ status, admin_note: note.trim() }).eq('id', id);
    if (error) return alert('Update error: ' + error.message);
    await loadEssData();
  };

  window.siEssAddAsset = async function (e) {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const emp = getStaff().find(p => p.email === fd.employee_email);
    const { error } = await cfg.sb.from('company_assets').insert({
      employee_email: fd.employee_email.toLowerCase(),
      employee_name: emp ? emp.full_name : fd.employee_email,
      asset_type: fd.asset_type,
      asset_name: fd.asset_name.trim(),
      serial_tag: (fd.serial_tag || '').trim(),
      status: 'Active'
    });
    if (error) return alert('Asset error: ' + error.message);
    e.target.reset();
    await loadEssData();
  };

  window.siEssUpdateAssetStatus = async function (id, status) {
    const { error } = await cfg.sb.from('company_assets').update({ status }).eq('id', id);
    if (error) return alert('Status error: ' + error.message);
    await loadEssData();
  };

  window.siEssRaiseTicket = async function (e) {
    e.preventDefault();
    const user = getUser();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const { error } = await cfg.sb.from('it_tickets').insert({
      employee_email: user.email.toLowerCase(),
      employee_name: user.full_name,
      category: fd.category,
      priority: fd.priority,
      subject: fd.subject.trim(),
      details: fd.details.trim(),
      status: 'Open'
    });
    if (error) return alert('Ticket error: ' + error.message);
    e.target.reset();
    await loadEssData();
  };

  window.siEssUpdateTicket = async function (id, status) {
    const note = status === 'Resolved'
      ? (prompt('Resolution note for employee (e.g., Fixed dialer login / reset password):', '') ?? '')
      : '';
    const payload = { status, updated_at: new Date().toISOString() };
    if (note.trim()) payload.resolution_note = note.trim();
    const { error } = await cfg.sb.from('it_tickets').update(payload).eq('id', id);
    if (error) return alert('Ticket update error: ' + error.message);
    await loadEssData();
  };

  window.siEssDeleteRow = async function (table, id) {
    if (!confirm('Delete this record?')) return;
    const { error } = await cfg.sb.from(table).delete().eq('id', id);
    if (error) return alert('Delete error: ' + error.message);
    await loadEssData();
  };

  window.refreshEmployeeEss = function () {
    loadEssData();
  };

  window.initEmployeeEss = function (config) {
    cfg = config || {};
    if (getUser()) loadEssData();
  };
})();
