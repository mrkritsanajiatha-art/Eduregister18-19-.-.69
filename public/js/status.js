import { findByPhone, selfEditRegistration } from "./registration.service.js";
import { PACKAGES, priceOf, formatBaht, verifyBadge, paymentBadge, validators, initNav, toast } from "./common.js";
import { validateFile, uploadSlip } from "./upload.service.js";

initNav();

const form = document.querySelector("#search-form");
const input = document.querySelector("#phone-input");
const errorEl = document.querySelector("#search-error");
const resultArea = document.querySelector("#result-area");
const btn = document.querySelector("#search-btn");

let currentRecord = null;
let newSlipFile = null;

input.addEventListener("input", () => {
  input.value = input.value.replace(/\D/g, "").slice(0, 10);
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  resultArea.innerHTML = "";
  currentRecord = null;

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
      currentRecord = results[0];
      renderResult();
    }
  } catch (err) {
    toast("เกิดข้อผิดพลาดในการค้นหา กรุณาลองใหม่", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "ค้นหา";
  }
});

function renderResult() {
  const r = currentRecord;
  const pkg = PACKAGES[r.package] || { name: r.package, emoji: "" };
  resultArea.innerHTML = `
    <div class="card fade-in mt-4">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
        <div>
          <div class="muted" style="font-size:.85rem;">เลขทะเบียน</div>
          <div style="font-weight:800; font-size:1.2rem; color:var(--primary);">${r.registerId}</div>
        </div>
        ${verifyBadge(r.verifyStatus)}
      </div>
      <div style="display:grid; gap:10px; margin-top:16px;">
        ${row("ชื่อ-นามสกุล", `${r.title || ""} ${r.firstName || ""} ${r.lastName || ""}`)}
        ${row("อีเมล", r.email || "-")}
        ${row("แพ็กเกจ", `${pkg.emoji || ""} ${pkg.name || r.package}`)}
        ${row("สถานะการชำระเงิน", paymentBadge(r.paymentStatus))}
        ${row("หมายเหตุ", r.remark || "-", true)}
      </div>
      <button class="btn btn-outline btn-block mt-6" id="edit-btn">✏️ แก้ไขข้อมูลการสมัคร</button>
    </div>
  `;
  document.querySelector("#edit-btn").addEventListener("click", renderEditForm);
}

function row(label, value, isHtml = false) {
  return `<div style="display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid var(--border);">
    <span class="muted">${label}</span>${isHtml ? value : `<strong style="text-align:right;">${value}</strong>`}</div>`;
}

// ─── Edit form ──────────────────────────────────────────────────
function renderEditForm() {
  const r = currentRecord;
  newSlipFile = null;
  const titlePreset = ["นาย", "นาง", "นางสาว"].includes(r.title);

  resultArea.innerHTML = `
    <div class="card fade-in mt-4">
      <h3 style="margin-bottom:4px;">แก้ไขข้อมูลการสมัคร</h3>
      <p class="muted" style="font-size:.85rem; margin-bottom:16px;">⚠️ หลังแก้ไข สถานะจะกลับเป็น "รอตรวจสอบ" และต้องรอแอดมินอนุมัติใหม่</p>

      <div class="form-row">
        <div class="form-group">
          <label>คำนำหน้า</label>
          <select class="input" id="e-title-select">
            <option ${r.title === "นาย" ? "selected" : ""}>นาย</option>
            <option ${r.title === "นาง" ? "selected" : ""}>นาง</option>
            <option ${r.title === "นางสาว" ? "selected" : ""}>นางสาว</option>
            <option value="อื่นๆ" ${!titlePreset ? "selected" : ""}>อื่นๆ (ระบุเอง)</option>
          </select>
          <input class="input mt-4 ${titlePreset ? "hidden" : ""}" id="e-title-other" placeholder="ระบุคำนำหน้า" value="${titlePreset ? "" : (r.title || "")}" />
        </div>
        <div class="form-group">
          <label>ชื่อ</label>
          <input class="input" id="e-firstName" value="${r.firstName || ""}" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>นามสกุล</label><input class="input" id="e-lastName" value="${r.lastName || ""}" /></div>
        <div class="form-group"><label>อีเมล</label><input class="input" id="e-email" value="${r.email || ""}" /></div>
      </div>
      <div class="form-group">
        <label>แพ็กเกจ / หลักสูตร</label>
        <select class="input" id="e-package">
          <option value="free" ${r.package === "free" ? "selected" : ""}>Free — 0 บาท</option>
          <option value="premium" ${r.package === "premium" ? "selected" : ""}>Premium — 599 บาท</option>
          <option value="vip" ${r.package === "vip" ? "selected" : ""}>VIP Member — 499 บาท</option>
          <option value="bundle" ${r.package === "bundle" ? "selected" : ""}>Premium + VIP — 979 บาท</option>
        </select>
        <div class="muted" id="e-price-note" style="font-size:.85rem; margin-top:6px;"></div>
      </div>
      <div class="form-group">
        <label>ช่องทางที่ทราบข่าว</label>
        <select class="input" id="e-newsSource">
          <option value="">เลือก</option>
          ${["Facebook", "LINE OA", "หนังสือราชการ", "เพื่อนแนะนำ", "อื่น ๆ"].map((s) => `<option ${r.newsSource === s ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label>ความคาดหวังต่อการอบรม</label>
        <textarea class="input" id="e-expectation" rows="2">${r.expectation || ""}</textarea>
      </div>
      <div class="form-group" id="e-slip-group">
        <label>อัปโหลดสลิปใหม่ (ถ้าเปลี่ยนแพ็กเกจหรือชำระเงินใหม่)</label>
        <input class="input" type="file" id="e-slip" accept=".jpg,.jpeg,.png,.pdf" />
        <div class="muted" style="font-size:.8rem; margin-top:4px;">ถ้าไม่เลือกไฟล์ จะใช้สลิปเดิม</div>
      </div>
      <div class="field-error" id="e-error"></div>

      <div style="display:flex; gap:10px; margin-top:12px;">
        <button class="btn btn-primary" id="e-save"><span id="e-save-label">บันทึกการแก้ไข</span></button>
        <button class="btn btn-ghost" id="e-cancel">ยกเลิก</button>
      </div>
    </div>
  `;

  const titleSelect = document.querySelector("#e-title-select");
  const titleOther = document.querySelector("#e-title-other");
  titleSelect.addEventListener("change", () => titleOther.classList.toggle("hidden", titleSelect.value !== "อื่นๆ"));

  const pkgSelect = document.querySelector("#e-package");
  const priceNote = document.querySelector("#e-price-note");
  const updatePriceNote = () => {
    const p = priceOf(pkgSelect.value, currentRecord.vip);
    priceNote.textContent = pkgSelect.value === "free" ? "แพ็กเกจนี้ไม่มีค่าใช้จ่าย" : `ยอดที่ต้องชำระ: ${formatBaht(p)}`;
  };
  pkgSelect.addEventListener("change", updatePriceNote);
  updatePriceNote();

  document.querySelector("#e-slip").addEventListener("change", (ev) => {
    const f = ev.target.files[0];
    if (!f) { newSlipFile = null; return; }
    const err = validateFile(f);
    if (err) { toast(err, "error"); ev.target.value = ""; newSlipFile = null; return; }
    newSlipFile = f;
  });

  document.querySelector("#e-cancel").addEventListener("click", renderResult);
  document.querySelector("#e-save").addEventListener("click", saveEdit);
}

async function saveEdit() {
  const errEl = document.querySelector("#e-error");
  errEl.textContent = "";

  const titleSelect = document.querySelector("#e-title-select");
  const title = titleSelect.value === "อื่นๆ" ? document.querySelector("#e-title-other").value.trim() : titleSelect.value;
  const firstName = document.querySelector("#e-firstName").value.trim();
  const lastName = document.querySelector("#e-lastName").value.trim();
  const email = document.querySelector("#e-email").value.trim();
  const pkg = document.querySelector("#e-package").value;

  if (!title) return (errEl.textContent = "กรุณาระบุคำนำหน้า");
  if (!firstName || !lastName) return (errEl.textContent = "กรุณากรอกชื่อและนามสกุล");
  if (validators.email(email) !== true) return (errEl.textContent = "รูปแบบอีเมลไม่ถูกต้อง");

  const saveBtn = document.querySelector("#e-save");
  const saveLabel = document.querySelector("#e-save-label");
  saveBtn.disabled = true;
  saveLabel.innerHTML = `<span class="spinner"></span> กำลังบันทึก...`;

  try {
    const patch = {
      title, firstName, lastName, email, package: pkg,
      newsSource: document.querySelector("#e-newsSource").value,
      expectation: document.querySelector("#e-expectation").value.trim(),
    };

    if (newSlipFile) {
      saveLabel.innerHTML = `<span class="spinner"></span> กำลังอัปโหลดสลิป...`;
      patch.slipUrl = await uploadSlip(newSlipFile, currentRecord.phone);
    }

    const updated = await selfEditRegistration(currentRecord.phone, patch);
    currentRecord = { ...currentRecord, ...updated };
    toast("บันทึกการแก้ไขแล้ว รอแอดมินตรวจสอบและอนุมัติอีกครั้ง", "success", 5000);
    renderResult();
  } catch (e) {
    errEl.textContent = e.message || "บันทึกไม่สำเร็จ กรุณาลองใหม่";
    saveBtn.disabled = false;
    saveLabel.textContent = "บันทึกการแก้ไข";
  }
}
