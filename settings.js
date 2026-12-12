import {
  doc, updateDoc, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _toast, _esc;
let pinBuffer = "";

const $ = (id) => document.getElementById(id);

const LANG_MAP = {
  hinglish: { chats: "Chats", contacts: "Contacts", discover: "Discover", me: "Me", ph: "Message likho (@mention)..." },
  english: { chats: "Chats", contacts: "Contacts", discover: "Discover", me: "Profile", ph: "Type a message (@mention)..." },
  hindi: { chats: "चैट्स", contacts: "संपर्क", discover: "खोजें", me: "प्रोफ़ाइल", ph: "संदेश लिखें (@mention)..." }
};

export function initSettings(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _toast = ctx.toast; _esc = ctx.esc;

  applySavedPreferences();
  checkPinLockOnStart();

  $("me-settings-btn").onclick = openSettingsScreen;
  $("set-back-btn").onclick = () => $("settings-screen").classList.add("hidden");
  $("header-dark-btn").onclick = toggleDarkMode;
  $("set-dark-toggle").onchange = (e) => setDarkMode(e.target.checked);

  $("set-dnd-toggle").onchange = (e) => {
    localStorage.setItem("bh_dnd", e.target.checked ? "1" : "0");
    _toast(e.target.checked ? "🔕 Do Not Disturb ON" : "🔔 Notifications ON");
  };

  $("set-lang").onchange = (e) => {
    localStorage.setItem("bh_lang", e.target.value);
    applyLanguage(e.target.value);
    _toast("Language updated!");
  };

  $("set-font").onchange = (e) => {
    localStorage.setItem("bh_font", e.target.value);
    applyFontSize(e.target.value);
  };

  $("set-wallpaper").onchange = (e) => {
    localStorage.setItem("bh_wall", e.target.value);
    applyWallpaper(e.target.value);
    _toast("🎨 Chat Wallpaper badal gaya!");
  };

  $("set-pin-save").onclick = () => {
    const p = $("set-pin-inp").value.trim();
    if (!/^\d{4}$/.test(p)) return _toast("4 digit ka number daalo (jaise: 1234)!");
    localStorage.setItem("bh_app_pin", p);
    $("set-pin-inp").value = "";
    _toast("🔐 4-Digit App PIN Lock set ho gaya!");
  };

  $("set-pin-clear").onclick = () => {
    localStorage.removeItem("bh_app_pin");
    _toast("🔓 App PIN Lock hata diya gaya!");
  };

  $("set-search-privacy").onchange = async (e) => {
    const val = e.target.checked;
    await updateDoc(doc(_db, "users", _getUid()), { allowSearch: val }).catch(() => {});
    if (_getProfile()) _getProfile().allowSearch = val;
    _toast(val ? "Search Privacy: Sab dhundh sakte hain" : "Privacy ON: Search mein hide");
  };

  $("set-clear-cache-btn").onclick = () => {
    localStorage.removeItem("bh_recent_mini");
    localStorage.removeItem("bh_quick_notes");
    updateCacheText();
    _toast("🧹 App cache saaf ho gaya!");
  };

  $("set-help-btn").onclick = () => alert("BH Chat Help & Support\n\n• Koi bhi samasya ya feedback ke liye apne creator @pruthiviraj ko BH Chat par message karein!\n• Version: 2.0 Super App");
  $("set-terms-btn").onclick = () => alert("BH Chat Terms & Privacy\n\n• Aapke chats aur profile Firebase par secure hain.\n• BH Wallet abhi Demo/Virtual Coins par chalta hai.\n• Kisi ko bhi OTP ya password share na karein.");
}

function applySavedPreferences() {
  setDarkMode(localStorage.getItem("bh_dark") === "1", true);
  applyLanguage(localStorage.getItem("bh_lang") || "hinglish");
  applyFontSize(localStorage.getItem("bh_font") || "normal");
  applyWallpaper(localStorage.getItem("bh_wall") || "classic");
}

function toggleDarkMode() {
  setDarkMode(!document.body.classList.contains("bh-dark"));
}

function setDarkMode(on, silent) {
  document.body.classList.toggle("bh-dark", on);
  localStorage.setItem("bh_dark", on ? "1" : "0");
  if ($("set-dark-toggle")) $("set-dark-toggle").checked = on;
  if ($("header-dark-btn")) $("header-dark-btn").textContent = on ? "☀️" : "🌙";
  if (!silent) _toast(on ? "🌙 Dark Mode ON" : "☀️ Light Mode ON");
}

function applyLanguage(lang) {
  const m = LANG_MAP[lang] || LANG_MAP.hinglish;
  const tabs = document.querySelectorAll(".nav-btn");
  if (tabs[0]) tabs[0].lastChild.textContent = m.chats;
  if (tabs[1]) tabs[1].lastChild.textContent = m.contacts;
  if (tabs[2]) tabs[2].lastChild.textContent = m.discover;
  if (tabs[3]) tabs[3].lastChild.textContent = m.me;
  if ($("msg-input")) $("msg-input").placeholder = m.ph;
}

function applyFontSize(sz) {
  const map = { small: "14px", normal: "16px", large: "18px" };
  document.documentElement.style.fontSize = map[sz] || "16px";
}

export function applyWallpaper(w) {
  const room = $("chat-room");
  if (!room) return;
  const colors = { classic: "#efeae2", ocean: "#dbeafe", mint: "#d1fae5", rose: "#ffe4e6", midnight: "#0f172a" };
  room.style.backgroundColor = document.body.classList.contains("bh-dark") ? "#0b141a" : (colors[w] || "#efeae2");
}

function updateCacheText() {
  const bytes = JSON.stringify(localStorage).length;
  $("set-cache-info").textContent = `Used: ${(bytes / 1024).toFixed(1)} KB`;
}

function openSettingsScreen() {
  const me = _getProfile();
  $("set-dark-toggle").checked = localStorage.getItem("bh_dark") === "1";
  $("set-dnd-toggle").checked = localStorage.getItem("bh_dnd") === "1";
  $("set-lang").value = localStorage.getItem("bh_lang") || "hinglish";
  $("set-font").value = localStorage.getItem("bh_font") || "normal";
  $("set-wallpaper").value = localStorage.getItem("bh_wall") || "classic";
  $("set-search-privacy").checked = me?.allowSearch !== false;
  $("set-device-info").textContent = `📱 ${navigator.platform || "Android"} • Online Now (Active)`;
  updateCacheText();
  renderBlockedList();
  $("settings-screen").classList.remove("hidden");
}

function renderBlockedList() {
  const me = _getProfile();
  const list = me?.blockedUsers || [];
  const box = $("set-blocked-list");
  if (!list.length) { box.innerHTML = `<p class="text-xs text-gray-400">Koi blocked user nahi hai.</p>`; return; }
  box.innerHTML = "";
  list.forEach(b => {
    const row = document.createElement("div");
    row.className = "flex items-center justify-between p-2 bg-gray-50 rounded-xl border text-xs";
    row.innerHTML = `<span class="font-bold">${_esc(b.name || b.uid)}</span><button class="text-emerald-600 font-bold">Unblock</button>`;
    row.querySelector("button").onclick = async () => {
      await updateDoc(doc(_db, "users", _getUid()), { blockedUsers: arrayRemove(b) });
      me.blockedUsers = me.blockedUsers.filter(x => x.uid !== b.uid);
      _toast("User Unblocked!"); renderBlockedList();
    };
    box.appendChild(row);
  });
}

export async function toggleBlockUser(friend) {
  const me = _getProfile();
  const list = me?.blockedUsers || [];
  const item = list.find(x => x.uid === friend.uid);
  if (item) {
    await updateDoc(doc(_db, "users", _getUid()), { blockedUsers: arrayRemove(item) });
    me.blockedUsers = list.filter(x => x.uid !== friend.uid);
    _toast(`✅ ${friend.name} Unblocked!`);
  } else {
    const obj = { uid: friend.uid, name: friend.name };
    await updateDoc(doc(_db, "users", _getUid()), { blockedUsers: arrayUnion(obj) });
    me.blockedUsers = [...list, obj];
    _toast(`🚫 ${friend.name} Blocked!`);
  }
}

// 4-DIGIT PIN LOCK OVERLAY
function checkPinLockOnStart() {
  const saved = localStorage.getItem("bh_app_pin");
  if (!saved) return;
  pinBuffer = "";
  renderPinDots();
  $("pin-lock-screen").classList.remove("hidden");

  document.querySelectorAll(".pin-key").forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.key;
      if (k === "del") pinBuffer = pinBuffer.slice(0, -1);
      else if (pinBuffer.length < 4) pinBuffer += k;
      renderPinDots();
      if (pinBuffer.length === 4) {
        if (pinBuffer === saved) {
          $("pin-lock-screen").classList.add("hidden");
          _toast("🔓 BH Chat Unlocked");
        } else {
          pinBuffer = ""; renderPinDots();
          _toast("❌ Galat PIN! Dobara try karein");
        }
      }
    };
  });
}

function renderPinDots() {
  $("pin-dots").textContent = "● ".repeat(pinBuffer.length) + "○ ".repeat(4 - pinBuffer.length);
}
