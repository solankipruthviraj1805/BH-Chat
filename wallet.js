import {
  doc, getDoc, setDoc, collection, query, orderBy, limit,
  onSnapshot, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _getActiveChat, _sendMessage, _toast, _esc, _normPhone;
let unsubWallet = null;
let unsubTxns = null;
let currentBalance = 0;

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
    if (chat?.isGroup) return _toast("Group mein Shagun 🧧 bhejein, ya 1-on-1 chat mein Pay karein!");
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
  const ref = doc(_db, "wallets", uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { uid, balance: 1000, upiId: "", updatedAt: serverTimestamp() });
    await setDoc(doc(collection(_db, "txns")), {
      fromUid: "SYSTEM", fromName: "BH Welcome Bonus", toUid: uid, toName: _getProfile()?.name || "You",
      amount: 1000, type: "bonus", note: "Welcome BH Coins 🎁", createdAt: serverTimestamp()
    });
  }
}

async function openWalletScreen() {
  await ensureWallet();
  const me = _getProfile();
  $("wallet-screen").classList.remove("hidden");
  $("wal-qr").innerHTML = "";
  new window.QRCode($("wal-qr"), { text: `bhpay:${me.username}:${me.phone}`, width: 120, height: 120 });

  if (unsubWallet) unsubWallet();
  unsubWallet = onSnapshot(doc(_db, "wallets", _getUid()), (snap) => {
    const d = snap.data() || { balance: 0, upiId: "" };
    currentBalance = d.balance || 0;
    $("wal-balance").textContent = `₹${currentBalance.toLocaleString("en-IN")}`;
    $("wal-upi-input").value = d.upiId || "";
  });

  if (unsubTxns) unsubTxns();
  const q = query(collection(_db, "txns"), orderBy("createdAt", "desc"), limit(40));
  unsubTxns = onSnapshot(q, (snap) => {
    const uid = _getUid();
    const list = snap.docs.map(d => d.data()).filter(t => t.fromUid === uid || t.toUid === uid);
    const box = $("wal-txns");
    if (!list.length) { box.innerHTML = `<p class="text-xs text-gray-400 text-center py-4">Abhi koi transaction nahi hai.</p>`; return; }
    box.innerHTML = "";
    list.forEach(t => {
      const credit = t.toUid === uid && t.fromUid !== uid;
      const row = document.createElement("div");
      row.className = "flex items-center justify-between p-2.5 bg-gray-50 rounded-xl border text-xs";
      row.innerHTML = `
        <div class="min-w-0 pr-2">
          <div class="font-bold truncate">${_esc(credit ? t.fromName : t.toName)}</div>
          <div class="text-[11px] text-gray-500 truncate">${_esc(t.note || t.type)}</div>
        </div>
        <div class="font-extrabold ${credit ? "text-emerald-600" : "text-red-600"}">${credit ? "+" : "-"}₹${t.amount}</div>`;
      box.appendChild(row);
    });
  });
}

async function saveUpiLink() {
  const upiId = $("wal-upi-input").value.trim();
  if (!upiId.includes("@")) return _toast("Sahi UPI ID daalo (jaise: name@oksbi)");
  await setDoc(doc(_db, "wallets", _getUid()), { upiId }, { merge: true });
  _toast("🏦 UPI ID link ho gayi!");
}

async function transferCoins(toUid, toName, amount, note, type = "transfer") {
  const myUid = _getUid(), me = _getProfile();
  if (amount <= 0 || isNaN(amount)) throw new Error("Sahi amount daalo!");
  if (toUid === myUid) throw new Error("Khud ko transfer nahi kar sakte!");

  await ensureWallet();
  const txnRef = doc(collection(_db, "txns"));

  await runTransaction(_db, async (tx) => {
    const fromRef = doc(_db, "wallets", myUid);
    const toRef = doc(_db, "wallets", toUid);
    const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
    const fromBal = fromSnap.exists() ? (fromSnap.data().balance || 0) : 0;
    const toBal = toSnap.exists() ? (toSnap.data().balance || 0) : 1000;
    if (fromBal < amount) throw new Error(`Balance kam hai! (Available: ₹${fromBal})`);

    tx.set(fromRef, { uid: myUid, balance: fromBal - amount, updatedAt: serverTimestamp() }, { merge: true });
    tx.set(toRef, { uid: toUid, balance: toBal + amount, updatedAt: serverTimestamp() }, { merge: true });
    tx.set(txnRef, { fromUid: myUid, fromName: me.name, toUid, toName, amount, type, note, createdAt: serverTimestamp() });
  });
  return txnRef.id;
}

async function handleWalletTransfer() {
  const q = $("wal-to-input").value.trim().toLowerCase().replace(/^@/, "");
  const amt = parseInt($("wal-amt-input").value, 10);
  if (!q) return _toast("Dost ka @username ya 10-digit number daalo!");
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
    if (!toUid) return _toast("User nahi mila!");
    const uSnap = await getDoc(doc(_db, "users", toUid));
    const toName = uSnap.data()?.name || q;
    await transferCoins(toUid, toName, amt, "Wallet Transfer 💸");
    $("wal-to-input").value = ""; $("wal-amt-input").value = "";
    _toast(`✅ ₹${amt} ${toName} ko bhej diye!`);
  } catch (err) { _toast(err.message); }
}

async function handleBillPayment() {
  const billType = $("wal-bill-type").value;
  const num = $("wal-bill-num").value.trim();
  const amt = parseInt($("wal-bill-amt").value, 10);
  if (!num || !amt || amt <= 0) return _toast("Number aur sahi amount daalo!");
  try {
    await ensureWallet();
    const myUid = _getUid(), me = _getProfile();
    await runTransaction(_db, async (tx) => {
      const wRef = doc(_db, "wallets", myUid);
      const wSnap = await tx.get(wRef);
      const bal = wSnap.exists() ? (wSnap.data().balance || 0) : 0;
      if (bal < amt) throw new Error("Wallet balance kam hai!");
      tx.update(wRef, { balance: bal - amt, updatedAt: serverTimestamp() });
      tx.set(doc(collection(_db, "txns")), {
        fromUid: myUid, fromName: me.name, toUid: "BILLER", toName: billType,
        amount: amt, type: "bill", note: `${billType} (${num})`, createdAt: serverTimestamp()
      });
    });
    $("wal-bill-num").value = ""; $("wal-bill-amt").value = "";
    _toast(`✅ ${billType} ₹${amt} safal raha!`);
  } catch (err) { _toast(err.message); }
}

async function submitChatPay() {
  const chat = _getActiveChat();
  const amt = parseInt($("pay-amount").value, 10);
  const note = $("pay-note").value.trim() || "BH Chat Pay";
  if (!chat || chat.isGroup) return;
  try {
    const txnId = await transferCoins(chat.uid, chat.name, amt, note, "chat_pay");
    $("pay-modal").classList.add("hidden");
    await _sendMessage({ type: "money", amount: amt, note, txnId }, `💸 ₹${amt} bheje`);
    _toast(`✅ ₹${amt} bhej diye!`);
  } catch (err) { _toast(err.message); }
}

async function submitShagun() {
  const chat = _getActiveChat();
  const totalAmount = parseInt($("shagun-amt").value, 10);
  const count = chat?.isGroup ? Math.max(1, parseInt($("shagun-count").value, 10) || 1) : 1;
  const wish = $("shagun-wish").value.trim() || "Shubh Shagun! 🇮🇳";
  if (!totalAmount || totalAmount < count) return _toast(`Kam se kam ₹${count} daalo!`);

  try {
    await ensureWallet();
    const myUid = _getUid(), me = _getProfile();
    const chatId = chat.isGroup ? chat.id : [myUid, chat.uid].sort().join("_");
    const msgRef = doc(collection(_db, "chats", chatId, "messages"));
    const txnRef = doc(collection(_db, "txns"));

    await runTransaction(_db, async (tx) => {
      const wRef = doc(_db, "wallets", myUid);
      const wSnap = await tx.get(wRef);
      const bal = wSnap.exists() ? (wSnap.data().balance || 0) : 0;
      if (bal < totalAmount) throw new Error(`Balance kam hai! (Available: ₹${bal})`);

      tx.update(wRef, { balance: bal - totalAmount, updatedAt: serverTimestamp() });
      tx.set(msgRef, {
        type: "shagun", totalAmount, remainingAmount: totalAmount,
        count, remainingCount: count, wish, claimedBy: [],
        senderId: myUid, senderName: me.name, read: false, createdAt: serverTimestamp()
      });
      tx.update(doc(_db, "chats", chatId), { lastMessage: `🧧 Shagun Lifafa: ${wish}`, lastMessageTime: serverTimestamp() });
      tx.set(txnRef, { fromUid: myUid, fromName: me.name, toUid: "SHAGUN", toName: "Shagun Lifafa 🧧", amount: totalAmount, type: "shagun", note: wish, createdAt: serverTimestamp() });
    });

    $("shagun-modal").classList.add("hidden");
    _toast("🧧 Shagun Lifafa bhej diya!");
  } catch (err) { _toast(err.message); }
}

export async function claimShagun(chatId, msgId) {
  const myUid = _getUid(), me = _getProfile();
  await ensureWallet();
  try {
    let won = 0;
    await runTransaction(_db, async (tx) => {
      const mRef = doc(_db, "chats", chatId, "messages", msgId);
      const wRef = doc(_db, "wallets", myUid);
      const [mSnap, wSnap] = await Promise.all([tx.get(mRef), tx.get(wRef)]);
      if (!mSnap.exists()) throw new Error("Lifafa nahi mila");
      const m = mSnap.data();
      const claimed = m.claimedBy || [];
      if (claimed.some(c => c.uid === myUid)) throw new Error("Aap pehle hi yeh Shagun le chuke hain!");
      if ((m.remainingCount || 0) <= 0 || (m.remainingAmount || 0) <= 0) throw new Error("Yeh Shagun Lifafa khatam ho gaya!");

      if (m.remainingCount === 1) {
        won = m.remainingAmount;
      } else {
        const maxPossible = m.remainingAmount - (m.remainingCount - 1);
        const avg = Math.ceil((m.remainingAmount / m.remainingCount) * 1.5);
        won = Math.max(1, Math.min(maxPossible, Math.floor(Math.random() * avg) + 1));
      }

      const bal = wSnap.exists() ? (wSnap.data().balance || 0) : 1000;
      tx.update(mRef, {
        remainingAmount: m.remainingAmount - won,
        remainingCount: m.remainingCount - 1,
        claimedBy: [...claimed, { uid: myUid, name: me.name, amount: won }]
      });
      tx.set(wRef, { uid: myUid, balance: bal + won, updatedAt: serverTimestamp() }, { merge: true });
      tx.set(doc(collection(_db, "txns")), {
        fromUid: m.senderId, fromName: m.senderName, toUid: myUid, toName: me.name,
        amount: won, type: "shagun_claim", note: `Claimed: ${m.wish}`, createdAt: serverTimestamp()
      });
    });
    _toast(`🎉 Mubarak! Aapko ₹${won} Shagun mila!`);
  } catch (err) { _toast(err.message); }
    }
