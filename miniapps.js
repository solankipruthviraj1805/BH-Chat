import {
  doc, collection, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _toast, _esc;
let activeCleanup = null;

const $ = (id) => document.getElementById(id);

const APPS = [
  { id: "ttt", icon: "⭕", name: "Tic-Tac-Toe", cat: "Mini-Game", bg: "bg-purple-100" },
  { id: "snake", icon: "🐍", name: "Snake Classic", cat: "Mini-Game", bg: "bg-emerald-100" },
  { id: "food", icon: "🍔", name: "BH Food Express", cat: "Food Order", bg: "bg-orange-100" },
  { id: "shop", icon: "🛒", name: "Desi Bazaar", cat: "Shopping", bg: "bg-blue-100" },
  { id: "calc", icon: "🧮", name: "EMI & Discount", cat: "Utility Tool", bg: "bg-amber-100" },
  { id: "notes", icon: "📝", name: "Quick Notes", cat: "Utility Tool", bg: "bg-rose-100" }
];

export function initMiniApps(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _toast = ctx.toast; _esc = ctx.esc;

  $("dt-miniapps-btn").onclick = openMiniAppsHub;
  $("chats-mini-btn").onclick = openMiniAppsHub;
  $("ma-back-btn").onclick = () => $("miniapps-screen").classList.add("hidden");
  $("ma-search").oninput = (e) => renderGrid(e.target.value.trim().toLowerCase());
  $("ma-run-close").onclick = closeRunner;
}

function openMiniAppsHub() {
  $("ma-search").value = "";
  renderRecent();
  renderGrid("");
  $("miniapps-screen").classList.remove("hidden");
}

function getRecentIds() {
  try { return JSON.parse(localStorage.getItem("bh_recent_mini") || "[]"); } catch { return []; }
}

function pushRecent(id) {
  const next = [id, ...getRecentIds().filter(x => x !== id)].slice(0, 4);
  localStorage.setItem("bh_recent_mini", JSON.stringify(next));
  renderRecent();
}

function renderRecent() {
  const ids = getRecentIds();
  const box = $("ma-recent-box"), list = $("ma-recent-list");
  if (!ids.length) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  list.innerHTML = "";
  ids.forEach(id => {
    const a = APPS.find(x => x.id === id);
    if (!a) return;
    const btn = document.createElement("button");
    btn.className = "flex flex-col items-center gap-1 min-w-[68px] p-2 bg-white rounded-2xl border shadow-sm active:scale-95";
    btn.innerHTML = `<span class="text-2xl">${a.icon}</span><span class="text-[10px] font-bold truncate w-16">${a.name}</span>`;
    btn.onclick = () => launchMiniApp(a.id);
    list.appendChild(btn);
  });
}

function renderGrid(filter) {
  const grid = $("ma-grid");
  const list = APPS.filter(a => !filter || a.name.toLowerCase().includes(filter) || a.cat.toLowerCase().includes(filter));
  grid.innerHTML = list.length ? "" : `<p class="col-span-2 text-center text-xs text-gray-400 py-8">Koi Mini-App nahi mila.</p>`;
  list.forEach(a => {
    const card = document.createElement("button");
    card.className = "bg-white p-4 rounded-2xl border border-gray-200 shadow-sm flex flex-col items-start text-left active:scale-95 transition";
    card.innerHTML = `
      <span class="w-11 h-11 ${a.bg} rounded-xl flex items-center justify-center text-2xl mb-2.5">${a.icon}</span>
      <div class="font-bold text-sm text-gray-900">${a.name}</div>
      <div class="text-[11px] text-gray-400">${a.cat}</div>`;
    card.onclick = () => launchMiniApp(a.id);
    grid.appendChild(card);
  });
}

function closeRunner() {
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
  $("ma-runner-modal").classList.add("hidden");
  $("ma-run-body").innerHTML = "";
}

function launchMiniApp(id) {
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
  pushRecent(id);
  const app = APPS.find(x => x.id === id);
  $("ma-run-title").textContent = `${app.icon} ${app.name}`;
  const body = $("ma-run-body");
  body.innerHTML = "";
  $("ma-runner-modal").classList.remove("hidden");

  if (id === "ttt") mountTicTacToe(body);
  else if (id === "snake") mountSnake(body);
  else if (id === "food") mountStore(body, "BH Food Express", [
    { name: "Masala Chai + Samosa", price: 45, emoji: "☕" },
    { name: "Hyderabadi Veg Biryani", price: 180, emoji: "🍛" },
    { name: "Paneer Tikka Pizza", price: 249, emoji: "🍕" },
    { name: "Special Desi Thali", price: 199, emoji: "🍱" }
  ]);
  else if (id === "shop") mountStore(body, "Desi Bazaar", [
    { name: "Wireless Earbuds Pro", price: 799, emoji: "🎧" },
    { name: "Smart Fitness Band", price: 999, emoji: "⌚" },
    { name: "Steel Water Bottle", price: 299, emoji: "🍼" },
    { name: "Cotton Desi Kurta", price: 549, emoji: "👕" }
  ]);
  else if (id === "calc") mountCalc(body);
  else if (id === "notes") mountNotes(body);
}

// 1. TIC-TAC-TOE (VS SMART AI)
function mountTicTacToe(body) {
  let board = Array(9).fill(""), over = false, score = { x: 0, o: 0 };
  body.innerHTML = `
    <div class="text-center space-y-3">
      <div id="ttt-info" class="text-xs font-bold bg-purple-50 text-purple-800 py-2 rounded-xl">Aapki Baari (❌) vs BH Bot (⭕)</div>
      <div id="ttt-board" class="grid grid-cols-3 gap-2 max-w-[240px] mx-auto"></div>
      <div class="flex justify-between items-center text-xs px-4">
        <span>You (❌): <b id="sx">0</b></span>
        <button id="ttt-reset" class="bg-gray-900 text-white px-4 py-1.5 rounded-xl font-bold">New Game</button>
        <span>Bot (⭕): <b id="so">0</b></span>
      </div>
    </div>`;

  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const checkWin = (b) => {
    for (const [a,c,d] of wins) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    return b.every(Boolean) ? "draw" : null;
  };

  function draw() {
    const grid = $("ttt-board"); grid.innerHTML = "";
    board.forEach((v, i) => {
      const cell = document.createElement("button");
      cell.className = "h-16 bg-gray-100 rounded-2xl text-2xl font-extrabold flex items-center justify-center active:scale-95";
      cell.textContent = v === "X" ? "❌" : (v === "O" ? "⭕" : "");
      cell.onclick = () => {
        if (over || board[i]) return;
        board[i] = "X";
        let res = checkWin(board);
        if (!res) {
          const empty = board.map((x, idx) => x ? -1 : idx).filter(x => x >= 0);
          if (empty.length) board[empty[Math.floor(Math.random() * empty.length)]] = "O";
          res = checkWin(board);
        }
        if (res === "X") { over = true; score.x++; $("ttt-info").textContent = "🎉 Aap Jeet Gaye!"; }
        else if (res === "O") { over = true; score.o++; $("ttt-info").textContent = "🤖 Bot Jeet Gaya!"; }
        else if (res === "draw") { over = true; $("ttt-info").textContent = "🤝 Match Draw!"; }
        $("sx").textContent = score.x; $("so").textContent = score.o;
        draw();
      };
      grid.appendChild(cell);
    });
  }
  $("ttt-reset").onclick = () => { board = Array(9).fill(""); over = false; $("ttt-info").textContent = "Aapki Baari (❌) vs BH Bot (⭕)"; draw(); };
  draw();
}

// 2. SNAKE CLASSIC (TOUCH D-PAD)
function mountSnake(body) {
  body.innerHTML = `
    <div class="flex flex-col items-center space-y-3">
      <div class="flex justify-between w-full max-w-[260px] text-xs font-bold">
        <span>Score: <b id="sn-score" class="text-emerald-600">0</b></span>
        <span>Best: <b id="sn-best">${localStorage.getItem("bh_snake_best") || 0}</b></span>
      </div>
      <canvas id="sn-cvs" width="260" height="260" class="bg-gray-900 rounded-2xl border-2 border-emerald-500"></canvas>
      <div class="grid grid-cols-3 gap-1.5 w-36">
        <div></div><button id="sn-up" class="bg-gray-200 py-2.5 rounded-xl text-lg active:bg-emerald-200">⬆️</button><div></div>
        <button id="sn-left" class="bg-gray-200 py-2.5 rounded-xl text-lg active:bg-emerald-200">⬅️</button>
        <button id="sn-down" class="bg-gray-200 py-2.5 rounded-xl text-lg active:bg-emerald-200">⬇️</button>
        <button id="sn-right" class="bg-gray-200 py-2.5 rounded-xl text-lg active:bg-emerald-200">➡️</button>
      </div>
    </div>`;

  const cvs = $("sn-cvs"), ctx = cvs.getContext("2d"), sz = 13, cells = 20;
  let snake = [{ x: 10, y: 10 }], dir = { x: 1, y: 0 }, food = { x: 15, y: 10 }, score = 0;

  const setDir = (nx, ny) => { if (dir.x !== -nx && dir.y !== -ny) dir = { x: nx, y: ny }; };
  $("sn-up").onclick = () => setDir(0, -1); $("sn-down").onclick = () => setDir(0, 1);
  $("sn-left").onclick = () => setDir(-1, 0); $("sn-right").onclick = () => setDir(1, 0);

  const timer = setInterval(() => {
    const head = { x: (snake[0].x + dir.x + cells) % cells, y: (snake[0].y + dir.y + cells) % cells };
    if (snake.some(s => s.x === head.x && s.y === head.y)) {
      _toast(`Game Over! Score: ${score}`);
      snake = [{ x: 10, y: 10 }]; dir = { x: 1, y: 0 }; score = 0; $("sn-score").textContent = 0; return;
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 10; $("sn-score").textContent = score;
      const best = Math.max(score, +(localStorage.getItem("bh_snake_best") || 0));
      localStorage.setItem("bh_snake_best", best); $("sn-best").textContent = best;
      food = { x: Math.floor(Math.random() * cells), y: Math.floor(Math.random() * cells) };
    } else snake.pop();

    ctx.fillStyle = "#111827"; ctx.fillRect(0, 0, 260, 260);
    ctx.fillStyle = "#ef4444"; ctx.fillRect(food.x * sz, food.y * sz, sz - 1, sz - 1);
    snake.forEach((s, i) => { ctx.fillStyle = i === 0 ? "#34d399" : "#10b981"; ctx.fillRect(s.x * sz, s.y * sz, sz - 1, sz - 1); });
  }, 160);

  activeCleanup = () => clearInterval(timer);
}

// 3. FOOD & SHOPPING MINI-APP (PAY WITH BH WALLET)
function mountStore(body, title, items) {
  let cart = [];
  body.innerHTML = `
    <div class="space-y-2.5">
      <div id="st-items" class="space-y-2 max-h-60 overflow-y-auto"></div>
      <div class="bg-emerald-50 border border-emerald-200 p-3 rounded-2xl flex items-center justify-between">
        <div class="text-xs"><div class="text-gray-500">Total Bill:</div><div id="st-total" class="text-base font-extrabold text-emerald-800">₹0</div></div>
        <button id="st-pay-btn" class="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold">Pay via BH Wallet</button>
      </div>
    </div>`;

  const box = $("st-items");
  const updateTotal = () => { $("st-total").textContent = `₹${cart.reduce((s, x) => s + x.price, 0)}`; };
  items.forEach(it => {
    const row = document.createElement("div");
    row.className = "flex items-center justify-between p-2.5 bg-gray-50 rounded-xl border text-xs";
    row.innerHTML = `<div class="flex items-center gap-2.5"><span class="text-2xl">${it.emoji}</span><div><div class="font-bold">${it.name}</div><div class="text-emerald-700 font-bold">₹${it.price}</div></div></div><button class="bg-gray-900 text-white px-3 py-1.5 rounded-lg font-bold">+ Add</button>`;
    row.querySelector("button").onclick = () => { cart.push(it); updateTotal(); _toast(`${it.name} added!`); };
    box.appendChild(row);
  });

  $("st-pay-btn").onclick = async () => {
    const total = cart.reduce((s, x) => s + x.price, 0);
    if (!total) return _toast("Pehle koi item Add karein!");
    try {
      const uid = _getUid(), me = _getProfile();
      await runTransaction(_db, async (tx) => {
        const wRef = doc(_db, "wallets", uid);
        const wSnap = await tx.get(wRef);
        const bal = wSnap.exists() ? (wSnap.data().balance || 0) : 0;
        if (bal < total) throw new Error(`BH Wallet balance kam hai! (Available: ₹${bal})`);
        tx.update(wRef, { balance: bal - total, updatedAt: serverTimestamp() });
        tx.set(doc(collection(_db, "txns")), {
          fromUid: uid, fromName: me.name, toUid: "MINIAPP", toName: title,
          amount: total, type: "miniapp", note: `${cart.length} items ordered`, createdAt: serverTimestamp()
        });
      });
      _toast(`🎉 Order Confirmed! ₹${total} BH Wallet se pay hue!`);
      closeRunner();
    } catch (err) { _toast(err.message); }
  };
}

// 4. CALCULATOR UTILITY
function mountCalc(body) {
  body.innerHTML = `
    <div class="space-y-3 text-xs">
      <div><label class="font-bold text-gray-600">Original Price / Loan (₹)</label><input id="cl-p" type="number" value="1000" class="w-full mt-1 px-3 py-2 rounded-xl border" /></div>
      <div><label class="font-bold text-gray-600">Discount % (ya Interest %)</label><input id="cl-d" type="number" value="20" class="w-full mt-1 px-3 py-2 rounded-xl border" /></div>
      <button id="cl-go" class="w-full bg-emerald-600 text-white py-2.5 rounded-xl font-bold">Calculate</button>
      <div id="cl-res" class="bg-amber-50 p-3 rounded-xl font-bold text-center text-sm text-amber-900">Final Price: ₹800 (Saved ₹200)</div>
    </div>`;
  $("cl-go").onclick = () => {
    const p = +$("cl-p").value || 0, d = +$("cl-d").value || 0;
    const saved = Math.round(p * d / 100);
    $("cl-res").textContent = `Final Price: ₹${p - saved} (Discount: ₹${saved})`;
  };
}

// 5. QUICK NOTES
function mountNotes(body) {
  const key = "bh_quick_notes";
  const load = () => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } };
  body.innerHTML = `
    <div class="space-y-2.5">
      <div class="flex gap-1.5"><input id="nt-inp" type="text" placeholder="Naya note likho..." class="flex-1 px-3 py-2 rounded-xl border text-xs outline-none" /><button id="nt-add" class="bg-emerald-600 text-white px-4 rounded-xl text-xs font-bold">Save</button></div>
      <div id="nt-list" class="space-y-1.5 max-h-56 overflow-y-auto"></div>
    </div>`;
  function draw() {
    const list = load(), box = $("nt-list"); box.innerHTML = "";
    if (!list.length) { box.innerHTML = `<p class="text-xs text-gray-400 text-center py-4">Koi note nahi hai.</p>`; return; }
    list.forEach((txt, i) => {
      const row = document.createElement("div"); row.className = "flex justify-between items-center p-2.5 bg-gray-50 rounded-xl border text-xs";
      row.innerHTML = `<span class="break-words pr-2">${_esc(txt)}</span><button class="text-red-500 font-bold">✕</button>`;
      row.querySelector("button").onclick = () => { const n = load(); n.splice(i, 1); localStorage.setItem(key, JSON.stringify(n)); draw(); };
      box.appendChild(row);
    });
  }
  $("nt-add").onclick = () => {
    const v = $("nt-inp").value.trim(); if (!v) return;
    localStorage.setItem(key, JSON.stringify([v, ...load()]));
    $("nt-inp").value = ""; draw();
  };
  draw();
}
