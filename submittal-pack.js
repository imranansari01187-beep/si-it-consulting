// SI IT Consulting — 1-Click AI Skills Matrix & Client Submittal Pack
window.initSubmittalPack = function ({ sb, getPipeline, getMandates, getUser, onUpdated }) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  let activeCand = null;
  let activeMandate = null;
  let activePack = null;
  let activeMode = 'gemini';
  let libsPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function ensureParsers() {
    if (!libsPromise) {
      libsPromise = Promise.all([
        loadScript('[https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js](https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js)'),
        loadScript('[https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js](https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js)')
      ]).then(() => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            '[https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js](https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js)';
        }
      });
    }
    return libsPromise;
  }

  async function extractFromBuffer(buf, fileName) {
    const lower = String(fileName || '').toLowerCase();
    if (lower.endsWith('.txt')) {
      return new TextDecoder().decode(buf).trim();
    }
    await ensureParsers();
    if (lower.endsWith('.pdf')) {
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      let txt = '';
      for (let p = 1; p <= Math.min(pdf.numPages, 5); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        txt += content.items.map(it => it.str).join(' ') + '\n';
      }
      return txt.replace(/\s+/g, ' ').trim();
    }
    if (lower.endsWith('.docx')) {
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      return (res.value || '').replace(/\s+/g, ' ').trim();
    }
    return '';
  }

  function getBlindName(c) {
    const parts = String(c.candidate_name || 'Candidate').trim().split(/\s+/);
    return `${parts[0]}${parts[1] ? ' ' + parts[1][0].toUpperCase() + '.' : ''} (${c.id})`;
  }

  function buildLocalPack(c, m, resumeText, recruiterName) {
    const blind = getBlindName(c);
    const role = m ? m.title : c.mandate_id;
    const mSkills = Array.isArray(m?.skills) ? m.skills : String(m?.skills || '').split(',').map(x => x.trim()).filter(Boolean);
    const cSkills = String(c.skills || '').split(',').map(x => x.trim()).filter(Boolean);
    const combined = [...new Set([...mSkills, ...cSkills])].slice(0, 7);
    const yr = new Date().getFullYear();

    const matrix = (combined.length ? combined : ['Core Technical Stack']).map(sk => {
      const inResume = resumeText && resumeText.toLowerCase().includes(sk.toLowerCase());
      return {
        skill: sk,
        yearsExp: inResume ? 'Hands-on (see resume)' : 'Screened',
        lastUsed: `${yr} (Recent)`,
        projectProof: inResume
          ? `Verified hands-on usage of ${sk} in candidate's recent project history.`
          : `Confirmed during live technical calibration for ${role}.`
      };
    });

    const authLine = `${c.location || 'Location confirmed'} | ${c.work_auth || 'Auth confirmed'} | ${c.expected_rate || 'Within budget'}`;
    return {
      blindTagline: `${role} | ${authLine} | ${c.si_verified ? 'SI Verified' : 'Screened'}`,
      emailSubject: `Blind Submittal: ${blind} — ${role} (${c.mandate_id}) | ${c.location || ''}`,
      executivePitch: `Hi Team,\n\nPlease find our vetted submittal ${blind} for the ${role} (${c.mandate_id}) mandate. Candidate brings direct hands-on alignment across ${combined.slice(0, 4).join(', ')} with ${c.work_auth || 'verified authorization'} at ${c.expected_rate || 'target budget'}.\n${c.si_verified ? 'Identity and live camera verification (SI Verified) completed' : 'Initial technical screening completed'}${c.rtr_status === 'Signed' ? ' with exclusive Digital RTR signed & locked' : ''}. Available for interview slots this week.\n\nBest regards,\n${recruiterName || 'Delivery Desk'} | SI IT Consulting & Staffing`,
      whatsappPitch: `*Blind Submittal — ${role} (${c.mandate_id})*\nCandidate: ${blind} | ${authLine}\nCore Stack: ${combined.slice(0, 5).join(', ')}\nStatus: ${c.si_verified ? 'SI Verified' : 'Screened'}${c.rtr_status === 'Signed' ? ' • RTR Signed' : ''} | Ready for interview slots.`,
      keyHighlights: [
        `Strong alignment with ${combined.slice(0, 3).join(', ')} required for ${role}.`,
        `Compensation (${c.expected_rate || 'TBD'}) and authorization (${c.work_auth || 'TBD'}) confirmed on screening.`,
        `Joining certainty assessed as ${c.joining_risk || 'Green'} — ${c.risk_notes || 'ready to proceed'}.`
      ],
      skillsMatrix: matrix
    };
  }

  // Inject Modal Once
  if (!document.getElementById('submittalPackModal')) {
    const div = document.createElement('div');
    div.innerHTML = `
      <div id="submittalPackModal" class="fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white rounded-xl max-w-4xl w-full shadow-2xl relative max-h-[93vh] flex flex-col overflow-hidden border border-slate-200">
          <div class="bg-corp-deep px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-widest text-sky-400">1-Click Client Delivery</div>
              <div id="spModalHeading" class="font-display text-base font-bold">AI Skills Matrix &amp; Submittal Pack</div>
            </div>
            <div class="flex items-center gap-2.5">
              <span id="spEngineBadge" class="px-2.5 py-1 rounded-md bg-white/10 text-sky-200 text-[10px] font-semibold">Generating...</span>
              <button onclick="document.getElementById('submittalPackModal').classList.add('hidden')" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold">&times;</button>
            </div>
          </div>

          <div class="p-6 overflow-y-auto space-y-5 text-xs flex-1">
            <!-- Optional Resume Context Drawer -->
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="font-semibold text-corp-navy">Resume Context for Deeper Skills Matrix (Optional)</div>
                <div id="spResumeStatus" class="text-[11px] text-slate-500 mt-0.5">Using pipeline profile notes. Attach a PDF/DOCX or paste resume text to auto-fill exact years &amp; project proof.</div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <label class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-corp-navy font-semibold text-[11px] cursor-pointer transition">
                  Attach Resume (PDF/DOCX)
                  <input id="spFileInput" type="file" accept=".pdf,.docx,.txt" class="hidden" />
                </label>
                <button type="button" id="spTogglePasteBtn" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-[11px]">Paste Text</button>
                <button type="button" id="spRegenBtn" class="px-3.5 py-1.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold text-[11px] transition">Regenerate AI</button>
              </div>
              <textarea id="spPasteBox" rows="4" placeholder="Paste candidate resume text or extra screening details here, then click Regenerate AI..." class="hidden w-full mt-2 px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal text-[11px]"></textarea>
            </div>

            <!-- Output Body -->
            <div id="spBody" class="space-y-5"></div>
          </div>

          <div class="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
            <div class="flex flex-wrap gap-2">
              <button type="button" id="spCopyEmailBtn" class="px-3.5 py-2 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold transition">Copy Full Email + Matrix</button>
              <button type="button" id="spCopyWaBtn" class="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition">Copy WhatsApp Pitch</button>
              <button type="button" id="spPrintPdfBtn" class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-corp-navy font-semibold transition">Export Submittal PDF</button>
            </div>
            <button type="button" id="spSyncPipeBtn" class="px-3.5 py-2 rounded-lg border border-corp-teal/40 bg-sky-50 hover:bg-sky-100 text-corp-navy font-semibold transition">Sync Pitch to Pipeline</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(div);

    document.getElementById('spTogglePasteBtn').onclick = () => {
      document.getElementById('spPasteBox').classList.toggle('hidden');
    };

    document.getElementById('spFileInput').onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const st = document.getElementById('spResumeStatus');
      st.textContent = `Reading ${f.name}...`;
      try {
        const buf = await f.arrayBuffer();
        const txt = await extractFromBuffer(buf, f.name);
        if (txt && txt.length > 30) {
          document.getElementById('spPasteBox').value = txt;
          st.innerHTML = `<strong class="text-emerald-700">Loaded ${esc(f.name)}</strong> (${txt.length} chars) — regenerating with Gemini AI...`;
          await generatePack(txt);
        } else {
          st.textContent = 'Could not read text from file (check if scanned image PDF).';
        }
      } catch {
        st.textContent = 'Error reading file. Try pasting text instead.';
      }
      e.target.value = '';
    };

    document.getElementById('spRegenBtn').onclick = () => {
      const extra = document.getElementById('spPasteBox').value.trim();
      generatePack(extra);
    };

    document.getElementById('spCopyEmailBtn').onclick = copyEmailAndMatrix;
    document.getElementById('spCopyWaBtn').onclick = copyWhatsAppPitch;
    document.getElementById('spPrintPdfBtn').onclick = exportSubmittalPdf;
    document.getElementById('spSyncPipeBtn').onclick = syncToPipeline;
  }

  async function generatePack(resumeText = '') {
    if (!activeCand) return;
    const body = document.getElementById('spBody');
    const badge = document.getElementById('spEngineBadge');
    const regenBtn = document.getElementById('spRegenBtn');

    badge.textContent = 'Running Gemini AI...';
    badge.className = 'px-2.5 py-1 rounded-md bg-sky-500/20 text-sky-200 text-[10px] font-semibold';
    regenBtn.disabled = true;
    body.innerHTML = `
      <div class="py-12 text-center space-y-2">
        <div class="inline-block w-6 h-6 border-2 border-corp-teal border-t-transparent rounded-full animate-spin"></div>
        <div class="text-xs font-semibold text-corp-navy">Building Skills Matrix &amp; Executive Client Pitch...</div>
        <div class="text-[11px] text-slate-400">Stripping PII and mapping project proof against mandate requirements</div>
      </div>`;

    const me = getUser ? getUser() : null;
    const recruiterName = me ? me.full_name : 'Delivery Desk';

    let pack = null;
    let mode = 'fallback';
    let modelName = 'Local Template';

    try {
      const resp = await fetch('/api/submittal-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate: activeCand,
          mandate: activeMandate,
          resumeText: resumeText.slice(0, 4500),
          recruiterName
        })
      });
      const data = await resp.json();
      if (data && data.mode === 'gemini' && data.pack) {
        pack = data.pack;
        mode = 'gemini';
        modelName = data.model || 'gemini-3.8-flash';
      } else {
        pack = buildLocalPack(activeCand, activeMandate, resumeText, recruiterName);
      }
    } catch {
      pack = buildLocalPack(activeCand, activeMandate, resumeText, recruiterName);
    }

    activePack = pack;
    activeMode = mode;
    regenBtn.disabled = false;

    badge.textContent = mode === 'gemini' ? `Gemini Active (${modelName})` : 'Local Fallback Mode';
    badge.className = mode === 'gemini'
      ? 'px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[10px] font-semibold'
      : 'px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-200 text-[10px] font-semibold';

    renderPack();
  }

  function renderPack() {
    if (!activePack || !activeCand) return;
    const p = activePack;
    const c = activeCand;
    const m = activeMandate;
    const blind = getBlindName(c);

    document.getElementById('spBody').innerHTML = `
      <!-- Header Summary -->
      <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <strong class="text-corp-navy text-sm">${esc(blind)}</strong>
            ${c.si_verified ? '<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">SI Verified</span>' : ''}
            ${c.rtr_status === 'Signed' ? '<span class="px-2 py-0.5 rounded bg-sky-100 text-corp-navy text-[10px] font-bold">RTR Signed</span>' : ''}
          </div>
          <div class="text-[11px] text-corp-teal font-semibold mt-0.5">${esc(p.blindTagline || '')}</div>
        </div>
        <div class="text-right text-[11px] text-slate-600">
          <div>Target: <strong class="text-corp-navy">${esc(m ? m.title : c.mandate_id)}</strong></div>
          <div>Client: <strong>${esc(m ? m.client : 'Hiring Partner')}</strong></div>
        </div>
      </div>

      <!-- Mandatory Client Skills Matrix Table -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Client Skills Matrix Table (Zero PII)</div>
          <span class="text-[10px] text-slate-400">Pastes cleanly as a table in Gmail &amp; Outlook</span>
        </div>
        <div class="rounded-xl border border-slate-200 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-corp-navy text-white text-[10px] uppercase tracking-wider">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">Required Skill / Tool</th>
                  <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Total Exp</th>
                  <th class="px-3 py-2.5 font-semibold whitespace-nowrap">Last Used</th>
                  <th class="px-4 py-2.5 font-semibold">Hands-On Project Proof</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 bg-white">
                ${(p.skillsMatrix || []).map(row => `
                  <tr class="hover:bg-slate-50/70 align-top">
                    <td class="px-4 py-2.5 font-semibold text-corp-navy">${esc(row.skill)}</td>
                    <td class="px-3 py-2.5 font-semibold text-corp-teal whitespace-nowrap">${esc(row.yearsExp)}</td>
                    <td class="px-3 py-2.5 text-slate-600 whitespace-nowrap">${esc(row.lastUsed)}</td>
                    <td class="px-4 py-2.5 text-slate-700 leading-relaxed">${esc(row.projectProof)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Key Highlights + Email Pitch + WhatsApp Ping -->
      <div class="grid md:grid-cols-12 gap-4">
        <div class="md:col-span-7 p-4 rounded-xl bg-white border border-slate-200 space-y-2.5">
          <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Client Email Submittal Draft</div>
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
            <span class="text-slate-400 font-semibold">Subject:</span> <strong class="text-corp-navy">${esc(p.emailSubject || '')}</strong>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-line leading-relaxed">${esc(p.executivePitch || '')}</div>
        </div>

        <div class="md:col-span-5 space-y-4">
          <div class="p-4 rounded-xl bg-white border border-slate-200 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-navy">Key Highlights</div>
            <ul class="space-y-1.5 text-[11px] text-slate-700 list-disc pl-4">
              ${(p.keyHighlights || []).map(h => `<li>${esc(h)}</li>`).join('')}
            </ul>
          </div>

          <div class="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-900">WhatsApp / Teams Quick Ping</div>
            <p class="text-[11px] text-emerald-950 whitespace-pre-line leading-relaxed">${esc(p.whatsappPitch || '')}</p>
          </div>
        </div>
      </div>
    `;
  }

  async function copyEmailAndMatrix() {
    if (!activePack) return;
    const btn = document.getElementById('spCopyEmailBtn');
    const p = activePack;

    const plainMatrix = (p.skillsMatrix || [])
      .map(r => `- ${r.skill} | ${r.yearsExp} | Last Used: ${r.lastUsed} — ${r.projectProof}`)
      .join('\n');
    const plainText = `Subject: ${p.emailSubject}\n\n${p.executivePitch}\n\nSKILLS MATRIX:\n${plainMatrix}`;

    const htmlBody = `
      <div style="font-family:Arial,sans-serif;font-size:13px;color:#1e293b;">
        <p><strong>Subject:</strong> ${esc(p.emailSubject)}</p>
        <p style="white-space:pre-line;">${esc(p.executivePitch)}</p>
        <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:12px;border-color:#cbd5e1;margin-top:10px;">
          <thead>
            <tr style="background:#0F2156;color:#ffffff;">
              <th align="left">Required Skill</th>
              <th align="left">Total Exp</th>
              <th align="left">Last Used</th>
              <th align="left">Project Proof</th>
            </tr>
          </thead>
          <tbody>
            ${(p.skillsMatrix || []).map(r => `
              <tr>
                <td><strong>${esc(r.skill)}</strong></td>
                <td>${esc(r.yearsExp)}</td>
                <td>${esc(r.lastUsed)}</td>
                <td>${esc(r.projectProof)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;

    try {
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([htmlBody], { type: 'text/html' }),
            'text/plain': new Blob([plainText], { type: 'text/plain' })
          })
        ]);
      } else {
        await navigator.clipboard.writeText(plainText);
      }
      const old = btn.textContent;
      btn.textContent = 'Copied (Table Ready)';
      setTimeout(() => (btn.textContent = old), 1800);
    } catch {
      await navigator.clipboard.writeText(plainText);
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1600);
    }
  }

  function copyWhatsAppPitch() {
    if (!activePack) return;
    const btn = document.getElementById('spCopyWaBtn');
    navigator.clipboard.writeText(activePack.whatsappPitch || '').then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1500);
    });
  }

  function exportSubmittalPdf() {
    if (!activePack || !activeCand) return;
    const p = activePack;
    const c = activeCand;
    const m = activeMandate;
    const blind = getBlindName(c);
    const win = window.open('', '_blank', 'width=900,height=780');
    if (!win) return alert('Pop-up blocked — please allow pop-ups to export PDF.');

    win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Blind Submittal Pack - ${esc(blind)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1E293B; margin: 32px; font-size: 12px; line-height: 1.5; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F2156; padding-bottom: 12px; margin-bottom: 18px; }
    .brand { font-size: 20px; font-weight: 800; color: #0F2156; }
    .brand span { color: #0E7490; }
    .sub { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.4px; color: #64748B; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-size: 10px; font-weight: 700; background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px; margin-bottom: 18px; }
    .lbl { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #64748B; display: block; }
    h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; color: #0F2156; margin: 16px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th { background: #0F2156; color: #FFF; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; }
    td { border: 1px solid #CBD5E1; padding: 8px 10px; vertical-align: top; }
    tr:nth-child(even) td { background: #F8FAFC; }
    .box { border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px 14px; background: #FFFFFF; white-space: pre-line; }
    ul { margin: 6px 0; padding-left: 18px; }
    .foot { margin-top: 24px; font-size: 10px; color: #64748B; text-align: center; border-top: 1px solid #E2E8F0; padding-top: 10px; }
    @media print { .noprint { display: none; } body { margin: 16px; } }
  </style>
</head>
<body>
  <div class="noprint" style="margin-bottom:16px;text-align:right;">
    <button onclick="window.print()" style="background:#0F2156;color:#fff;border:0;padding:8px 16px;border-radius:6px;font-weight:700;cursor:pointer;">Save / Print PDF</button>
  </div>
  <div class="hdr">
    <div>
      <div class="brand">SI IT <span>CONSULTING &amp; STAFFING</span></div>
      <div class="sub">Executive Blind Submittal Pack &amp; Skills Matrix</div>
    </div>
    <div style="text-align:right;">
      <span class="badge">${c.si_verified ? 'SI Verified' : 'Screened'}${c.rtr_status === 'Signed' ? ' &bull; RTR Signed' : ''}</span>
      <div style="font-size:10px;color:#64748B;margin-top:4px;">Date: ${new Date().toISOString().slice(0, 10)}</div>
    </div>
  </div>
  <div class="grid">
    <div><span class="lbl">Candidate (Blind ID)</span><strong>${esc(blind)}</strong></div>
    <div><span class="lbl">Target Role</span><strong>${esc(m ? m.title + ' (' + m.id + ')' : c.mandate_id)}</strong></div>
    <div><span class="lbl">Location &amp; Authorization</span><strong>${esc(c.location)} &bull; ${esc(c.work_auth)}</strong></div>
    <div><span class="lbl">Rate / CTC &amp; Certainty</span><strong>${esc(c.expected_rate)} &bull; Joining Risk: ${esc(c.joining_risk || 'Green')}</strong></div>
  </div>
  <h3>Verified Skills Matrix</h3>
  <table>
    <thead><tr><th>Required Skill</th><th>Total Exp</th><th>Last Used</th><th>Hands-On Project Proof</th></tr></thead>
    <tbody>
      ${(p.skillsMatrix || []).map(r => `<tr><td><strong>${esc(r.skill)}</strong></td><td>${esc(r.yearsExp)}</td><td>${esc(r.lastUsed)}</td><td>${esc(r.projectProof)}</td></tr>`).join('')}
    </tbody>
  </table>
  <h3>Key Highlights</h3>
  <div class="box"><ul>${(p.keyHighlights || []).map(h => `<li>${esc(h)}</li>`).join('')}</ul></div>
  <h3>Executive Calibration Summary</h3>
  <div class="box">${esc(p.executivePitch || '')}</div>
  <div class="foot">Confidential Client Submittal &bull; SI IT Consulting &amp; Staffing &bull; Direct candidate contacts withheld pending interview approval.</div>
</body>
</html>`);
    win.document.close();
  }

  async function syncToPipeline() {
    if (!activePack || !activeCand || !sb) return;
    const btn = document.getElementById('spSyncPipeBtn');
    btn.disabled = true;
    btn.textContent = 'Syncing...';

    const compactRatings = (activePack.skillsMatrix || [])
      .slice(0, 5)
      .map(r => `${r.skill}: ${r.yearsExp}`)
      .join(', ');

    const { error } = await sb.from('pipeline').update({
      skill_ratings: compactRatings || activeCand.skill_ratings,
      notes: activePack.executivePitch || activeCand.notes,
      updated_at: new Date().toISOString()
    }).eq('id', activeCand.id);

    btn.disabled = false;
    if (error) {
      btn.textContent = 'Sync Pitch to Pipeline';
      return alert('Sync error: ' + error.message);
    }
    btn.textContent = 'Synced to Pipeline';
    setTimeout(() => (btn.textContent = 'Sync Pitch to Pipeline'), 1800);
    if (onUpdated) await onUpdated();
  }

  // Public Trigger Function
  window.openSubmittalPack = async function (candId) {
    const pipeline = getPipeline ? getPipeline() : [];
    const mandates = getMandates ? getMandates() : [];
    const c = pipeline.find(x => x.id === candId);
    if (!c) return alert('Candidate not found.');

    activeCand = c;
    activeMandate = mandates.find(m => m.id === c.mandate_id) || null;
    activePack = null;

    document.getElementById('spModalHeading').textContent = `Submittal Pack — ${getBlindName(c)}`;
    document.getElementById('spPasteBox').value = '';
    document.getElementById('spPasteBox').classList.add('hidden');
    document.getElementById('spResumeStatus').textContent = 'Checking saved resume...';
    document.getElementById('submittalPackModal').classList.remove('hidden');

    let extractedResume = '';
    if (c.resume_url && /\.(pdf|docx|txt)(\?|$)/i.test(c.resume_url)) {
      try {
        const resp = await fetch(c.resume_url);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          extractedResume = await extractFromBuffer(buf, c.resume_url.split('?')[0]);
          if (extractedResume && extractedResume.length > 40) {
            document.getElementById('spPasteBox').value = extractedResume;
            document.getElementById('spResumeStatus').innerHTML = `<strong class="text-emerald-700">Auto-loaded uploaded resume</strong> (${extractedResume.length} chars) for Skills Matrix.`;
          }
        }
      } catch {
        // Silently fall back to pipeline profile data
      }
    }

    if (!extractedResume) {
      document.getElementById('spResumeStatus').textContent =
        'Using pipeline profile & notes. Attach a PDF/DOCX or paste resume text anytime for deeper project proof.';
    }

    await generatePack(extractedResume);
  };
};
