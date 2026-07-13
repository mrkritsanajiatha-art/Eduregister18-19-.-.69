import { db } from "./firebase-config.js";
import { collection, addDoc, doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

(function () {
  const SESSION_KEY = "__analytics_sid";
  const START_KEY = "__analytics_start";

  function getSessionId() {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  }

  function isMobile() {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  function getDeviceType() {
    if (/iPad|tablet/i.test(navigator.userAgent)) return "tablet";
    if (isMobile()) return "mobile";
    return "desktop";
  }

  function getReferrerSource() {
    const ref = document.referrer;
    if (!ref) return "direct";
    try {
      const host = new URL(ref).hostname;
      if (host === location.hostname) return "internal";
      if (/google/i.test(host)) return "google";
      if (/facebook|fb\./i.test(host)) return "facebook";
      if (/line\.me|liff/i.test(host)) return "line";
      if (/t\.co|twitter|x\.com/i.test(host)) return "twitter/x";
      return host;
    } catch {
      return "unknown";
    }
  }

  const sessionId = getSessionId();
  const startTime = Date.now();
  sessionStorage.setItem(START_KEY, startTime.toString());

  let docRef = null;

  async function trackPageView() {
    try {
      const data = {
        sessionId,
        page: location.pathname,
        title: document.title,
        referrer: document.referrer || null,
        referrerSource: getReferrerSource(),
        device: getDeviceType(),
        screenWidth: screen.width,
        screenHeight: screen.height,
        language: navigator.language,
        timestamp: serverTimestamp(),
        durationSec: 0,
      };
      const ref = await addDoc(collection(db, "pageViews"), data);
      docRef = ref;
    } catch (_) {}
  }

  async function updateDuration() {
    if (!docRef) return;
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    try {
      await updateDoc(doc(db, "pageViews", docRef.id), { durationSec: elapsed });
    } catch (_) {}
  }

  trackPageView();

  setInterval(updateDuration, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") updateDuration();
  });
  window.addEventListener("beforeunload", updateDuration);
})();
