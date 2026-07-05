// =====================================================================
// Registration Service — Firestore read/write
// Document ID ของ collection "registrations" = เบอร์โทรศัพท์ (10 หลัก)
// เพื่อให้ "ค้นหาสถานะด้วยเบอร์โทร" ทำได้ด้วย get() เอกสารเดียว
// (ดู firestore.rules: ป้องกันไม่ให้ list/scan ทั้ง collection แบบไม่ login)
// =====================================================================
import { db } from "./firebase-config.js";
import {
  doc, runTransaction, getDoc, setDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const COUNTER_DOC = "registrations";

function pad(num, size) {
  return String(num).padStart(size, "0");
}

// ─── สร้างเลขทะเบียนอัตโนมัติ REG-YYYY-000001 แบบ atomic ────────
async function nextRegisterId() {
  const year = new Date().getFullYear();
  const counterRef = doc(db, "counters", `${COUNTER_DOC}_${year}`);

  const seq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists() ? snap.data().count : 0;
    const next = current + 1;
    if (snap.exists()) {
      tx.update(counterRef, { count: next });
    } else {
      tx.set(counterRef, { count: next });
    }
    return next;
  });

  return `REG-${year}-${pad(seq, 6)}`;
}

// ─── ค้นหาสถานะด้วยเบอร์โทร (get เอกสารเดียวตรง ๆ) ────────────
export async function findByPhone(phone) {
  const snap = await getDoc(doc(db, "registrations", phone));
  if (!snap.exists()) return [];
  return [{ id: snap.id, ...snap.data() }];
}

// ─── บันทึกการสมัคร ──────────────────────────────────────────
export async function createRegistration(payload) {
  const phone = payload.phone;
  const docRef = doc(db, "registrations", phone);

  const registerId = await nextRegisterId();

  const data = {
    registerId,
    phone,
    title: payload.title,
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email,
    newsSource: payload.newsSource || "",
    vip: !!payload.vip,
    package: payload.package,
    facebookName: payload.facebookName || "",
    slipUrl: payload.slipUrl || "",
    paymentStatus: payload.package === "free" ? "Exempt" : "Pending",
    verifyStatus: payload.package === "free" ? "Approved" : "Pending",
    remark: "",
    pdpa: !!payload.pdpa,
    expectation: payload.expectation || "",
    registerDate: serverTimestamp(),
  };

  try {
    // setDoc แบบไม่ merge บน document ที่มีอยู่แล้ว = ถูกตีความเป็น "update"
    // ซึ่ง Firestore rules อนุญาตเฉพาะผู้ที่ login (แอดมิน) เท่านั้น
    // ⇒ ถ้าเบอร์นี้เคยสมัครแล้ว การเขียนจะถูกปฏิเสธโดยอัตโนมัติ
    await setDoc(docRef, data);
  } catch (err) {
    if (err.code === "permission-denied") {
      throw new Error("เบอร์โทรศัพท์นี้เคยลงทะเบียนไว้แล้ว กรุณาตรวจสอบสถานะแทน");
    }
    throw err;
  }

  return { registerId, ...data };
}
