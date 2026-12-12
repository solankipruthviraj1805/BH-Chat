import {
  doc, getDoc, getDocs, updateDoc, collection, query, limit
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getChats, _openChat, _toast, _esc, _defaultDp;
let qrScanner = null;
let motionHandler = null;
let lastShakeTime = 0;

const $ = (id) => document.getElementById(id);

export function initDiscoverTools(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getChats = ctx.getChats;
  _openChat = ctx.openChat; _toast = ctx.toast; _esc = ctx.esc; _defaultDp = ctx.defaultDp;

  $("dt-scan-btn").onclick = openQrScanner;
  $("menu-scan-qr").onclick = () => { $("top-plus-menu").classList.add("hidden"); openQrScanner(); };
  $("qr-close-btn").onclick = closeQrScanner;

  $("dt-shake-btn").onclick = openShakeModal;
  $("shake-close-btn").onclick = closeShakeModal;
  $("shake-trigger-btn").onclick = triggerShakeSearch;

  $("dt-nearby-btn").onclick = openNearbyModal;
  $("nearby-close-btn").onclick = () => $("nearby-modal").classList.add("hidden");
  $("nearby-clear-btn").onclick = clearMyLocation;

  $("global-search-input").oninput = (e) => runGlobalSearch(e.target.value.trim());
}

// 1. REAL CAMERA QR SCANNER
async function openQrScanner() {
  $("qr-result-box").classList.add("hidden");
  $("qr-modal").classList.remove("hidden");
  try {
    if (!window.Html5Qrcode) return _toast("Scanner load ho raha hai, 2 second baad try karein");
    qrScanner = new window.Html5Qrcode("qr-reader");
    await qrScanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (text) => {
        await stopQrOnly();
        handleScannedQr(text);
      },
      () => {}
    );
  } catch (err) {
    _toast("Camera permission Allow karo: " + (err.message || err));
  }
}

async function stopQrOnly() {
  if (qrScanner) {
    try { if (qrScanner.isScanning) await qrScanner.stop(); qrScanner.clear(); } catch {}
    qrScanner = null;
  }
}

async function closeQrScanner() {
  await stopQrOnly();
  $("qr-modal").classList.add("hidden");
}

async function handleScannedQr(text) {
  if (text.startsWith("bhchat:")) {
    const parts = text.split(":");
    if (parts[1] === "group") {
      $("qr-modal").classList.add("hidden");
      return _toast("Yeh Group QR hai! Group Admin se add karwayein.");
    }
    const username = parts[1];
    const uSnap = await getDoc(doc(_db, "usernameIndex", username));
    if (uSnap.exists()) {
      const uid = uSnap.data().uid;
      if (uid === _getUid()) { $("qr-modal").classList.add("hidden"); return _toast("Yeh aapka khud ka QR hai 😄"); }
      const userSnap = await getDoc(doc(_db, "users", uid));
      if (userSnap.exists()) {
        $("qr-modal").classList.add("hidden");
        _toast(`✅ ${userSnap.data().name} mil gaya!`);
        return _openChat(userSnap.data());
      }
    }
  }
  $("qr-result-text").textContent = text;
  $("qr-result-box").classList.remove("hidden");
  $("qr-copy-btn").onclick = () => { navigator.clipboard?.writeText(text); _toast("QR Text copy ho gaya!"); };
}

// 2. WECHAT SHAKE (PHONE HILAO!)
function openShakeModal() {
  $("shake-result").innerHTML = `<p class="text-xs text-emerald-200">Phone hila kar ya neeche button dabakar dekhein kaun online hai!</p>`;
  $("shake-modal").classList.remove("hidden");

  motionHandler = (e) => {
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const total = Math.abs(acc.x || 0) + Math.abs(acc.y || 0) + Math.abs(acc.z || 0);
    if (total > 28 && Date.now() - lastShakeTime > 1800) {
      lastShakeTime = Date.now();
      triggerShakeSearch();
    }
  };
  window.addEventListener("devicemotion", motionHandler);
}

function closeShakeModal() {
  if (motionHandler) { window.removeEventListener("devicemotion", motionHandler); motionHandler = null; }
  $("shake-modal").classList.add("hidden");
}

function playShakeSound() {
  try {
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = "triangle"; osc.frequency.setValueAtTime(320, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(760, ctx.currentTime + 0.18);
    g.gain.value = 0.08; osc.connect(g); g.connect(ctx.destination);
    osc.start(); setTimeout(() => { osc.stop(); ctx.close().catch(() => {}); }, 220);
  } catch {}
}

async function triggerShakeSearch() {
  playShakeSound();
  const box = $("shake-result");
  box.innerHTML = `<p class="text-xs text-white animate-pulse">🔍 Dhundh rahe hain...</p>`;
  try {
    await updateDoc(doc(_db, "users", _getUid()), { lastShakeAt: Date.now() }).catch(() => {});
    const snap = await getDocs(query(collection(_db, "users"), limit(25)));
    const others = snap.docs.map(d => d.data()).filter(u => u.uid !== _getUid() && u.name);
    if (!others.length) {
      box.innerHTML = `<p class="text-xs text-gray-300">Abhi koi aur user nahi mila. Dosto ko invite karein!</p>`;
      return;
    }
    const pick = others[Math.floor(Math.random() * others.length)];
    box.innerHTML = `
      <div class="bg-white text-gray-900 rounded-2xl p-3.5 flex items-center justify-between shadow-xl">
        <div class="flex items-center gap-3 min-w-0">
          <img src="${_esc(pick.photoURL || _defaultDp(pick.name))}" class="w-12 h-12 rounded-full object-cover" />
          <div class="text-left min-w-0">
            <div class="font-bold text-sm truncate">${_esc(pick.name)}</div>
            <div class="text-xs text-emerald-700">@${_esc(pick.username || "user")}</div>
          </div>
        </div>
        <button id="shake-chat-go" class="bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl">Say Hi 👋</button>
      </div>`;
    $("shake-chat-go").onclick = () => { closeShakeModal(); _openChat(pick); };
  } catch (err) {
    box.innerHTML = `<p class="text-xs text-red-300">Error: ${_esc(err.message)}</p>`;
  }
}

// 3. PEOPLE NEARBY (GPS WITH PRIVACY CLEAR)
function openNearbyModal() {
  $("nearby-list").innerHTML = `<p class="text-xs text-gray-500 text-center py-6">📍 Aapki location aur aas-paas ke users dhundh rahe hain...</p>`;
  $("nearby-modal").classList.remove("hidden");

  if (!navigator.geolocation) {
    $("nearby-list").innerHTML = `<p class="text-xs text-red-500 text-center py-6">Phone GPS support nahi hai.</p>`;
    return;
  }

  navigator.geolocation.getCurrentPosition(async (pos) => {
    const myLat = pos.coords.latitude, myLng = pos.coords.longitude;
    try {
      await updateDoc(doc(_db, "users", _getUid()), {
        nearby: { active: true, lat: myLat, lng: myLng, at: Date.now() }
      });
      const snap = await getDocs(query(collection(_db, "users"), limit(30)));
      const users = snap.docs.map(d => d.data())
        .filter(u => u.uid !== _getUid() && u.nearby?.active && u.nearby.lat != null)
        .map(u => ({ ...u, distKm: haversineKm(myLat, myLng, u.nearby.lat, u.nearby.lng) }))
        .sort((a, b) => a.distKm - b.distKm);

      const list = $("nearby-list");
      if (!users.length) {
        list.innerHTML = `<p class="text-xs text-gray-500 text-center py-6">Abhi aas-paas koi BH Chat user Nearby ON karke nahi hai.<br/>Jab doosra user bhi People Nearby kholega tab yahan dikhega!</p>`;
        return;
      }
      list.innerHTML = "";
      users.forEach(u => {
        const distTxt = u.distKm < 1 ? `${Math.round(u.distKm * 1000)} m away` : `${u.distKm.toFixed(1)} km away`;
        const row = document.createElement("div");
        row.className = "flex items-center justify-between p-2.5 bg-gray-50 rounded-xl border";
        row.innerHTML = `
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${_esc(u.photoURL || _defaultDp(u.name))}" class="w-10 h-10 rounded-full object-cover" />
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">${_esc(u.name)}</div>
              <div class="text-[11px] text-emerald-700 font-medium">📍 ${distTxt}</div>
            </div>
          </div>
          <button class="bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">Chat</button>`;
        row.querySelector("button").onclick = () => { $("nearby-modal").classList.add("hidden"); _openChat(u); };
        list.appendChild(row);
      });
    } catch (err) {
      $("nearby-list").innerHTML = `<p class="text-xs text-red-500 text-center py-4">${_esc(err.message)}</p>`;
    }
  }, (err) => {
    $("nearby-list").innerHTML = `<p class="text-xs text-red-500 text-center py-6">Location Allow karo / Phone GPS ON karo.</p>`;
  }, { enableHighAccuracy: true, timeout: 10000 });
}

async function clearMyLocation() {
  await updateDoc(doc(_db, "users", _getUid()), { nearby: { active: false, lat: null, lng: null } }).catch(() => {});
  $("nearby-modal").classList.add("hidden");
  _toast("🧹 Aapki location hata di gayi (Hidden)");
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 4. GLOBAL SEARCH (CHATS + TOOLS)
function runGlobalSearch(q) {
  const out = $("global-search-results");
  if (!q) { out.classList.add("hidden"); out.innerHTML = ""; return; }
  const low = q.toLowerCase();
  const uid = _getUid();
  const matches = (_getChats() || []).filter(c => {
    const name = c.isGroup ? c.groupName : (c.participantInfo?.[c.participants.find(id => id !== uid)]?.name || "");
    return name.toLowerCase().includes(low) || (c.lastMessage || "").toLowerCase().includes(low);
  });

  out.classList.remove("hidden");
  out.innerHTML = matches.length ? "" : `<p class="text-xs text-gray-400 p-2">Koi chat nahi mili. Contacts tab mein number/@username se dhundhein.</p>`;
  matches.slice(0, 6).forEach(c => {
    const otherId = !c.isGroup ? c.participants.find(id => id !== uid) : null;
    const target = c.isGroup ? { isGroup: true, id: c.id, name: c.groupName, photoURL: c.groupPhoto, ...c } : { ...(c.participantInfo?.[otherId] || {}), uid: otherId };
    const row = document.createElement("div");
    row.className = "flex items-center gap-2.5 p-2 hover:bg-gray-50 rounded-xl cursor-pointer text-xs";
    row.innerHTML = `<img src="${_esc(target.photoURL || _defaultDp(target.name))}" class="w-8 h-8 rounded-full" /><div class="min-w-0 flex-1"><div class="font-bold truncate">${_esc(target.name)}</div><div class="text-gray-500 truncate">${_esc(c.lastMessage || "")}</div></div>`;
    row.onclick = () => { out.classList.add("hidden"); $("global-search-input").value = ""; _openChat(target); };
    out.appendChild(row);
  });
}
