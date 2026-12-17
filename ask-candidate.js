// SI IT Consulting — Interactive "Ask the Candidate" AI Drawer for Client Hiring Room
(function () {
  let cfg = null;
  let activeCandidateId = null;
  let sending = false;
  const chatStore = {}; // Keeps Q&A history per candidate during session

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function getBlindName(c) {
    const parts = String(c?.candidate_name || 'Candidate').trim().split(/\s+/).filter(Boolean);
    const first = parts[0] || 'Candidate';
    const lastInit = parts[1] ? `${parts[1][0].toUpperCase()}.` : '';
    return `${first} ${lastInit} (${c?.id || 'SI'})`.replace(/\s+/g, ' ').trim();
  }

  function ensureDrawerDom() {
    if (document.getElementById('siAskDrawerWrap')) return;

    const wrap = document.createElement('div');
    wrap.id = 'siAskDrawerWrap';
    wrap.className = 'fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex justify-end';
    wrap.innerHTML = `
      <div class="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col border-l border-slate-200">
        <!-- Header -->
        <div class="px-5 py-4 bg-[#0B1638] text-white flex items-start justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold uppercase tracking-wider">Ask the Candidate AI</span>
              <span id="askPdfBadge" class="hidden px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">Resume PDF Indexed</span>
            </div>
            <h3 id="askCandTitle" class="text-base font-bold text-white truncate mt-1">Candidate</h3>
            <p id="askCandMeta" class="text-[11px] text-slate-300 truncate"></p>
          </div>
          <button type="button" onclick="window.closeAskCandidate()" class="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-lg leading-none shrink-0">&times;</button>
        </div>

        <!-- Privacy & Quick Bar -->
        <div class="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <span class="text-slate-600">Fact-checked from resume &amp; screening notes &bull; <strong class="text-[#0F2156]">Blind Privacy Active</strong></span>
          <button type="button" id="askQuickApproveBtn" class="hidden px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition">Approve for Interview</button>
        </div>

        <!-- Chat Thread -->
        <div id="askChatBody" class="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/40 text-xs"></div>

        <!-- Quick Prompts -->
        <div id="askQuickChips" class="px-5 py-2.5 bg-white border-t border-slate-100 flex flex-wrap gap-1.5 shrink-0"></div>

        <!-- Input Bar -->
        <form id="askForm" class="p-4 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0">
          <input id="askInput" type="text" autocomplete="off" placeholder="Ask about projects, skills, rate, visa, notice period, or gaps..." class="flex-1 px-3.5 py-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20" />
          <button id="askSendBtn" type="submit" class="px-4 py-2.5 rounded-lg bg-[#0F2156] hover:bg-[#0E7490] text-white text-xs font-semibold transition shrink-0">Ask AI</button>
        </form>
      </div>
    `;

    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) window.closeAskCandidate();
    });

    document.body.appendChild(wrap);

    document.getElementById('askForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('askInput');
      const q = input.value.trim();
      if (!q || sending) return;
      input.value = '';
      askQuestion(q);
    });
  }

  function findActiveCandidate() {
    if (!cfg || !cfg.getCandidates) return null;
    return (cfg.getCandidates() || []).find(c => String(c.id) === String(activeCandidateId)) || null;
  }

  function renderQuickChips(customSuggestions) {
    const box = document.getElementById('askQuickChips');
    if (!box) return;
    const defaults = [
      'Summarize top 3 projects & hands-on experience',
      'Confirm rate, work auth & joining timeline',
      'Any skill gaps or risks vs our mandate?',
      'Why is this candidate shortlisted?'
    ];
    const items = (Array.isArray(customSuggestions) && customSuggestions.length) ? customSuggestions : defaults;
    box.innerHTML = items.map(q => `
      <button type="button" data-q="${esc(q)}" class="ask-chip px-2.5 py-1 rounded-full bg-slate-100 hover:bg-sky-100 text-[#0F2156] border border-slate-200 text-[11px] font-medium transition text-left">
        ${esc(q)}
      </button>
    `).join('');

    box.querySelectorAll('.ask-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!sending) askQuestion(btn.getAttribute('data-q'));
      });
    });
  }

  function renderThread() {
    const body = document.getElementById('askChatBody');
    const c = findActiveCandidate();
    if (!body || !c) return;

    const history = chatStore[c.id] || [];
    const blindName = getBlindName(c);

    if (!history.length) {
      body.innerHTML = `
        <div class="p-4 rounded-xl bg-white border border-slate-200 shadow-sm space-y-2">
          <div class="font-bold text-[#0F2156] text-xs">Skip reading long PDFs — interrogate ${esc(blindName)}'s profile directly.</div>
          <p class="text-[11px] text-slate-600 leading-relaxed">
            Ask any technical, domain, rate, location, or joining-risk question below. Every answer is fact-checked against our recruiter calibration notes${c.resume_url ? ' and their attached resume PDF' : ''}.
          </p>
        </div>
      `;
      return;
    }

    body.innerHTML = history.map(msg => {
      if (msg.role === 'client') {
        return `
          <div class="flex justify-end">
            <div class="max-w-[85%] px-3.5 py-2.5 rounded-xl rounded-tr-sm bg-[#0F2156] text-white text-xs leading-relaxed shadow-sm">
              ${esc(msg.text)}
            </div>
          </div>`;
      }

      if (msg.loading) {
        return `
          <div class="flex justify-start">
            <div class="px-4 py-3 rounded-xl rounded-tl-sm bg-white border border-slate-200 text-slate-600 text-xs flex items-center gap-2.5 shadow-sm">
              <span class="inline-block w-3.5 h-3.5 border-2 border-[#0E7490] border-t-transparent rounded-full animate-spin"></span>
              <span>Reading verified profile${c.resume_url ? ' &amp; resume PDF' : ''}...</span>
            </div>
          </div>`;
      }

      const confCls = msg.confidence === 'Needs Recruiter Check'
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : 'bg-emerald-50 border-emerald-200 text-emerald-800';

      return `
        <div class="flex justify-start">
          <div class="max-w-[92%] p-4 rounded-xl rounded-tl-sm bg-white border border-slate-200 shadow-sm space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span class="text-[10px] font-bold uppercase tracking-wider text-[#0E7490]">${esc(msg.evidenceSource || 'SI AI Verified')}</span>
              <span class="px-2 py-0.5 rounded border text-[10px] font-semibold ${confCls}">${esc(msg.confidence || 'High')}</span>
            </div>
            <div class="text-slate-700 text-xs leading-relaxed whitespace-pre-line">${esc(msg.text)}</div>
          </div>
        </div>`;
    }).join('');

    body.scrollTop = body.scrollHeight;
  }

  async function askQuestion(questionText) {
    const c = findActiveCandidate();
    if (!c || sending) return;

    const mandate = cfg.getMandate ? cfg.getMandate() : null;
    if (!chatStore[c.id]) chatStore[c.id] = [];

    // Capture prior turns before appending new ones
    const priorHistory = chatStore[c.id].filter(m => !m.loading).slice(-4);

    chatStore[c.id].push({ role: 'client', text: questionText });
    chatStore[c.id].push({ role: 'ai', loading: true });

    sending = true;
    const btn = document.getElementById('askSendBtn');
    if (btn) { btn.disabled = true; btn.textContent = '...'; }
    renderThread();

    // Send ONLY blind-safe fields (never transmit private email/phone)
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
      resume_url: c.resume_url
    };

    try {
      const resp = await fetch('/api/ask-candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: questionText,
          candidate: blindCandidate,
          mandate: mandate ? {
            id: mandate.id,
            title: mandate.title,
            market: mandate.market,
            location: mandate.location,
            rate: mandate.rate,
            skills: mandate.skills
          } : null,
          history: priorHistory
        })
      });

      const data = await resp.json();
      chatStore[c.id].pop(); // remove loading bubble

      if (!data || !data.ok) {
        chatStore[c.id].push({
          role: 'ai',
          text: data?.message || 'Unable to answer right now. Please try again.',
          evidenceSource: 'Connection Notice',
          confidence: 'Needs Recruiter Check'
        });
      } else {
        chatStore[c.id].push({
          role: 'ai',
          text: data.answer,
          evidenceSource: data.evidenceSource,
          confidence: data.confidence
        });
        if (Array.isArray(data.followUpSuggestions) && data.followUpSuggestions.length) {
          renderQuickChips(data.followUpSuggestions);
        }
      }
    } catch (err) {
      chatStore[c.id].pop();
      chatStore[c.id].push({
        role: 'ai',
        text: 'Network error while querying candidate profile. Please retry.',
        evidenceSource: 'Connection Error',
        confidence: 'Needs Recruiter Check'
      });
    } finally {
      sending = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Ask AI'; }
      renderThread();
    }
  }

  window.openAskCandidate = function (candidateId) {
    ensureDrawerDom();
    activeCandidateId = candidateId;
    const c = findActiveCandidate();
    if (!c) return;

    document.getElementById('askCandTitle').textContent = getBlindName(c);
    document.getElementById('askCandMeta').textContent = `${c.location || ''} • ${c.work_auth || ''} • ${c.expected_rate || ''}`;

    const pdfBadge = document.getElementById('askPdfBadge');
    if (pdfBadge) {
      pdfBadge.classList.toggle('hidden', !/\.pdf(\?|$)/i.test(String(c.resume_url || '')));
    }

    const approveBtn = document.getElementById('askQuickApproveBtn');
    if (approveBtn && cfg && typeof cfg.onApprove === 'function') {
      approveBtn.classList.remove('hidden');
      approveBtn.onclick = () => {
        window.closeAskCandidate();
        cfg.onApprove(c.id);
      };
    }

    renderQuickChips();
    renderThread();
    document.getElementById('siAskDrawerWrap').classList.remove('hidden');
    setTimeout(() => document.getElementById('askInput')?.focus(), 120);
  };

  window.closeAskCandidate = function () {
    const wrap = document.getElementById('siAskDrawerWrap');
    if (wrap) wrap.classList.add('hidden');
  };

  window.initAskCandidate = function (config) {
    cfg = config;
    ensureDrawerDom();
  };
})();
