/**
 * =====================================================================
 * Google Apps Script — Drive Upload Bridge + VIP List Verification
 * ---------------------------------------------------------------------
 * 1) รับไฟล์สลิป (base64) จากเว็บ Firebase แล้วเซฟลง Google Drive folder
 *    ที่กำหนด จากนั้นคืน URL กลับไปให้เว็บเก็บใน Firestore
 * 2) ค้นหา/ยืนยันสิทธิ์ VIP จาก Google Sheet รายชื่อ (1 รายชื่อใช้ได้ 1 ครั้ง)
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
 *
 * หมายเหตุ: ครั้งแรกที่รัน ระบบจะขอสิทธิ์เพิ่มเติมสำหรับเข้าถึง Google Sheets
 * (นอกเหนือจาก Google Drive เดิม) กด Review permissions → Allow ตามปกติ
 * บัญชีที่ deploy ต้องมีสิทธิ์แก้ไขชีตรายชื่อ VIP ด้วย
 * =====================================================================
 */

var ROOT_FOLDER_ID = '1OOhPx842SMkkIqZUTL94abtrRY-6YsUj';
var ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
var MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

var VIP_SHEET_ID = '1_ibUqhoA4uJ4fsQm2KBweZ05nD1FWRI0qCPpuyvNdIE';
var VIP_TAB_GID = 1104196974;   // แท็บที่เก็บรายชื่อ VIP (จาก gid ใน URL)
var VIP_MIN_QUERY_LENGTH = 3;
var VIP_MAX_RESULTS = 8;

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
    if (body.action === 'vipSearch') {
      return handleVipSearch_(body);
    }
    if (body.action === 'vipConfirm') {
      return handleVipConfirm_(body);
    }
    if (body.action === 'notifyLine') {
      return handleNotifyLine_(body);
    }

    return jsonResponse_({ success: false, message: 'Unknown action' });
  } catch (err) {
    logError_('doPost', err);
    return jsonResponse_({
      success: false,
      message: 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง',
      detail: String(err && err.message ? err.message : err),
    });
  }
}

/**
 * ⚙️ รันฟังก์ชันนี้ครั้งเดียวหลังวางโค้ด เพื่อขอสิทธิ์เข้าถึง Google Sheets + Drive
 * (เลือก setup_authorize จากเมนูฟังก์ชัน แล้วกด ▶ Run → Allow ทุกสิทธิ์ที่ขอ)
 * ถ้าเห็นผลลัพธ์ใน Log เป็นชื่อแท็บ = พร้อมใช้งาน
 */
function setup_authorize() {
  var ss = SpreadsheetApp.openById(VIP_SHEET_ID);
  var sheet = getVipSheet_();
  DriveApp.getFolderById(ROOT_FOLDER_ID); // ขอสิทธิ์ Drive ด้วย
  Logger.log('OK — VIP tab: "%s", rows: %s', sheet.getName(), sheet.getLastRow());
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
// VIP List: ค้นหา + ยืนยันสิทธิ์ (1 รายชื่อใช้ได้ 1 ครั้ง)
// คอลัมน์ในชีต: A=ลำดับ B=คำนำหน้า C=ชื่อ D=นามสกุล
//               E=ยืนยันแล้ว F=เบอร์โทรที่ยืนยัน G=วันที่ยืนยัน
// ─────────────────────────────────────────────────────────────
function handleVipSearch_(body) {
  var query = String(body.query || '').trim();
  if (query.length < VIP_MIN_QUERY_LENGTH) {
    return jsonResponse_({ success: false, message: 'กรุณาพิมพ์อย่างน้อย ' + VIP_MIN_QUERY_LENGTH + ' ตัวอักษร' });
  }

  var sheet = getVipSheet_();
  var data = sheet.getDataRange().getValues();
  var needle = query.toLowerCase();
  var results = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var firstName = String(row[2] || '');
    var lastName = String(row[3] || '');
    var confirmed = row[4] === true;

    if (confirmed) continue;
    if (!firstName && !lastName) continue;

    var matches = firstName.toLowerCase().indexOf(needle) !== -1 ||
                  lastName.toLowerCase().indexOf(needle) !== -1;
    if (!matches) continue;

    results.push({
      rowId: i + 1, // เลขแถวจริงในชีต (1-indexed)
      title: row[1],
      firstName: firstName,
      lastName: lastName,
    });

    if (results.length >= VIP_MAX_RESULTS) break;
  }

  return jsonResponse_({ success: true, results: results });
}

function handleVipConfirm_(body) {
  var rowId = parseInt(body.rowId, 10);
  var phone = String(body.phone || '');

  if (!rowId || rowId < 2) {
    return jsonResponse_({ success: false, message: 'ข้อมูลไม่ถูกต้อง' });
  }
  if (!/^[0-9]{10}$/.test(phone)) {
    return jsonResponse_({ success: false, message: 'เบอร์โทรไม่ถูกต้อง' });
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = getVipSheet_();
    var range = sheet.getRange(rowId, 1, 1, 7);
    var row = range.getValues()[0];

    if (!row[2] && !row[3]) {
      return jsonResponse_({ success: false, message: 'ไม่พบรายชื่อนี้ในทะเบียน' });
    }
    if (row[4] === true) {
      return jsonResponse_({ success: false, message: 'รายชื่อนี้ถูกใช้สิทธิ์ VIP ไปแล้ว กรุณาเลือกรายชื่อของคุณเองอีกครั้ง' });
    }

    sheet.getRange(rowId, 5).setValue(true);           // E: ยืนยันแล้ว
    sheet.getRange(rowId, 6).setValue(phone);            // F: เบอร์โทรที่ยืนยัน
    sheet.getRange(rowId, 7).setValue(new Date());       // G: วันที่ยืนยัน

    logEvent_('VipConfirm', phone, 'row=' + rowId);

    return jsonResponse_({
      success: true,
      title: row[1],
      firstName: row[2],
      lastName: row[3],
    });
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────
// LINE: แจ้งเตือนแอดมินเมื่อมีผู้สมัครใหม่ (Messaging API — push)
// ---------------------------------------------------------------------
// ตั้งค่าที่ Project Settings → Script Properties
//   LINE_TOKEN = Channel access token (long-lived) จาก LINE Developers
//                → เลือก Provider → ช่อง Messaging API ของ OA → แท็บ
//                  "Messaging API" → Channel access token → Issue
//   LINE_TO    = User ID ของคนที่จะรับแจ้งเตือน (ตัวขึ้นต้นด้วย U…)
//                → แท็บ "Basic settings" → หัวข้อ "Your user ID"
//                  (บัญชี LINE นั้นต้องเพิ่ม OA เป็นเพื่อนก่อน ไม่งั้นยิงไม่เข้า)
//
// หมายเหตุ: ข้อความประกอบขึ้นฝั่งนี้ทั้งหมด ฝั่งเว็บส่งมาแค่ค่าข้อมูล
// เพื่อไม่ให้ใครยิง endpoint นี้แล้วสั่งส่งข้อความอะไรก็ได้เข้า LINE เรา
// ─────────────────────────────────────────────────────────────
function handleNotifyLine_(body) {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('LINE_TOKEN');
  var to = props.getProperty('LINE_TO');

  if (!token || !to) {
    return jsonResponse_({ success: false, message: 'ยังไม่ได้ตั้งค่า LINE_TOKEN หรือ LINE_TO ใน Script Properties' });
  }

  var reg = body.reg || {};
  var lines = [
    '🔔 มีผู้สมัครใหม่',
    '───────────────',
    '👤 ' + clip_(reg.name, 80),
    '📦 ' + clip_(reg.package, 40) + (reg.vip ? ' (VIP)' : ''),
    '💰 ' + clip_(reg.amount, 20),
    '📞 ' + clip_(reg.phone, 20),
  ];
  if (reg.registerId) lines.push('🆔 ' + clip_(reg.registerId, 40));
  if (reg.slipUrl) lines.push('🧾 สลิป: ' + clip_(reg.slipUrl, 200));
  lines.push('🕒 ' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'd/M/yyyy HH:mm น.'));

  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({
      to: to,
      messages: [{ type: 'text', text: lines.join('\n') }],
    }),
    muteHttpExceptions: true,
  });

  var code = res.getResponseCode();
  if (code !== 200) {
    logError_('notifyLine', 'HTTP ' + code + ' ' + res.getContentText());
    return jsonResponse_({ success: false, message: 'LINE ตอบกลับ HTTP ' + code });
  }

  logEvent_('NotifyLine', reg.phone || '', 'ok');
  return jsonResponse_({ success: true });
}

/**
 * ⚙️ รันฟังก์ชันนี้เพื่อทดสอบว่าตั้งค่า LINE ถูกต้องแล้ว
 * ถ้าตั้งค่าครบ จะมีข้อความทดสอบเด้งเข้า LINE ทันที
 */
function test_lineNotify() {
  var out = handleNotifyLine_({
    reg: { name: 'ทดสอบระบบ', package: 'Premium', amount: '599 บาท', phone: '0800000000', registerId: 'TEST-001' },
  });
  Logger.log(out.getContent());
}

function clip_(value, max) {
  var s = String(value == null ? '-' : value);
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function getVipSheet_() {
  var ss = SpreadsheetApp.openById(VIP_SHEET_ID);
  var sheets = ss.getSheets();

  // เลือกแท็บที่ตรงกับ gid ก่อน ถ้าไม่เจอค่อย fallback ไปแท็บแรก
  var sheet = null;
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === VIP_TAB_GID) { sheet = sheets[i]; break; }
  }
  if (!sheet) sheet = sheets[0];

  ensureVipColumns_(sheet);
  return sheet;
}

function ensureVipColumns_(sheet) {
  var header = sheet.getRange(1, 5, 1, 3).getValues()[0];
  if (!header[0]) {
    sheet.getRange(1, 5, 1, 3).setValues([['ยืนยันแล้ว', 'เบอร์โทรที่ยืนยัน', 'วันที่ยืนยัน']]);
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
