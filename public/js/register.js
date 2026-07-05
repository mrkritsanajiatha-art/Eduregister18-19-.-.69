import { PACKAGES, priceOf, formatBaht, toast, validators, initNav, makeKeyboardClickable } from "./common.js";
import { validateFile, uploadSlip } from "./upload.service.js";
import { createRegistration } from "./registration.service.js";

initNav();

// ─── State ────────────────────────────────────────────────────
const state = {
  step: 1,
  package: new URLSearchParams(location.search).get("package") || "premium",
  vip: false,
  info: {},
  file: null,
};

const AUTOSAVE_KEY = "registration_draft_v1";

function loadDraft() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const draft = JSON.parse(raw);
    Object.assign(state, draft, { file: null });
  } catch (_) {}
}

function saveDraft() {
  const { file, ...rest } = state;
  localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(rest));
}

loadDraft();

// ─── Elements ─────────────────────────────────────────────────
const panels = { 1: $("#panel-1"), 2: $("#panel-2"), 3: $("#panel-3"), 4: $("#panel-4"), 5: $("#panel-5") };
const stepperEls = document.querySelectorAll(".step");
const stickySummary = $("#sticky-summary");

function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

// ─── Step navigation ──────────────────────────────────────────
function goToStep(n) {
  state.step = n;
  Object.entries(panels).forEach(([key, el]) => el.classList.toggle("hidden", Number(key) !== n));
  stepperEls.forEach((el) => {
    const s = Number(el.dataset.step);
    el.classList.toggle("active", s === n);
    el.classList.toggle("done", s < n);
  });
  stickySummary.style.display = n < 5 ? "" : "none";
  if (n === 3) renderPaymentStep();
  if (n === 4) renderReview();
  window.scrollTo({ top: 0, behavior: "smooth" });
  saveDraft();
}

// ─── Step 1: package selection ────────────────────────────────
function renderPackageSelection() {
  $$(".pricing-card").forEach((card) => {
    const isSelected = card.dataset.pkg === state.package;
    card.classList.toggle("selected", isSelected);
    card.setAttribute("aria-pressed", String(isSelected));
  });
  $("#vip-check").checked = state.vip;
  updatePremiumPriceDisplay();
  updateStickySummary();
}

function updatePremiumPriceDisplay() {
  const el = $("#premium-price");
  const price = priceOf("premium", state.vip);
  el.innerHTML = state.vip
    ? `<span class="old-price">599</span>${price} <span class="unit">บาท</span>`
    : `599 <span class="unit">บาท</span>`;
}

function updateStickySummary() {
  const pkg = PACKAGES[state.package];
  const price = priceOf(state.package, state.vip);
  $("#sticky-pkg").textContent = pkg.name;
  $("#sticky-amt").textContent = formatBaht(price);
}

$$(".pricing-card").forEach((card) => {
  makeKeyboardClickable(card);
  card.addEventListener("click", () => {
    state.package = card.dataset.pkg;
    renderPackageSelection();
  });
});

$("#vip-check").addEventListener("change", (e) => {
  state.vip = e.target.checked;
  renderPackageSelection();
});

$("#to-step-2").addEventListener("click", () => goToStep(2));
$("#sticky-continue").addEventListener("click", () => {
  if (state.step === 1) goToStep(2);
  else if (state.step === 2) validateInfoAndProceed();
  else if (state.step === 3) validateUploadAndProceed();
});

// ─── Step 2: personal info ─────────────────────────────────────
const infoForm = $("#info-form");

function fieldError(input, message) {
  const group = input.closest(".form-group");
  const errEl = group ? group.querySelector(".field-error") : null;
  input.classList.toggle("error", !!message);
  if (errEl) errEl.textContent = message || "";
}

function validateInfoForm() {
  let ok = true;
  const f = infoForm.elements;

  const checks = [
    [f.title, validators.required(f.title.value)],
    [f.firstName, validators.required(f.firstName.value)],
    [f.lastName, validators.required(f.lastName.value)],
    [f.phone, validators.phone(f.phone.value)],
    [f.email, validators.email(f.email.value)],
  ];
  checks.forEach(([input, result]) => {
    const msg = result === true ? "" : result;
    fieldError(input, msg);
    if (msg) ok = false;
  });

  if (!f.pdpa.checked) {
    fieldError(f.pdpa, "กรุณายอมรับเงื่อนไข PDPA ก่อนดำเนินการต่อ");
    ok = false;
  } else {
    fieldError(f.pdpa, "");
  }

  return ok;
}

// realtime validation
["input", "blur", "change"].forEach((evt) => {
  infoForm.addEventListener(evt, (e) => {
    if (e.target.name === "phone") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
    saveInfoState();
  }, true);
});

function saveInfoState() {
  const f = infoForm.elements;
  state.info = {
    title: f.title.value, firstName: f.firstName.value, lastName: f.lastName.value,
    phone: f.phone.value, email: f.email.value, newsSource: f.newsSource.value,
    facebookName: f.facebookName.value, expectation: f.expectation.value, pdpa: f.pdpa.checked,
  };
  saveDraft();
}

function restoreInfoForm() {
  const f = infoForm.elements;
  const i = state.info || {};
  if (i.title) f.title.value = i.title;
  if (i.firstName) f.firstName.value = i.firstName;
  if (i.lastName) f.lastName.value = i.lastName;
  if (i.phone) f.phone.value = i.phone;
  if (i.email) f.email.value = i.email;
  if (i.newsSource) f.newsSource.value = i.newsSource;
  if (i.facebookName) f.facebookName.value = i.facebookName;
  if (i.expectation) f.expectation.value = i.expectation;
  if (i.pdpa) f.pdpa.checked = i.pdpa;
}

function validateInfoAndProceed() {
  saveInfoState();
  if (!validateInfoForm()) {
    toast("กรุณากรอกข้อมูลให้ครบถ้วนและถูกต้อง", "error");
    return;
  }
  goToStep(3);
}

$("#to-step-3").addEventListener("click", validateInfoAndProceed);

// ─── Step 3: payment / upload ──────────────────────────────────
function renderPaymentStep() {
  const price = priceOf(state.package, state.vip);
  $("#pay-amount").textContent = formatBaht(price);
  const isFree = state.package === "free";
  $("#payment-card").classList.toggle("hidden", isFree);
  $("#upload-card").classList.toggle("hidden", isFree);
}

$$("[data-copy]").forEach((btn) => {
  btn.addEventListener("click", () => {
    navigator.clipboard.writeText(btn.dataset.copy);
    toast("คัดลอกแล้ว", "success", 1500);
  });
});

const uploadArea = $("#upload-area");
const slipInput = $("#slip-input");
const uploadPreview = $("#upload-preview");
const previewImg = $("#preview-img");
const previewFilename = $("#preview-filename");

uploadArea.addEventListener("click", () => slipInput.click());
uploadArea.addEventListener("dragover", (e) => { e.preventDefault(); uploadArea.classList.add("drag"); });
uploadArea.addEventListener("dragleave", () => uploadArea.classList.remove("drag"));
uploadArea.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadArea.classList.remove("drag");
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
slipInput.addEventListener("change", (e) => { if (e.target.files[0]) handleFile(e.target.files[0]); });

function handleFile(file) {
  const err = validateFile(file);
  $("#upload-error").textContent = err || "";
  if (err) { toast(err, "error"); return; }

  state.file = file;
  uploadArea.classList.add("hidden");
  uploadPreview.classList.remove("hidden");
  previewFilename.textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB)`;

  if (file.type.startsWith("image/")) {
    const reader = new FileReader();
    reader.onload = (e) => { previewImg.src = e.target.result; previewImg.classList.remove("hidden"); };
    reader.readAsDataURL(file);
  } else {
    previewImg.classList.add("hidden");
  }
}

$("#remove-file").addEventListener("click", () => {
  state.file = null;
  slipInput.value = "";
  uploadArea.classList.remove("hidden");
  uploadPreview.classList.add("hidden");
  previewImg.classList.add("hidden");
});

function validateUploadAndProceed() {
  if (state.package !== "free" && !state.file) {
    $("#upload-error").textContent = "กรุณาอัปโหลดสลิปการชำระเงินก่อนดำเนินการต่อ";
    toast("กรุณาอัปโหลดสลิปการชำระเงิน", "error");
    return;
  }
  goToStep(4);
}

$("#to-step-4").addEventListener("click", validateUploadAndProceed);

// ─── Step 4: review ─────────────────────────────────────────────
function renderReview() {
  const pkg = PACKAGES[state.package];
  const price = priceOf(state.package, state.vip);
  const i = state.info;
  const rows = [
    ["แพ็กเกจ", `${pkg.emoji} ${pkg.name}${state.vip && state.package === "premium" ? " (ส่วนลด VIP)" : ""}`],
    ["ยอดชำระ", formatBaht(price)],
    ["ชื่อ-นามสกุล", `${i.title} ${i.firstName} ${i.lastName}`],
    ["เบอร์โทร", i.phone],
    ["อีเมล", i.email],
    ["ช่องทางที่ทราบข่าว", i.newsSource || "-"],
    ["ไฟล์สลิป", state.file ? state.file.name : "-"],
  ];
  $("#review-content").innerHTML = rows.map(([label, value]) => `
    <div style="display:flex; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--border);">
      <span class="muted">${label}</span><strong>${value}</strong>
    </div>
  `).join("");
}

// ─── QR Code ───────────────────────────────────────────────────
function renderQrCode(registerId) {
  const container = $("#qr-canvas");
  if (!container || !window.QRCode) return;
  container.innerHTML = ""; // กันสร้างซ้ำถ้าเรียกมากกว่าหนึ่งครั้ง
  new window.QRCode(container, {
    text: registerId,
    width: 180,
    height: 180,
    colorDark: "#0F172A",
    colorLight: "#FFFFFF",
    correctLevel: window.QRCode.CorrectLevel.M,
  });
}

// ─── Submit ──────────────────────────────────────────────────
$("#submit-btn").addEventListener("click", async () => {
  const btn = $("#submit-btn");
  const label = $("#submit-label");
  btn.disabled = true;
  label.innerHTML = `<span class="spinner"></span> กำลังส่งข้อมูล...`;

  try {
    const payload = {
      ...state.info,
      package: state.package,
      vip: state.vip,
    };

    // อัปโหลดสลิปก่อนสร้างข้อมูลลงทะเบียนเสมอ เพราะเมื่อสร้างแล้ว
    // ผู้สมัคร (ไม่ login) จะไม่มีสิทธิ์แก้ไขเอกสารของตัวเองอีก
    if (state.file) {
      label.innerHTML = `<span class="spinner"></span> กำลังอัปโหลดสลิป...`;
      try {
        payload.slipUrl = await uploadSlip(state.file, payload.phone);
      } catch (uploadErr) {
        toast(uploadErr.message || "อัปโหลดสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง", "error", 5000);
        btn.disabled = false;
        label.textContent = "ยืนยันการสมัคร";
        return;
      }
    }

    label.innerHTML = `<span class="spinner"></span> กำลังบันทึกข้อมูล...`;
    const result = await createRegistration(payload);

    localStorage.removeItem(AUTOSAVE_KEY);
    $("#result-reg-id").textContent = result.registerId;
    $("#result-package").textContent = `${PACKAGES[state.package].name} · ${formatBaht(priceOf(state.package, state.vip))}`;
    renderQrCode(result.registerId);
    goToStep(5);
  } catch (e) {
    toast(e.message || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง", "error", 5000);
    btn.disabled = false;
    label.textContent = "ยืนยันการสมัคร";
  }
});

// ─── Back buttons ────────────────────────────────────────────
$$("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => goToStep(Number(btn.dataset.back)));
});

// ─── Init ────────────────────────────────────────────────────
restoreInfoForm();
renderPackageSelection();
goToStep(1);
