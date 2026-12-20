// SI IT Consulting & Staffing — Lightweight HRMS Module
// Shift Attendance (Clock-In/Out), Leave Management & Payroll/Commission Payslip PDF
(function () {
  let cfg = null;
  let activeSubTab = 'attendance';
  let data = { attendance: [], leaves: [], payroll: [] };
  let liveTimer = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  function todayIso() {
    const d = new Date();
    const off = d.getTimezoneOffset();
    const local = new Date(d.getTime() - off * 60000);
    return local.toISOString().slice(0, 10);
  }

  function currentMonthIso() {
    return todayIso().slice(0, 7);
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  }

  function fmtMoney(amount, currency = 'INR') {
    const n = Number(amount || 0);
    if (currency === 'USD') return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (currency === 'AED') return 'AED ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  function monthLabel(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }

  function isFounderMode() {
    return cfg && cfg.mode === 'founder';
  }

  function getUser() {
    return cfg && typeof cfg.getUser === 'function' ? cfg.getUser() : null;
  }

  function getStaffProfiles() {
    const list = cfg && typeof cfg.getProfiles === 'function' ? (cfg.getProfiles() || []) : [];
    return list.filter(p => p.role !== 'candidate');
  }

  function getPipeline() {
    return cfg && typeof cfg.getPipeline === 'function' ? (cfg.getPipeline() || []) : [];
  }

  function statusPill(st) {
    if (st === 'Approved' || st === 'Paid' || st === 'Present') {
      return `<span class="px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">${esc(st)}</span>`;
    }
    if (st === 'Rejected') {
      return `<span class="px-2.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">${esc(st)}</span>`;
    }
    return `<span class="px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">${esc(st || 'Pending')}</span>`;
  }

  async function fetchHrmsData() {
    const user = getUser();
    if (!user || !cfg?.sb) return;

    const sb = cfg.sb;
    let attQ = sb.from('hr_attendance').select('*').order('clock_in', { ascending: false }).limit(200);
    let lvQ = sb.from('hr_leaves').select('*').order('created_at', { ascending: false }).limit(150);
    let payQ = sb.from('hr_payroll').select('*').order('pay_month', { ascending: false }).order('created_at', { ascending: false }).limit(150);

    if (!isFounderMode()) {
      attQ = attQ.eq('user_id', user.id);
      lvQ = lvQ.eq('user_id', user.id);
      payQ = payQ.eq('user_email', (user.email || '').toLowerCase());
    }

    const [aRes, lRes, pRes] = await Promise.all([attQ, lvQ, payQ]);
    data = {
      attendance: aRes.data || [],
      leaves: lRes.data || [],
      payroll: pRes.data || []
    };
    renderShell();
  }

  function renderShell() {
    const mount = document.getElementById(cfg.containerId);
    const user = getUser();
    if (!mount || !user) return;

    const today = todayIso();
    const curMo = currentMonthIso();
    const openShift = data.attendance.find(a => a.user_id === user.id && !a.clock_out);
    const pendingLeaves = data.leaves.filter(l => l.status === 'Pending').length;
    const monthAtt = data.attendance.filter(a => String(a.work_date || '').startsWith(curMo));
    const myMonthHrs = monthAtt.filter(a => a.user_id === user.id).reduce((s, r) => s + Number(r.hours_worked || 0), 0);
    const todayPresentTeam = new Set(data.attendance.filter(a => a.work_date === today).map(a => a.user_id)).size;
    const unpaidPayroll = data.payroll.filter(p => p.status === 'Pending').length;

    const tabBtn = (id, label, badge = '') => `
      <button type="button" onclick="window.hrmsSwitchTab('${id}')" class="px-4 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center gap-2 ${activeSubTab === id ? 'bg-[#0F2156] text-white shadow-sm' : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'}">
        <span>${label}</span>
        ${badge ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeSubTab === id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'}">${badge}</span>` : ''}
      </button>
    `;

    mount.innerHTML = `
      <div class="space-y-6">
        <!-- TOP KPI STRIP -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[11px] font-semibold uppercase text-slate-500">${isFounderMode() ? 'Team Present Today' : 'My Shift Status'}</div>
            <div class="text-2xl font-bold ${openShift ? 'text-emerald-700' : 'text-[#0F2156]'} mt-1.5">${isFounderMode() ? `${todayPresentTeam} Staff` : (openShift ? 'Clocked In' : 'Not Clocked In')}</div>
            <div class="text-xs text-slate-500 mt-1">${openShift ? `Since ${fmtTime(openShift.clock_in)}` : today}</div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[11px] font-semibold uppercase text-slate-500">${isFounderMode() ? 'Logs This Month' : 'My Hours (' + curMo + ')'}</div>
            <div class="text-2xl font-bold text-[#0F2156] mt-1.5">${isFounderMode() ? monthAtt.length : myMonthHrs.toFixed(1) + ' hrs'}</div>
            <div class="text-xs text-[#0E7490] font-medium mt-1">${monthLabel(curMo)}</div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[11px] font-semibold uppercase text-slate-500">${isFounderMode() ? 'Pending Leave Requests' : 'My Leave Requests'}</div>
            <div class="text-2xl font-bold ${pendingLeaves ? 'text-amber-600' : 'text-[#0F2156]'} mt-1.5">${pendingLeaves}</div>
            <div class="text-xs text-slate-500 mt-1">${data.leaves.length} total records</div>
          </div>
          <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
            <div class="text-[11px] font-semibold uppercase text-slate-500">${isFounderMode() ? 'Pending Payouts' : 'My Payslips'}</div>
            <div class="text-2xl font-bold text-[#0E7490] mt-1.5">${isFounderMode() ? unpaidPayroll : data.payroll.length}</div>
            <div class="text-xs text-slate-500 mt-1">${isFounderMode() ? 'Salary + commission runs' : 'Download PDF anytime'}</div>
          </div>
        </div>

        <!-- SUB-TABS -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            ${tabBtn('attendance', '1. Shift Attendance')}
            ${tabBtn('leaves', '2. Leave Management', pendingLeaves ? String(pendingLeaves) : '')}
            ${tabBtn('payroll', isFounderMode() ? '3. Payroll & Commissions' : '3. My Salary & Payslips', isFounderMode() && unpaidPayroll ? String(unpaidPayroll) : '')}
          </div>
          <button type="button" onclick="window.refreshHrmsDesk()" class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition">Refresh HRMS</button>
        </div>

        <!-- ACTIVE PANEL -->
        <div id="hrmsActivePanel"></div>
      </div>
    `;

    const panel = document.getElementById('hrmsActivePanel');
    if (activeSubTab === 'attendance') renderAttendancePanel(panel, user, openShift);
    else if (activeSubTab === 'leaves') renderLeavesPanel(panel, user);
    else renderPayrollPanel(panel, user);

    startLiveShiftTicker(openShift);
  }

  function startLiveShiftTicker(openShift) {
    if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
    if (!openShift) return;
    const updateEl = () => {
      const el = document.getElementById('hrmsLiveElapsed');
      if (!el) return;
      const diffSec = Math.max(0, Math.floor((Date.now() - new Date(openShift.clock_in).getTime()) / 1000));
      const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
      const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
      const s = String(diffSec % 60).padStart(2, '0');
      el.textContent = `${h}:${m}:${s}`;
    };
    updateEl();
    liveTimer = setInterval(updateEl, 1000);
  }

  // =========================================================================
  // 1. SHIFT ATTENDANCE PANEL
  // =========================================================================
  function renderAttendancePanel(panel, user, openShift) {
    const today = todayIso();
    const curMo = currentMonthIso();
    const filterMo = window._hrmsAttMonth || curMo;
    const filterEmp = window._hrmsAttEmp || 'ALL';
    const staff = getStaffProfiles();

    const filteredLogs = data.attendance.filter(a => {
      const matchMo = !filterMo || String(a.work_date || '').startsWith(filterMo);
      const matchEmp = !isFounderMode() || filterEmp === 'ALL' || a.user_email === filterEmp;
      return matchMo && matchEmp;
    });

    const todayBoard = isFounderMode() ? staff.map(p => {
      const rec = data.attendance.find(a => a.user_id === p.id && a.work_date === today);
      const st = !rec ? 'Not Clocked In' : (rec.clock_out ? `Completed (${Number(rec.hours_worked || 0).toFixed(1)}h)` : `Active since ${fmtTime(rec.clock_in)}`);
      const dot = !rec ? 'bg-slate-300' : (rec.clock_out ? 'bg-sky-500' : 'bg-emerald-500 animate-pulse');
      return `
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
          <div class="min-w-0">
            <div class="font-semibold text-[#0F2156] truncate">${esc(p.full_name)}</div>
            <div class="text-[10px] text-slate-500 truncate">${esc(p.desk || p.role)}</div>
          </div>
          <div class="text-right shrink-0">
            <span class="inline-flex items-center gap-1.5 font-semibold text-[11px] text-slate-700"><span class="w-2 h-2 rounded-full ${dot}"></span>${esc(st)}</span>
            ${rec ? `<div class="text-[10px] text-slate-400">${esc(rec.shift_name)}</div>` : ''}
          </div>
        </div>
      `;
    }).join('') : '';

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        <!-- CLOCK IN / OUT CARD -->
        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4 text-xs">
          <div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Daily Shift Clock</div>
            <h3 class="font-display text-lg font-bold text-[#0F2156] mt-0.5">${openShift ? 'Active Shift Running' : 'Start Your Work Shift'}</h3>
            <p class="text-slate-500 mt-0.5">Logs exact check-in, check-out, and shift hours directly to cloud HRMS.</p>
          </div>

          ${openShift ? `
            <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold uppercase text-emerald-800">${esc(openShift.shift_name)}</span>
                <span class="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">LIVE</span>
              </div>
              <div id="hrmsLiveElapsed" class="font-mono text-3xl font-extrabold text-emerald-900">00:00:00</div>
              <div class="text-[11px] text-emerald-800">Clocked in at <strong>${fmtTime(openShift.clock_in)}</strong> (${esc(openShift.work_date)})</div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Shift Handover Note (Optional)</label>
              <input id="hrmsClockOutNote" type="text" value="${esc(openShift.notes || '')}" placeholder="e.g., Completed 25 US calls & 3 submittals" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <button id="hrmsClockBtn" type="button" onclick="window.hrmsClockOut('${esc(openShift.id)}')" class="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold shadow-sm transition">
              Clock Out &amp; Save Shift Hours
            </button>
          ` : `
            <div class="space-y-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Select Shift</label>
                <select id="hrmsShiftSelect" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                  <option value="US EST Shift">US EST Shift (Evening / Night IST)</option>
                  <option value="US PST Shift">US PST Shift</option>
                  <option value="Dubai GST Shift">Dubai / UAE GST Shift</option>
                  <option value="India IST Day Shift">India IST Day Shift</option>
                  <option value="Flexible / Remote">Flexible / Remote</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Work Mode / Note (Optional)</label>
                <input id="hrmsClockInNote" type="text" placeholder="e.g., Remote sourcing desk — US IT mandates" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <button id="hrmsClockBtn" type="button" onclick="window.hrmsClockIn()" class="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm transition">
                Clock In Now
              </button>
            </div>
          `}

          ${isFounderMode() ? `
            <div class="pt-4 border-t border-slate-200 space-y-2.5">
              <div class="text-[10px] font-bold uppercase tracking-wider text-[#0F2156]">Today's Team Roster (${today})</div>
              <div class="space-y-2 max-h-60 overflow-y-auto">${todayBoard || '<div class="text-slate-400">No staff profiles.</div>'}</div>
            </div>
          ` : ''}
        </div>

        <!-- ATTENDANCE LOG TABLE -->
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div class="font-display font-bold text-[#0F2156] text-sm">Attendance Register</div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <input type="month" value="${esc(filterMo)}" onchange="window._hrmsAttMonth=this.value; window.hrmsRenderOnly();" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white" />
              ${isFounderMode() ? `
                <select onchange="window._hrmsAttEmp=this.value; window.hrmsRenderOnly();" class="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="ALL">All Staff</option>
                  ${staff.map(p => `<option value="${esc(p.email)}" ${filterEmp === p.email ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}
                </select>
              ` : ''}
            </div>
          </div>
          <div class="overflow-x-auto flex-1">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th class="px-4 py-3 font-semibold">Date &amp; Shift</th>
                  ${isFounderMode() ? '<th class="px-4 py-3 font-semibold">Staff</th>' : ''}
                  <th class="px-4 py-3 font-semibold">In / Out</th>
                  <th class="px-4 py-3 font-semibold">Hours</th>
                  <th class="px-4 py-3 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${filteredLogs.map(r => `
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3">
                      <div class="font-semibold text-[#0F2156]">${esc(r.work_date)}</div>
                      <div class="text-[10px] text-slate-500">${esc(r.shift_name)}</div>
                    </td>
                    ${isFounderMode() ? `<td class="px-4 py-3 font-medium text-slate-700">${esc(r.user_name)}</td>` : ''}
                    <td class="px-4 py-3">
                      <div class="font-medium text-slate-700">${fmtTime(r.clock_in)} &rarr; ${r.clock_out ? fmtTime(r.clock_out) : '<span class="text-emerald-700 font-semibold">Active</span>'}</div>
                      ${r.notes ? `<div class="text-[10px] text-slate-400 truncate max-w-[180px]">${esc(r.notes)}</div>` : ''}
                    </td>
                    <td class="px-4 py-3 font-bold text-[#0E7490]">${r.clock_out ? Number(r.hours_worked || 0).toFixed(2) + 'h' : '—'}</td>
                    <td class="px-4 py-3 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        ${statusPill(r.clock_out ? (r.status || 'Present') : 'Active')}
                        ${isFounderMode() ? `<button type="button" onclick="window.hrmsDeleteAttendance('${esc(r.id)}')" class="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold">Del</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') || `<tr><td colspan="${isFounderMode() ? 5 : 4}" class="py-10 text-center text-slate-400">No attendance logs for this month yet.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 2. LEAVE MANAGEMENT PANEL
  // =========================================================================
  function renderLeavesPanel(panel, user) {
    const today = todayIso();
    const approvedPaid = data.leaves.filter(l => l.user_id === user.id && l.status === 'Approved' && l.leave_type !== 'Unpaid / LOP').reduce((s, x) => s + Number(x.days || 0), 0);
    const approvedUnpaid = data.leaves.filter(l => l.user_id === user.id && l.status === 'Approved' && l.leave_type === 'Unpaid / LOP').reduce((s, x) => s + Number(x.days || 0), 0);

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        <!-- APPLY LEAVE FORM -->
        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4 text-xs">
          <div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Leave Request</div>
            <h3 class="font-display text-lg font-bold text-[#0F2156] mt-0.5">Apply for Leave</h3>
            <p class="text-slate-500 mt-0.5">Approved paid leaves: <strong>${approvedPaid}d</strong> &bull; Unpaid/LOP: <strong>${approvedUnpaid}d</strong></p>
          </div>
          <form onsubmit="window.hrmsApplyLeave(event)" class="space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Leave Type *</label>
              <select name="leave_type" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="Casual Leave">Casual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Paid Leave">Paid Time Off (PTO)</option>
                <option value="Unpaid / LOP">Unpaid / Loss of Pay (LOP)</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-semibold text-slate-700 mb-1">From Date *</label><input id="hrmsLvStart" name="start_date" type="date" value="${today}" required onchange="window.hrmsCalcLeaveDays()" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">To Date *</label><input id="hrmsLvEnd" name="end_date" type="date" value="${today}" required onchange="window.hrmsCalcLeaveDays()" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Total Days (Use 0.5 for Half Day) *</label>
              <input id="hrmsLvDays" name="days" type="number" step="0.5" min="0.5" value="1" required class="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Reason &amp; Desk Handover *</label>
              <textarea name="reason" rows="3" required placeholder="Brief reason + who is covering active interviews/mandates..." class="w-full px-3 py-2 border border-slate-300 rounded-lg"></textarea>
            </div>
            <button id="hrmsLvSubmitBtn" type="submit" class="w-full py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Submit Leave Application</button>
          </form>
        </div>

        <!-- LEAVE REQUESTS LIST -->
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4 text-xs">
          <div class="flex items-center justify-between">
            <h3 class="font-display font-bold text-[#0F2156] text-base">${isFounderMode() ? 'Team Leave Requests &amp; Approvals' : 'My Leave History'}</h3>
            <span class="text-[11px] text-slate-500">${data.leaves.length} total</span>
          </div>
          <div class="space-y-3">
            ${data.leaves.map(l => `
              <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <strong class="text-[#0F2156] text-sm">${esc(l.user_name)}</strong>
                      <span class="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">${esc(l.leave_type)}</span>
                      <span class="text-[11px] font-bold text-[#0E7490]">${esc(l.days)} day(s)</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5">${esc(l.start_date)} &rarr; ${esc(l.end_date)}</div>
                  </div>
                  <div>${statusPill(l.status)}</div>
                </div>
                <p class="text-slate-700 leading-relaxed">${esc(l.reason)}</p>
                ${l.reviewer_note ? `<div class="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-1.5"><strong>Founder Note (${esc(l.reviewed_by || 'Leadership')}):</strong> ${esc(l.reviewer_note)}</div>` : ''}
                <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                  ${isFounderMode() && l.status === 'Pending' ? `
                    <button type="button" onclick="window.hrmsReviewLeave('${esc(l.id)}', 'Approved')" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px]">Approve</button>
                    <button type="button" onclick="window.hrmsReviewLeave('${esc(l.id)}', 'Rejected')" class="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px]">Reject</button>
                  ` : ''}
                  ${(isFounderMode() || l.status === 'Pending') ? `
                    <button type="button" onclick="window.hrmsDeleteLeave('${esc(l.id)}')" class="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px]">${l.status === 'Pending' && !isFounderMode() ? 'Cancel' : 'Delete'}</button>
                  ` : ''}
                </div>
              </div>
            `).join('') || '<div class="py-12 text-center text-slate-400">No leave applications yet.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 3. PAYROLL & COMMISSION TRACKER PANEL
  // =========================================================================
  function renderPayrollPanel(panel, user) {
    const curMo = currentMonthIso();
    const staff = getStaffProfiles();

    const founderFormHtml = isFounderMode() ? `
      <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4 text-xs">
        <div>
          <div class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">Payroll &amp; Placement Payouts</div>
          <h3 class="font-display text-lg font-bold text-[#0F2156] mt-0.5">Generate Monthly Payslip</h3>
          <p class="text-slate-500 mt-0.5">Base Salary + Placement Commission &minus; Unpaid Leaves = Net Payout.</p>
        </div>
        <form id="hrmsPayrollForm" onsubmit="window.hrmsCreatePayroll(event)" class="space-y-3">
          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Employee *</label>
              <select id="hrmsPayEmp" name="user_email" required onchange="window.hrmsSyncPayHints()" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
                ${staff.map(p => `<option value="${esc(p.email)}">${esc(p.full_name)} (${esc(p.role)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Pay Month *</label>
              <input id="hrmsPayMonth" name="pay_month" type="month" value="${curMo}" required onchange="window.hrmsSyncPayHints()" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div id="hrmsPayAutoHint" class="p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-[#0F2156]"></div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Currency</label>
              <select id="hrmsPayCur" name="currency" onchange="window.hrmsCalcNetPay()" class="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="AED">AED</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Base Salary *</label>
              <input id="hrmsPayBase" name="base_salary" type="number" step="0.01" min="0" value="25000" required oninput="window.hrmsCalcNetPay()" class="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Commission / Bonus</label>
              <input id="hrmsPayComm" name="commission_bonus" type="number" step="0.01" min="0" value="0" oninput="window.hrmsCalcNetPay()" class="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold text-emerald-800" />
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Closures Count</label>
              <input id="hrmsPayClosures" name="placements_count" type="number" min="0" value="0" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Unpaid Leave Days</label>
              <input id="hrmsPayUnpaid" name="unpaid_days" type="number" step="0.5" min="0" value="0" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Total Deductions</label>
              <input id="hrmsPayDed" name="deductions" type="number" step="0.01" min="0" value="0" oninput="window.hrmsCalcNetPay()" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-rose-700 font-semibold" />
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span class="font-bold uppercase text-[10px] text-slate-500">Calculated Net Payout</span>
            <span id="hrmsPayNetPreview" class="text-xl font-extrabold text-emerald-700">₹25,000</span>
          </div>

          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Status</label>
              <select name="status" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="Pending">Pending Transfer</option>
                <option value="Paid">Paid / Settled</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Payment Ref / UPI / Bank</label>
              <input name="payment_ref" type="text" placeholder="e.g., UTR / Wise Ref" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div>
            <label class="block font-semibold text-slate-700 mb-1">Commission / Payout Notes</label>
            <input name="notes" type="text" placeholder="e.g., Includes 1 US W2 closure bonus (SI-376)" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>

          <button id="hrmsPaySaveBtn" type="submit" class="w-full py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">Save &amp; Issue Payslip</button>
        </form>
      </div>
    ` : '';

    const tableCols = isFounderMode() ? 'lg:col-span-7' : 'lg:col-span-12';

    panel.innerHTML = `
      <div class="grid lg:grid-cols-12 gap-6">
        ${founderFormHtml}
        <div class="${tableCols} bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="font-display font-bold text-[#0F2156] text-sm">${isFounderMode() ? 'Payroll &amp; Commission Ledger' : 'My Salary &amp; Commission Statements'}</h3>
              <p class="text-[11px] text-slate-500">Click Payslip PDF on any row to print or save a branded monthly payslip.</p>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th class="px-4 py-3 font-semibold">Month ${isFounderMode() ? '&amp; Staff' : ''}</th>
                  <th class="px-4 py-3 font-semibold">Breakdown</th>
                  <th class="px-4 py-3 font-semibold">Net Payout</th>
                  <th class="px-4 py-3 font-semibold">Status</th>
                  <th class="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${data.payroll.map(p => `
                  <tr class="hover:bg-slate-50/70 align-top">
                    <td class="px-4 py-3.5">
                      <div class="font-bold text-[#0F2156]">${esc(monthLabel(p.pay_month))}</div>
                      ${isFounderMode() ? `<div class="text-[11px] font-semibold text-slate-700 mt-0.5">${esc(p.user_name)}</div>` : ''}
                      ${p.desk ? `<div class="text-[10px] text-slate-400">${esc(p.desk)}</div>` : ''}
                    </td>
                    <td class="px-4 py-3.5 text-[11px] space-y-0.5">
                      <div>Base: <strong>${esc(fmtMoney(p.base_salary, p.currency))}</strong></div>
                      <div class="text-emerald-700">+ Comm: <strong>${esc(fmtMoney(p.commission_bonus, p.currency))}</strong>${p.placements_count ? ` (${p.placements_count} placed)` : ''}</div>
                      ${Number(p.deductions || 0) > 0 ? `<div class="text-rose-700">&minus; Ded: <strong>${esc(fmtMoney(p.deductions, p.currency))}</strong>${p.unpaid_days ? ` (${p.unpaid_days}d LOP)` : ''}</div>` : ''}
                      ${p.notes ? `<div class="text-[10px] text-slate-500 pt-0.5">${esc(p.notes)}</div>` : ''}
                    </td>
                    <td class="px-4 py-3.5">
                      <div class="font-extrabold text-sm text-[#0F2156]">${esc(fmtMoney(p.net_payout, p.currency))}</div>
                      ${p.payment_ref ? `<div class="text-[10px] text-slate-500 mt-0.5">Ref: ${esc(p.payment_ref)}</div>` : ''}
                    </td>
                    <td class="px-4 py-3.5">${statusPill(p.status)}</td>
                    <td class="px-4 py-3.5 text-right">
                      <div class="inline-flex flex-wrap justify-end gap-1.5">
                        <button type="button" onclick="window.hrmsPrintPayslip('${esc(p.id)}')" class="px-2.5 py-1.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white text-[11px] font-semibold transition">Payslip PDF</button>
                        ${isFounderMode() && p.status !== 'Paid' ? `<button type="button" onclick="window.hrmsMarkPaid('${esc(p.id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold">Mark Paid</button>` : ''}
                        ${isFounderMode() ? `<button type="button" onclick="window.hrmsDeletePayroll('${esc(p.id)}')" class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold">Del</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="py-10 text-center text-slate-400">No payroll records generated yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    if (isFounderMode()) {
      window.hrmsSyncPayHints();
      window.hrmsCalcNetPay();
    }
  }

  // =========================================================================
  // INTERACTIVE HANDLERS
  // =========================================================================
  window.hrmsSwitchTab = function (tab) {
    activeSubTab = tab;
    renderShell();
  };

  window.hrmsRenderOnly = function () {
    renderShell();
  };

  window.hrmsClockIn = async function () {
    const user = getUser();
    if (!user) return;
    const btn = document.getElementById('hrmsClockBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Clocking in...'; }
    const shift = document.getElementById('hrmsShiftSelect')?.value || 'US EST Shift';
    const notes = document.getElementById('hrmsClockInNote')?.value.trim() || '';

    const { error } = await cfg.sb.from('hr_attendance').insert({
      user_id: user.id,
      user_email: (user.email || '').toLowerCase(),
      user_name: user.full_name || user.email,
      work_date: todayIso(),
      shift_name: shift,
      clock_in: new Date().toISOString(),
      status: 'Present',
      notes
    });
    if (error) {
      alert('Clock-in error: ' + error.message);
      if (btn) { btn.disabled = false; btn.textContent = 'Clock In Now'; }
      return;
    }
    await fetchHrmsData();
  };

  window.hrmsClockOut = async function (attId) {
    const rec = data.attendance.find(a => a.id === attId);
    if (!rec) return;
    const btn = document.getElementById('hrmsClockBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Clocking out...'; }
    const outTime = new Date();
    const hrs = Math.max(0.01, (outTime.getTime() - new Date(rec.clock_in).getTime()) / 3600000);
    const notes = document.getElementById('hrmsClockOutNote')?.value.trim() || rec.notes || '';
    const status = hrs < 4.5 ? 'Half Day' : 'Present';

    const { error } = await cfg.sb.from('hr_attendance').update({
      clock_out: outTime.toISOString(),
      hours_worked: Number(hrs.toFixed(2)),
      status,
      notes
    }).eq('id', attId);
    if (error) {
      alert('Clock-out error: ' + error.message);
      if (btn) { btn.disabled = false; btn.textContent = 'Clock Out & Save Shift Hours'; }
      return;
    }
    await fetchHrmsData();
  };

  window.hrmsDeleteAttendance = async function (attId) {
    if (!confirm('Delete this attendance entry?')) return;
    const { error } = await cfg.sb.from('hr_attendance').delete().eq('id', attId);
    if (error) return alert('Error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsCalcLeaveDays = function () {
    const s = document.getElementById('hrmsLvStart')?.value;
    const e = document.getElementById('hrmsLvEnd')?.value;
    const dEl = document.getElementById('hrmsLvDays');
    if (!s || !e || !dEl) return;
    const diff = Math.floor((new Date(e) - new Date(s)) / 86400000) + 1;
    if (diff >= 1) dEl.value = diff;
  };

  window.hrmsApplyLeave = async function (e) {
    e.preventDefault();
    const user = getUser();
    if (!user) return;
    const btn = document.getElementById('hrmsLvSubmitBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Submitting...'; }
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const { error } = await cfg.sb.from('hr_leaves').insert({
      user_id: user.id,
      user_email: (user.email || '').toLowerCase(),
      user_name: user.full_name || user.email,
      leave_type: fd.leave_type,
      start_date: fd.start_date,
      end_date: fd.end_date,
      days: Number(fd.days || 1),
      reason: (fd.reason || '').trim(),
      status: 'Pending'
    });
    if (btn) { btn.disabled = false; btn.textContent = 'Submit Leave Application'; }
    if (error) return alert('Leave error: ' + error.message);
    e.target.reset();
    await fetchHrmsData();
  };

  window.hrmsReviewLeave = async function (id, decision) {
    const user = getUser();
    const note = prompt(`Optional note for ${decision} leave:`, decision === 'Approved' ? 'Approved — please ensure desk coverage.' : '');
    if (note === null) return;
    const { error } = await cfg.sb.from('hr_leaves').update({
      status: decision,
      reviewer_note: note.trim(),
      reviewed_by: user?.full_name || 'Co-Founder'
    }).eq('id', id);
    if (error) return alert('Update error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsDeleteLeave = async function (id) {
    if (!confirm('Remove this leave record?')) return;
    const { error } = await cfg.sb.from('hr_leaves').delete().eq('id', id);
    if (error) return alert('Delete error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsSyncPayHints = function () {
    const empEmail = (document.getElementById('hrmsPayEmp')?.value || '').toLowerCase();
    const mo = document.getElementById('hrmsPayMonth')?.value || currentMonthIso();
    const hint = document.getElementById('hrmsPayAutoHint');
    if (!hint) return;

    const placedAll = getPipeline().filter(c => (c.recruiter_email || '').toLowerCase() === empEmail && c.stage === 'Placed');
    const unpaidMo = data.leaves
      .filter(l => (l.user_email || '').toLowerCase() === empEmail && l.status === 'Approved' && l.leave_type === 'Unpaid / LOP' && String(l.start_date || '').startsWith(mo))
      .reduce((s, x) => s + Number(x.days || 0), 0);
    const hrsMo = data.attendance
      .filter(a => (a.user_email || '').toLowerCase() === empEmail && String(a.work_date || '').startsWith(mo))
      .reduce((s, x) => s + Number(x.hours_worked || 0), 0);

    const unpaidInput = document.getElementById('hrmsPayUnpaid');
    if (unpaidInput) unpaidInput.value = unpaidMo;

    hint.innerHTML = `<strong>Auto-Sync (${esc(mo)}):</strong> Logged Hours: <strong>${hrsMo.toFixed(1)}h</strong> &bull; Total Placed in Pipeline: <strong>${placedAll.length}</strong> &bull; Approved Unpaid Leave: <strong>${unpaidMo}d</strong>`;
  };

  window.hrmsCalcNetPay = function () {
    const cur = document.getElementById('hrmsPayCur')?.value || 'INR';
    const base = parseFloat(document.getElementById('hrmsPayBase')?.value) || 0;
    const comm = parseFloat(document.getElementById('hrmsPayComm')?.value) || 0;
    const ded = parseFloat(document.getElementById('hrmsPayDed')?.value) || 0;
    const net = Math.max(0, base + comm - ded);
    const el = document.getElementById('hrmsPayNetPreview');
    if (el) el.textContent = fmtMoney(net, cur);
  };

  window.hrmsCreatePayroll = async function (e) {
    e.preventDefault();
    const btn = document.getElementById('hrmsPaySaveBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const staff = getStaffProfiles().find(p => (p.email || '').toLowerCase() === (fd.user_email || '').toLowerCase());
    const base = parseFloat(fd.base_salary) || 0;
    const comm = parseFloat(fd.commission_bonus) || 0;
    const ded = parseFloat(fd.deductions) || 0;
    const net = Math.max(0, base + comm - ded);

    const { error } = await cfg.sb.from('hr_payroll').insert({
      user_id: staff?.id || null,
      user_email: (fd.user_email || '').toLowerCase(),
      user_name: staff?.full_name || fd.user_email,
      desk: staff?.desk || staff?.title || staff?.role || '',
      pay_month: fd.pay_month,
      currency: fd.currency || 'INR',
      base_salary: base,
      commission_bonus: comm,
      placements_count: parseInt(fd.placements_count || '0', 10) || 0,
      unpaid_days: parseFloat(fd.unpaid_days || '0') || 0,
      deductions: ded,
      net_payout: net,
      status: fd.status || 'Pending',
      payment_ref: (fd.payment_ref || '').trim(),
      paid_at: fd.status === 'Paid' ? new Date().toISOString() : null,
      notes: (fd.notes || '').trim()
    });
    if (btn) { btn.disabled = false; btn.textContent = 'Save & Issue Payslip'; }
    if (error) return alert('Payroll error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsMarkPaid = async function (id) {
    const ref = prompt('Enter payment reference (UPI / UTR / Wire / Wise Ref):', '');
    if (ref === null) return;
    const { error } = await cfg.sb.from('hr_payroll').update({
      status: 'Paid',
      payment_ref: ref.trim(),
      paid_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return alert('Update error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsDeletePayroll = async function (id) {
    if (!confirm('Delete this payroll record?')) return;
    const { error } = await cfg.sb.from('hr_payroll').delete().eq('id', id);
    if (error) return alert('Delete error: ' + error.message);
    await fetchHrmsData();
  };

  window.hrmsPrintPayslip = function (id) {
    const p = data.payroll.find(x => x.id === id);
    if (!p) return;
    const w = window.open('', '_blank', 'width=820,height=900');
    if (!w) return alert('Please allow pop-ups to print the Payslip PDF.');

    const gross = Number(p.base_salary || 0) + Number(p.commission_bonus || 0);
    const issuedDate = p.paid_at ? String(p.paid_at).slice(0, 10) : todayIso();

    w.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Payslip — ${esc(p.user_name)} (${esc(p.pay_month)})</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1E293B; margin: 0; padding: 32px; background: #FFFFFF; }
    .box { max-width: 720px; margin: 0 auto; border: 1px solid #CBD5E1; border-radius: 12px; overflow: hidden; }
    .hdr { background: #0B1638; color: #FFFFFF; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.3px; }
    .brand span { color: #38BDF8; }
    .sub { font-size: 11px; color: #94A3B8; text-transform: uppercase; letter-spacing: 1.5px; margin-top: 3px; }
    .sec { padding: 24px 28px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px; font-size: 12px; }
    .lbl { font-size: 10px; text-transform: uppercase; color: #64748B; font-weight: 700; display: block; margin-bottom: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; color: #64748B; padding: 10px 12px; border-bottom: 2px solid #0F2156; }
    td { padding: 11px 12px; border-bottom: 1px solid #E2E8F0; }
    .num { text-align: right; font-weight: 600; }
    .net-box { margin-top: 20px; background: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 8px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; }
    .net-lbl { font-size: 11px; text-transform: uppercase; font-weight: 800; color: #065F46; }
    .net-val { font-size: 24px; font-weight: 800; color: #065F46; }
    .foot { margin-top: 24px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 11px; color: #64748B; display: flex; justify-content: space-between; }
    @media print { .no-print { display: none; } body { padding: 0; } .box { border: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="hdr">
      <div>
        <div class="brand">SI IT <span>CONSULTING &amp; STAFFING</span></div>
        <div class="sub">Monthly Compensation &amp; Commission Statement</div>
      </div>
      <div style="text-align:right; font-size:12px;">
        <div style="font-weight:700; color:#38BDF8;">${esc(monthLabel(p.pay_month))}</div>
        <div style="color:#CBD5E1; font-size:11px; margin-top:2px;">Status: ${esc(p.status)}</div>
      </div>
    </div>
    <div class="sec">
      <div class="grid">
        <div><span class="lbl">Employee Name</span><strong>${esc(p.user_name)}</strong></div>
        <div><span class="lbl">Work Email</span><strong>${esc(p.user_email)}</strong></div>
        <div><span class="lbl">Desk / Role</span><strong>${esc(p.desk || 'Recruiting Operations')}</strong></div>
        <div><span class="lbl">Payment Date &amp; Ref</span><strong>${esc(issuedDate)}${p.payment_ref ? ' • ' + esc(p.payment_ref) : ''}</strong></div>
      </div>

      <table>
        <thead>
          <tr><th>Description</th><th class="num">Amount (${esc(p.currency)})</th></tr>
        </thead>
        <tbody>
          <tr><td>Base Monthly Compensation</td><td class="num">${esc(fmtMoney(p.base_salary, p.currency))}</td></tr>
          <tr><td>Placement Commission / Performance Bonus${p.placements_count ? ` (${p.placements_count} closure${p.placements_count > 1 ? 's' : ''})` : ''}</td><td class="num">${esc(fmtMoney(p.commission_bonus, p.currency))}</td></tr>
          <tr><td><strong>Gross Earnings</strong></td><td class="num"><strong>${esc(fmtMoney(gross, p.currency))}</strong></td></tr>
          <tr><td>Deductions / Unpaid Leave${p.unpaid_days ? ` (${p.unpaid_days} day(s) LOP)` : ''}</td><td class="num" style="color:#BE123C;">&minus; ${esc(fmtMoney(p.deductions, p.currency))}</td></tr>
        </tbody>
      </table>

      <div class="net-box">
        <div>
          <div class="net-lbl">Net Payable Amount</div>
          ${p.notes ? `<div style="font-size:11px; color:#047857; margin-top:3px;">${esc(p.notes)}</div>` : ''}
        </div>
        <div class="net-val">${esc(fmtMoney(p.net_payout, p.currency))}</div>
      </div>

      <div class="foot">
        <span>System-generated payslip &bull; SI IT Consulting &amp; Staffing</span>
        <span>USA &bull; Dubai (UAE) &bull; India</span>
      </div>
    </div>
  </div>
  <div class="no-print" style="text-align:center; margin-top:20px;">
    <button onclick="window.print()" style="padding:10px 22px; background:#0F2156; color:#FFF; border:none; border-radius:8px; font-weight:700; cursor:pointer;">Print / Save as PDF</button>
  </div>
</body>
</html>`);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 350);
  };

  window.refreshHrmsDesk = function () {
    return fetchHrmsData();
  };

  window.initHrmsDesk = function (config) {
    cfg = config || {};
    if (getUser()) fetchHrmsData();
  };
})();
