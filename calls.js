import {
  doc, updateDoc, addDoc, collection, arrayUnion, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const rtcConfig = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
  ]
};

let _db, _getUid, _getProfile, _toast;
let pc = null;
let localStream = null;
let remoteStream = null;
let currentCallChatId = null;
let currentCallData = null;
let isCaller = false;
let isMuted = false;
let isCamOff = false;
let facingMode = "user";
let callTimerInt = null;
let callSeconds = 0;
let ringInt = null;
let addedCandidates = new Set();
let pendingCandidates = [];

const $ = (id) => document.getElementById(id);

function setVideoConnectedUI(isVideoConnected) {
  const dp = $("call-peer-dp");
  const box = dp.parentElement;
  if (isVideoConnected) {
    dp.classList.add("hidden");
    box.classList.remove("my-auto");
    box.classList.add("mt-2", "mb-auto", "bg-black/45", "backdrop-blur", "px-4", "py-1.5", "rounded-2xl");
    $("call-peer-name").className = "text-sm font-bold text-white";
    $("call-status").className = "text-xs text-emerald-300 font-semibold";
  } else {
    dp.classList.remove("hidden");
    box.classList.add("my-auto");
    box.classList.remove("mt-2", "mb-auto", "bg-black/45", "backdrop-blur", "px-4", "py-1.5", "rounded-2xl");
    $("call-peer-name").className = "text-2xl font-bold drop-shadow";
    $("call-status").className = "text-sm text-emerald-200 mt-1 drop-shadow";
  }
}

function startRingTone(outgoing) {
  stopRingTone();
  const beep = () => {
    try {
      if (!outgoing && navigator.vibrate) navigator.vibrate([250, 150, 250]);
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = outgoing ? 425 : 520;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close().catch(() => {}); }, outgoing ? 350 : 450);
    } catch {}
  };
  beep();
  ringInt = setInterval(beep, outgoing ? 2500 : 1800);
}

function stopRingTone() {
  if (ringInt) { clearInterval(ringInt); ringInt = null; }
}

function startCallTimer() {
  stopCallTimer();
  callSeconds = 0;
  callTimerInt = setInterval(() => {
    callSeconds++;
    const m = String(Math.floor(callSeconds / 60)).padStart(2, "0");
    const s = String(callSeconds % 60).padStart(2, "0");
    $("call-status").textContent = `${m}:${s}`;
    $("call-pill-time").textContent = `${m}:${s}`;
  }, 1000);
}

function stopCallTimer() {
  if (callTimerInt) { clearInterval(callTimerInt); callTimerInt = null; }
}

export function initCallsUI({ db, getUid, getProfile, toast }) {
  _db = db; _getUid = getUid; _getProfile = getProfile; _toast = toast;

  $("call-min-btn").textContent = "⬇️ Minimize";
  $("call-accept-btn").onclick = acceptCall;
  $("call-reject-btn").onclick = () => endCall("rejected");
  $("call-end-btn").onclick = () => endCall("ended");
  $("call-mute-btn").onclick = toggleMute;
  $("call-cam-btn").onclick = toggleCam;
  $("call-flip-btn").onclick = flipCamera;
  $("call-min-btn").onclick = () => {
    $("call-overlay").classList.add("hidden");
    $("call-pill").classList.remove("hidden");
  };
  $("call-pill").onclick = () => {
    $("call-pill").classList.add("hidden");
    $("call-overlay").classList.remove("hidden");
  };
}

async function setupMedia(isVideo) {
  facingMode = "user";
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: isVideo ? { facingMode } : false
  });
  $("local-video").srcObject = localStream;
  $("local-video").style.transform = "scaleX(-1)";
  $("local-video").classList.toggle("hidden", !isVideo);
  $("remote-video").classList.toggle("hidden", !isVideo);
  $("call-cam-btn").classList.toggle("hidden", !isVideo);
  $("call-flip-btn").classList.toggle("hidden", !isVideo);

  remoteStream = new MediaStream();
  $("remote-video").srcObject = remoteStream;

  pc = new RTCPeerConnection(rtcConfig);
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.ontrack = (e) => {
    e.streams[0].getTracks().forEach(t => remoteStream.addTrack(t));
  };
}

function showCallUI(name, dp, type, mode) {
  setVideoConnectedUI(false);
  $("call-peer-name").textContent = name || "User";
  $("call-peer-dp").src = dp || "";
  $("call-pill-name").textContent = name || "Call";
  $("call-overlay").classList.remove("hidden");
  $("call-pill").classList.add("hidden");

  const incoming = mode === "incoming";
  $("call-incoming-actions").classList.toggle("hidden", !incoming);
  $("call-active-actions").classList.toggle("hidden", incoming);
  $("call-status").textContent = incoming
    ? (type === "video" ? "📹 Incoming Video Call..." : "📞 Incoming Voice Call...")
    : "Ringing...";
}

export async function startCall(chatId, friend, type) {
  if (currentCallChatId) return _toast("Ek call pehle se chal rahi hai!");
  const uid = _getUid();
  const me = _getProfile();
  isCaller = true;
  currentCallChatId = chatId;
  addedCandidates.clear();
  pendingCandidates = [];

  try {
    showCallUI(friend.name, friend.photoURL, type, "outgoing");
    await setupMedia(type === "video");

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        updateDoc(doc(_db, "chats", chatId), {
          "activeCall.callerCandidates": arrayUnion(e.candidate.toJSON())
        }).catch(() => {});
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const callObj = {
      callId: `${Date.now()}`,
      callerId: uid,
      callerName: me.name,
      callerDp: me.photoURL || "",
      calleeId: friend.uid,
      type,
      status: "ringing",
      offer: { type: offer.type, sdp: offer.sdp },
      callerCandidates: [],
      calleeCandidates: []
    };
    currentCallData = callObj;
    await updateDoc(doc(_db, "chats", chatId), { activeCall: callObj });
    startRingTone(true);
  } catch (err) {
    _toast("Call start nahi hui (Mic/Camera allow karo): " + err.message);
    cleanupCall();
  }
}

async function acceptCall() {
  if (!currentCallChatId || !currentCallData) return;
  stopRingTone();
  const isVideo = currentCallData.type === "video";
  $("call-incoming-actions").classList.add("hidden");
  $("call-active-actions").classList.remove("hidden");
  $("call-status").textContent = "Connecting...";

  try {
    await setupMedia(isVideo);
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        updateDoc(doc(_db, "chats", currentCallChatId), {
          "activeCall.calleeCandidates": arrayUnion(e.candidate.toJSON())
        }).catch(() => {});
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(currentCallData.offer));
    await flushPendingCandidates();

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    await updateDoc(doc(_db, "chats", currentCallChatId), {
      "activeCall.status": "connected",
      "activeCall.answer": { type: answer.type, sdp: answer.sdp }
    });
    if (isVideo) setVideoConnectedUI(true);
    startCallTimer();
    addRemoteCandidates(currentCallData.callerCandidates || []);
  } catch (err) {
    _toast("Call connect error: " + err.message);
    endCall("ended");
  }
}

async function flushPendingCandidates() {
  for (const c of pendingCandidates) {
    await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  }
  pendingCandidates = [];
}

function addRemoteCandidates(list) {
  for (const c of list) {
    const key = c.candidate;
    if (key && !addedCandidates.has(key)) {
      addedCandidates.add(key);
      if (pc && pc.remoteDescription) {
        pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      } else {
        pendingCandidates.push(c);
      }
    }
  }
}

export async function handleCallDocUpdate(chatId, activeCall, participantInfo) {
  const uid = _getUid();

  if (!activeCall || activeCall.status === "ended" || activeCall.status === "rejected") {
    if (currentCallChatId === chatId) {
      if (activeCall?.status === "rejected" && isCaller) _toast("Call reject kar di gayi");
      cleanupCall();
    }
    return;
  }

  if (!currentCallChatId && activeCall.calleeId === uid && activeCall.status === "ringing") {
    isCaller = false;
    currentCallChatId = chatId;
    currentCallData = activeCall;
    addedCandidates.clear();
    pendingCandidates = [];
    const peer = participantInfo?.[activeCall.callerId] || {};
    showCallUI(activeCall.callerName || peer.name, activeCall.callerDp || peer.photoURL, activeCall.type, "incoming");
    startRingTone(false);
    return;
  }

  if (currentCallChatId !== chatId) return;
  currentCallData = activeCall;

  if (isCaller) {
    if (activeCall.status === "connected" && activeCall.answer && pc && !pc.remoteDescription) {
      stopRingTone();
      $("call-status").textContent = "Connected";
      await pc.setRemoteDescription(new RTCSessionDescription(activeCall.answer));
      await flushPendingCandidates();
      if (activeCall.type === "video") setVideoConnectedUI(true);
      startCallTimer();
    }
    addRemoteCandidates(activeCall.calleeCandidates || []);
  } else {
    addRemoteCandidates(activeCall.callerCandidates || []);
  }
}

async function endCall(reason) {
  const chatId = currentCallChatId;
  const data = currentCallData;
  const dur = callSeconds;
  const wasCaller = isCaller;
  cleanupCall();
  if (!chatId) return;

  try {
    await updateDoc(doc(_db, "chats", chatId), { "activeCall": null });
    if (data && (wasCaller || reason === "rejected")) {
      const status = reason === "rejected" ? "rejected" : (dur > 0 ? "completed" : "missed");
      const label = data.type === "video" ? "📹 Video Call" : "📞 Voice Call";
      await addDoc(collection(_db, "chats", chatId, "messages"), {
        type: "call",
        callType: data.type,
        callStatus: status,
        durationSec: dur,
        senderId: data.callerId,
        read: false,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(_db, "chats", chatId), {
        lastMessage: label,
        lastMessageTime: serverTimestamp()
      });
    }
  } catch {}
}

function cleanupCall() {
  stopRingTone();
  stopCallTimer();
  setVideoConnectedUI(false);
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.close(); pc = null; }
  $("local-video").srcObject = null;
  $("remote-video").srcObject = null;
  $("call-overlay").classList.add("hidden");
  $("call-pill").classList.add("hidden");
  currentCallChatId = null;
  currentCallData = null;
  isCaller = false;
  isMuted = false;
  isCamOff = false;
  facingMode = "user";
  callSeconds = 0;
  $("call-mute-btn").textContent = "🎤";
  $("call-cam-btn").textContent = "📷";
}

function toggleMute() {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach(t => (t.enabled = !isMuted));
  $("call-mute-btn").textContent = isMuted ? "🔇" : "🎤";
  _toast(isMuted ? "Mic Mute" : "Mic On");
}

function toggleCam() {
  if (!localStream) return;
  isCamOff = !isCamOff;
  localStream.getVideoTracks().forEach(t => (t.enabled = !isCamOff));
  $("call-cam-btn").textContent = isCamOff ? "🚫" : "📷";
}

async function flipCamera() {
  if (!localStream || !pc) return;
  const nextMode = facingMode === "user" ? "environment" : "user";
  const oldTrack = localStream.getVideoTracks()[0];
  const sender = pc.getSenders().find(s => s.track && s.track.kind === "video");

  try {
    if (oldTrack) {
      oldTrack.stop();
      localStream.removeTrack(oldTrack);
    }

    let newStream = null;
    try {
      newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: nextMode } }
      });
    } catch {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === "videoinput");
      const otherCam = cams.find(c =>
        nextMode === "environment"
          ? /back|rear|environment/i.test(c.label)
          : /front|user/i.test(c.label)
      ) || cams[nextMode === "environment" ? cams.length - 1 : 0];

      newStream = await navigator.mediaDevices.getUserMedia({
        video: otherCam ? { deviceId: { exact: otherCam.deviceId } } : true
      });
    }

    const newTrack = newStream.getVideoTracks()[0];
    facingMode = nextMode;
    localStream.addTrack(newTrack);
    if (sender) await sender.replaceTrack(newTrack);
    $("local-video").srcObject = localStream;
    $("local-video").style.transform = facingMode === "user" ? "scaleX(-1)" : "none";
  } catch (err) {
    _toast("Camera flip error: " + (err.message || "Camera busy"));
  }
            }
