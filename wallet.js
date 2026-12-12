import {
  doc, getDoc, setDoc, addDoc, updateDoc, collection,
  onSnapshot, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _getActiveChat, _sendMessage, _toast, _esc, _normPhone;
let unsubUserWal = null;
let currentHpWallet = { balance: 1000, upiId: "", txns: [] };

const $ = (id) => document.getElementById(id);

export function initWallet(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _getActiveChat = ctx.getActiveChat; _sendMessage = ctx.sendMessage;
  _toast = ctx.toast; _esc = ctx.esc; _normPhone = ctx.normPhone;

  $("dt-wallet-btn").onclick = openWalletScreen;
  $("me-wallet-btn").onclick = openWalletScreen;
  $("wal-back-btn").onclick = () => $("wallet-screen").classList.add("hidden");

  $("wal-send-btn").onclick = handleWalletTransfer;
  $("wal-save-upi-btn").onclick = saveUpiLink;
  $("wal-bill-btn").onclick = handleBillPayment;

  $("pro-pay-btn").onclick = () => {
    $("plus-drawer").classList.add("hidden");
    const chat = _getActiveChat();
    if (chat?.isGroup) return _toast("Group mein Shagun 🧧 bhejein, ya 1-on-1 chat mein HP Pay karein!");
    $("pay-amount").value = ""; $("pay-note").value = "";
    $("pay-modal").classList.remove("hidden");
  };

  $("pro-shagun-btn").onclick = () => {
    $("plus-drawer").classList.add("hidden");
    const chat = _getActiveChat();
    $("shagun-count").value = chat?.isGroup ? Math.min(5, (chat.participants || []).length) : 1;
    $("shagun-count-wrap").classList.toggle("hidden", !chat?.isGroup);
    $("shagun-amt").value = "";
    $("shagun-modal").classList.remove("hidden");
  };

  $("pay-submit-btn").onclick = submitChatPay;
  $("shagun-submit-btn").onclick = submitShagun;
}

export async function ensureWallet() {
  const uid = _getUid();
  if (!uid) return;
  const ref = doc(_db, "users", uid);
  const snap = await getDoc(ref);
  if (snap.exists() && !snap.data().hpWallet) {
    const initData = {
      balance: 1000,
      upiId: "",
      txns: [{ id: Date.now(), name: "HP Pay Welcome Bonus", note: "Starter Balance 🎁", amount: 1000, credit: true }]
    };
    await setDoc(ref, { hpWallet: initData }, { merge: true });
  }
}

async function openWalletScreen() {
  $("wallet-screen").classList.remove("hidden");
  const me = _getProfile();
  if (me && window.QRCode) {
    $("wal-qr").innerHTML = "";
    new window.QRCode($("wal-qr"), { text: `hppay:${me.username}:${me.phone}`, width: 120, height: 120 });
  }

  try { await ensureWallet(); } catch {}

  if (unsubUserWal) unsubUserWal();
  unsubUserWal = onSnapshot(doc(_db, "users", _getUid()), (snap) => {
    const w = snap.data()?.hpWallet || { balance: 1000, upiId: "", txns: [] };
    currentHpWallet = w;
    $("wal-balance").textContent = `₹${(w.balance ?? 1000).toLocaleString("en-IN")}`;
    $("wal-upi-input").value = w.upiId || "";
    renderTxns(w.txns || []);
  });
}

function renderTxns(list) {
  const box = $("wal-txns");
  if (!list.length) { box.innerHTML = `<p class="text-xs text-gray-400 text-center py-4">Abhi koi transaction nahi hai.</p>`; return; }
  box.innerHTML = "";
  list.slice(0, 30).forEach(t => {
    const row = document.createElement("div");
    row.className = "flex items-center justify-between p-2.5 bg-gray-50 rounded-xl border text-xs";
    row.innerHTML = `
      <div class="min-w-0 pr-2">
        <div class="font-bold truncate">${_esc(t.name)}</div>
        <div class="text-[11px] text-gray-500 truncate">${_esc(t.note || "")}</div>
      </div>
      <div class="font-extrabold ${t.credit ? "text-emerald-600" : "text-red-600"}">${t.credit ? "+" : "-"}₹${t.amount}</div>`;
    box.appendChild(row);
  });
}

async function updateMyWallet(delta, txnItem) {
  const uid = _getUid();
  const ref = doc(_db, "users", uid);
  const snap = await getDoc(ref);
  const w = snap.data()?.hpWallet || { balance: 1000, upiId: "", txns: [] };
  const nextBal = (w.balance ?? 1000) + delta;
  if (nextBal < 0) throw new Error(`HP Pay Balance kam hai! (Available: ₹${w.balance})`);
  const nextTxns = [txnItem, ...(w.txns || [])].slice(0, 40);
  await setDoc(ref, { hpWallet: { ...w, balance: nextBal, txns: nextTxns } }, { merge: true });
}

async function saveUpiLink() {
  const upiId = $("wal-upi-input").value.trim();
  if (!upiId.includes("@")) return _toast("Sahi UPI ID daalo (jaise: name@oksbi)");
  const ref = doc(_db, "users", _getUid());
  await setDoc(ref, { hpWallet: { ...currentHpWallet, upiId } }, { merge: true });
  _toast("🏦 HP Pay mein UPI ID link ho gayi!");
}

async function handleWalletTransfer() {
  const q = $("wal-to-input").value.trim().toLowerCase().replace(/^@/, "");
  const amt = parseInt($("wal-amt-input").value, 10);
  if (!q) return _toast("Dost ka @username ya 10-digit number daalo!");
  if (!amt || amt <= 0) return _toast("Sahi amount daalo!");

  try {
    const phone10 = _normPhone(q);
    let toUid = null;
    if (/^\d{10}$/.test(q) || (phone10.length === 10 && /^\d+$/.test(q))) {
      const ps = await getDoc(doc(_db, "phoneIndex", phone10));
      if (ps.exists()) toUid = ps.data().uid;
    } else {
      const us = await getDoc(doc(_db, "usernameIndex", q));
      if (us.exists()) toUid = us.data().uid;
    }
    if (!toUid || toUid === _getUid()) return _toast("Sahi dost ka username/number daalo!");

    const me = _getProfile();
    const toSnap = await getDoc(doc(_db, "users", toUid));
    const friend = toSnap.data() || { name: q, photoURL: "", username: q };

    await updateMyWallet(-amt, { id: Date.now(), name: friend.name, note: "HP Pay Sent 💸", amount: amt, credit: false });

    const chatId = [_getUid(), toUid].sort().join("_");
    await setDoc(doc(_db, "chats", chatId), {
      participants: [_getUid(), toUid],
      participantInfo: {
        [_getUid()]: { name: me.name, photoURL: me.photoURL || "", username: me.username },
        [toUid]: { name: friend.name, photoURL: friend.photoURL || "", username: friend.username || "" }
      },
      lastMessage: `💸 HP Pay: ₹${amt}`,
      lastMessageTime: serverTimestamp()
    }, { merge: true });

    await addDoc(collection(_db, "chats", chatId, "messages"), {
      type: "money", amount: amt, note: "HP Pay Direct", claimed: false,
      senderId: _getUid(), senderName: me.name, read: false, createdAt: serverTimestamp()
    });

    $("wal-to-input").value = ""; $("wal-amt-input").value = "";
    _toast(`✅ ₹${amt} ${friend.name} ko bhej diye!`);
  } catch (err) { _toast(err.message); }
}

async function handleBillPayment() {
  const billType = $("wal-bill-type").value;
  const num = $("wal-bill-num").value.trim();
  const amt = parseInt($("wal-bill-amt").value, 10);
  if (!num || !amt || amt <= 0) return _toast("Number aur sahi amount daalo!");
  try {
    await updateMyWallet(-amt, { id: Date.now(), name: billType, note: `ID: ${num}`, amount: amt, credit: false });
    $("wal-bill-num").value = ""; $("wal-bill-amt").value = "";
    _toast(`✅ ${billType} ₹${amt} safal raha!`);
  } catch (err) { _toast(err.message); }
}

async function submitChatPay() {
  const chat = _getActiveChat();
  const amt = parseInt($("pay-amount").value, 10);
  const note = $("pay-note").value.trim() || "HP Pay";
  if (!chat || chat.isGroup || !amt || amt <= 0) return _toast("Sahi amount daalo!");
  try {
    await updateMyWallet(-amt, { id: Date.now(), name: chat.name, note, amount: amt, credit: false });
    $("pay-modal").classList.add("hidden");
    await _sendMessage({ type: "money", amount: amt, note, claimed: false }, `💸 HP Pay: ₹${amt}`);
    _toast(`✅ ₹${amt} bhej diye!`);
  } catch (err) { _toast(err.message); }
}

export async function claimMoney(chatId, msgId) {
  const myUid = _getUid();
  try {
    let amt = 0, senderName = "";
    await runTransaction(_db, async (tx) => {
      const mRef = doc(_db, "chats", chatId, "messages", msgId);
      const mSnap = await tx.get(mRef);
      if (!mSnap.exists()) throw new Error("Payment nahi mili");
      const m = mSnap.data();
      if (m.senderId === myUid) throw new Error(`Aapne ₹${m.amount} bheje hain!`);
      if (m.claimed) throw new Error("Yeh payment pehle hi claim ho chuki hai!");
      amt = m.amount; senderName = m.senderName || "Friend";
      tx.update(mRef, { claimed: true });
    });
    await updateMyWallet(amt, { id: Date.now(), name: senderName, note: "HP Pay Received 💸", amount: amt, credit: true });
    _toast(`🎉 ₹${amt} HP Pay mein aa gaye!`);
  } catch (err) { _toast(err.message); }
}

async function submitShagun() {
  const chat = _getActiveChat();
  const totalAmount = parseInt($("shagun-amt").value, 10);
  const count = chat?.isGroup ? Math.max(1, parseInt($("shagun-count").value, 10) || 1) : 1;
  const wish = $("shagun-wish").value.trim() || "Shubh Shagun! 🇮🇳";
  if (!totalAmount || totalAmount < count) return _toast(`Kam se kam ₹${count} daalo!`);

  try {
    await updateMyWallet(-totalAmount, { id: Date.now(), name: "Shagun Lifafa 🧧", note: wish, amount: totalAmount, credit: false });
    const myUid = _getUid(), me = _getProfile();
    const chatId = chat.isGroup ? chat.id : [myUid, chat.uid].sort().join("_");
    await addDoc(collection(_db, "chats", chatId, "messages"), {
      type: "shagun", totalAmount, remainingAmount: totalAmount,
      count, remainingCount: count, wish, claimedBy: [],
      senderId: myUid, senderName: me.name, read: false, createdAt: serverTimestamp()
    });
    await updateDoc(doc(_db, "chats", chatId), { lastMessage: `🧧 Shagun Lifafa: ${wish}`, lastMessageTime: serverTimestamp() });
    $("shagun-modal").classList.add("hidden");
    _toast("🧧 Shagun Lifafa bhej diya!");
  } catch (err) { _toast(err.message); }
}

export async function claimShagun(chatId, msgId) {
  const myUid = _getUid(), me = _getProfile();
  try {
    let won = 0, wish = "", senderName = "";
    await runTransaction(_db, async (tx) => {
      const mRef = doc(_db, "chats", chatId, "messages", msgId);
      const mSnap = await tx.get(mRef);
      if (!mSnap.exists()) throw new Error("Lifafa nahi mila");
      const m = mSnap.data();
      const claimed = m.claimedBy || [];
      if (claimed.some(c => c.uid === myUid)) throw new Error("Aap pehle hi yeh Shagun le chuke hain!");
      if ((m.remainingCount || 0) <= 0 || (m.remainingAmount || 0) <= 0) throw new Error("Yeh Shagun Lifafa khatam ho gaya!");

      if (m.remainingCount === 1) won = m.remainingAmount;
      else {
        const maxPossible = m.remainingAmount - (m.remainingCount - 1);
        const avg = Math.ceil((m.remainingAmount / m.remainingCount) * 1.5);
        won = Math.max(1, Math.min(maxPossible, Math.floor(Math.random() * avg) + 1));
      }
      wish = m.wish; senderName = m.senderName || "Friend";
      tx.update(mRef, {
        remainingAmount: m.remainingAmount - won,
        remainingCount: m.remainingCount - 1,
        claimedBy: [...claimed, { uid: myUid, name: me.name, amount: won }]
      });
    });

    await updateMyWallet(won, { id: Date.now(), name: senderName, note: `Shagun: ${wish}`, amount: won, credit: true });
    _toast(`🎉 Mubarak! Aapko ₹${won} HP Pay mein mila!`);
  } catch (err) { _toast(err.message); }
}
