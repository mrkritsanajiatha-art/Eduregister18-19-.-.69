/**
 * =====================================================================
 * Google Apps Script — Drive Upload Bridge
 * ---------------------------------------------------------------------
 * หน้าที่เดียว: รับไฟล์สลิป (base64) จากเว็บ Firebase แล้วเซฟลง
 * Google Drive folder ที่กำหนด จากนั้นคืน URL กลับไปให้เว็บเก็บใน Firestore
 *
 * วิธี Deploy:
 *   1. เปิด https://script.google.com/ สร้างโปรเจกต์ใหม่
 *   2. วางโค้ดนี้ทับ Code.gs
 *   3. ไปที่ Project Settings → Script Properties เพิ่ม
 *        UPLOAD_TOKEN = <ตั้งค่าเองเป็นสตริงสุ่มยาว ๆ>
 *   4. Deploy → New deployment → Type: Web app
 *        Execute as: Me
 *        Who has access: Anyone
 *   5. คัดลอก Web app URL ไปใส่ที่ public/js/firebase-config.js (GAS_UPLOAD_URL)
 *      และใส่ค่า UPLOAD_TOKEN เดียวกันที่ตัวแปร UPLOAD_TOKEN ด้านล่างของไฟล์นั้น
 * =====================================================================
 */

var ROOT_FOLDER_ID = '1OOhPx842SMkkIqZUTL94abtrRY-6YsUj';
var ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
var MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

var MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);

    if (!isAuthorized_(body)) {
      return jsonResponse_({ success: false, message: 'Unauthorized' });
    }

    if (body.action === 'uploadSlip') {
      return handleUploadSlip_(body);
    }

    return jsonResponse_({ success: false, message: 'Unknown action' });
  } catch (err) {
    logError_('doPost', err);
    return jsonResponse_({ success: false, message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง' });
  }
}

function doGet(e) {
  return jsonResponse_({ success: true, message: 'Upload bridge is running' });
}

// ─────────────────────────────────────────────────────────────
// Auth: ตรวจสอบ Token ง่าย ๆ กันการยิง endpoint ตรง ๆ แบบสุ่ม
// (ไม่ใช่ความปลอดภัยระดับสูงสุด เพราะฝั่ง client เป็น public JS
//  แต่ช่วยกันสแปม/บอทที่ไม่รู้จัก endpoint นี้)
// ─────────────────────────────────────────────────────────────
function isAuthorized_(body) {
  var expected = PropertiesService.getScriptProperties().getProperty('UPLOAD_TOKEN');
  if (!expected) return true; // ถ้ายังไม่ตั้งค่า ให้ผ่านไปก่อน (dev mode)
  return body.token === expected;
}

// ─────────────────────────────────────────────────────────────
// Upload Slip
// ─────────────────────────────────────────────────────────────
function handleUploadSlip_(body) {
  var fileName = sanitizeFileName_(body.fileName || 'slip');
  var mimeType = body.mimeType;
  var base64 = body.base64;

  if (ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    return jsonResponse_({ success: false, message: 'รองรับเฉพาะไฟล์ JPG, PNG หรือ PDF' });
  }
  if (!base64) {
    return jsonResponse_({ success: false, message: 'ไม่พบข้อมูลไฟล์' });
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (e) {
    return jsonResponse_({ success: false, message: 'ไฟล์เสียหาย ไม่สามารถอ่านได้' });
  }

  if (bytes.length > MAX_FILE_BYTES) {
    return jsonResponse_({ success: false, message: 'ขนาดไฟล์ต้องไม่เกิน 10MB' });
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    var folder = getMonthFolder_();
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    logEvent_('UploadSlip', body.idHint || '', file.getId());

    return jsonResponse_({
      success: true,
      slipUrl: 'https://drive.google.com/uc?export=view&id=' + file.getId(),
      fileId: file.getId(),
    });
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────
// Drive folder helpers: RegistrationSlip/{YYYY}/{MM-Month}/
// ─────────────────────────────────────────────────────────────
function getMonthFolder_() {
  var root = DriveApp.getFolderById(ROOT_FOLDER_ID);
  var now = new Date();
  var year = String(now.getFullYear());
  var monthLabel = Utilities.formatString('%02d', now.getMonth() + 1) + '-' + MONTH_NAMES_EN[now.getMonth()];

  var yearFolder = getOrCreateFolder_(root, year);
  return getOrCreateFolder_(yearFolder, monthLabel);
}

function getOrCreateFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function sanitizeFileName_(name) {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

// ─────────────────────────────────────────────────────────────
// Logging
// ─────────────────────────────────────────────────────────────
function logEvent_(action, ref, detail) {
  try {
    Logger.log('[%s] ref=%s detail=%s at=%s', action, ref, detail, new Date().toISOString());
  } catch (e) { /* noop */ }
}

function logError_(where, err) {
  try {
    Logger.log('[ERROR:%s] %s', where, err && err.message ? err.message : err);
  } catch (e) { /* noop */ }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
