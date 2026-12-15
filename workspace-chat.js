window.initWorkspaceChat = function ({ containerId, sb, getUser }) {
  const mount = document.getElementById(containerId);
  if (!mount) return;

  let rooms = [], messages = [], activeRoomId = null, showArchived = false, chatRt = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));

  mount.innerHTML = `
    <div class="bg-white rounded-xl border border-slate-200 shadow-sm grid lg:grid-cols-12 overflow-hidden" style="min-height:540px">
      <div class="lg:col-span-4 border-r border-slate-200 flex flex-col bg-slate-50/70">
        <div class="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div class="font-display font-bold text-corp-navy text-sm">Team Channels &amp; Chats</div>
          <button id="chatNewGroupBtn" class="px-2.5 py-1 rounded-lg bg-corp-navy hover:bg-corp-teal text-white text-[11px] font-semibold transition">+ New Group</button>
        </div>
        <div class="px-3 pt-2.5 flex gap-1.5 text-[11px] font-semibold">
          <button id="chatTabActive" class="flex-1 py-1.5 rounded-lg bg-white border border-slate-200 text-corp-navy shadow-sm">Active</button>
          <button id="chatTabArchived" class="flex-1 py-1.5 rounded-lg text-slate-500 hover:bg-white">Archived</button>
        </div>
        <div id="chatRoomsList" class="flex-1 overflow-y-auto p-3 space-y-1.5 text-xs"></div>
      </div>

      <div class="lg:col-span-8 flex flex-col bg-white">
        <div id="chatHeader" class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <div id="chatRoomTitle" class="font-display font-bold text-corp-navy text-sm">Select a channel</div>
            <div id="chatRoomSub" class="text-[11px] text-slate-400">Real-time internal workspace chat</div>
          </div>
          <button id="chatArchiveBtn" class="hidden px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition">Archive</button>
        </div>
        <div id="chatMessagesBox" class="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40" style="max-height:390px">
          <div class="text-xs text-slate-400 text-center py-16">Select a group on the left to start chatting.</div>
        </div>
        <form id="chatSendForm" class="p-3.5 border-t border-slate-200 flex gap-2 bg-white">
          <input id="chatInput" type="text" placeholder="Type a message..." class="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" />
          <button type="submit" class="px-4 py-2 rounded-lg bg-corp-navy hover:bg-corp-teal text-white text-xs font-semibold transition">Send</button>
        </form>
      </div>
    </div>
  `;

  async function loadRooms() {
    const { data } = await sb.from('chat_rooms').select('*').order('created_at', { ascending: true });
    rooms = data || [];
    const visible = rooms.filter(r => !!r.is_archived === showArchived);
    if (!activeRoomId || !rooms.some(r => r.id === activeRoomId)) {
      activeRoomId = visible[0]?.id || null;
    }
    renderRooms();
    if (activeRoomId) await loadMessages(activeRoomId);
    else renderMessages();
  }

  function renderRooms() {
    const list = rooms.filter(r => !!r.is_archived === showArchived);
    document.getElementById('chatRoomsList').innerHTML = list.map(r => `
      <button data-rid="${r.id}" class="chat-room-btn w-full text-left px-3 py-2.5 rounded-lg transition flex items-center justify-between ${r.id === activeRoomId ? 'bg-corp-navy text-white font-semibold' : 'hover:bg-white text-slate-700'}">
        <span class="truncate">${esc(r.name)}</span>
        ${r.is_archived ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">Archived</span>' : ''}
      </button>
    `).join('') || `<div class="text-center text-slate-400 py-8">${showArchived ? 'No archived chats.' : 'No active groups yet.'}</div>`;

    document.querySelectorAll('.chat-room-btn').forEach(b => {
      b.onclick = () => { activeRoomId = b.dataset.rid; renderRooms(); loadMessages(activeRoomId); };
    });

    const active = rooms.find(r => r.id === activeRoomId);
    const archBtn = document.getElementById('chatArchiveBtn');
    if (active) {
      document.getElementById('chatRoomTitle').textContent = active.name;
      document.getElementById('chatRoomSub').textContent = active.is_archived ? 'Archived channel' : 'Live team channel';
      archBtn.textContent = active.is_archived ? 'Unarchive' : 'Archive';
      archBtn.classList.remove('hidden');
    } else {
      archBtn.classList.add('hidden');
    }
  }

  async function loadMessages(roomId) {
    const { data } = await sb.from('chat_messages').select('*').eq('room_id', roomId).order('created_at', { ascending: true });
    messages = data || [];
    renderMessages();
  }

  function renderMessages() {
    const box = document.getElementById('chatMessagesBox');
    const me = getUser();
    if (!activeRoomId) {
      box.innerHTML = '<div class="text-xs text-slate-400 text-center py-16">Select or create a group to start chatting.</div>';
      return;
    }
    box.innerHTML = messages.map(m => {
      const isMe = me && m.sender_email === me.email;
      const time = new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `
        <div class="flex flex-col ${isMe ? 'items-end' : 'items-start'}">
          <div class="text-[10px] text-slate-400 mb-0.5 px-1">${esc(m.sender_name || m.sender_email)} &bull; ${time}</div>
          <div class="max-w-[78%] px-3.5 py-2 rounded-xl text-xs leading-relaxed ${isMe ? 'bg-corp-navy text-white' : 'bg-white border border-slate-200 text-slate-800'}">${esc(m.content)}</div>
        </div>
      `;
    }).join('') || '<div class="text-xs text-slate-400 text-center py-12">No messages yet. Say hi!</div>';
    box.scrollTop = box.scrollHeight;
  }

  document.getElementById('chatNewGroupBtn').onclick = async () => {
    const name = prompt('Enter Group / Channel Name (e.g., US IT Bench, Dubai BIM Desk):');
    if (!name || !name.trim()) return;
    const me = getUser();
    const { data, error } = await sb.from('chat_rooms').insert({ name: name.trim(), is_group: true, created_by: me ? me.email : '' }).select().single();
    if (error) return alert('Error: ' + error.message);
    showArchived = false;
    activeRoomId = data.id;
    await loadRooms();
  };

  document.getElementById('chatArchiveBtn').onclick = async () => {
    const active = rooms.find(r => r.id === activeRoomId);
    if (!active) return;
    await sb.from('chat_rooms').update({ is_archived: !active.is_archived }).eq('id', active.id);
    activeRoomId = null;
    await loadRooms();
  };

  document.getElementById('chatTabActive').onclick = () => {
    showArchived = false;
    document.getElementById('chatTabActive').className = 'flex-1 py-1.5 rounded-lg bg-white border border-slate-200 text-corp-navy shadow-sm';
    document.getElementById('chatTabArchived').className = 'flex-1 py-1.5 rounded-lg text-slate-500 hover:bg-white';
    activeRoomId = null; loadRooms();
  };

  document.getElementById('chatTabArchived').onclick = () => {
    showArchived = true;
    document.getElementById('chatTabArchived').className = 'flex-1 py-1.5 rounded-lg bg-white border border-slate-200 text-corp-navy shadow-sm';
    document.getElementById('chatTabActive').className = 'flex-1 py-1.5 rounded-lg text-slate-500 hover:bg-white';
    activeRoomId = null; loadRooms();
  };

  document.getElementById('chatSendForm').onsubmit = async (e) => {
    e.preventDefault();
    const inp = document.getElementById('chatInput');
    const text = inp.value.trim();
    const me = getUser();
    if (!text || !activeRoomId || !me) return;
    inp.value = '';
    const { error } = await sb.from('chat_messages').insert({
      room_id: activeRoomId, sender_email: me.email, sender_name: me.full_name || me.email, content: text
    });
    if (error) alert('Send error: ' + error.message);
  };

  function startRt() {
    if (chatRt) sb.removeChannel(chatRt);
    chatRt = sb.channel('workspace-chat-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_rooms' }, () => loadRooms())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, (payload) => {
        if (payload.new && payload.new.room_id === activeRoomId) loadMessages(activeRoomId);
      })
      .subscribe();
  }

  window.refreshWorkspaceChat = () => { loadRooms(); startRt(); };
  loadRooms();
  startRt();
};
