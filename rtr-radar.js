window.initRtrAndRadar = function ({ sb, formId, getPipeline, getMandates, getEditingId, onUpdated }) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  const normEmail = e => String(e || '').trim().toLowerCase();
  const normPhone = p => String(p || '').replace(/\D/g, '').slice(-10);
  const normText = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');

  // 1. RTR Modal ko ek baar DOM mein inject karo
  if (!document.getElementById('rtrControlModal')) {
    const div = document.createElement('div');
    div.innerHTML = `
      <div id="rtrControlModal" class="fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white rounded-xl max-w-lg w-full shadow-2xl relative overflow-hidden border border-slate-200">
          <div class="bg-corp-deep px-6 py-4 text-white flex items-center justify-between">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-widest text-sky-400">Digital Authorization</div>
              <div class="font-display text-base font-bold">Right-to-Represent (RTR)</div>
            </div>
            <button onclick="document.getElementById('rtrControlModal').classList.add('hidden')" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold">&times;</button>
          </div>
          <div id="rtrControlBody" class="p-6 space-y-4 text-xs"></div>
        </div>
      </div>
    `;
    document.body.appendChild(div);
  }

  // 2. Pipeline Table ke liye RTR Status Badge helper
  window.renderRtrBadge = function (c) {
    if (c.rtr_status === 'Signed') {
      return `<span title="Signed by ${esc(c.rtr_signed_name || c.candidate_name)}" class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">RTR Signed</span>`;
    }
    if (c.rtr_status === 'Pending' && c.rtr_token) {
      return `<span class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">RTR Pending</span>`;
    }
    return '';
  };

  // 3. 1-Click Digital RTR Modal (Generate, Copy, WhatsApp, Email, Signed Audit)
  window.openRtrModal = async function (candId) {
    const pipeline = getPipeline ? getPipeline() : [];
    const mandates = getMandates ? getMandates() : [];
    const c = pipeline.find(x => x.id === candId);
    if (!c) return alert('Candidate not found.');

    const modal = document.getElementById('rtrControlModal');
    const body = document.getElementById('rtrControlBody');
    modal.classList.remove('hidden');

    let token = c.rtr_token;
    let status = c.rtr_status || 'Not Sent';

    if (!token) {
      body.innerHTML = '<div class="py-8 text-center text-slate-500">Generating secure Digital RTR link...</div>';
      token = 'RTR-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      status = 'Pending';
      const { error } = await sb.from('pipeline').update({ rtr_token: token, rtr_status: 'Pending' }).eq('id', c.id);
      if (error) {
        body.innerHTML = `<div class="p-3 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">Error: ${esc(error.message)}</div>`;
        return;
      }
      c.rtr_token = token;
      c.rtr_status = 'Pending';
      if (onUpdated) onUpdated();
    }

    const m = mandates.find(x => x.id === c.mandate_id);
    const roleTitle = m ? m.title : c.mandate_id;
    const clientName = m ? m.client : 'our client';
    const rtrUrl = `${window.location.origin}/rtr.html?token=${encodeURIComponent(token)}`;
    const isSigned = status === 'Signed';
    const signedTime = c.rtr_signed_at ? new Date(c.rtr_signed_at).toLocaleString() : '';

    const msg = `Hi ${c.candidate_name},\n\nPlease review and digitally sign the Right-to-Represent (RTR) for the ${roleTitle} role (${clientName}) at ${c.expected_rate}.\n\nSign here (takes 30 seconds, no login needed):\n${rtrUrl}\n\nRegards,\nSI IT Consulting & Staffing`;
    const phoneDigits = String(c.candidate_phone || '').replace(/\D/g, '');
    const waLink = phoneDigits ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const mailLink = `mailto:${encodeURIComponent(c.candidate_email || '')}?subject=${encodeURIComponent('Digital RTR Request: ' + roleTitle + ' (' + c.mandate_id + ')')}&body=${encodeURIComponent(msg)}`;

    body.innerHTML = `
      <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="font-bold text-corp-navy text-sm truncate">${esc(c.candidate_name)}</div>
          <div class="text-[11px] text-slate-500 truncate">${esc(roleTitle)} &bull; ${esc(clientName)}</div>
        </div>
        <span class="px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${isSigned ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${isSigned ? 'Signed & Locked' : 'Pending Signature'}</span>
      </div>

      ${isSigned ? `
        <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5 text-emerald-900">
          <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Locked Audit Record</div>
          <div><strong>Signed Name:</strong> ${esc(c.rtr_signed_name || c.candidate_name)}</div>
          <div><strong>Signed At:</strong> ${esc(signedTime)}</div>
          <div><strong>Locked Rate:</strong> ${esc(c.rtr_rate_agreed || c.expected_rate)}</div>
          <div><strong>Confirmed Work Auth:</strong> ${esc(c.rtr_work_auth_confirmed || c.work_auth)}</div>
        </div>
      ` : `
        <div class="text-[11px] text-slate-600">Yeh link candidate ko WhatsApp ya Email par bhejo. Sign hote hi status automatically <strong>RTR Signed</strong> ho jayega.</div>
      `}

      <div class="space-y-1.5">
        <label class="block text-[10px] font-bold uppercase text-slate-500">Direct Digital RTR Link</label>
        <div class="flex gap-2">
          <input id="rtrLinkBox" type="text" readonly value="${esc(rtrUrl)}" class="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono text-[11px] text-slate-700" />
          <button id="copyRtrLinkBtn" class="px-3.5 py-2 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold text-[11px] transition">Copy</button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 pt-1">
        <a href="${waLink}" target="_blank" class="flex-1 text-center py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition">Send WhatsApp</a>
        <a href="${mailLink}" class="flex-1 text-center py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-corp-navy font-semibold transition">Send Email</a>
        <a href="${esc(rtrUrl)}" target="_blank" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition">Open Page</a>
      </div>
    `;

    document.getElementById('copyRtrLinkBtn').onclick = function () {
      navigator.clipboard.writeText(rtrUrl).then(() => {
        this.textContent = 'Copied';
        setTimeout(() => (this.textContent = 'Copy'), 1500);
      });
    };
  };

  // 4. AUTO-DUPLICATE RADAR (Candidate Add/Edit Form ke andar live check)
  const form = document.getElementById(formId);
  if (!form) return;

  let radarBox = document.getElementById(formId + '-dupRadar');
  if (!radarBox) {
    radarBox = document.createElement('div');
    radarBox.id = formId + '-dupRadar';
    radarBox.className = 'hidden rounded-xl p-3.5 text-xs space-y-1.5';
    form.insertBefore(radarBox, form.firstChild);
  }

  function runDuplicateCheck() {
    const email = normEmail(form.candidate_email?.value);
    const phone = normPhone(form.candidate_phone?.value);
    const name = normText(form.candidate_name?.value);
    const targetMandateId = form.mandate_id?.value || '';
    const editingId = getEditingId ? getEditingId() : null;

    if (!email && phone.length < 7 && name.length < 4) {
      radarBox.classList.add('hidden');
      radarBox.innerHTML = '';
      return;
    }

    const pipeline = getPipeline ? getPipeline() : [];
    const mandates = getMandates ? getMandates() : [];
    const targetMandate = mandates.find(m => m.id === targetMandateId);
    const targetClient = normText(targetMandate?.client);

    const matches = pipeline.filter(c => {
      if (editingId && c.id === editingId) return false;
      const eMatch = email && email.includes('@') && normEmail(c.candidate_email) === email;
      const pMatch = phone.length >= 7 && normPhone(c.candidate_phone) === phone;
      const nMatch = name.length >= 5 && normText(c.candidate_name) === name;
      return eMatch || pMatch || nMatch;
    });

    if (!matches.length) {
      radarBox.classList.add('hidden');
      radarBox.innerHTML = '';
      return;
    }

    const enriched = matches.map(c => {
      const m = mandates.find(x => x.id === c.mandate_id);
      const cClient = normText(m?.client);
      const daysAgo = c.created_at ? Math.max(0, Math.floor((Date.now() - new Date(c.created_at).getTime()) / 86400000)) : 0;
      const sameMandate = targetMandateId && c.mandate_id === targetMandateId;
      const sameClient90d = targetClient && cClient && targetClient === cClient && daysAgo <= 90;
      return { c, m, daysAgo, isCritical: sameMandate || sameClient90d };
    });

    const hasCritical = enriched.some(x => x.isCritical);

    radarBox.className = hasCritical
      ? 'rounded-xl p-3.5 text-xs space-y-2 bg-rose-50 border-2 border-rose-300 text-rose-900'
      : 'rounded-xl p-3.5 text-xs space-y-2 bg-amber-50 border border-amber-300 text-amber-900';

    radarBox.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <strong class="uppercase tracking-wide text-[11px]">${hasCritical ? 'DUPLICATE SUBMISSION ALERT (SAME CLIENT / ROLE)' : 'EXISTING CANDIDATE FOUND IN DATABASE'}</strong>
        <span class="px-2 py-0.5 rounded font-bold text-[10px] ${hasCritical ? 'bg-rose-200 text-rose-900' : 'bg-amber-200 text-amber-900'}">${enriched.length} Match(es)</span>
      </div>
      <div class="space-y-1.5">
        ${enriched.slice(0, 3).map(x => `
          <div class="p-2 rounded-lg bg-white/80 border ${x.isCritical ? 'border-rose-200' : 'border-amber-200'} text-[11px]">
            <div><strong>${esc(x.c.candidate_name)}</strong> (${esc(x.c.stage)}) &mdash; Mandate: <strong>${esc(x.c.mandate_id)}</strong>${x.m ? ' (' + esc(x.m.client) + ')' : ''}</div>
            <div class="text-[10px] text-slate-600 mt-0.5">Submitted by: <strong>${esc(x.c.recruiter_email || 'Team')}</strong> &bull; ${x.daysAgo === 0 ? 'Today' : x.daysAgo + ' day(s) ago'} &bull; RTR: <strong>${esc(x.c.rtr_status || 'Not Sent')}</strong></div>
          </div>
        `).join('')}
      </div>
      ${hasCritical ? '<div class="text-[11px] font-semibold text-rose-800">Warning: Same client par 90 days ke andar dobara submit karne se vendor compliance issue ho sakta hai.</div>' : ''}
    `;
    radarBox.classList.remove('hidden');
  }

  ['candidate_email', 'candidate_phone', 'candidate_name', 'mandate_id'].forEach(field => {
    const el = form.elements[field];
    if (el) {
      el.addEventListener('input', runDuplicateCheck);
      el.addEventListener('change', runDuplicateCheck);
    }
  });
  form.addEventListener('reset', () => {
    setTimeout(() => { radarBox.classList.add('hidden'); radarBox.innerHTML = ''; }, 20);
  });
};
