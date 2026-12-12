import {
  doc, getDoc, updateDoc, collection, query, limit, onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _getChats, _uploadCloudinary, _toast, _esc, _defaultDp;
let unsubMoments = null;
let pickedFile = null;
let selectedFriendUids = new Set();

const $ = (id) => document.getElementById(id);

export function initMoments(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _getChats = ctx.getChats; _uploadCloudinary = ctx.uploadCloudinary;
  _toast = ctx.toast; _esc = ctx.esc; _defaultDp = ctx.defaultDp;

  $("dt-moments-btn").onclick = openMomentsFeed;
  $("moments-back-btn").onclick = () => $("moments-screen").classList.add("hidden");
  $("moments-new-btn").onclick = openNewPostModal;
  $("moments-alerts-btn").onclick = () => $("moments-alerts-modal").classList.remove("hidden");
  $("mp-close-btn").onclick = () => $("moments-post-modal").classList.add("hidden");
  $("mp-privacy").onchange = handlePrivacyChange;
  $("mp-file").onchange = handlePostFileSelect;
  $("mp-submit-btn").onclick = submitMomentPost;
}

function getFriendUids() {
  const uid = _getUid();
  const set = new Set(), map = new Map();
  (_getChats() || []).forEach(c => {
    if (c.isGroup) return;
    const other = (c.participants || []).find(id => id !== uid);
    if (other) {
      set.add(other);
      if (c.participantInfo?.[other]) map.set(other, { uid: other, ...c.participantInfo[other] });
    }
  });
  return { set, list: [...map.values()] };
}

function openMomentsFeed() {
  const me = _getProfile();
  $("moments-my-dp").src = me.photoURL || _defaultDp(me.name);
  $("moments-my-name").textContent = me.name;
  $("moments-screen").classList.remove("hidden");
  listenMoments();
}

function listenMoments() {
  if (unsubMoments) unsubMoments();
  const q = query(collection(_db, "users"), limit(50));
  unsubMoments = onSnapshot(q, (snap) => {
    const myUid = _getUid();
    const { set: friendUids } = getFriendUids();
    const likesByPost = {}, cmtsByPost = {};
    let allPosts = [];

    snap.docs.forEach(d => {
      const u = d.data();
      (u.myMoments || []).forEach(p => allPosts.push(p));
      (u.myMomentLikes || []).forEach(pid => {
        if (!likesByPost[pid]) likesByPost[pid] = [];
        likesByPost[pid].push({ uid: u.uid, name: u.name || "User" });
      });
      (u.myMomentComments || []).forEach(c => {
        if (!cmtsByPost[c.postId]) cmtsByPost[c.postId] = [];
        cmtsByPost[c.postId].push(c);
      });
    });

    allPosts.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

    const alerts = [];
    const visiblePosts = [];
    allPosts.forEach(p => {
      const isMine = p.authorId === myUid;
      const pLikes = likesByPost[p.id] || [];
      const pCmts = cmtsByPost[p.id] || [];
      if (isMine) {
        pLikes.forEach(l => { if (l.uid !== myUid) alerts.push(`❤️ ${l.name} ne aapki post like ki`); });
        pCmts.forEach(c => { if (c.uid !== myUid) alerts.push(`💬 ${c.name}: "${c.text}"`); });
      }
      if (p.privacy === "private" && !isMine) return;
      if (p.privacy === "friends" && !isMine && !friendUids.has(p.authorId)) return;
      if (p.privacy === "selected" && !isMine && !(p.allowedUids || []).includes(myUid)) return;
      visiblePosts.push({ ...p, likes: pLikes, comments: pCmts });
    });

    $("moments-alert-dot").classList.toggle("hidden", alerts.length === 0);
    $("moments-alerts-list").innerHTML = alerts.length
      ? alerts.slice(0, 20).map(a => `<div class="p-2.5 bg-gray-50 rounded-xl text-xs border">${_esc(a)}</div>`).join("")
      : `<p class="text-xs text-gray-400 text-center py-6">Abhi koi naya notification nahi hai.</p>`;

    const feed = $("moments-feed");
    if (!visiblePosts.length) {
      feed.innerHTML = `<p class="text-center text-gray-400 text-sm py-12">Abhi koi Moment nahi hai.<br/>Upar 📷 Post dabakar apni pehli photo daalein!</p>`;
      return;
    }
    feed.innerHTML = "";
    visiblePosts.forEach(p => feed.appendChild(renderMomentCard(p, myUid, friendUids)));
  }, (err) => {
    $("moments-feed").innerHTML = `<p class="text-center text-red-500 text-xs p-6">${_esc(err.message)}</p>`;
  });
}

function renderMomentCard(p, myUid, friendUids) {
  const isMine = p.authorId === myUid;
  const liked = p.likes.some(l => l.uid === myUid);
  const privIcon = { public: "🌍", friends: "👥", selected: "🎯", private: "🔒" }[p.privacy] || "🌍";
  const timeStr = p.createdAtMs ? new Date(p.createdAtMs).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Just now";

  const visibleComments = p.comments.filter(c => {
    if (!p.mutualComments) return true;
    return c.uid === myUid || c.uid === p.authorId || friendUids.has(c.uid);
  });

  const card = document.createElement("div");
  card.className = "bg-white p-4 border-b border-gray-100 flex gap-3";
  card.innerHTML = `
    <img src="${_esc(p.authorDp || _defaultDp(p.authorName))}" class="w-11 h-11 rounded-xl object-cover shrink-0 bg-gray-200" />
    <div class="flex-1 min-w-0">
      <div class="flex items-center justify-between">
        <span class="font-bold text-sm text-emerald-800">${_esc(p.authorName)}</span>
        <div class="flex items-center gap-2 text-xs text-gray-400">
          <span>${privIcon}</span>
          ${isMine ? `<button class="del-post text-red-400 font-bold">🗑️</button>` : ""}
        </div>
      </div>
      ${p.text ? `<p class="text-sm text-gray-800 mt-1 whitespace-pre-wrap break-words">${_esc(p.text)}</p>` : ""}
      ${p.mediaType === "image" ? `<img src="${_esc(p.mediaUrl)}" class="mt-2 rounded-xl max-h-72 w-full object-cover border" />` : ""}
      ${p.mediaType === "video" ? `<video controls src="${_esc(p.mediaUrl)}" class="mt-2 rounded-xl max-h-72 w-full bg-black"></video>` : ""}
      <div class="flex items-center justify-between mt-2.5 text-xs text-gray-400">
        <span>${timeStr}</span>
        <div class="flex items-center gap-3">
          <button class="like-btn flex items-center gap-1 font-semibold ${liked ? "text-red-500" : "text-gray-600"}">${liked ? "❤️" : "🤍"} ${p.likes.length}</button>
          <button class="cmt-toggle text-gray-600 font-semibold">💬 ${visibleComments.length}</button>
        </div>
      </div>
      ${visibleComments.length ? `<div class="mt-2.5 bg-gray-50 rounded-xl p-2.5 space-y-1 text-xs">${p.mutualComments ? `<div class="text-[10px] text-gray-400 mb-1">🤝 Sirf mutual friends ke comments</div>` : ""}${visibleComments.map(c => `<div><b class="text-emerald-800">${_esc(c.name)}:</b> ${_esc(c.text)}</div>`).join("")}</div>` : ""}
      <div class="cmt-box hidden mt-2 flex gap-1.5"><input type="text" placeholder="Comment likho..." class="cmt-inp flex-1 bg-gray-100 px-3 py-1.5 rounded-full text-xs outline-none" /><button class="cmt-send bg-emerald-600 text-white px-3 py-1.5 rounded-full text-xs font-bold">Post</button></div>
    </div>`;

  if (isMine) {
    card.querySelector(".del-post").onclick = async () => {
      if (!confirm("Yeh Moment delete karein?")) return;
      const ref = doc(_db, "users", myUid);
      const snap = await getDoc(ref);
      const next = (snap.data()?.myMoments || []).filter(x => x.id !== p.id);
      await updateDoc(ref, { myMoments: next });
      _toast("Post delete ho gaya");
    };
  }

  card.querySelector(".like-btn").onclick = async () => {
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myMomentLikes || [];
    const next = cur.includes(p.id) ? cur.filter(x => x !== p.id) : [...cur, p.id];
    await updateDoc(ref, { myMomentLikes: next });
  };

  card.querySelector(".cmt-toggle").onclick = () => card.querySelector(".cmt-box").classList.toggle("hidden");
  card.querySelector(".cmt-send").onclick = async () => {
    const inp = card.querySelector(".cmt-inp");
    const txt = inp.value.trim(); if (!txt) return; inp.value = "";
    const me = _getProfile();
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myMomentComments || [];
    await updateDoc(ref, { myMomentComments: [...cur, { id: `c_${Date.now()}`, postId: p.id, uid: myUid, name: me.name, text: txt }] });
  };

  return card;
}

function openNewPostModal() {
  pickedFile = null; selectedFriendUids.clear();
  $("mp-text").value = ""; $("mp-file").value = ""; $("mp-preview").innerHTML = "";
  $("mp-privacy").value = "public"; $("mp-selected-friends").classList.add("hidden");
  $("mp-mutual-only").checked = false;
  $("moments-post-modal").classList.remove("hidden");
}

function handlePrivacyChange() {
  const val = $("mp-privacy").value, box = $("mp-selected-friends");
  if (val !== "selected") { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const { list } = getFriendUids();
  box.innerHTML = list.length ? "" : `<p class="text-xs text-gray-400">Koi friend chat list mein nahi hai.</p>`;
  list.forEach(f => {
    const lbl = document.createElement("label");
    lbl.className = "flex items-center gap-2 text-xs p-1";
    lbl.innerHTML = `<input type="checkbox" class="accent-emerald-600" /> <span>${_esc(f.name)}</span>`;
    lbl.querySelector("input").onchange = (e) => { if (e.target.checked) selectedFriendUids.add(f.uid); else selectedFriendUids.delete(f.uid); };
    box.appendChild(lbl);
  });
}

function handlePostFileSelect(e) {
  pickedFile = e.target.files[0] || null;
  const prev = $("mp-preview");
  if (!pickedFile) { prev.innerHTML = ""; return; }
  const url = URL.createObjectURL(pickedFile);
  prev.innerHTML = pickedFile.type.startsWith("video/")
    ? `<video src="${url}" controls class="rounded-xl max-h-40 w-full bg-black"></video>`
    : `<img src="${url}" class="rounded-xl max-h-40 object-cover" />`;
}

async function submitMomentPost() {
  const text = $("mp-text").value.trim();
  if (!text && !pickedFile) return _toast("Photo, video ya text kuch toh daalo!");
  const btn = $("mp-submit-btn"); btn.disabled = true; btn.textContent = "Posting...";
  try {
    let mediaUrl = "", mediaType = "";
    if (pickedFile) {
      mediaType = pickedFile.type.startsWith("video/") ? "video" : "image";
      mediaUrl = await _uploadCloudinary(pickedFile, pickedFile.name);
    }
    const me = _getProfile(), myUid = _getUid();
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myMoments || [];
    const newPost = {
      id: `m_${Date.now()}`, authorId: myUid, authorName: me.name, authorDp: me.photoURL || "",
      text, mediaUrl, mediaType, privacy: $("mp-privacy").value,
      allowedUids: [...selectedFriendUids], mutualComments: $("mp-mutual-only").checked, createdAtMs: Date.now()
    };
    await updateDoc(ref, { myMoments: [newPost, ...cur].slice(0, 40) });
    $("moments-post-modal").classList.add("hidden");
    _toast("🎉 Moment post ho gaya!");
  } catch (err) { _toast("Post error: " + err.message); }
  finally { btn.disabled = false; btn.textContent = "🚀 Share Moment"; }
}
