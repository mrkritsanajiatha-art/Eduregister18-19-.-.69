// =====================================================================
// PromptPay QR Payload Generator (EMVCo / Thai QR Payment standard)
// สร้าง QR code สำหรับโอนเงินผ่าน PromptPay แบบระบุยอดเงินอัตโนมัติ
// อ้างอิงมาตรฐาน EMVCo Merchant Presented QR — ตรวจสอบ CRC16 ตรงกับ
// ตัวอย่าง QR จริงของโครงการแล้ว (เบอร์ 0626078601)
// =====================================================================

const PROMPTPAY_AID = "A000000677010111";

function tlv(tag, value) {
  const length = String(value.length).padStart(2, "0");
  return `${tag}${length}${value}`;
}

// แปลงเบอร์โทร 10 หลัก (ขึ้นต้นด้วย 0) เป็นรูปแบบ PromptPay: 0066XXXXXXXXX
function formatPhoneTarget(phone) {
  const digits = phone.replace(/[^0-9]/g, "");
  const withCountryCode = "66" + digits.slice(1); // ตัด 0 นำหน้า ใส่ 66 แทน
  return withCountryCode.padStart(13, "0");
}

function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// ─── สร้าง Payload สำหรับ PromptPay QR ──────────────────────────
// phone: เบอร์ PromptPay ปลายทาง (10 หลัก) · amount: จำนวนเงิน (บาท) หรือ null สำหรับ QR แบบไม่ระบุยอด
export function generatePromptPayPayload(phone, amount) {
  const merchantTarget = formatPhoneTarget(phone);
  const merchantInfo = tlv("00", PROMPTPAY_AID) + tlv("01", merchantTarget);

  const parts = [
    tlv("00", "01"),                              // Payload Format Indicator
    tlv("01", amount != null ? "12" : "11"),       // 12 = ระบุยอด, 11 = ไม่ระบุยอด
    tlv("29", merchantInfo),                       // Merchant Account Info (PromptPay)
    tlv("53", "764"),                              // Currency = THB
  ];
  if (amount != null) {
    parts.push(tlv("54", amount.toFixed(2)));      // Transaction Amount
  }
  parts.push(tlv("58", "TH"));                     // Country Code

  const payloadBeforeCrc = parts.join("") + "6304";
  return payloadBeforeCrc + crc16(payloadBeforeCrc);
}
