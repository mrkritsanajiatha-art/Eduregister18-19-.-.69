// =====================================================================
// Upload Service — ส่งไฟล์สลิปไปยัง Google Apps Script Web App
// GAS จะเซฟไฟล์ลง Google Drive แล้วคืน URL กลับมา
// =====================================================================
import { GAS_UPLOAD_URL, UPLOAD_TOKEN } from "./firebase-config.js";

export const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "application/pdf"];
export const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export function validateFile(file) {
  if (!file) return "กรุณาเลือกไฟล์สลิป";
  if (!ALLOWED_TYPES.includes(file.type)) return "รองรับเฉพาะไฟล์ JPG, PNG หรือ PDF";
  if (file.size > MAX_SIZE_BYTES) return "ขนาดไฟล์ต้องไม่เกิน 10MB";
  return null;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]); // ตัด data:...;base64, ออก
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ─── อัปโหลดสลิป พร้อม retry อัตโนมัติ (Reliability: Retry Upload) ─
// หมายเหตุ: อัปโหลดก่อนสร้าง Firestore record เสมอ เพราะ Firestore rules
// อนุญาตให้ผู้สมัคร (ไม่ login) "create" เอกสารได้ครั้งเดียวเท่านั้น
// ไม่สามารถย้อนมา "update" แนบ slipUrl ทีหลังได้ — จึงใช้ idHint (เบอร์โทร)
// เป็นชื่อไฟล์อ้างอิงแทน registerId ซึ่งยังไม่ถูกสร้างในขั้นตอนนี้
export async function uploadSlip(file, idHint, { retries = 2 } = {}) {
  const err = validateFile(file);
  if (err) throw new Error(err);

  if (!GAS_UPLOAD_URL || GAS_UPLOAD_URL === "__FILL_ME__") {
    throw new Error("ยังไม่ได้ตั้งค่า GAS_UPLOAD_URL ใน firebase-config.js");
  }

  const base64 = await fileToBase64(file);
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(GAS_UPLOAD_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // เลี่ยง CORS preflight ของ GAS
        body: JSON.stringify({
          action: "uploadSlip",
          token: UPLOAD_TOKEN,
          idHint,
          fileName: `${idHint}-${Date.now()}.${ext}`,
          mimeType: file.type,
          base64,
        }),
      });

      if (!res.ok) throw new Error(`อัปโหลดล้มเหลว (HTTP ${res.status})`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "อัปโหลดล้มเหลว");
      return json.slipUrl;
    } catch (e) {
      lastError = e;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastError;
}
