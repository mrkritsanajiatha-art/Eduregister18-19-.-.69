// =====================================================================
// Notify Service — แจ้งเตือนแอดมินทาง LINE เมื่อมีผู้สมัครใหม่
// ยิงผ่าน Google Apps Script (ตัวเดียวกับที่อัปโหลดสลิป) เพราะ
// Channel access token ของ LINE ต้องเก็บฝั่งเซิร์ฟเวอร์ ห้ามฝังในเว็บ
// =====================================================================
import { GAS_UPLOAD_URL, UPLOAD_TOKEN } from "./firebase-config.js";

// แจ้งเตือนเป็นงานเสริม — ถ้าล้มเหลวต้องไม่กระทบผู้สมัคร
// จึงกลืน error ทุกกรณี แล้วแค่ log ไว้ดูใน console
export async function notifyNewRegistration(reg) {
  if (!GAS_UPLOAD_URL || GAS_UPLOAD_URL === "__FILL_ME__") return;

  try {
    await fetch(GAS_UPLOAD_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // เลี่ยง CORS preflight ของ GAS
      body: JSON.stringify({ action: "notifyLine", token: UPLOAD_TOKEN, reg }),
    });
  } catch (e) {
    console.warn("แจ้งเตือน LINE ไม่สำเร็จ (ไม่กระทบการสมัคร):", e);
  }
}
