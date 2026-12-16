// SI IT Consulting — AI Boolean & Sourcing Kit (Gemini 3.8 Flash + Local Fallback)
(function () {
  let cfg = null;
  let lastKit = null;

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function buildLocalFallbackKit(roleTitle, location, market, jdText, recruiterName) {
    const title = roleTitle || 'Technical Specialist';
    const loc = location || market || 'USA';
    const primaryCity = loc.split(',')[0].replace(/\(.*?\)/g, '').trim() || 'USA';

    // Pull comma-separated skills or meaningful phrases
    const skillLineMatch = String(jdText || '').match(/(?:must-have skills|core skills|skills)\s*:\s*([^\n]+)/i);
    let skills = [];
    if (skillLineMatch && skillLineMatch[1]) {
      skills = skillLineMatch[1].split(/[,;|]+/).map(s => s.trim()).filter(s => s.length >= 2 && s.length <= 36);
    }
    if (!skills.length) {
      skills = String(jdText || '')
        .split(/[,;\n•]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 2 && s.length <= 32)
        .slice(0, 6);
    }
    if (!skills.length) skills = [title];

    const mustHave = skills.slice(0, 4);
    const goodHave = skills.slice(4, 7);
    const top3Or = mustHave.slice(0, 3).map(s => `"${s}"`).join(' OR ');

    const linkedinNative = `("${title}") AND (${top3Or}) NOT Recruiter`;
    const googleXray = `site:[linkedin.com/in/](https://linkedin.com/in/) ("${title}") (${top3Or}) ("${primaryCity}") -recruiter`;
    const diceNaukriBoolean = `(${mustHave.slice(0, 2).map(s => `"${s}"`).join(' AND ')}) ${mustHave.length > 2 ? 'AND (' + mustHave.slice(2).map(s => `"${s}"`).join(' OR ') + ')' : ''}`.trim();

    return {
      mustHaveSkills: mustHave,
      goodToHaveSkills: goodHave,
      linkedinNative,
      linkedinLocationFilter: `${loc} (select nearest metro/state under LinkedIn People -> Locations)`,
      googleXray,
      diceNaukriBoolean,
      screeningQuestions: [
        `1. Walk me through your hands-on experience in ${mustHave[0] || title} — what deliverables did you directly own?`,
        `2. Describe a real issue, defect, or escalation you solved using ${mustHave[1] || mustHave[0] || 'your core tools'}.`,
        `3. What standards, documentation, or quality/compliance workflows did you follow in your last role?`,
        `4. Are you comfortable with the location/work mode (${loc}) and expected start timeline?`,
        `5. Confirm your work authorization / notice period and expected hourly rate or CTC.`
      ],
      outreachMessage: `Hi [First Name],\n\nCame across your background in ${mustHave.slice(0, 3).join(', ')}. We are hiring for a priority ${title} role (${loc}) with fast client feedback.\n\nAre you open to a quick 10-minute call today or tomorrow?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`
    };
  }

  function renderShell() {
    const mount = document.getElementById(cfg.containerId);
    if (!mount) return;

    mount.innerHTML = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">AI Global Sourcing Copilot</div>
            <h2 class="font-display text-lg font-bold text-corp-navy mt-0.5">AI Boolean Builder &amp; Screening Kit (IT + Non-IT)</h2>
            <p class="text-xs text-slate-500 mt-0.5">Select any active mandate or paste any JD (US IT, Dubai BIM/EPC, Manufacturing, Healthcare, India) to generate Native LinkedIn Boolean, 1-Click Google X-Ray, and domain screening questions.</p>
          </div>
          <span id="abEngineBadge" class="px-3 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">Gemini AI Ready</span>
        </div>

        <div class="grid lg:grid-cols-12 gap-5 text-xs">
          <!-- LEFT INPUTS -->
          <div class="lg:col-span-5 space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Load From Active Mandate (Optional)</label>
              <select id="abMandateSelect" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal">
                <option value="">-- Custom JD / Select Active Mandate --</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Role Title *</label>
                <input id="abTitle" type="text" placeholder="e.g., Quality Control Technician" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700 mb-1">Target Location *</label>
                <input id="abLoc" type="text" placeholder="e.g., Findlay, PA" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
              </div>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Market</label>
              <select id="abMarket" class="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-corp-teal">
                <option value="USA">USA</option>
                <option value="Dubai">Dubai / UAE</option>
                <option value="India">India</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold text-slate-700 mb-1">Job Description / Must-Have Skills *</label>
              <textarea id="abJdInput" rows="7" placeholder="Paste full JD or core skills here..." class="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal"></textarea>
            </div>
            <button type="button" id="abGenBtn" class="w-full py-2.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold shadow-sm transition">
              Generate AI Boolean &amp; Screening Kit
            </button>
          </div>

          <!-- RIGHT OUTPUT -->
          <div id="abOutput" class="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div class="text-slate-400 text-center py-16 space-y-1.5">
              <div class="font-semibold text-slate-500">Pick a mandate or paste any JD on the left</div>
              <div class="text-[11px]">Click <strong>Generate AI Boolean &amp; Screening Kit</strong> to get 1-click Google X-Ray &amp; Native LinkedIn strings.</div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('abMandateSelect').addEventListener('change', (e) => fillFromMandate(e.target.value, false));
    document.getElementById('abGenBtn').addEventListener('click', runGeneration);
    populateMandates();
  }

  function populateMandates() {
    const sel = document.getElementById('abMandateSelect');
    if (!sel || !cfg || !cfg.getMandates) return;
    const list = cfg.getMandates() || [];
    const current = sel.value;
    sel.innerHTML = `<option value="">-- Custom JD / Select Active Mandate --</option>` +
      list.map(m => `<option value="${esc(m.id)}">${esc(m.id)} — ${esc(m.title)} (${esc(m.market)})</option>`).join('');
    if (current) sel.value = current;
  }

  function fillFromMandate(mandateId, autoRun) {
    if (!mandateId || !cfg || !cfg.getMandates) return;
    const m = (cfg.getMandates() || []).find(x => x.id === mandateId);
    if (!m) return;

    const sel = document.getElementById('abMandateSelect');
    if (sel) sel.value = m.id;
    document.getElementById('abTitle').value = m.title || '';
    document.getElementById('abLoc').value = m.location || m.market || '';
    document.getElementById('abMarket').value = ['USA', 'Dubai', 'India'].includes(m.market) ? m.market : 'USA';

    const skills = Array.isArray(m.skills) ? m.skills.join(', ') : (m.skills || '');
    document.getElementById('abJdInput').value =
      `Role: ${m.title}\nClient: ${m.client}\nDivision: ${m.division} (${m.market})\nLocation: ${m.location}\nBudget: ${m.rate}\nCore Skills: ${skills}${m.market_pulse ? '\nDetails: ' + m.market_pulse : ''}`;

    if (autoRun) runGeneration();
  }

  async function runGeneration() {
    const roleTitle = document.getElementById('abTitle').value.trim();
    const location = document.getElementById('abLoc').value.trim();
    const market = document.getElementById('abMarket').value;
    const jdText = document.getElementById('abJdInput').value.trim();

    if (!roleTitle && !jdText) return alert('Please select a mandate or enter a Role Title / JD first.');

    const btn = document.getElementById('abGenBtn');
    const badge = document.getElementById('abEngineBadge');
    const out = document.getElementById('abOutput');

    btn.disabled = true;
    btn.textContent = 'Generating with Gemini AI...';
    badge.textContent = 'Running Gemini AI...';
    badge.className = 'px-3 py-1 rounded-lg bg-sky-50 border border-sky-200 text-corp-teal text-[11px] font-semibold';
    out.innerHTML = `
      <div class="py-16 text-center space-y-2">
        <div class="inline-block w-6 h-6 border-2 border-corp-teal border-t-transparent rounded-full animate-spin"></div>
        <div class="text-xs font-semibold text-corp-navy">Building Native LinkedIn &amp; Google X-Ray Strings...</div>
        <div class="text-[11px] text-slate-400">Extracting domain synonyms, exact filters &amp; 5 tailored screening questions</div>
      </div>`;

    const me = cfg.getUser ? cfg.getUser() : null;
    const recruiterName = me ? me.full_name : 'SI IT Talent Desk';

    let mode = 'fallback';
    let modelName = 'Local Fallback';
    let kit = null;

    try {
      const resp = await fetch('/api/boolean-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleTitle, location, market, jdText, recruiterName })
      });
      const data = await resp.json();
      if (data && data.mode === 'gemini' && data.kit) {
        mode = 'gemini';
        modelName = data.model || 'gemini-3.8-flash';
        kit = data.kit;
      } else {
        kit = buildLocalFallbackKit(roleTitle, location, market, jdText, recruiterName);
      }
    } catch {
      kit = buildLocalFallbackKit(roleTitle, location, market, jdText, recruiterName);
    }

    lastKit = kit;
    btn.disabled = false;
    btn.textContent = 'Generate AI Boolean & Screening Kit';

    badge.textContent = mode === 'gemini' ? `Gemini AI Active (${modelName})` : 'Local Fallback Mode';
    badge.className = mode === 'gemini'
      ? 'px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold'
      : 'px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold';

    renderKit(kit);
  }

  function renderKit(kit) {
    const out = document.getElementById('abOutput');
    const googleUrl = `[https://www.google.com/search?q=$](https://www.google.com/search?q=$){encodeURIComponent(kit.googleXray || '')}`;
    const linkedinUrl = `[https://www.linkedin.com/search/results/people/?keywords=$](https://www.linkedin.com/search/results/people/?keywords=$){encodeURIComponent(kit.linkedinNative || '')}`;

    out.innerHTML = `
      <!-- Extracted Skill Pills -->
      <div class="flex flex-wrap gap-1.5">
        ${(kit.mustHaveSkills || []).map(s => `<span class="px-2 py-0.5 rounded bg-corp-navy text-white text-[10px] font-semibold">Must: ${esc(s)}</span>`).join('')}
        ${(kit.goodToHaveSkills || []).map(s => `<span class="px-2 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">Good: ${esc(s)}</span>`).join('')}
      </div>

      <!-- 1. NATIVE LINKEDIN SEARCH BAR -->
      <div class="p-3.5 rounded-xl bg-white border-2 border-sky-200 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong class="text-[11px] uppercase tracking-wider text-corp-navy">1. Native LinkedIn Search String</strong>
            <span class="text-[10px] text-slate-400 ml-1">(Paste directly in LinkedIn search bar)</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" onclick="window.__abCopy('linkedinNative', this)" class="px-3 py-1.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white text-[11px] font-semibold transition">Copy Native LinkedIn String</button>
            <a href="${esc(linkedinUrl)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-corp-navy text-[11px] font-semibold transition">Open in LinkedIn &rarr;</a>
          </div>
        </div>
        <code class="block p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-800 break-words font-mono">${esc(kit.linkedinNative)}</code>
        <div class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
          <strong>Apply LinkedIn Location Filter:</strong> ${esc(kit.linkedinLocationFilter || 'Set target city/state under People -> Locations')}
        </div>
      </div>

      <!-- 2. GOOGLE X-RAY SEARCH -->
      <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong class="text-[11px] uppercase tracking-wider text-corp-teal">2. Google X-Ray Search</strong>
            <span class="text-[10px] text-slate-400 ml-1">(No LinkedIn license needed &bull; &lt;28 words)</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <a href="${esc(googleUrl)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition">Open in Google X-Ray &rarr;</a>
            <button type="button" onclick="window.__abCopy('googleXray', this)" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-corp-navy text-[11px] font-semibold transition">Copy X-Ray</button>
          </div>
        </div>
        <code class="block p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 break-words font-mono">${esc(kit.googleXray)}</code>
      </div>

      <!-- 3. DICE / NAUKRI / MONSTER BOOLEAN -->
      <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
        <div class="flex justify-between items-center">
          <strong class="text-[10px] uppercase tracking-wider text-slate-600">3. Dice / Naukri / Monster / Indeed Boolean</strong>
          <button type="button" onclick="window.__abCopy('diceNaukriBoolean', this)" class="text-[11px] font-semibold text-corp-navy hover:underline">Copy</button>
        </div>
        <code class="block text-[11px] text-slate-700 break-words font-mono">${esc(kit.diceNaukriBoolean)}</code>
      </div>

      <!-- 4. 5 DOMAIN SCREENING QUESTIONS -->
      <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
        <div class="flex justify-between items-center">
          <strong class="text-[10px] uppercase tracking-wider text-corp-navy">4. 5 Domain-Specific Screening Questions</strong>
          <button type="button" onclick="window.__abCopy('screeningQuestions', this)" class="text-[11px] font-semibold text-corp-navy hover:underline">Copy Qs</button>
        </div>
        <ul class="space-y-1 text-[11px] text-slate-700">
          ${(kit.screeningQuestions || []).map(q => `<li>${esc(q)}</li>`).join('')}
        </ul>
      </div>

      <!-- 5. OUTREACH MESSAGE -->
      <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
        <div class="flex justify-between items-center">
          <strong class="text-[10px] uppercase tracking-wider text-corp-navy">5. Candidate Outreach Note (InMail / WhatsApp / Email)</strong>
          <button type="button" onclick="window.__abCopy('outreachMessage', this)" class="text-[11px] font-semibold text-corp-navy hover:underline">Copy Note</button>
        </div>
        <pre class="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">${esc(kit.outreachMessage)}</pre>
      </div>
    `;
  }

  window.__abCopy = function (field, btn) {
    if (!lastKit) return;
    const raw = Array.isArray(lastKit[field]) ? lastKit[field].join('\n') : String(lastKit[field] || '');
    navigator.clipboard.writeText(raw).then(() => {
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1500);
    });
  };

  window.initAiBooleanKit = function (config) {
    cfg = config;
    renderShell();
  };

  window.refreshAiBooleanMandates = function () {
    populateMandates();
  };

  window.loadMandateIntoBoolean = function (mandateId) {
    populateMandates();
    fillFromMandate(mandateId, true);
  };
})();
