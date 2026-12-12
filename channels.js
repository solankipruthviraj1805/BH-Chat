import {
  doc, getDoc, updateDoc, collection, query, limit, onSnapshot, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let _db, _getUid, _getProfile, _uploadCloudinary, _toast, _esc, _defaultDp;
let unsubChannels = null;
let pickedVideoFile = null;

const $ = (id) => document.getElementById(id);

const TOP_STORIES = [
  { id: "st1", tag: "🇮🇳 Tech India", title: "Bharat Mein Super Apps Ka Naya Daur: Ek Hi App Mein Chat, Video Aur Payments", readTime: "2 min read", body: "Aaj ke digital Bharat mein users alag-alag 10 apps rakhne ke bajaye ek hi tez aur surakshit Super App pasand kar rahe hain. BH Chat jaise platforms local bhasha, fast voice/video calls, social Moments aur HP Pay ko ek saath laakar digital experience ko aasaan bana rahe hain." },
  { id: "st2", tag: "🏏 Cricket", title: "IPL Aur International Cricket Mein Young Indian Players Ka Zabardast Jalwa", readTime: "2 min read", body: "Domestic cricket aur T20 leagues se nikal kar kai naye Indian batters aur fast bowlers ne apni pehchan banayi hai." },
  { id: "st3", tag: "📱 Digital Tips", title: "Online Frauds Aur Fake Links Se Kaise Bachein? 3 Zaroori Niyam", readTime: "1 min read", body: "1) Kabhi bhi anjaan link par tap karke apna UPI PIN ya OTP share na karein. 2) App permissions check karke rakhein. 3) Sirf verified contacts aur trusted QR codes se hi len-den karein." },
  { id: "st4", tag: "🚀 Startup", title: "Chhote Shehron Aur Mobile Se Shuru Hote Naye Indian Builders", readTime: "2 min read", body: "Cloud tools aur free developer platforms ki madad se ab young creators apne mobile phone se hi real apps launch kar rahe hain." }
];

export function initChannels(ctx) {
  _db = ctx.db; _getUid = ctx.getUid; _getProfile = ctx.getProfile;
  _uploadCloudinary = ctx.uploadCloudinary; _toast = ctx.toast;
  _esc = ctx.esc; _defaultDp = ctx.defaultDp;

  $("dt-channels-btn").onclick = openChannelsScreen;
  $("ch-back-btn").onclick = () => $("channels-screen").classList.add("hidden");
  $("ch-tab-videos").onclick = () => switchChTab("videos");
  $("ch-tab-stories").onclick = () => switchChTab("stories");
  $("ch-upload-open-btn").onclick = () => {
    pickedVideoFile = null; $("ch-up-title").value = ""; $("ch-up-file").value = "";
    $("ch-upload-modal").classList.remove("hidden");
  };
  $("ch-up-close").onclick = () => $("ch-upload-modal").classList.add("hidden");
  $("ch-up-file").onchange = (e) => { pickedVideoFile = e.target.files[0] || null; };
  $("ch-up-submit").onclick = uploadChannelVideo;
  $("ch-art-close").onclick = () => $("ch-article-modal").classList.add("hidden");
}

function openChannelsScreen() {
  $("channels-screen").classList.remove("hidden");
  switchChTab("videos");
  renderTopStories();
  listenChannels();
}

function switchChTab(tab) {
  const isVid = tab === "videos";
  $("ch-videos-list").classList.toggle("hidden", !isVid);
  $("ch-stories-list").classList.toggle("hidden", isVid);
  $("ch-tab-videos").className = `flex-1 py-2.5 text-xs font-bold border-b-2 ${isVid ? "border-emerald-600 text-emerald-700" : "border-transparent text-gray-500"}`;
  $("ch-tab-stories").className = `flex-1 py-2.5 text-xs font-bold border-b-2 ${!isVid ? "border-emerald-600 text-emerald-700" : "border-transparent text-gray-500"}`;
}

function listenChannels() {
  if (unsubChannels) unsubChannels();
  const q = query(collection(_db, "users"), limit(50));
  unsubChannels = onSnapshot(q, (snap) => {
    const likesByVid = {}, cmtsByVid = {};
    let videos = [];

    snap.docs.forEach(d => {
      const u = d.data();
      (u.myChannels || []).forEach(v => videos.push(v));
      (u.myChannelLikes || []).forEach(vid => {
        if (!likesByVid[vid]) likesByVid[vid] = [];
        likesByVid[vid].push(u.uid);
      });
      (u.myChannelComments || []).forEach(c => {
        if (!cmtsByVid[c.vid]) cmtsByVid[c.vid] = [];
        cmtsByVid[c.vid].push(c);
      });
    });

    videos.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    const box = $("ch-videos-list");
    if (!videos.length) {
      box.innerHTML = `<div class="text-center py-12 px-6"><div class="text-5xl mb-3">🎬</div><p class="text-sm font-bold text-gray-700">Abhi koi Channel video nahi hai</p><p class="text-xs text-gray-400 mt-1">Upar "+ Upload Video" dabakar apna pehla video post karein!</p></div>`;
      return;
    }
    box.innerHTML = "";
    videos.forEach(v => box.appendChild(renderVideoCard({ ...v, likes: likesByVid[v.id] || [], comments: cmtsByVid[v.id] || [] })));
  }, (err) => {
    $("ch-videos-list").innerHTML = `<p class="text-xs text-red-500 text-center p-6">${_esc(err.message)}</p>`;
  });
}

function renderVideoCard(v) {
  const myUid = _getUid(), me = _getProfile();
  const following = (me?.following || []).includes(v.authorId);
  const liked = v.likes.includes(myUid);
  const isMine = v.authorId === myUid;

  const card = document.createElement("div");
  card.className = "bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-200";
  card.innerHTML = `
    <div class="p-3 flex items-center justify-between">
      <div class="flex items-center gap-2.5 min-w-0">
        <img src="${_esc(v.authorDp || _defaultDp(v.authorName))}" class="w-9 h-9 rounded-full object-cover bg-gray-200" />
        <div class="min-w-0"><div class="font-bold text-xs truncate">${_esc(v.authorName)}</div><div class="text-[11px] text-gray-400">${_esc(v.category || "Video")}</div></div>
      </div>
      ${isMine ? `<button class="del-vid text-xs text-red-500 font-bold">🗑️ Delete</button>`
        : `<button class="follow-btn text-xs font-bold px-3 py-1 rounded-full ${following ? "bg-gray-200 text-gray-700" : "bg-emerald-600 text-white"}">${following ? "✓ Following" : "+ Follow"}</button>`}
    </div>
    <div class="px-3 pb-2 text-sm font-semibold text-gray-900">${_esc(v.title)}</div>
    <video controls playsinline preload="metadata" src="${_esc(v.videoUrl)}" class="w-full max-h-80 bg-black"></video>
    <div class="p-3 flex items-center justify-between text-xs border-t">
      <div class="flex items-center gap-4">
        <button class="v-like font-bold ${liked ? "text-red-500" : "text-gray-600"}">${liked ? "❤️" : "🤍"} ${v.likes.length}</button>
        <button class="v-cmt-tog font-bold text-gray-600">💬 ${v.comments.length}</button>
      </div>
      <button class="v-share font-bold text-emerald-700">↗️ Share</button>
    </div>
    <div class="v-cmt-area hidden px-3 pb-3 space-y-2 border-t bg-gray-50 pt-2">
      <div class="space-y-1 max-h-28 overflow-y-auto text-xs">${v.comments.map(c => `<div><b>${_esc(c.name)}:</b> ${_esc(c.text)}</div>`).join("") || `<span class="text-gray-400">Pehla comment likhein!</span>`}</div>
      <div class="flex gap-1.5"><input type="text" placeholder="Comment likho..." class="v-cmt-inp flex-1 px-3 py-1.5 rounded-full border text-xs bg-white outline-none" /><button class="v-cmt-send bg-emerald-600 text-white px-3 py-1.5 rounded-full text-xs font-bold">Send</button></div>
    </div>`;

  if (isMine) {
    card.querySelector(".del-vid").onclick = async () => {
      if (!confirm("Yeh video delete karein?")) return;
      const ref = doc(_db, "users", myUid);
      const snap = await getDoc(ref);
      const next = (snap.data()?.myChannels || []).filter(x => x.id !== v.id);
      await updateDoc(ref, { myChannels: next });
    };
  } else {
    card.querySelector(".follow-btn").onclick = async () => {
      const ref = doc(_db, "users", myUid);
      if (following) {
        await updateDoc(ref, { following: arrayRemove(v.authorId) });
        me.following = (me.following || []).filter(x => x !== v.authorId);
        _toast("Unfollowed");
      } else {
        await updateDoc(ref, { following: arrayUnion(v.authorId) });
        me.following = [...(me.following || []), v.authorId];
        _toast(`✓ ${v.authorName} ko Follow kar liya!`);
      }
    };
  }

  card.querySelector(".v-like").onclick = async () => {
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myChannelLikes || [];
    const next = cur.includes(v.id) ? cur.filter(x => x !== v.id) : [...cur, v.id];
    await updateDoc(ref, { myChannelLikes: next });
  };
  card.querySelector(".v-cmt-tog").onclick = () => card.querySelector(".v-cmt-area").classList.toggle("hidden");
  card.querySelector(".v-cmt-send").onclick = async () => {
    const inp = card.querySelector(".v-cmt-inp");
    const txt = inp.value.trim(); if (!txt) return; inp.value = "";
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myChannelComments || [];
    await updateDoc(ref, { myChannelComments: [...cur, { id: `vc_${Date.now()}`, vid: v.id, uid: myUid, name: me.name, text: txt }] });
  };
  card.querySelector(".v-share").onclick = () => {
    navigator.clipboard?.writeText(`${v.title} - ${v.videoUrl}`);
    _toast("🔗 Video link copy ho gaya!");
  };
  return card;
}

async function uploadChannelVideo() {
  const title = $("ch-up-title").value.trim(), category = $("ch-up-cat").value;
  if (!title) return _toast("Video ka title likho!");
  if (!pickedVideoFile) return _toast("Video file chuno!");
  const btn = $("ch-up-submit"); btn.disabled = true; btn.textContent = "Uploading...";
  try {
    const videoUrl = await _uploadCloudinary(pickedVideoFile, pickedVideoFile.name);
    const me = _getProfile(), myUid = _getUid();
    const ref = doc(_db, "users", myUid);
    const snap = await getDoc(ref);
    const cur = snap.data()?.myChannels || [];
    const vid = { id: `v_${Date.now()}`, authorId: myUid, authorName: me.name, authorDp: me.photoURL || "", title, category, videoUrl, createdAtMs: Date.now() };
    await updateDoc(ref, { myChannels: [vid, ...cur].slice(0, 25) });
    $("ch-upload-modal").classList.add("hidden");
    _toast("🎬 Video Channel par live ho gaya!");
  } catch (err) { _toast("Upload fail: " + err.message); }
  finally { btn.disabled = false; btn.textContent = "🚀 Publish Video"; }
}

function renderTopStories() {
  const box = $("ch-stories-list"); box.innerHTML = "";
  TOP_STORIES.forEach(st => {
    const div = document.createElement("div");
    div.className = "bg-white p-4 rounded-2xl border border-gray-200 shadow-sm active:bg-gray-50 cursor-pointer space-y-1.5";
    div.innerHTML = `<div class="flex justify-between items-center text-[11px] font-bold"><span class="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">${_esc(st.tag)}</span><span class="text-gray-400">${_esc(st.readTime)}</span></div><h4 class="font-bold text-sm text-gray-900 leading-snug">${_esc(st.title)}</h4><p class="text-xs text-gray-500 line-clamp-2">${_esc(st.body)}</p>`;
    div.onclick = () => { $("ch-art-title").textContent = st.title; $("ch-art-meta").textContent = `${st.tag} • ${st.readTime}`; $("ch-art-body").textContent = st.body; $("ch-article-modal").classList.remove("hidden"); };
    box.appendChild(div);
  });
      }
