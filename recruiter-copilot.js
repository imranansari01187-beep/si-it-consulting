// SI IT Consulting — AI Call-Notes/Voice Auto-Fill & Multi-Channel Outreach + Objection Copilot
(function () {
  let cfg = null;
  let activeModalTab = 'outreach';
  let speechRec = null;
  let isRecording = false;
  let lastKit = null;
  let lastRebuttal = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));

  function getMandates() {
    return cfg && typeof cfg.getMandates === 'function' ? (cfg.getMandates() || []) : [];
  }

  function getUser() {
    return cfg && typeof cfg.getUser === 'function' ? cfg.getUser() : null;
  }

  function findMandate(id) {
    if (!id) return null;
    return getMandates().find(m => String(m.id) === String(id)) || null;
  }

  // =========================================================================
  // PART 1: AI CALL-NOTES & VOICE AUTO-FILL INSIDE CANDIDATE FORM
  // =========================================================================
  function injectSmartFillBanner() {
    if (!cfg || !cfg.formId) return;
    const form = document.getElementById(cfg.formId);
    if (!form || document.getElementById('siCopilotSmartFillBox')) return;

    const SpeechAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    const box = document.createElement('div');
    box.id = 'siCopilotSmartFillBox';
    box.className = 'p-3.5 rounded-xl bg-gradient-to-r from-sky-50 via-indigo-50/70 to-emerald-50/60 border border-sky-200 space-y-2.5';
    box.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="px-2 py-0.5 rounded bg-[#0F2156] text-white text-[10px] font-bold uppercase tracking-wider">AI Smart Fill</span>
          <span class="text-[11px] font-bold text-[#0F2156]">Paste Rough Notes or Speak (English / Hinglish)</span>
        </div>
        <div class="flex items-center gap-1.5">
          ${SpeechAPI ? `
            <button type="button" id="siVoiceMicBtn" onclick="window.siToggleVoiceNotes()" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-[#0F2156] text-[11px] font-semibold transition">
              <span id="siVoiceDot" class="w-2 h-2 rounded-full bg-slate-400"></span>
              <span id="siVoiceLabel">Speak Call Notes</span>
            </button>
          ` : ''}
          <button type="button" onclick="window.siClearSmartNotes()" class="px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-500 hover:text-slate-800">Clear</button>
        </div>
      </div>
      <textarea id="siSmartRawNotes" rows="2" placeholder="e.g., Rahul Sharma, Dallas TX, H1B C2C $72/hr, 2 weeks notice, AWS aur Terraform solid hai (8/10), K8s thoda basic hai, 1 competing offer pipeline mein hai..." class="w-full px-3 py-2 text-xs bg-white border border-sky-200 rounded-lg focus:ring-2 focus:ring-[#0E7490]/30 focus:border-[#0E7490] focus:outline-none"></textarea>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span id="siSmartFillStatus" class="text-[11px] text-slate-600">Auto-fills Rate, Work Auth, Skills, Ratings, Joining Risk &amp; Blind Note.</span>
        <button type="button" id="siSmartFillBtn" onclick="window.siRunSmartFill()" class="px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0F2156] text-white text-[11px] font-semibold shadow-sm transition">
          Auto-Fill Form Fields
        </button>
      </div>
    `;
    form.insertBefore(box, form.firstChild);
  }

  window.siClearSmartNotes = function () {
    const ta = document.getElementById('siSmartRawNotes');
    if (ta) ta.value = '';
    const st = document.getElementById('siSmartFillStatus');
    if (st) st.textContent = 'Auto-fills Rate, Work Auth, Skills, Ratings, Joining Risk & Blind Note.';
  };

  window.siToggleVoiceNotes = function () {
    const SpeechAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechAPI) return alert('Voice dictation is supported in Chrome and Edge browsers.');

    const dot = document.getElementById('siVoiceDot');
    const lbl = document.getElementById('siVoiceLabel');
    const btn = document.getElementById('siVoiceMicBtn');
    const ta = document.getElementById('siSmartRawNotes');

    if (isRecording && speechRec) {
      try { speechRec.stop(); } catch {}
      return;
    }

    speechRec = new SpeechAPI();
    speechRec.lang = 'en-IN';
    speechRec.continuous = true;
    speechRec.interimResults = true;

    const baseText = ta && ta.value.trim() ? ta.value.trim() + ' ' : '';

    speechRec.onstart = () => {
      isRecording = true;
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-rose-500 animate-ping';
      if (lbl) lbl.textContent = 'Listening... (Click Stop)';
      if (btn) btn.classList.add('border-rose-400', 'bg-rose-50', 'text-rose-700');
    };

    speechRec.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      if (ta) ta.value = (baseText + transcript).trim();
    };

    speechRec.onerror = (ev) => {
      const st = document.getElementById('siSmartFillStatus');
      if (st) st.textContent = 'Mic error: ' + (ev.error || 'check browser microphone permission');
    };

    speechRec.onend = () => {
      isRecording = false;
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-slate-400';
      if (lbl) lbl.textContent = 'Speak Call Notes';
      if (btn) btn.classList.remove('border-rose-400', 'bg-rose-50', 'text-rose-700');
    };

    try { speechRec.start(); } catch {}
  };

  function setFieldIfValue(form, name, val) {
    if (!val || !form.elements[name]) return false;
    const el = form.elements[name];
    el.value = val;
    el.classList.add('ring-2', 'ring-emerald-400', 'bg-emerald-50/40');
    setTimeout(() => el.classList.remove('ring-2', 'ring-emerald-400', 'bg-emerald-50/40'), 2000);
    return true;
  }

  window.siRunSmartFill = async function () {
    const form = document.getElementById(cfg.formId);
    const raw = (document.getElementById('siSmartRawNotes')?.value || '').trim();
    const btn = document.getElementById('siSmartFillBtn');
    const st = document.getElementById('siSmartFillStatus');
    if (!raw) return alert('Pehle rough call notes paste karo ya Speak button se record karo.');
    if (isRecording && speechRec) { try { speechRec.stop(); } catch {} }

    const selMandateId = form?.elements['mandate_id']?.value || '';
    const m = findMandate(selMandateId);

    if (btn) { btn.disabled = true; btn.textContent = 'Extracting...'; }
    if (st) st.textContent = 'AI rough notes ko clean ATS fields mein convert kar raha hai...';

    try {
      const resp = await fetch('/api/recruiter-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'parse_notes',
          rawNotes: raw,
          roleTitle: m?.title || '',
          market: m?.market || 'USA',
          location: m?.location || '',
          rate: m?.rate || '',
          engagementType: m?.engagement_type || '',
          workAuth: m?.work_auth || '',
          skills: Array.isArray(m?.skills) ? m.skills.join(', ') : (m?.skills || '')
        })
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.parsed) {
        throw new Error(data?.message || 'Could not parse notes.');
      }

      const p = data.parsed;
      let count = 0;
      ['candidate_name', 'candidate_email', 'candidate_phone', 'location', 'work_auth', 'expected_rate', 'skills', 'skill_ratings', 'joining_risk', 'risk_notes', 'notes'].forEach(k => {
        if (setFieldIfValue(form, k, p[k])) count++;
      });

      if (st) {
        st.innerHTML = `<span class="text-emerald-800 font-semibold">Auto-filled ${count} fields (${esc(data.model)}) • Joining Risk: ${esc(p.joining_risk || 'Green')}</span>`;
      }
    } catch (err) {
      if (st) st.innerHTML = `<span class="text-rose-700 font-semibold">${esc(err.message || 'Smart Fill failed.')}</span>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Auto-Fill Form Fields'; }
    }
  };

  // =========================================================================
  // PART 2: MULTI-CHANNEL OUTREACH & LIVE OBJECTION COPILOT MODAL
  // =========================================================================
  function ensureOutreachModalDom() {
    if (document.getElementById('siOutreachCopilotModal')) return;

    const modal = document.createElement('div');
    modal.id = 'siOutreachCopilotModal';
    modal.className = 'fixed inset-0 z-50 hidden bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-5xl w-full max-h-[94vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <!-- Header -->
        <div class="px-5 py-3.5 bg-[#0B1638] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-emerald-400/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">AI Outreach &amp; Objection Copilot</span>
              <span id="siCopilotModelBadge" class="px-2 py-0.5 rounded bg-white/10 text-sky-300 text-[10px] font-semibold">Ready</span>
            </div>
            <div id="siCopilotHeaderTitle" class="text-sm sm:text-base font-bold text-white truncate mt-0.5">Multi-Channel Pitch &amp; Live Rebuttals</div>
          </div>
          <button type="button" onclick="window.closeOutreachCopilot()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none">&times;</button>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto bg-slate-50/70 p-5 space-y-5 text-xs">
          <!-- Shared Mandate Context Selector -->
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div class="grid sm:grid-cols-3 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Load Active Mandate</label>
                <select id="siOutMandateSelect" onchange="window.siSyncOutreachMandate(this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"></select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Role Title *</label>
                <input id="siOutRole" type="text" placeholder="e.g., Senior AWS DevOps Engineer" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Rate / Budget</label>
                <input id="siOutRate" type="text" placeholder="e.g., $75/hr C2C or 20 LPA" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div class="grid sm:grid-cols-4 gap-3">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Market</label>
                <select id="siOutMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="USA">USA</option>
                  <option value="Dubai / UAE">Dubai / UAE</option>
                  <option value="India">India</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Location / Hybrid</label>
                <input id="siOutLocation" type="text" placeholder="e.g., Austin, TX (Hybrid)" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Engagement Terms</label>
                <input id="siOutEng" type="text" placeholder="e.g., W2 • C2C • 1099 • C2H" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Work Auth</label>
                <input id="siOutAuth" type="text" placeholder="e.g., USC, GC, H1B" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Core Skills</label>
              <input id="siOutSkills" type="text" placeholder="e.g., AWS, Kubernetes, Terraform, Python" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <!-- Mode Switcher -->
          <div class="flex flex-wrap gap-2">
            <button type="button" id="siCopTab-outreach" onclick="window.siSwitchCopilotTab('outreach')" class="px-4 py-2 rounded-lg bg-[#0F2156] text-white font-semibold transition">1. Multi-Channel Outreach Kit</button>
            <button type="button" id="siCopTab-rebuttal" onclick="window.siSwitchCopilotTab('rebuttal')" class="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition">2. Live Objection Rebuttal</button>
          </div>

          <!-- PANEL A: MULTI-CHANNEL OUTREACH -->
          <div id="siCopPanel-outreach" class="space-y-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
              <div class="flex-1 min-w-[160px]">
                <label class="block font-semibold text-slate-700 mb-1">Candidate Name (Optional)</label>
                <input id="siOutCandName" type="text" placeholder="e.g., Rahul" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div class="flex-[2] min-w-[220px]">
                <label class="block font-semibold text-slate-700 mb-1">Personalization Hook (Optional — Company / Project / Skill)</label>
                <input id="siOutCandHook" type="text" placeholder="e.g., AWS EKS migration work at Deloitte" class="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <button type="button" id="siGenOutreachBtn" onclick="window.siGenerateOutreachKit()" class="px-5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0F2156] text-white font-semibold shadow-sm transition">
                Generate Full Outreach Kit
              </button>
            </div>
            <div id="siOutreachResults" class="space-y-4">
              <div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
                Select a mandate above and click <strong>Generate Full Outreach Kit</strong> to get LinkedIn Connect, InMail, Cold Email, WhatsApp/SMS &amp; Follow-up Bumps.
              </div>
            </div>
          </div>

          <!-- PANEL B: LIVE OBJECTION REBUTTAL -->
          <div id="siCopPanel-rebuttal" class="hidden space-y-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div class="text-[11px] font-bold uppercase tracking-wider text-[#0F2156]">Quick-Click Common Candidate Objections</div>
              <div class="flex flex-wrap gap-1.5">
                ${[
                  'Rate is too low — I want $15/hr more',
                  'I only work 100% Remote, no onsite/hybrid',
                  'I only do C2C, cannot work on W2',
                  'I have a 90-day notice period and no buyout',
                  'I already have a competing offer in hand',
                  'Share the end client name before I send my resume'
                ].map(obj => `<button type="button" onclick="window.siPickObjection(${JSON.stringify(obj)})" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-sky-50 hover:border-sky-300 border border-slate-200 text-slate-700 text-[11px] font-medium transition">${esc(obj)}</button>`).join('')}
              </div>
              <div class="flex flex-wrap gap-2 pt-1">
                <input id="siObjectionInput" type="text" placeholder="Or type what the candidate just said on call / WhatsApp..." class="flex-1 min-w-[240px] px-3 py-2 border border-slate-300 rounded-lg" />
                <button type="button" id="siGenRebuttalBtn" onclick="window.siGenerateRebuttal()" class="px-5 py-2 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white font-semibold transition">
                  Generate Smart Reply
                </button>
              </div>
            </div>
            <div id="siRebuttalResults">
              <div class="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-400">
                Pick any objection above or type the candidate's pushback to get a live call script + copy-paste reply.
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeOutreachCopilot();
    });

    document.body.appendChild(modal);
  }

  function copyCardText(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = old; }, 1500);
    });
  }

  window.siCopyOutreachField = function (fieldKey, btn) {
    if (!lastKit) return;
    let txt = '';
    if (fieldKey === 'coldEmail') {
      txt = `Subject: ${lastKit.coldEmail?.subject || ''}\n\n${lastKit.coldEmail?.body || ''}`;
    } else {
      txt = lastKit[fieldKey] || '';
    }
    copyCardText(txt, btn);
  };

  window.siCopyRebuttalField = function (fieldKey, btn) {
    if (!lastRebuttal) return;
    copyCardText(lastRebuttal[fieldKey] || '', btn);
  };

  window.siSwitchCopilotTab = function (tab) {
    activeModalTab = tab;
    ['outreach', 'rebuttal'].forEach(t => {
      const btn = document.getElementById('siCopTab-' + t);
      const panel = document.getElementById('siCopPanel-' + t);
      if (btn) {
        btn.className = t === tab
          ? 'px-4 py-2 rounded-lg bg-[#0F2156] text-white font-semibold transition'
          : 'px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition';
      }
      if (panel) panel.classList.toggle('hidden', t !== tab);
    });
  };

  window.siSyncOutreachMandate = function (mandateId) {
    const m = findMandate(mandateId);
    if (!m) return;
    document.getElementById('siOutRole').value = m.title || '';
    document.getElementById('siOutRate').value = m.rate || '';
    document.getElementById('siOutLocation').value = m.location || '';
    document.getElementById('siOutEng').value = m.engagement_type || '';
    document.getElementById('siOutAuth').value = m.work_auth || '';
    document.getElementById('siOutSkills').value = Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || '');
    const mktSel = document.getElementById('siOutMarket');
    if (/india/i.test(m.market || '')) mktSel.value = 'India';
    else if (/dubai|uae/i.test(m.market || '')) mktSel.value = 'Dubai / UAE';
    else mktSel.value = 'USA';
    document.getElementById('siCopilotHeaderTitle').textContent = `${m.id} • ${m.title}`;
  };

  window.openOutreachCopilot = function (mandateId = '', defaultTab = 'outreach') {
    ensureOutreachModalDom();
    const list = getMandates();
    const sel = document.getElementById('siOutMandateSelect');
    sel.innerHTML = `<option value="">-- Custom / Manual Role --</option>` +
      list.map(m => `<option value="${esc(m.id)}">${esc(m.id)} (${esc(m.market)}) — ${esc(m.title)}</option>`).join('');

    const targetId = mandateId || (list[0] ? list[0].id : '');
    if (targetId) {
      sel.value = targetId;
      window.siSyncOutreachMandate(targetId);
    }

    window.siSwitchCopilotTab(defaultTab);
    document.getElementById('siOutreachCopilotModal').classList.remove('hidden');
  };

  window.closeOutreachCopilot = function () {
    const modal = document.getElementById('siOutreachCopilotModal');
    if (modal) modal.classList.add('hidden');
  };

  window.siGenerateOutreachKit = async function () {
    const roleTitle = (document.getElementById('siOutRole')?.value || '').trim();
    if (!roleTitle) return alert('Role Title daalo pehle.');

    const btn = document.getElementById('siGenOutreachBtn');
    const out = document.getElementById('siOutreachResults');
    const m = findMandate(document.getElementById('siOutMandateSelect')?.value || '');
    const user = getUser();

    btn.disabled = true; btn.textContent = 'Generating...';
    document.getElementById('siCopilotModelBadge').textContent = 'Drafting...';
    out.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3"><div class="w-8 h-8 border-4 border-[#0E7490] border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Drafting high-reply multi-channel scripts...</div></div>`;

    try {
      const resp = await fetch('/api/recruiter-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'outreach_kit',
          mandateId: m?.id || '',
          clientName: m?.client || '',
          roleTitle,
          market: document.getElementById('siOutMarket').value,
          location: document.getElementById('siOutLocation').value.trim(),
          rate: document.getElementById('siOutRate').value.trim(),
          engagementType: document.getElementById('siOutEng').value.trim(),
          workAuth: document.getElementById('siOutAuth').value.trim(),
          skills: document.getElementById('siOutSkills').value.trim(),
          candidateName: document.getElementById('siOutCandName').value.trim(),
          candidateHook: document.getElementById('siOutCandHook').value.trim(),
          recruiterName: user?.full_name || 'SI IT Consulting Team'
        })
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.kit) throw new Error(data?.message || 'Outreach generation failed.');

      lastKit = data.kit;
      document.getElementById('siCopilotModelBadge').textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Template Kit';
      const connLen = (lastKit.linkedinConnect || '').length;

      out.innerHTML = `
        <div class="grid md:grid-cols-2 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div>
                <span class="font-bold text-[#0F2156] uppercase text-[10px]">1. LinkedIn Connection Note</span>
                <span class="ml-1.5 px-1.5 py-0.5 rounded ${connLen <= 300 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'} text-[10px] font-bold">${connLen}/300 chars</span>
              </div>
              <button type="button" onclick="window.siCopyOutreachField('linkedinConnect', this)" class="px-2.5 py-1 rounded bg-[#0F2156] hover:bg-[#0E7490] text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(lastKit.linkedinConnect)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-emerald-800 uppercase text-[10px]">2. WhatsApp / SMS Quick Pitch</span>
              <button type="button" onclick="window.siCopyOutreachField('whatsappSms', this)" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(lastKit.whatsappSms)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0E7490] uppercase text-[10px]">3. LinkedIn InMail / Direct DM</span>
              <button type="button" onclick="window.siCopyOutreachField('linkedinInmail', this)" class="px-2.5 py-1 rounded bg-[#0E7490] hover:bg-[#0F2156] text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(lastKit.linkedinInmail)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0F2156] uppercase text-[10px]">4. Cold Email (Subject + Body)</span>
              <button type="button" onclick="window.siCopyOutreachField('coldEmail', this)" class="px-2.5 py-1 rounded bg-[#0F2156] hover:bg-[#0E7490] text-white text-[10px] font-semibold">Copy Email</button>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div class="font-bold text-[#0F2156]">Subject: ${esc(lastKit.coldEmail?.subject)}</div>
              <div class="text-slate-700 whitespace-pre-line leading-relaxed pt-1 border-t border-slate-200">${esc(lastKit.coldEmail?.body)}</div>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-700 uppercase text-[10px]">5. Day-2 Follow-Up Bump</span>
              <button type="button" onclick="window.siCopyOutreachField('followUpDay2', this)" class="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2156] text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(lastKit.followUpDay2)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-slate-700 uppercase text-[10px]">6. Day-5 Polite Breakup Bump</span>
              <button type="button" onclick="window.siCopyOutreachField('followUpDay5', this)" class="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2156] text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">${esc(lastKit.followUpDay5)}</p>
          </div>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<div class="p-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">${esc(err.message || 'Failed to generate outreach.')}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Generate Full Outreach Kit';
    }
  };

  window.siPickObjection = function (txt) {
    const inp = document.getElementById('siObjectionInput');
    if (inp) inp.value = txt;
    window.siGenerateRebuttal();
  };

  window.siGenerateRebuttal = async function () {
    const objection = (document.getElementById('siObjectionInput')?.value || '').trim();
    if (!objection) return alert('Candidate ka objection type ya select karo.');

    const btn = document.getElementById('siGenRebuttalBtn');
    const out = document.getElementById('siRebuttalResults');
    btn.disabled = true; btn.textContent = 'Thinking...';
    document.getElementById('siCopilotModelBadge').textContent = 'Handling Objection...';
    out.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3"><div class="w-8 h-8 border-4 border-[#0F2156] border-t-transparent rounded-full animate-spin mx-auto"></div><div class="font-bold text-[#0F2156]">Crafting diplomatic negotiation response...</div></div>`;

    try {
      const resp = await fetch('/api/recruiter-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rebuttal',
          objection,
          roleTitle: document.getElementById('siOutRole').value.trim(),
          market: document.getElementById('siOutMarket').value,
          location: document.getElementById('siOutLocation').value.trim(),
          rate: document.getElementById('siOutRate').value.trim(),
          engagementType: document.getElementById('siOutEng').value.trim(),
          workAuth: document.getElementById('siOutAuth').value.trim(),
          skills: document.getElementById('siOutSkills').value.trim()
        })
      });
      const data = await resp.json();
      if (!data || !data.ok || !data.rebuttal) throw new Error(data?.message || 'Rebuttal generation failed.');

      lastRebuttal = data.rebuttal;
      document.getElementById('siCopilotModelBadge').textContent = data.mode === 'ai' ? `Live AI (${data.model})` : 'Playbook Reply';

      out.innerHTML = `
        <div class="grid md:grid-cols-2 gap-4">
          <div class="bg-white rounded-xl border border-slate-200 border-l-4 border-l-[#0E7490] p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#0E7490] uppercase text-[10px]">Say This Live on Call (Verbal Script)</span>
              <button type="button" onclick="window.siCopyRebuttalField('verbalScript', this)" class="px-2.5 py-1 rounded bg-[#0E7490] text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-sky-50/50 border border-sky-200 text-slate-800 whitespace-pre-line leading-relaxed font-medium">${esc(lastRebuttal.verbalScript)}</p>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 border-l-4 border-l-emerald-600 p-4 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-emerald-800 uppercase text-[10px]">Copy-Paste Written Reply (WhatsApp / Email)</span>
              <button type="button" onclick="window.siCopyRebuttalField('whatsappEmailReply', this)" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold">Copy</button>
            </div>
            <p class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 text-slate-800 whitespace-pre-line leading-relaxed">${esc(lastRebuttal.whatsappEmailReply)}</p>
          </div>

          <div class="md:col-span-2 bg-amber-50 rounded-xl border border-amber-200 p-4 space-y-1">
            <div class="font-bold text-amber-950 uppercase text-[10px]">Recruiter Tactical Angle (Internal Only)</div>
            <p class="text-amber-950 leading-relaxed">${esc(lastRebuttal.negotiationAngle)}</p>
          </div>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<div class="p-5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">${esc(err.message || 'Failed to generate rebuttal.')}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Generate Smart Reply';
    }
  };

  window.initRecruiterCopilot = function (config) {
    cfg = config || {};
    injectSmartFillBanner();
    ensureOutreachModalDom();
  };
})();
