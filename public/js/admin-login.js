import { auth } from "./firebase-config.js";
import {
  signInWithEmailAndPassword, onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const form = document.querySelector("#login-form");
const errorEl = document.querySelector("#login-error");
const btn = document.querySelector("#login-btn");

// ถ้า login ค้างอยู่แล้ว ไปหน้า dashboard ทันที
onAuthStateChanged(auth, (user) => {
  if (user) window.location.href = "/admin/dashboard.html";
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>`;

  const email = document.querySelector("#email").value.trim();
  const password = document.querySelector("#password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    window.location.href = "/admin/dashboard.html";
  } catch (err) {
    errorEl.textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    btn.disabled = false;
    btn.textContent = "เข้าสู่ระบบ";
  }
});
