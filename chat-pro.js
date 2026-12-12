import {
  doc, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _getChats, _openChat, _sendMessage, _uploadCloudinary, _toast, _esc, _normPhone;

const $ = (id) => document.getElementById(id);

export const STICKERS = [
  { id: "namaste", emoji: "🙏", label: "Namaste" },
  { id: "chai", emoji: "☕", label: "Chai?" },
  { id: "mast", emoji: "🔥", label: "Ekdum Mast" },
  { id: "haha", emoji: "😂", label: "Haha" },
  { id: "love", emoji: "❤️", label: "Dil Se" },
  { id: "ok", emoji: "👍", label: "Ok Bhai" },
  { id: "party", emoji: "🎉", label: "Party!" },
  { id: "india", emoji: "🇮🇳", label: "Jai Hind" }
];

export function initChatPro(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _getChats = ctx.getChats; _openChat = ctx.openChat;
  _sendMessage = ctx.sendMessage; _uploadCloudinary = ctx.uploadCloudinary;
  _toast = ctx.toast; _esc = ctx.esc; _normPhone = ctx.normPhone;

  // Render Stickers
  const sGrid = $("sticker-grid");
  sGrid.innerHTML = "";
  STICKERS.forEach(s => {
    const b = document.createElement("button");
    b.className = "flex flex-col items-center p-2 rounded-xl hover:bg-gray-100 active:scale-90 transition";
    b.innerHTML = `<span class="text-4xl">${s.emoji}</span><span class="text-[10px] text-gray-500 mt-1">${s.label}</span>`;
    b.onclick = async () => {
      $("sticker-drawer").classList.add("hidden");
      await _sendMessage({ type: "sticker", stickerEmoji: s.emoji, stickerLabel: s.label }, `${s.emoji} ${s.label}`);
    };
    sGrid.appendChild(b);
  });

  // Plus Attachment Handlers
  $("pro-cam-input").onchange = async (e) => handleMediaUpload(e, "image", "📷 Photo");
  $("pro-media-input").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const isVid = file.type.startsWith("video/");
    await handleMediaUpload(e, isVid ? "video" : "image", isVid ? "🎥 Video" : "📷 Photo");
  };
  $("pro-doc-input").onchange = async (e) => handleMediaUpload(e, "file", "📄 Document");

  $("pro-loc-btn").onclick = () => {
    $("plus-drawer").classList.add("hidden");
    if (!navigator.geolocation) return _toast("GPS support nahi hai");
    _toast("📍 Location nikal rahe hain...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        await _sendMessage({ type: "location", lat, lng }, "📍 Location");
      },
      (err) => _toast("Location allow karo / GPS ON karo: " + err.message),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  $("pro-contact-btn").onclick = () => {
    $("plus-drawer").classList.add("hidden");
    openContactSharePicker();
  };

  // Group Creator
  $("create-group-btn").onclick = createNewGroup;
  $("grp-add-by-search-btn").onclick = addMemberToGroupDraft;
}

async function handleMediaUpload(e, type, preview) {
  const file = e.target.files[0];
  if (!file) return;
  $("plus-drawer").classList.add("hidden");
  _toast(`${preview} upload ho raha hai...`);
  try {
    const url = await _uploadCloudinary(file, file.name);
    if (url) await _sendMessage({ type, mediaUrl: url, fileName: file.name }, `${preview}: ${file.name}`);
  } catch (err) { _toast("Upload error: " + err.message); }
  e.target.value = "";
}

// GROUP CREATOR
let draftMembers = new Map();

export function openNewGroupModal() {
  draftMembers.clear();
  $("grp-name-input").value = "";
  $("grp-search-input").value = "";
  const list = $("grp-friends-list");
  list.innerHTML = "";

  const friends = getUniqueFriendsFromChats();
  if (!friends.length) {
    list.innerHTML = `<p class="text-xs text-gray-400">Upar phone/username se members add karein.</p>`;
  } else {
    friends.forEach(f => addFriendCheckboxRow(f, list));
  }
  renderDraftChips();
  $("group-modal").classList.remove("hidden");
}

function getUniqueFriendsFromChats() {
  const uid = _getUid();
  const map = new Map();
  (_getChats() || []).forEach(c => {
    if (c.isGroup) return;
    const otherId = (c.participants || []).find(id => id !== uid);
    if (otherId && c.participantInfo?.[otherId]) {
      map.set(otherId, { uid: otherId, ...c.participantInfo[otherId] });
    }
  });
  return [...map.values()];
}

function addFriendCheckboxRow(f, container) {
  const label = document.createElement("label");
  label.className = "flex items-center justify-between p-2 rounded-xl border border-gray-100 bg-gray-50 cursor-pointer";
  label.innerHTML = `
    <div class="flex items-center gap-2.5 min-w-0">
      <img src="${_esc(f.photoURL || "")}" class="w-9 h-9 rounded-full object-cover bg-gray-200" />
      <div class="min-w-0">
        <div class="text-sm font-bold truncate">${_esc(f.name)}</div>
        <div class="text-[11px] text-gray-500">@${_esc(f.username || "")}</div>
      </div>
    </div>
    <input type="checkbox" class="w-4 h-4 accent-emerald-600" ${draftMembers.has(f.uid) ? "checked" : ""} />
  `;
  label.querySelector("input").onchange = (e) => {
    if (e.target.checked) draftMembers.set(f.uid, f);
    else draftMembers.delete(f.uid);
    renderDraftChips();
  };
  container.appendChild(label);
}

async function addMemberToGroupDraft() {
  const q = $("grp-search-input").value.trim().toLowerCase().replace(/^@/, "");
  if (!q) return;
  const uid = await lookupUid(q);
  if (!uid || uid === _getUid()) return _toast("Sahi dost ka number/username daalein");
  const snap = await getDoc(doc(_db, "users", uid));
  if (!snap.exists()) return _toast("User nahi mila");
  const f = snap.data();
  draftMembers.set(f.uid, f);
  $("grp-search-input").value = "";
  renderDraftChips();
  _toast(`${f.name} select ho gaya!`);
}

function renderDraftChips() {
  const box = $("grp-selected-chips");
  box.innerHTML = "";
  draftMembers.forEach(f => {
    const chip = document.createElement("span");
    chip.className = "bg-emerald-100 text-emerald-800 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1";
    chip.innerHTML = `${_esc(f.name)} <button class="text-red-500 font-bold">×</button>`;
    chip.querySelector("button").onclick = () => { draftMembers.delete(f.uid); renderDraftChips(); };
    box.appendChild(chip);
  });
}

async function createNewGroup() {
  const name = $("grp-name-input").value.trim();
  if (!name) return _toast("Group ka naam daalo!");
  if (draftMembers.size < 1) return _toast("Kam se kam 1 dost add karo!");

  const me = _getProfile();
  const myUid = _getUid();
  const grpId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const participants = [myUid, ...draftMembers.keys()];
  const participantInfo = {
    [myUid]: { name: me.name, photoURL: me.photoURL || "", username: me.username }
  };
  draftMembers.forEach((f, id) => {
    participantInfo[id] = { name: f.name, photoURL: f.photoURL || "", username: f.username || "" };
  });

  const grpData = {
    isGroup: true,
    groupName: name,
    groupPhoto: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`,
    admins: [myUid],
    announcement: "",
    participants,
    participantInfo,
    lastMessage: `${me.name} ne group banaya`,
    lastMessageTime: serverTimestamp()
  };

  await setDoc(doc(_db, "chats", grpId), grpData);
  $("group-modal").classList.add("hidden");
  _toast("🎉 Group ban gaya!");
  _openChat({ isGroup: true, id: grpId, ...grpData });
}

// GROUP INFO & ADMIN MODAL
export function openChatInfoModal(chatObj) {
  const box = $("info-modal-body");
  const myUid = _getUid();
  if (!chatObj.isGroup) {
    box.innerHTML = `
      <div class="flex flex-col items-center text-center py-4">
        <img src="${_esc(chatObj.photoURL)}" class="w-20 h-20 rounded-full object-cover border-2 border-emerald-500 mb-3" />
        <h3 class="font-bold text-lg">${_esc(chatObj.name)}</h3>
        <p class="text-xs text-emerald-700 font-medium">@${_esc(chatObj.username || "")}</p>
      </div>`;
    $("info-modal").classList.remove("hidden");
    return;
  }

  const isAdmin = (chatObj.admins || []).includes(myUid);
  box.innerHTML = `
    <div class="flex flex-col items-center text-center border-b pb-3">
      <img src="${_esc(chatObj.groupPhoto)}" class="w-16 h-16 rounded-full border-2 border-emerald-500 mb-2" />
      <h3 class="font-bold text-lg">${_esc(chatObj.groupName)}</h3>
      <p class="text-xs text-gray-500">${chatObj.participants.length} Members</p>
      <div id="grp-qr-box" class="mt-2 p-1.5 border rounded-xl bg-white"></div>
    </div>
    <div class="py-2 border-b">
      <div class="text-xs font-bold text-gray-600 mb-1">📢 Group Announcement</div>
      <p class="text-xs text-gray-800 bg-amber-50 p-2 rounded-lg">${_esc(chatObj.announcement || "Koi announcement nahi")}</p>
      ${isAdmin ? `<div class="flex gap-1.5 mt-2"><input id="ann-inp" type="text" placeholder="Naya notice likho..." class="flex-1 text-xs border rounded-lg px-2 py-1.5" /><button id="ann-save" class="bg-emerald-600 text-white text-xs px-3 rounded-lg font-bold">Save</button></div>` : ""}
    </div>
    ${isAdmin ? `<div class="py-2 border-b flex gap-1.5"><input id="add-mem-inp" type="text" placeholder="Member add: number / @user" class="flex-1 text-xs border rounded-lg px-2 py-1.5" /><button id="add-mem-btn" class="bg-gray-900 text-white text-xs px-3 rounded-lg font-bold">Add</button></div>` : ""}
    <div class="py-2 max-h-48 overflow-y-auto space-y-2" id="grp-mem-list"></div>
    <button id="leave-grp-btn" class="w-full bg-red-50 text-red-600 border border-red-200 py-2 rounded-xl text-xs font-bold mt-2">🚪 Group Chhodo</button>
  `;

  new window.QRCode($("grp-qr-box"), { text: `bhchat:group:${chatObj.id}`, width: 100, height: 100 });

  const memList = $("grp-mem-list");
  chatObj.participants.forEach(pid => {
    const info = chatObj.participantInfo?.[pid] || { name: "User" };
    const row = document.createElement("div");
    row.className = "flex items-center justify-between text-xs";
    const badge = (chatObj.admins || []).includes(pid) ? `<span class="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded ml-1">Admin</span>` : "";
    row.innerHTML = `
      <div class="flex items-center gap-2"><img src="${_esc(info.photoURL || "")}" class="w-7 h-7 rounded-full object-cover bg-gray-200" /><span class="font-semibold">${_esc(info.name)}</span>${badge}</div>
      ${isAdmin && pid !== myUid ? `<button class="text-red-500 font-bold">Remove</button>` : ""}
    `;
    const rmBtn = row.querySelector("button");
    if (rmBtn) rmBtn.onclick = async () => {
      await updateDoc(doc(_db, "chats", chatObj.id), { participants: arrayRemove(pid) });
      _toast("Member removed"); $("info-modal").classList.add("hidden");
    };
    memList.appendChild(row);
  });

  if ($("ann-save")) $("ann-save").onclick = async () => {
    const txt = $("ann-inp").value.trim();
    await updateDoc(doc(_db, "chats", chatObj.id), { announcement: txt });
    _toast("Announcement update ho gaya!"); $("info-modal").classList.add("hidden");
  };

  if ($("add-mem-btn")) $("add-mem-btn").onclick = async () => {
    const q = $("add-mem-inp").value.trim().toLowerCase().replace(/^@/, "");
    const uid = await lookupUid(q);
    if (!uid) return _toast("User nahi mila");
    const snap = await getDoc(doc(_db, "users", uid));
    if (!snap.exists()) return;
    const f = snap.data();
    await updateDoc(doc(_db, "chats", chatObj.id), {
      participants: arrayUnion(uid),
      [`participantInfo.${uid}`]: { name: f.name, photoURL: f.photoURL || "", username: f.username || "" }
    });
    _toast(`${f.name} group mein add ho gaya!`); $("info-modal").classList.add("hidden");
  };

  $("leave-grp-btn").onclick = async () => {
    await updateDoc(doc(_db, "chats", chatObj.id), { participants: arrayRemove(myUid) });
    $("info-modal").classList.add("hidden");
    $("chat-room").classList.add("hidden");
    _toast("Aap group se nikal gaye");
  };

  $("info-modal").classList.remove("hidden");
}

// CONTACT CARD PICKER
function openContactSharePicker() {
  const friends = getUniqueFriendsFromChats();
  const box = $("info-modal-body");
  box.innerHTML = `<h3 class="font-bold text-sm mb-3">👤 Kiska Contact Card bhejna hai?</h3><div id="cc-list" class="space-y-2 max-h-64 overflow-y-auto"></div>`;
  const list = $("cc-list");
  if (!friends.length) list.innerHTML = `<p class="text-xs text-gray-400">Abhi koi dost chat list mein nahi hai.</p>`;
  friends.forEach(f => {
    const row = document.createElement("div");
    row.className = "flex items-center justify-between p-2 rounded-xl border bg-gray-50";
    row.innerHTML = `<div class="flex items-center gap-2"><img src="${_esc(f.photoURL)}" class="w-8 h-8 rounded-full" /><div><div class="text-xs font-bold">${_esc(f.name)}</div><div class="text-[10px] text-gray-500">@${_esc(f.username)}</div></div></div><button class="bg-emerald-600 text-white text-xs px-3 py-1.5 rounded-lg font-bold">Send</button>`;
    row.querySelector("button").onclick = async () => {
      $("info-modal").classList.add("hidden");
      await _sendMessage({ type: "contact", contact: { uid: f.uid, name: f.name, username: f.username || "", photoURL: f.photoURL || "" } }, `👤 Contact: ${f.name}`);
    };
    list.appendChild(row);
  });
  $("info-modal").classList.remove("hidden");
}

// PIN / MUTE / ARCHIVE / STAR HELPERS (Stored in users/{uid})
export async function toggleChatFlag(field, chatId) {
  const me = _getProfile();
  const arr = me[field] || [];
  const has = arr.includes(chatId);
  await updateDoc(doc(_db, "users", _getUid()), {
    [field]: has ? arrayRemove(chatId) : arrayUnion(chatId)
  });
  me[field] = has ? arr.filter(x => x !== chatId) : [...arr, chatId];
  return !has;
}

export async function toggleStarMessage(item) {
  const me = _getProfile();
  const list = me.starred || [];
  const exists = list.some(s => s.msgId === item.msgId);
  const next = exists ? list.filter(s => s.msgId !== item.msgId) : [item, ...list].slice(0, 50);
  await updateDoc(doc(_db, "users", _getUid()), { starred: next });
  me.starred = next;
  _toast(exists ? "Star hataya" : "⭐ Message Starred!");
}

export function openStarredModal() {
  const list = _getProfile()?.starred || [];
  const box = $("info-modal-body");
  box.innerHTML = `<h3 class="font-bold text-sm mb-3">⭐ Starred / Saved Messages</h3><div id="star-list" class="space-y-2 max-h-72 overflow-y-auto"></div>`;
  const sl = $("star-list");
  if (!list.length) sl.innerHTML = `<p class="text-xs text-gray-400 text-center py-6">Koi starred message nahi hai.</p>`;
  list.forEach(s => {
    const card = document.createElement("div");
    card.className = "p-2.5 bg-amber-50 border border-amber-100 rounded-xl text-xs";
    card.innerHTML = `<div class="font-bold text-amber-900">${_esc(s.senderName)}</div><div class="mt-0.5 text-gray-800">${_esc(s.text)}</div>`;
    sl.appendChild(card);
  });
  $("info-modal").classList.remove("hidden");
}

async function lookupUid(q) {
  const phone10 = _normPhone(q);
  if (/^\d{10}$/.test(q) || (phone10.length === 10 && /^\d+$/.test(q))) {
    const pSnap = await getDoc(doc(_db, "phoneIndex", phone10));
    return pSnap.exists() ? pSnap.data().uid : null;
  }
  const uSnap = await getDoc(doc(_db, "usernameIndex", q));
  return uSnap.exists() ? uSnap.data().uid : null;
      }
