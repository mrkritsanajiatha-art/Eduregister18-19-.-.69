import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, getDocs, doc, updateDoc, deleteDoc, addDoc, serverTimestamp, orderBy, query,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { PACKAGES, priceOf, formatBaht, verifyBadge, paymentBadge, toast } from "./common.js";

// ─── Auth guard ─────────────────────────────────────────────
let currentUser = null;
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/admin/index.html";
    return;
  }
  currentUser = user;
  document.querySelector("#admin-email").textContent = user.email;
  loadData();
});

document.querySelector("#logout-btn").addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "/admin/index.html";
});

// ─── State ────────────────────────────────────────────────────
let allRows = [];
let activeFilter = "all";
let searchTerm = "";

async function loadData() {
  const tbody = document.querySelector("#table-body");
  tbody.innerHTML = `<tr><td colspan="8" class="text-center muted" style="padding:32px;">กำลังโหลดข้อมูล...</td></tr>`;
  try {
    const q = query(collection(db, "registrations"), orderBy("registerDate", "desc"));
    const snap = await getDocs(q);
    allRows = snap.docs.map((d) => ({ _docId: d.id, ...d.data() }));
    renderStats();
    renderTable();
    loadAnalytics();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center muted" style="padding:32px;">โหลดข้อมูลไม่สำเร็จ: ${err.message}</td></tr>`;
  }
}

function renderStats() {
  const total = allRows.length;
  const count = (fn) => allRows.filter(fn).length;
  document.querySelector("#stat-total").textContent = total;
  document.querySelector("#stat-free").textContent = count((r) => r.package === "free");
  document.querySelector("#stat-premium").textContent = count((r) => r.package === "premium");
  document.querySelector("#stat-vip").textContent = count((r) => r.package === "vip");
  document.querySelector("#stat-bundle").textContent = count((r) => r.package === "bundle");
  document.querySelector("#stat-pending").textContent = count((r) => r.verifyStatus === "Pending");
  document.querySelector("#stat-approved").textContent = count((r) => r.verifyStatus === "Approved");
  document.querySelector("#stat-rejected").textContent = count((r) => r.verifyStatus === "Rejected");
  renderRevenue();
}

// ราคาต่อคน: bundle ใช้ราคาคงที่ (PACKAGES.bundle.price), premium คิดส่วนลด VIP ถ้ามี
function amountOf(r) {
  if (r.package === "bundle") return PACKAGES.bundle.price;
  return priceOf(r.package, r.vip);
}

function renderRevenue() {
  const paidRows = allRows.filter((r) => r.package !== "free");
  const approved = paidRows.filter((r) => r.verifyStatus === "Approved");
  const pending = paidRows.filter((r) => r.verifyStatus === "Pending");

  const sum = (rows) => rows.reduce((acc, r) => acc + amountOf(r), 0);
  const revConfirmed = sum(approved);
  const revPending = sum(pending);
  const revTotal = sum(paidRows.filter((r) => r.verifyStatus !== "Rejected"));

  document.querySelector("#rev-confirmed").textContent = formatBaht(revConfirmed);
  document.querySelector("#rev-pending").textContent = formatBaht(revPending);
  document.querySelector("#rev-total").textContent = formatBaht(revTotal);
  document.querySelector("#rev-avg").textContent =
    approved.length ? formatBaht(Math.round(revConfirmed / approved.length)) : "0 บาท";
  document.querySelector("#stat-vip-used").textContent =
    allRows.filter((r) => r.vip || r.vipConfirmedName).length;

  // แยกรายได้ตามแพ็กเกจ (เฉพาะอนุมัติแล้ว)
  const breakdown = ["premium", "vip", "bundle"].map((pkg) => {
    const rows = approved.filter((r) => r.package === pkg);
    return { pkg, count: rows.length, revenue: sum(rows) };
  });
  document.querySelector("#rev-breakdown").innerHTML = breakdown.map((b) => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid var(--border);">
      <span>${PACKAGES[b.pkg].emoji} ${PACKAGES[b.pkg].name} <span class="muted">(${b.count} คน)</span></span>
      <strong style="color:var(--primary);">${formatBaht(b.revenue)}</strong>
    </div>
  `).join("");
}

function filteredRows() {
  return allRows.filter((r) => {
    if (activeFilter !== "all") {
      const matchesPkg = ["free", "premium", "vip", "bundle"].includes(activeFilter) && r.package === activeFilter;
      const matchesStatus = ["Pending", "Approved", "Rejected"].includes(activeFilter) && r.verifyStatus === activeFilter;
      if (!matchesPkg && !matchesStatus) return false;
    }
    if (searchTerm) {
      const haystack = `${r.registerId} ${r.firstName} ${r.lastName} ${r.phone}`.toLowerCase();
      if (!haystack.includes(searchTerm.toLowerCase())) return false;
    }
    return true;
  });
}

function fmtDate(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
}

function renderTable() {
  const rows = filteredRows();
  const tbody = document.querySelector("#table-body");
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center muted" style="padding:32px;">ไม่พบข้อมูล</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map((r) => {
    const pkg = PACKAGES[r.package] || { name: r.package, emoji: "" };
    return `
      <tr>
        <td><strong>${r.registerId}</strong></td>
        <td>${r.title || ""} ${r.firstName || ""} ${r.lastName || ""}</td>
        <td>${r.phone || ""}</td>
        <td>${pkg.emoji || ""} ${pkg.name || r.package}</td>
        <td>${fmtDate(r.registerDate)}</td>
        <td>${paymentBadge(r.paymentStatus)}</td>
        <td>${verifyBadge(r.verifyStatus)}</td>
        <td><button class="btn btn-outline btn-sm" data-detail="${r._docId}">ดูรายละเอียด</button></td>
      </tr>`;
  }).join("");

  tbody.querySelectorAll("[data-detail]").forEach((btn) => {
    btn.addEventListener("click", () => openDetail(btn.dataset.detail));
  });
}

// ─── Analytics (page views) ─────────────────────────────────
async function loadAnalytics() {
  try {
    const q2 = query(collection(db, "pageViews"), orderBy("timestamp", "desc"));
    const snap = await getDocs(q2);
    const views = snap.docs.map((d) => d.data());
    renderAnalytics(views);
  } catch (_) {
    document.querySelector("#av-total").textContent = "–";
  }
}

function renderAnalytics(views) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(todayStart.getTime() - 6 * 86400000);

  const toDate = (ts) => (ts && ts.toDate ? ts.toDate() : ts ? new Date(ts) : null);

  const total = views.length;
  const uniqueSessions = new Set(views.map((v) => v.sessionId)).size;
  const todayViews = views.filter((v) => { const d = toDate(v.timestamp); return d && d >= todayStart; }).length;
  const weekViews = views.filter((v) => { const d = toDate(v.timestamp); return d && d >= weekAgo; }).length;

  const durations = views.map((v) => v.durationSec || 0).filter((d) => d > 0);
  const avgDur = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  const sessionPages = {};
  views.forEach((v) => {
    if (!sessionPages[v.sessionId]) sessionPages[v.sessionId] = 0;
    sessionPages[v.sessionId]++;
  });
  const singlePageSessions = Object.values(sessionPages).filter((c) => c === 1).length;
  const totalSessions = Object.keys(sessionPages).length;
  const bounceRate = totalSessions ? Math.round((singlePageSessions / totalSessions) * 100) : 0;

  document.querySelector("#av-total").textContent = total.toLocaleString();
  document.querySelector("#av-unique").textContent = uniqueSessions.toLocaleString();
  document.querySelector("#av-today").textContent = todayViews.toLocaleString();
  document.querySelector("#av-7d").textContent = weekViews.toLocaleString();
  document.querySelector("#av-avg-dur").textContent = avgDur >= 60 ? `${Math.floor(avgDur / 60)}น. ${avgDur % 60}ว.` : `${avgDur} วินาที`;
  document.querySelector("#av-bounce").textContent = bounceRate + "%";

  // pages breakdown
  const pageCounts = {};
  views.forEach((v) => { const p = v.page || "unknown"; pageCounts[p] = (pageCounts[p] || 0) + 1; });
  const pagesSorted = Object.entries(pageCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const pageNames = { "/home.html": "หน้าแรก", "/register.html": "สมัครอบรม", "/status.html": "ตรวจสอบสถานะ", "/contact.html": "ติดต่อเรา", "/index.html": "หน้าเข้าเว็บ (เด้งไปสมัคร)", "/": "หน้าเข้าเว็บ (เด้งไปสมัคร)" };
  document.querySelector("#av-pages").innerHTML = pagesSorted.map(([p, c]) =>
    barRow(pageNames[p] || p, c, total)
  ).join("");

  // devices
  const devCounts = {};
  views.forEach((v) => { const d = v.device || "unknown"; devCounts[d] = (devCounts[d] || 0) + 1; });
  const devEmoji = { mobile: "📱", desktop: "💻", tablet: "📋" };
  const devSorted = Object.entries(devCounts).sort((a, b) => b[1] - a[1]);
  document.querySelector("#av-devices").innerHTML = devSorted.map(([d, c]) =>
    barRow(`${devEmoji[d] || "❓"} ${d}`, c, total)
  ).join("");

  // referrers
  const refCounts = {};
  views.forEach((v) => { const r = v.referrerSource || "unknown"; if (r !== "internal") refCounts[r] = (refCounts[r] || 0) + 1; });
  const refSorted = Object.entries(refCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const refTotal = refSorted.reduce((a, b) => a + b[1], 0);
  document.querySelector("#av-referrers").innerHTML = refSorted.length
    ? refSorted.map(([r, c]) => barRow(r, c, refTotal)).join("")
    : `<span class="muted">ยังไม่มีข้อมูล</span>`;

  // daily chart (7 days)
  const dailyCounts = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(todayStart.getTime() - i * 86400000);
    dailyCounts[d.toISOString().slice(0, 10)] = 0;
  }
  views.forEach((v) => {
    const d = toDate(v.timestamp);
    if (!d) return;
    const key = d.toISOString().slice(0, 10);
    if (key in dailyCounts) dailyCounts[key]++;
  });
  const dailyMax = Math.max(...Object.values(dailyCounts), 1);
  const dayNames = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
  document.querySelector("#av-daily").innerHTML = Object.entries(dailyCounts).map(([date, c]) => {
    const d = new Date(date);
    const dayLabel = `${dayNames[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
    const pct = Math.round((c / dailyMax) * 100);
    return `<div style="display:flex; align-items:center; gap:8px;">
      <span style="min-width:56px; font-size:.8rem; color:var(--text-secondary);">${dayLabel}</span>
      <div style="flex:1; background:var(--surface); border-radius:4px; height:20px; overflow:hidden;">
        <div style="width:${pct}%; height:100%; background:var(--primary); border-radius:4px; transition:width .3s;"></div>
      </div>
      <span style="min-width:28px; text-align:right; font-size:.8rem; font-weight:600;">${c}</span>
    </div>`;
  }).join("");

  // hourly heatmap
  const hourCounts = new Array(24).fill(0);
  views.forEach((v) => {
    const d = toDate(v.timestamp);
    if (d) hourCounts[d.getHours()]++;
  });
  const hourMax = Math.max(...hourCounts, 1);
  document.querySelector("#av-hours").innerHTML = hourCounts.map((c, i) => {
    const pct = Math.max(Math.round((c / hourMax) * 100), 2);
    return `<div title="${String(i).padStart(2, "0")}:00 — ${c} ครั้ง" style="flex:1; height:${pct}%; background:var(--primary); border-radius:3px 3px 0 0; opacity:${0.3 + 0.7 * (c / hourMax)}; cursor:help;"></div>`;
  }).join("");
  document.querySelector("#av-hours-labels").innerHTML = hourCounts.map((_, i) =>
    `<div style="flex:1; text-align:center;">${i % 3 === 0 ? String(i).padStart(2, "0") : ""}</div>`
  ).join("");
}

function barRow(label, count, total) {
  const pct = Math.round((count / total) * 100);
  return `<div>
    <div style="display:flex; justify-content:space-between; font-size:.85rem; margin-bottom:2px;">
      <span>${label}</span><span style="font-weight:600;">${count} <span class="muted">(${pct}%)</span></span>
    </div>
    <div style="background:var(--surface); border-radius:4px; height:8px; overflow:hidden;">
      <div style="width:${pct}%; height:100%; background:var(--primary); border-radius:4px;"></div>
    </div>
  </div>`;
}

// ─── Filters & search ───────────────────────────────────────
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    activeFilter = chip.dataset.filter;
    renderTable();
  });
});

document.querySelector("#table-search").addEventListener("input", (e) => {
  searchTerm = e.target.value;
  renderTable();
});

document.querySelector("#refresh-btn").addEventListener("click", loadData);

// ─── Detail modal / approve / reject ────────────────────────
const modal = document.querySelector("#detail-modal");
let currentDetailRow = null;

function openDetail(docId) {
  const r = allRows.find((x) => x._docId === docId);
  if (!r) return;
  currentDetailRow = r;

  document.querySelector("#modal-reg-id").textContent = r.registerId;
  document.querySelector("#modal-body").innerHTML = `
    ${row("ชื่อ-นามสกุล", `${r.title || ""} ${r.firstName || ""} ${r.lastName || ""}`)}
    ${row("เบอร์โทร", r.phone)}
    ${row("อีเมล", r.email)}
    ${row("แพ็กเกจ", (PACKAGES[r.package]?.name || r.package) + (r.vip ? " (VIP เดิม)" : ""))}
    ${r.vipConfirmedName ? row("ยืนยันสิทธิ์ VIP สำหรับ", r.vipConfirmedName) : ""}
    ${row("ช่องทางที่ทราบข่าว", r.newsSource || "-")}
    ${row("Facebook", r.facebookName || "-")}
    ${row("ความคาดหวัง", r.expectation || "-")}
    ${row("PDPA", r.pdpa ? "ยินยอมแล้ว" : "-")}
    ${row("สถานะชำระเงิน", paymentBadge(r.paymentStatus))}
    ${row("สถานะตรวจสอบ", verifyBadge(r.verifyStatus))}
  `;

  const img = document.querySelector("#modal-slip-img");
  const link = document.querySelector("#modal-slip-link");
  if (r.slipUrl) {
    link.href = r.slipUrl;
    link.classList.remove("hidden");
    if (/\.(jpg|jpeg|png)$/i.test(r.slipUrl)) {
      img.src = r.slipUrl;
      img.classList.remove("hidden");
    } else {
      img.classList.add("hidden");
    }
  } else {
    img.classList.add("hidden");
    link.classList.add("hidden");
  }

  document.querySelector("#modal-remark").value = r.remark || "";
  document.querySelector("#modal-actions-view").style.display = "flex";
  document.querySelector("#modal-actions-edit").style.display = "none";
  modal.classList.add("open");
}

function row(label, value) {
  return `<div style="display:flex; justify-content:space-between; gap:12px; padding:8px 0; border-bottom:1px solid var(--border);">
    <span class="muted">${label}</span><span style="text-align:right;">${value}</span>
  </div>`;
}

document.querySelector("#modal-close").addEventListener("click", () => modal.classList.remove("open"));
modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.remove("open"); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modal.classList.contains("open")) modal.classList.remove("open");
});

async function updateStatus(verifyStatus) {
  if (!currentDetailRow) return;
  const remark = document.querySelector("#modal-remark").value.trim();
  const docRef = doc(db, "registrations", currentDetailRow._docId);
  try {
    await updateDoc(docRef, { verifyStatus, remark, paymentStatus: verifyStatus === "Approved" ? "Paid" : currentDetailRow.paymentStatus });
    await writeAuditLog(verifyStatus === "Approved" ? "Approve" : "Reject", currentDetailRow.registerId, remark);
    toast(verifyStatus === "Approved" ? "อนุมัติเรียบร้อย" : "ปฏิเสธเรียบร้อย", "success");
    modal.classList.remove("open");
    loadData();
  } catch (err) {
    toast("เกิดข้อผิดพลาด: " + err.message, "error");
  }
}

document.querySelector("#modal-approve").addEventListener("click", () => updateStatus("Approved"));
document.querySelector("#modal-reject").addEventListener("click", () => updateStatus("Rejected"));

// ─── Delete (ใช้ modal ของเราเอง ไม่ใช้ window.confirm) ────────
const confirmDeleteModal = document.querySelector("#confirm-delete-modal");

document.querySelector("#modal-delete").addEventListener("click", () => {
  if (!currentDetailRow) return;
  const r = currentDetailRow;
  document.querySelector("#confirm-delete-body").innerHTML = `
    ${row("เลขทะเบียน", r.registerId)}
    ${row("ชื่อ-นามสกุล", `${r.title || ""} ${r.firstName || ""} ${r.lastName || ""}`)}
    ${row("เบอร์โทร", r.phone)}
  `;
  confirmDeleteModal.classList.add("open");
});

document.querySelector("#confirm-delete-no").addEventListener("click", () => {
  confirmDeleteModal.classList.remove("open");
});
confirmDeleteModal.addEventListener("click", (e) => {
  if (e.target === confirmDeleteModal) confirmDeleteModal.classList.remove("open");
});

document.querySelector("#confirm-delete-yes").addEventListener("click", async () => {
  if (!currentDetailRow) return;
  const r = currentDetailRow;
  const btn = document.querySelector("#confirm-delete-yes");
  const label = document.querySelector("#confirm-delete-label");
  btn.disabled = true;
  label.innerHTML = `<span class="spinner"></span> กำลังลบ...`;

  try {
    await deleteDoc(doc(db, "registrations", r._docId));
    await writeAuditLog("Delete", r.registerId, `ลบข้อมูลผู้สมัคร ${r.phone}`);
    toast("ลบข้อมูลเรียบร้อย", "success");
    confirmDeleteModal.classList.remove("open");
    modal.classList.remove("open");
    loadData();
  } catch (err) {
    toast("ลบไม่สำเร็จ: " + (err.message || err), "error", 6000);
  } finally {
    btn.disabled = false;
    label.textContent = "ยืนยันลบ";
  }
});

document.querySelector("#modal-save-remark").addEventListener("click", async () => {
  if (!currentDetailRow) return;
  const remark = document.querySelector("#modal-remark").value.trim();
  try {
    await updateDoc(doc(db, "registrations", currentDetailRow._docId), { remark });
    await writeAuditLog("UpdateRemark", currentDetailRow.registerId, remark);
    toast("บันทึกหมายเหตุแล้ว", "success");
    loadData();
  } catch (err) {
    toast("เกิดข้อผิดพลาด: " + err.message, "error");
  }
});

async function writeAuditLog(action, registerId, remark) {
  await addDoc(collection(db, "auditLogs"), {
    action, registerId, remark: remark || "",
    admin: currentUser?.email || "unknown",
    timestamp: serverTimestamp(),
  });
}

// ─── Admin edit-all ─────────────────────────────────────────
function inputRow(label, id, value, type = "text") {
  return `<div class="form-group" style="margin-bottom:10px;">
    <label style="font-size:.85rem;">${label}</label>
    <input class="input" id="${id}" value="${(value ?? "").toString().replace(/"/g, "&quot;")}" ${type === "email" ? 'type="email"' : ""} />
  </div>`;
}

function renderAdminEdit() {
  const r = currentDetailRow;
  document.querySelector("#modal-body").innerHTML = `
    <div class="form-row">
      ${inputRow("คำนำหน้า", "a-title", r.title)}
      ${inputRow("ชื่อ", "a-firstName", r.firstName)}
    </div>
    <div class="form-row">
      ${inputRow("นามสกุล", "a-lastName", r.lastName)}
      ${inputRow("อีเมล", "a-email", r.email, "email")}
    </div>
    <div class="form-group" style="margin-bottom:10px;">
      <label style="font-size:.85rem;">แพ็กเกจ</label>
      <select class="input" id="a-package">
        ${["free", "premium", "vip", "bundle"].map((p) => `<option value="${p}" ${r.package === p ? "selected" : ""}>${PACKAGES[p].name}</option>`).join("")}
      </select>
    </div>
    <div class="form-group" style="margin-bottom:10px;">
      <label style="display:flex; align-items:center; gap:8px; font-size:.85rem; cursor:pointer;">
        <input type="checkbox" id="a-vip" style="width:18px;height:18px;" ${r.vip ? "checked" : ""} />
        <span>สมาชิกเดิม (VIP) — Premium ราคา ${formatBaht(PACKAGES.premium.vipPrice)} แทน ${formatBaht(PACKAGES.premium.price)}</span>
      </label>
      <p class="muted" style="font-size:.78rem; margin:4px 0 0 26px;">ติ๊กให้สิทธิ์ได้เองโดยไม่ต้องค้นรายชื่อ (มีผลกับแพ็กเกจ Premium เท่านั้น)</p>
    </div>
    ${inputRow("ชื่อในทะเบียน VIP", "a-vipConfirmedName", r.vipConfirmedName)}
    <div class="form-row">
      <div class="form-group" style="margin-bottom:10px;">
        <label style="font-size:.85rem;">สถานะชำระเงิน</label>
        <select class="input" id="a-paymentStatus">
          ${["Pending", "Paid", "Exempt"].map((s) => `<option ${r.paymentStatus === s ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
      <div class="form-group" style="margin-bottom:10px;">
        <label style="font-size:.85rem;">สถานะตรวจสอบ</label>
        <select class="input" id="a-verifyStatus">
          ${["Pending", "Approved", "Rejected"].map((s) => `<option ${r.verifyStatus === s ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
    </div>
    ${inputRow("ช่องทางที่ทราบข่าว", "a-newsSource", r.newsSource)}
    ${inputRow("Facebook", "a-facebookName", r.facebookName)}
    <div class="form-group" style="margin-bottom:10px;">
      <label style="font-size:.85rem;">ความคาดหวัง</label>
      <textarea class="input" id="a-expectation" rows="2">${r.expectation || ""}</textarea>
    </div>
  `;
  document.querySelector("#modal-actions-view").style.display = "none";
  document.querySelector("#modal-actions-edit").style.display = "flex";
}

document.querySelector("#modal-edit").addEventListener("click", renderAdminEdit);
document.querySelector("#modal-cancel-edit").addEventListener("click", () => openDetail(currentDetailRow._docId));

// Firestore: updateDoc จะ resolve เมื่อเซิร์ฟเวอร์ ack เท่านั้น ถ้าเน็ตหลุด
// มันจะค้างเงียบ ๆ ไม่ reject ⇒ ครอบ timeout ให้กลายเป็น error ที่อ่านออก
function withTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("เชื่อมต่อฐานข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่")), ms)
    ),
  ]);
}

document.querySelector("#modal-save-edit").addEventListener("click", async () => {
  if (!currentDetailRow) return;
  // ใช้ ?? "" กันกรณีช่องใดหายไปจากฟอร์ม — ไม่งั้น querySelector คืน null
  // แล้ว .value โยน TypeError ทำให้ปุ่มค้างหมุนโดยไม่มีข้อความบอกสาเหตุ
  const val = (id) => document.querySelector("#" + id)?.value.trim() ?? "";
  const btn = document.querySelector("#modal-save-edit");
  const label = document.querySelector("#modal-save-edit-label");
  btn.disabled = true;
  label.innerHTML = `<span class="spinner"></span> กำลังบันทึก...`;

  try {
    // สร้าง patch ในนี้ เพื่อให้ error ตอนอ่านค่าจากฟอร์มตกเข้า catch ด้วย
    const patch = {
      title: val("a-title"), firstName: val("a-firstName"), lastName: val("a-lastName"),
      email: val("a-email"), package: val("a-package"),
      vip: document.querySelector("#a-vip")?.checked ?? false,
      vipConfirmedName: val("a-vipConfirmedName"),
      paymentStatus: val("a-paymentStatus"), verifyStatus: val("a-verifyStatus"),
      newsSource: val("a-newsSource"), facebookName: val("a-facebookName"),
      expectation: val("a-expectation"),
    };

    await withTimeout(updateDoc(doc(db, "registrations", currentDetailRow._docId), patch));
    await writeAuditLog("EditAll", currentDetailRow.registerId, `แก้ไขข้อมูลโดยแอดมิน`);
    toast("บันทึกการแก้ไขเรียบร้อย", "success");
    modal.classList.remove("open");
    loadData();
  } catch (err) {
    console.error("[modal-save-edit] บันทึกไม่สำเร็จ:", err);
    toast("เกิดข้อผิดพลาด: " + (err?.message || err), "error");
  } finally {
    // คืนสภาพปุ่มเสมอ ไม่ว่าจะสำเร็จหรือพลาด — กันปุ่มค้าง "กำลังบันทึก..."
    btn.disabled = false;
    label.textContent = "💾 บันทึกการแก้ไข";
  }
});

// ─── Export CSV ──────────────────────────────────────────────
document.querySelector("#export-btn").addEventListener("click", () => {
  const rows = filteredRows();
  if (rows.length === 0) { toast("ไม่มีข้อมูลให้ส่งออก", "error"); return; }

  const headers = ["RegisterID", "Title", "FirstName", "LastName", "Phone", "Email", "Package", "VIP", "PaymentStatus", "VerifyStatus", "Remark", "RegisterDate"];
  const csvRows = [headers.join(",")];

  rows.forEach((r) => {
    const line = [
      r.registerId, r.title, r.firstName, r.lastName, r.phone, r.email,
      r.package, r.vip ? "TRUE" : "FALSE", r.paymentStatus, r.verifyStatus,
      (r.remark || "").replace(/,/g, ";"), fmtDate(r.registerDate),
    ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`);
    csvRows.push(line.join(","));
  });

  const csv = "﻿" + csvRows.join("\n"); // BOM สำหรับภาษาไทยใน Excel
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `registrations_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});
