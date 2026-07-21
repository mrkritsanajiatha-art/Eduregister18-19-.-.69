import { PACKAGES, PAYMENT, priceOf, formatBaht, toast, validators, initNav, makeKeyboardClickable, initCardMoreToggles } from "./common.js";
import { validateFile, uploadSlip } from "./upload.service.js";
import { createRegistration } from "./registration.service.js";
import { notifyNewRegistration } from "./notify.service.js";
import { searchVip, confirmVip, VIP_MIN_QUERY_LENGTH } from "./vip.service.js";
import { generatePromptPayPayload } from "./promptpay.js";

initNav();
initCardMoreToggles();

// ─── ปิดรับสมัครแพ็กเกจ Free ─────────────────────────────────
// เวลาไทย 22 ก.ค. 2569 21:00 น. = 14:00 UTC (ไทย +7)
const FREE_CLOSE_AT = new Date("2026-07-22T14:00:00Z");
function isFreeClosed() { return Date.now() >= FREE_CLOSE_AT.getTime(); }

// สร้างข้อความวันหมดเขตจากค่าเดียวกับที่ใช้ตัดสินใจปิด เพื่อไม่ให้วันที่
// ที่โชว์กับวันที่ที่ระบบใช้จริงเพี้ยนจากกันเวลาแก้กำหนดในอนาคต
// บังคับ timeZone ไทย เพราะผู้ใช้ที่ตั้งเครื่องเป็นโซนอื่นต้องเห็นเวลาไทย
const FREE_CLOSE_LABEL = FREE_CLOSE_AT.toLocaleString("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric", month: "long", year: "numeric",
  hour: "2-digit", minute: "2-digit",
});

// ─── State ────────────────────────────────────────────────────
const state = {
  step: 1,
  package: new URLSearchParams(location.search).get("package") || "premium",
  vip: false,
  vipCandidate: null, // { rowId, title, firstName, lastName } — ยังไม่ยืนยันจริงจนกว่าจะ submit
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

// ปิดรับ Free แล้ว แต่ผู้ใช้ที่มี draft เก่าหรือ ?package=free ค้างอยู่
// ต้องไม่ให้ไปสมัคร Free ได้อีก ⇒ สลับให้ไปที่ Premium แทนแบบเงียบ ๆ
if (isFreeClosed() && state.package === "free") {
  state.package = "premium";
}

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
  $("#sticky-continue").textContent = n === 4 ? "ยืนยันการสมัคร" : "ดำเนินการต่อ";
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
  renderFreeClosedBanner();
  renderVipBox();
  updatePremiumPriceDisplay();
  updateStickySummary();
}

// การ์ด Free มี 2 สถานะ:
//   ยังไม่ถึงกำหนด → ป้ายแดงกระพริบเตือนวันหมดเขต (เลือกได้ปกติ)
//   ถึงกำหนดแล้ว   → ทึบเทา กดไม่ได้ + ป้ายแดงคลุมว่าหมดเขตแล้ว
// การ์ดยังอยู่ครบทั้งสองกรณี ไม่ถูกลบออกจากหน้า
function renderFreeClosedBanner() {
  const freeCard = $('.pricing-card[data-pkg="free"]');
  if (!freeCard) return;
  const closed = isFreeClosed();
  freeCard.classList.toggle("pkg-closed", closed);
  freeCard.setAttribute("aria-disabled", String(closed));

  // ── ถึงกำหนดแล้ว: ป้ายคลุมทับ ──
  let banner = freeCard.querySelector(".pkg-closed-banner");
  if (closed && !banner) {
    banner = document.createElement("div");
    banner.className = "pkg-closed-banner";
    banner.innerHTML = `<span>หมดเขตรับสมัครรูปแบบฟรี</span>`;
    freeCard.appendChild(banner);
  } else if (!closed && banner) {
    banner.remove();
  }

  // ── ยังไม่ถึงกำหนด: ป้ายเตือนวันหมดเขต วางใต้ราคาให้เห็นชัด ──
  let warn = freeCard.querySelector(".free-deadline-warn");
  if (!closed && !warn) {
    warn = document.createElement("div");
    warn.className = "free-deadline-warn";
    // role=alert เพื่อให้โปรแกรมอ่านหน้าจอประกาศให้ผู้พิการทางสายตาทราบด้วย
    warn.setAttribute("role", "alert");
    warn.innerHTML = `⚠️ หมดเขตรับสมัครแพ็กเกจฟรี<br>${FREE_CLOSE_LABEL} น.`;
    freeCard.querySelector(".price").insertAdjacentElement("afterend", warn);
  } else if (closed && warn) {
    warn.remove();
  }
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
    // กันไว้อีกชั้นนอกจาก CSS pointer-events:none เผื่อคีย์บอร์ด/สคริปต์อื่นเรียก click ตรง ๆ
    if (card.dataset.pkg === "free" && isFreeClosed()) return;
    state.package = card.dataset.pkg;
    renderPackageSelection();
  });
});

$("#vip-check").addEventListener("change", (e) => {
  if (!e.target.checked) {
    state.vip = false;
    state.vipCandidate = null;
    $("#vip-search-input").value = "";
    $("#vip-search-results").innerHTML = "";
    $("#vip-search-error").textContent = "";
  }
  renderPackageSelection();
});

// ─── Collapsible: ดูสิทธิพิเศษทั้งหมด ──────────────────────────
const benefitToggle = $("#benefit-toggle");
const benefitPanel = $("#benefit-panel");
benefitToggle.addEventListener("click", () => {
  const open = benefitPanel.classList.toggle("open");
  benefitToggle.setAttribute("aria-expanded", String(open));
  if (open) benefitPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

// ─── VIP list search + confirm ─────────────────────────────────
function renderVipBox() {
  const box = $("#vip-search-box");
  const checked = $("#vip-check").checked;
  box.classList.toggle("hidden", !checked);

  const confirmedBox = $("#vip-confirmed-box");
  const searchInput = $("#vip-search-input");
  const resultsEl = $("#vip-search-results");

  if (state.vipCandidate) {
    confirmedBox.classList.remove("hidden");
    searchInput.classList.add("hidden");
    resultsEl.classList.add("hidden");
    $("#vip-confirmed-name").textContent =
      `${state.vipCandidate.title} ${state.vipCandidate.firstName} ${state.vipCandidate.lastName}`;
  } else {
    confirmedBox.classList.add("hidden");
    searchInput.classList.remove("hidden");
    resultsEl.classList.remove("hidden");
  }
}

let vipSearchTimer = null;
$("#vip-search-input").addEventListener("input", (e) => {
  const query = e.target.value.trim();
  const resultsEl = $("#vip-search-results");
  const errorEl = $("#vip-search-error");
  errorEl.textContent = "";
  resultsEl.innerHTML = "";

  clearTimeout(vipSearchTimer);
  if (query.length < VIP_MIN_QUERY_LENGTH) return;

  vipSearchTimer = setTimeout(async () => {
    try {
      const results = await searchVip(query);
      if (results.length === 0) {
        resultsEl.innerHTML = `<p class="muted" style="font-size:.9rem;">ไม่พบรายชื่อที่ตรงกัน หรือรายชื่อนี้ถูกใช้สิทธิ์ไปแล้ว</p>`;
        return;
      }
      resultsEl.innerHTML = results.map((r, i) => `
        <button type="button" class="vip-candidate-btn" data-idx="${i}">
          <span>${r.title} ${r.firstName} ${r.lastName}</span>
          <span class="muted" style="font-size:.85rem;">เลือก</span>
        </button>
      `).join("");
      resultsEl.querySelectorAll(".vip-candidate-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const candidate = results[Number(btn.dataset.idx)];
          state.vipCandidate = candidate;
          state.vip = true;
          renderPackageSelection();
        });
      });
    } catch (err) {
      errorEl.textContent = err.message || "ค้นหาไม่สำเร็จ กรุณาลองใหม่";
    }
  }, 350);
});

$("#vip-change-btn").addEventListener("click", () => {
  state.vipCandidate = null;
  state.vip = false;
  $("#vip-check").checked = true; // ยังเปิดกล่องค้นหาไว้ให้เลือกใหม่
  renderVipBox();
  $("#vip-search-input").value = "";
  $("#vip-search-input").focus();
});

$("#to-step-2").addEventListener("click", () => goToStep(2));
$("#sticky-continue").addEventListener("click", () => {
  if (state.step === 1) goToStep(2);
  else if (state.step === 2) validateInfoAndProceed();
  else if (state.step === 3) validateUploadAndProceed();
  else if (state.step === 4) $("#submit-btn").click(); // ยืนยันการสมัครจากแถบล่างได้ด้วย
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

  // ถ้าเลือก "อื่นๆ" ต้องระบุคำนำหน้าเอง
  if (f.title.value === "อื่นๆ" && !f.titleOther.value.trim()) {
    fieldError(f.title, "กรุณาระบุคำนำหน้า");
    ok = false;
  }

  if (!f.pdpa.checked) {
    fieldError(f.pdpa, "กรุณายอมรับเงื่อนไข PDPA ก่อนดำเนินการต่อ");
    ok = false;
  } else {
    fieldError(f.pdpa, "");
  }

  return ok;
}

// แสดง/ซ่อนช่องระบุคำนำหน้าเองเมื่อเลือก "อื่นๆ"
const titleSelect = document.querySelector("#title-select");
const titleOther = document.querySelector("#title-other");
function syncTitleOther() {
  titleOther.classList.toggle("hidden", titleSelect.value !== "อื่นๆ");
}
titleSelect.addEventListener("change", syncTitleOther);

// realtime validation
["input", "blur", "change"].forEach((evt) => {
  infoForm.addEventListener(evt, (e) => {
    if (e.target.name === "phone") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
    saveInfoState();
  }, true);
});

function saveInfoState() {
  const f = infoForm.elements;
  // ถ้าเลือก "อื่นๆ" ให้ใช้ค่าที่ผู้สมัครระบุเองเป็นคำนำหน้าจริง
  const effectiveTitle = f.title.value === "อื่นๆ" ? f.titleOther.value.trim() : f.title.value;
  state.info = {
    title: effectiveTitle, firstName: f.firstName.value, lastName: f.lastName.value,
    phone: f.phone.value, email: f.email.value, newsSource: f.newsSource.value,
    facebookName: f.facebookName.value, expectation: f.expectation.value, pdpa: f.pdpa.checked,
  };
  saveDraft();
}

const PRESET_TITLES = ["นาย", "นาง", "นางสาว"];
function restoreInfoForm() {
  const f = infoForm.elements;
  const i = state.info || {};
  if (i.title) {
    if (PRESET_TITLES.includes(i.title)) {
      f.title.value = i.title;
    } else {
      f.title.value = "อื่นๆ";
      f.titleOther.value = i.title;
    }
    syncTitleOther();
  }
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
  if (!isFree) renderPaymentQr(price);
}

function renderPaymentQr(amount) {
  const container = $("#payment-qr");
  if (!container || !window.QRCode) return;
  container.innerHTML = "";
  const payload = generatePromptPayPayload(PAYMENT.promptpay, amount);
  new window.QRCode(container, { text: payload, width: 180, height: 180, correctLevel: window.QRCode.CorrectLevel.M });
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
  if (state.vipCandidate) {
    rows.splice(1, 0, ["ยืนยันสิทธิ์ VIP สำหรับ",
      `${state.vipCandidate.title} ${state.vipCandidate.firstName} ${state.vipCandidate.lastName}`]);
  }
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

// ─── Loading overlay helpers ───────────────────────────────────
const overlay = $("#loading-overlay");
let submitting = false;

function showLoading(title, sub) {
  $("#loading-title").textContent = title;
  $("#loading-sub").textContent = sub;
  overlay.classList.add("show");
  overlay.setAttribute("aria-hidden", "false");
  setStickyStatus(title);
}
function setLoadingStage(title, sub) {
  $("#loading-title").textContent = title;
  $("#loading-sub").textContent = sub;
  setStickyStatus(title);
}
function hideLoading() {
  overlay.classList.remove("show");
  overlay.setAttribute("aria-hidden", "true");
  clearStickyStatus();
}

// แสดงสถานะสั้น ๆ บนแถบล่าง แทนปุ่ม/ราคา ระหว่างส่งข้อมูล (ให้ผู้ใช้เห็นชัด)
const stickyInfo = stickySummary.querySelector(".info");
const stickyBtn = $("#sticky-continue");
function setStickyStatus(text) {
  stickyInfo.innerHTML = `<div style="font-weight:700; color:var(--primary);"><span class="spinner" style="border-color:rgba(37,99,235,.3); border-top-color:var(--primary); vertical-align:middle;"></span> ${text}</div><div class="muted" style="font-size:.8rem;">กรุณาอย่าปิดหน้านี้</div>`;
  stickyBtn.style.display = "none";
}
function clearStickyStatus() {
  stickyInfo.innerHTML = `<div class="pkg" id="sticky-pkg"></div><div class="amt" id="sticky-amt"></div>`;
  stickyBtn.style.display = "";
  updateStickySummary();
}

// เตือนก่อนออกจากหน้า ขณะกำลังส่งข้อมูล (กันปิดกลางคัน)
window.addEventListener("beforeunload", (e) => {
  if (submitting) { e.preventDefault(); e.returnValue = ""; }
});

// ─── Submit ──────────────────────────────────────────────────
$("#submit-btn").addEventListener("click", async () => {
  const btn = $("#submit-btn");
  const label = $("#submit-label");
  btn.disabled = true;
  submitting = true;
  label.innerHTML = `<span class="spinner"></span> กำลังส่งข้อมูล...`;
  showLoading("กำลังส่งข้อมูลการสมัคร", "เริ่มดำเนินการ...");

  const finishFail = (message, backToStep1 = false) => {
    submitting = false;
    hideLoading();
    if (message) toast(message, "error", 6000);
    if (backToStep1) { renderPackageSelection(); goToStep(1); }
    btn.disabled = false;
    label.textContent = "ยืนยันการสมัคร";
  };

  try {
    const payload = {
      ...state.info,
      package: state.package,
      vip: state.vip,
      vipConfirmedName: state.vipCandidate
        ? `${state.vipCandidate.title} ${state.vipCandidate.firstName} ${state.vipCandidate.lastName}`
        : "",
    };

    // ยืนยันสิทธิ์ VIP ก่อนขั้นตอนอื่น (ถ้าชื่อถูกใช้ไปแล้วระหว่างนี้
    // ต้องให้ผู้สมัครย้อนกลับไปเลือกรายชื่อใหม่ตั้งแต่ต้น)
    if (state.vipCandidate) {
      setLoadingStage("กำลังยืนยันสิทธิ์ VIP", "ตรวจสอบรายชื่อในทะเบียน...");
      try {
        await confirmVip(state.vipCandidate.rowId, payload.phone);
      } catch (vipErr) {
        state.vipCandidate = null;
        state.vip = false;
        return finishFail(vipErr.message || "ยืนยันสิทธิ์ VIP ไม่สำเร็จ กรุณาเลือกรายชื่อใหม่", true);
      }
    }

    // อัปโหลดสลิปก่อนสร้างข้อมูลลงทะเบียนเสมอ เพราะเมื่อสร้างแล้ว
    // ผู้สมัคร (ไม่ login) จะไม่มีสิทธิ์แก้ไขเอกสารของตัวเองอีก
    if (state.file) {
      setLoadingStage("กำลังอัปโหลดสลิป", "กำลังส่งไฟล์ อาจใช้เวลาสักครู่...");
      try {
        payload.slipUrl = await uploadSlip(state.file, payload.phone);
      } catch (uploadErr) {
        return finishFail(uploadErr.message || "อัปโหลดสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      }
    }

    setLoadingStage("กำลังบันทึกข้อมูล", "เกือบเสร็จแล้ว...");
    const result = await createRegistration(payload);

    // แจ้งเตือนแอดมินทาง LINE — ไม่ await เพราะผู้สมัครไม่ควรต้องรอ
    // และถ้า LINE ล่มก็ต้องไม่ทำให้หน้าสมัครค้างหรือขึ้น error
    notifyNewRegistration({
      registerId: result.registerId,
      name: `${payload.title || ""}${payload.firstName} ${payload.lastName}`.trim(),
      package: PACKAGES[state.package].name,
      vip: state.vip,
      amount: formatBaht(priceOf(state.package, state.vip)),
      phone: payload.phone,
      slipUrl: payload.slipUrl,
    });

    submitting = false;
    localStorage.removeItem(AUTOSAVE_KEY);
    $("#result-reg-id").textContent = result.registerId;
    $("#result-package").textContent = `${PACKAGES[state.package].name} · ${formatBaht(priceOf(state.package, state.vip))}`;
    renderQrCode(result.registerId);

    // แพ็กเกจ Free: แจ้งวิธีรับสิทธิ์ TH-TEACHERS จากการแชร์โพสต์
    if (state.package === "free") {
      $("#free-share-regid").textContent = result.registerId;
      $("#free-share-box").classList.remove("hidden");
    }
    hideLoading();
    goToStep(5);
  } catch (e) {
    finishFail(e.message || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
  }
});

// ─── Back buttons ────────────────────────────────────────────
$$("[data-back]").forEach((btn) => {
  btn.addEventListener("click", () => goToStep(Number(btn.dataset.back)));
});

// ─── Init ────────────────────────────────────────────────────
restoreInfoForm();
$("#vip-check").checked = state.vip || !!state.vipCandidate; // ตั้งครั้งเดียวตอนโหลด (restore draft)
renderPackageSelection();
goToStep(1);
