// =====================================================================
// VIP List Service — ค้นหา/ยืนยันสิทธิ์ VIP จาก Google Sheet ผ่าน GAS
// 1 รายชื่อยืนยันสิทธิ์ได้ครั้งเดียว (ระบบล็อกที่ฝั่ง GAS)
// =====================================================================
import { GAS_UPLOAD_URL, UPLOAD_TOKEN } from "./firebase-config.js";

export const VIP_MIN_QUERY_LENGTH = 3;

async function callGas(payload) {
  if (!GAS_UPLOAD_URL || GAS_UPLOAD_URL === "__FILL_ME__") {
    throw new Error("ยังไม่ได้ตั้งค่า GAS_UPLOAD_URL ใน firebase-config.js");
  }
  const res = await fetch(GAS_UPLOAD_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ token: UPLOAD_TOKEN, ...payload }),
  });
  if (!res.ok) throw new Error(`เชื่อมต่อไม่สำเร็จ (HTTP ${res.status})`);
  return res.json();
}

// ─── ค้นหารายชื่อที่ยังไม่ถูกใช้สิทธิ์ ───────────────────────
export async function searchVip(query) {
  const json = await callGas({ action: "vipSearch", query });
  if (!json.success) throw new Error(json.message || "ค้นหาไม่สำเร็จ");
  return json.results; // [{ rowId, title, firstName, lastName }]
}

// ─── ยืนยันสิทธิ์ (ล็อกชื่อนี้ให้เบอร์โทรนี้ ใช้ซ้ำไม่ได้) ────
export async function confirmVip(rowId, phone) {
  const json = await callGas({ action: "vipConfirm", rowId, phone });
  if (!json.success) throw new Error(json.message || "ยืนยันสิทธิ์ไม่สำเร็จ");
  return json; // { success, title, firstName, lastName }
}
