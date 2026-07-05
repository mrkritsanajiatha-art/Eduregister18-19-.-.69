// =====================================================================
// Firebase Configuration
// ---------------------------------------------------------------------
// ⚠️  กรอกค่าจาก Firebase Console:
//     Project Settings → General → Your apps → Web app → SDK setup
//     (apiKey กับ appId เปิดเผยในเว็บได้ตามปกติ ความปลอดภัยอยู่ที่
//      Firestore Security Rules ไม่ใช่การซ่อนค่าเหล่านี้)
// =====================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

export const firebaseConfig = {
  apiKey: "AIzaSyCjP8SBQrGuQfBGACL8rJ2MIkmJMmM2rXc",
  authDomain: "education-register-18-19.firebaseapp.com",
  projectId: "education-register-18-19",
  storageBucket: "education-register-18-19.firebasestorage.app",
  messagingSenderId: "422213469165",
  appId: "1:422213469165:web:58561eb50e8bbb657c1de4",
};

// ─────────────────────────────────────────────────────────────
// URL ของ Google Apps Script Web App (สำหรับอัปโหลดสลิปไป Drive)
// ได้จากตอน Deploy → New deployment → Web app → Copy URL
// ─────────────────────────────────────────────────────────────
export const GAS_UPLOAD_URL = "https://script.google.com/macros/s/AKfycbzYtqxqkHUukBXtGsm_uEYTgjpTJRh_cvS8DIwbGndQoi0VcW6ZuDkGHlQdYiBV-qCxfw/exec";

// ต้องตรงกับ Script Property "UPLOAD_TOKEN" ที่ตั้งไว้ใน Google Apps Script
// (ค่านี้จะมองเห็นได้ในซอร์สของเว็บ — ใช้เพื่อกันบอทสุ่มยิง endpoint
//  ไม่ใช่กลไกความปลอดภัยหลัก ความปลอดภัยจริงอยู่ที่การจำกัดชนิด/ขนาดไฟล์ฝั่ง GAS)
export const UPLOAD_TOKEN = "1mUwF5RMVj0ZdeXdkNP1W7zYEztJwobqcy31jrdh0IFjCxWx3W3RWv41-";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
