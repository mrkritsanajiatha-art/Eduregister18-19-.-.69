import { findByPhone } from "./registration.service.js";
import { PACKAGES, verifyBadge, paymentBadge, initNav, toast } from "./common.js";

initNav();

const form = document.querySelector("#search-form");
const input = document.querySelector("#phone-input");
const errorEl = document.querySelector("#search-error");
const resultArea = document.querySelector("#result-area");
const btn = document.querySelector("#search-btn");

input.addEventListener("input", () => {
  input.value = input.value.replace(/\D/g, "").slice(0, 10);
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  resultArea.innerHTML = "";

  const phone = input.value.trim();
  if (!/^[0-9]{10}$/.test(phone)) {
    errorEl.textContent = "กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง";
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>`;

  try {
    const results = await findByPhone(phone);
    if (results.length === 0) {
      resultArea.innerHTML = `
        <div class="card text-center">
          <div style="font-size:2.5rem;">🔍</div>
          <h3 class="mt-4">ไม่พบข้อมูลการสมัคร</h3>
          <p class="muted mt-4">ไม่พบเบอร์โทรนี้ในระบบ กรุณาตรวจสอบเบอร์อีกครั้ง หรือ <a href="register.html" style="color:var(--primary); font-weight:600;">สมัครอบรม</a></p>
        </div>`;
    } else {
      resultArea.innerHTML = results.map(renderResultCard).join("");
    }
  } catch (err) {
    toast("เกิดข้อผิดพลาดในการค้นหา กรุณาลองใหม่", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "ค้นหา";
  }
});

function renderResultCard(r) {
  const pkg = PACKAGES[r.package] || { name: r.package, emoji: "" };
  return `
    <div class="card fade-in mt-4">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
        <div>
          <div class="muted" style="font-size:.85rem;">เลขทะเบียน</div>
          <div style="font-weight:800; font-size:1.2rem; color:var(--primary);">${r.registerId}</div>
        </div>
        <div style="display:flex; gap:8px;">
          ${verifyBadge(r.verifyStatus)}
        </div>
      </div>
      <div style="display:grid; gap:10px; margin-top:16px;">
        <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--border);">
          <span class="muted">ชื่อ-นามสกุล</span><strong>${r.title || ""} ${r.firstName || ""} ${r.lastName || ""}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--border);">
          <span class="muted">แพ็กเกจ</span><strong>${pkg.emoji || ""} ${pkg.name || r.package}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--border);">
          <span class="muted">สถานะการชำระเงิน</span>${paymentBadge(r.paymentStatus)}
        </div>
        <div style="display:flex; justify-content:space-between; padding:8px 0;">
          <span class="muted">หมายเหตุ</span><span>${r.remark || "-"}</span>
        </div>
      </div>
    </div>
  `;
}
