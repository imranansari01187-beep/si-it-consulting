window.initUserProfile = function ({ sb, getUser, getProfiles, getPipeline, onUpdated }) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  const initials = name => (name || 'SI').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();

  let pendingAvatarUrl = null;

  // Modals ko page mein inject karo (sirf ek baar)
  if (!document.getElementById('myProfileModal')) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <!-- 1. MY PROFILE & PHOTO UPLOAD MODAL -->
      <div id="myProfileModal" class="fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white rounded-xl max-w-xl w-full p-6 sm:p-7 shadow-2xl relative max-h-[92vh] overflow-y-auto border border-slate-200">
          <button onclick="closeMyProfile()" class="absolute top-4 right-4 w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold">&times;</button>
          <div class="mb-5">
            <div class="text-[11px] font-bold uppercase tracking-wider text-corp-teal">Workspace Profile</div>
            <h3 class="font-display text-lg font-bold text-corp-navy">My Profile &amp; Security</h3>
          </div>

          <!-- Avatar Upload Row -->
          <div class="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 mb-5">
            <div id="mpAvatarPreview" class="w-16 h-16 rounded-xl bg-corp-navy text-white font-display font-bold text-lg flex items-center justify-center overflow-hidden shrink-0 border-2 border-white shadow-sm">SI</div>
            <div class="flex-1 min-w-[200px] space-y-1.5">
              <div class="text-xs font-bold text-corp-navy">Profile Photo</div>
              <div class="text-[11px] text-slate-500">JPG, PNG ya WebP (Max 2 MB). Upload hote hi preview dikh jayega.</div>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <label class="px-3 py-1.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white text-[11px] font-semibold cursor-pointer transition">
                  Upload Photo
                  <input id="mpPhotoInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" />
                </label>
                <button type="button" id="mpRemovePhotoBtn" class="hidden px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold transition">Remove</button>
                <span id="mpPhotoStatus" class="text-[11px] font-medium text-corp-teal"></span>
              </div>
            </div>
          </div>

          <form id="myProfileForm" class="space-y-3.5 text-xs">
            <div class="grid sm:grid-cols-2 gap-3">
              <div><label class="block font-semibold text-slate-700 mb-1">Full Name *</label><input type="text" name="full_name" required class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">Designation / Title</label><input type="text" name="title" placeholder="e.g., Senior US IT Recruiter / Co-Founder" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
            </div>
            <div class="grid sm:grid-cols-2 gap-3">
              <div><label class="block font-semibold text-slate-700 mb-1">Desk / Specialty</label><input type="text" name="desk" placeholder="US IT / Dubai BIM / India Tech" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">Shift Timings</label><input type="text" name="shift_timings" placeholder="e.g., 6:30 PM – 3:30 AM IST (US EST)" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
            </div>
            <div class="grid sm:grid-cols-2 gap-3">
              <div><label class="block font-semibold text-slate-700 mb-1">Phone / WhatsApp</label><input type="text" name="phone" placeholder="+91 98XXXXXXXX" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
              <div><label class="block font-semibold text-slate-700 mb-1">LinkedIn Profile URL</label><input type="url" name="linkedin_url" placeholder="https://linkedin.com/in/..." class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal" /></div>
            </div>
            <div><label class="block font-semibold text-slate-700 mb-1">Short Bio / Focus Areas</label><textarea name="bio" rows="2" placeholder="Specialized in Cloud/DevOps C2C staffing and Dubai Revit BIM mandates..." class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-corp-teal"></textarea></div>
            <div id="mpMsg" class="hidden rounded-lg px-3 py-2 font-medium"></div>
            <button id="mpSaveBtn" type="submit" class="w-full py-2.5 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold transition">Save Profile Details</button>
          </form>

          <!-- Self-Service Password Update -->
          <div class="mt-6 pt-5 border-t border-slate-200">
            <div class="text-xs font-bold text-corp-navy mb-2.5">Change Login Password</div>
            <form id="mpPasswordForm" class="space-y-3 text-xs">
              <div class="grid sm:grid-cols-2 gap-3">
                <div><label class="block font-semibold text-slate-700 mb-1">New Password</label><input type="password" name="new_password" minlength="6" required placeholder="Min 6 characters" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
                <div><label class="block font-semibold text-slate-700 mb-1">Confirm Password</label><input type="password" name="confirm_password" minlength="6" required placeholder="Re-enter password" class="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              </div>
              <div id="mpPassMsg" class="hidden rounded-lg px-3 py-2 font-medium"></div>
              <button id="mpPassBtn" type="submit" class="px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-corp-navy font-semibold transition">Update Password</button>
            </form>
          </div>
        </div>
      </div>

      <!-- 2. TEAM MEMBER PROFILE VIEW MODAL (FOUNDER / TEAM DIRECTORY) -->
      <div id="teamProfileModal" class="fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white rounded-xl max-w-lg w-full shadow-2xl relative overflow-hidden border border-slate-200">
          <div class="bg-corp-deep px-6 py-5 text-white flex items-center justify-between">
            <div class="text-[11px] font-bold uppercase tracking-widest text-sky-400">Team Member Profile</div>
            <button onclick="document.getElementById('teamProfileModal').classList.add('hidden')" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold">&times;</button>
          </div>
          <div id="teamProfileBody" class="p-6 space-y-5 text-xs"></div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  }

  function renderAvatarBox(el, url, name) {
    if (!el) return;
    if (url) {
      el.innerHTML = `<img src="${esc(url)}" alt="${esc(name)}" class="w-full h-full object-cover" />`;
    } else {
      el.textContent = initials(name);
    }
  }

  window.renderAvatarChip = function (user, sizeClass = 'w-9 h-9 text-xs') {
    if (user && user.avatar_url) {
      return `<div class="${sizeClass} rounded-lg overflow-hidden shrink-0 border border-slate-200 bg-slate-100"><img src="${esc(user.avatar_url)}" alt="${esc(user.full_name)}" class="w-full h-full object-cover" /></div>`;
    }
    return `<div class="${sizeClass} rounded-lg bg-corp-teal text-white font-display font-bold flex items-center justify-center shrink-0">${esc(initials(user ? user.full_name : 'SI'))}</div>`;
  };

  window.closeMyProfile = function () {
    document.getElementById('myProfileModal').classList.add('hidden');
  };

  window.openMyProfile = function () {
    const me = getUser ? getUser() : null;
    if (!me) return;
    pendingAvatarUrl = me.avatar_url || '';

    const form = document.getElementById('myProfileForm');
    form.full_name.value = me.full_name || '';
    form.title.value = me.title || '';
    form.desk.value = me.desk || '';
    form.shift_timings.value = me.shift_timings || '';
    form.phone.value = me.phone || '';
    form.linkedin_url.value = me.linkedin_url || '';
    form.bio.value = me.bio || '';

    renderAvatarBox(document.getElementById('mpAvatarPreview'), pendingAvatarUrl, me.full_name);
    document.getElementById('mpRemovePhotoBtn').classList.toggle('hidden', !pendingAvatarUrl);
    document.getElementById('mpPhotoStatus').textContent = '';
    document.getElementById('mpMsg').classList.add('hidden');
    document.getElementById('mpPassMsg').classList.add('hidden');
    document.getElementById('mpPasswordForm').reset();
    document.getElementById('myProfileModal').classList.remove('hidden');
  };

  // Photo Upload Handler
  document.getElementById('mpPhotoInput').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    const me = getUser ? getUser() : null;
    if (!file || !me) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('Photo 2 MB se chhoti honi chahiye.');
      e.target.value = '';
      return;
    }
    const statusEl = document.getElementById('mpPhotoStatus');
    statusEl.textContent = 'Uploading...';
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const filePath = `${me.id}/avatar-${Date.now()}.${ext}`;

    const { error } = await sb.storage.from('avatars').upload(filePath, file, { upsert: true });
    if (error) {
      statusEl.textContent = '';
      alert('Upload failed: ' + error.message);
      return;
    }
    const { data: pub } = sb.storage.from('avatars').getPublicUrl(filePath);
    pendingAvatarUrl = pub.publicUrl;
    renderAvatarBox(document.getElementById('mpAvatarPreview'), pendingAvatarUrl, me.full_name);
    document.getElementById('mpRemovePhotoBtn').classList.remove('hidden');
    statusEl.textContent = 'Uploaded — Save par click karo';
  };

  document.getElementById('mpRemovePhotoBtn').onclick = () => {
    const me = getUser ? getUser() : null;
    pendingAvatarUrl = '';
    renderAvatarBox(document.getElementById('mpAvatarPreview'), '', me ? me.full_name : 'SI');
    document.getElementById('mpRemovePhotoBtn').classList.add('hidden');
    document.getElementById('mpPhotoStatus').textContent = 'Removed — Save par click karo';
  };

  // Save Profile Form
  document.getElementById('myProfileForm').onsubmit = async (e) => {
    e.preventDefault();
    const me = getUser ? getUser() : null;
    if (!me) return;
    const btn = document.getElementById('mpSaveBtn');
    const msg = document.getElementById('mpMsg');
    btn.disabled = true; btn.textContent = 'Saving...';
    msg.classList.add('hidden');

    const fd = Object.fromEntries(new FormData(e.target).entries());
    const updates = {
      full_name: fd.full_name.trim(),
      title: (fd.title || '').trim(),
      desk: (fd.desk || '').trim(),
      shift_timings: (fd.shift_timings || '').trim(),
      phone: (fd.phone || '').trim(),
      linkedin_url: (fd.linkedin_url || '').trim(),
      bio: (fd.bio || '').trim(),
      avatar_url: pendingAvatarUrl || null
    };

    const { data, error } = await sb.from('profiles').update(updates).eq('id', me.id).select().single();
    btn.disabled = false; btn.textContent = 'Save Profile Details';

    if (error) {
      msg.className = 'rounded-lg px-3 py-2 font-medium bg-rose-50 text-rose-700 border border-rose-200';
      msg.textContent = 'Error: ' + error.message;
      msg.classList.remove('hidden');
      return;
    }

    msg.className = 'rounded-lg px-3 py-2 font-medium bg-emerald-50 text-emerald-800 border border-emerald-200';
    msg.textContent = 'Profile updated successfully!';
    msg.classList.remove('hidden');
    document.getElementById('mpPhotoStatus').textContent = '';

    if (onUpdated) await onUpdated(data || { ...me, ...updates });
  };

  // Change Password Form
  document.getElementById('mpPasswordForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    const msg = document.getElementById('mpPassMsg');
    const btn = document.getElementById('mpPassBtn');
    msg.classList.add('hidden');

    if (fd.new_password !== fd.confirm_password) {
      msg.className = 'rounded-lg px-3 py-2 font-medium bg-rose-50 text-rose-700 border border-rose-200';
      msg.textContent = 'Dono passwords match nahi ho rahe.';
      msg.classList.remove('hidden');
      return;
    }

    btn.disabled = true; btn.textContent = 'Updating...';
    const { error } = await sb.auth.updateUser({ password: fd.new_password });
    btn.disabled = false; btn.textContent = 'Update Password';

    if (error) {
      msg.className = 'rounded-lg px-3 py-2 font-medium bg-rose-50 text-rose-700 border border-rose-200';
      msg.textContent = error.message;
      msg.classList.remove('hidden');
      return;
    }
    e.target.reset();
    msg.className = 'rounded-lg px-3 py-2 font-medium bg-emerald-50 text-emerald-800 border border-emerald-200';
    msg.textContent = 'Password updated! Agli login mein naya password use karo.';
    msg.classList.remove('hidden');
  };

  // View Any Team Member Profile (with Live Recruiting Performance)
  window.openTeamProfile = function (idOrEmail) {
    const profiles = getProfiles ? getProfiles() : [];
    const pipeline = getPipeline ? getPipeline() : [];
    const p = profiles.find(x => x.id === idOrEmail || x.email === idOrEmail);
    if (!p) return alert('Profile details not found.');

    const myPipe = pipeline.filter(c => c.recruiter_email === p.email);
    const subs = myPipe.filter(c => ['Submitted', 'Interview', 'Placed'].includes(c.stage)).length;
    const ints = myPipe.filter(c => ['Interview', 'Placed'].includes(c.stage)).length;
    const verified = myPipe.filter(c => c.si_verified).length;
    const dot = p.active_status === 'Online' ? 'bg-emerald-500' : (p.active_status === 'On Call' ? 'bg-sky-500' : (p.active_status === 'Break' ? 'bg-amber-400' : 'bg-slate-400'));
    const waNum = (p.phone || '').replace(/[^\d]/g, '');

    document.getElementById('teamProfileBody').innerHTML = `
      <div class="flex items-center gap-4">
        ${window.renderAvatarChip(p, 'w-16 h-16 text-lg')}
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h4 class="font-display text-lg font-bold text-corp-navy">${esc(p.full_name)}</h4>
            <span class="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600 capitalize">${esc(p.role)}</span>
          </div>
          <div class="text-xs font-medium text-corp-teal mt-0.5">${esc(p.title || p.desk || 'Recruiting Desk')}</div>
          <div class="inline-flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
            <span class="w-2 h-2 rounded-full ${dot}"></span>
            <span>${esc(p.active_status || 'Offline')} ${p.last_active ? '• ' + esc(p.last_active) : ''}</span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-4 gap-2.5 text-center">
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-lg font-bold text-corp-navy">${myPipe.length}</div><div class="text-[10px] text-slate-500 font-semibold">Sourced</div></div>
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-lg font-bold text-corp-teal">${subs}</div><div class="text-[10px] text-slate-500 font-semibold">Submittals</div></div>
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-lg font-bold text-amber-700">${ints}</div><div class="text-[10px] text-slate-500 font-semibold">Interviews</div></div>
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-lg font-bold text-emerald-700">${verified}</div><div class="text-[10px] text-slate-500 font-semibold">SI Verified</div></div>
      </div>

      <div class="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
        <div class="flex justify-between gap-2"><span class="text-slate-500">Email</span><a href="mailto:${esc(p.email)}" class="font-semibold text-corp-navy hover:underline truncate">${esc(p.email)}</a></div>
        <div class="flex justify-between gap-2"><span class="text-slate-500">Phone / WhatsApp</span><span class="font-semibold text-slate-800">${p.phone ? esc(p.phone) : '<span class="text-slate-400">Not added</span>'}</span></div>
        <div class="flex justify-between gap-2"><span class="text-slate-500">Desk</span><span class="font-semibold text-slate-800">${esc(p.desk || 'General Desk')}</span></div>
        <div class="flex justify-between gap-2"><span class="text-slate-500">Shift</span><span class="font-semibold text-slate-800">${esc(p.shift_timings || 'Not set')}</span></div>
      </div>

      ${p.bio ? `<div class="p-3.5 rounded-xl border border-slate-200 bg-white"><div class="text-[10px] font-bold uppercase text-slate-400 mb-1">Bio &amp; Focus</div><p class="text-slate-700 leading-relaxed">${esc(p.bio)}</p></div>` : ''}

      <div class="flex flex-wrap gap-2 pt-1">
        ${waNum ? `<a href="https://wa.me/${waNum}" target="_blank" class="flex-1 text-center py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition">WhatsApp</a>` : ''}
        ${p.linkedin_url ? `<a href="${esc(p.linkedin_url)}" target="_blank" class="flex-1 text-center py-2 rounded-lg bg-corp-navy hover:bg-corp-teal text-white font-semibold transition">LinkedIn</a>` : ''}
        <a href="mailto:${esc(p.email)}" class="flex-1 text-center py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-corp-navy font-semibold transition">Send Email</a>
      </div>
    `;
    document.getElementById('teamProfileModal').classList.remove('hidden');
  };
};
