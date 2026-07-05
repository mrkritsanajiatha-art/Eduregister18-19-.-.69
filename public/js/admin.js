import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, getDocs, doc, updateDoc, addDoc, serverTimestamp, orderBy, query,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { PACKAGES, verifyBadge, paymentBadge, toast } from "./common.js";

// ─── Auth guard ─────────────────────────────────────────────
let currentUser = null;
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  currentUser = user;
  document.querySelector("#admin-email").textContent = user.email;
  loadData();
});

document.querySelector("#logout-btn").addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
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
  document.querySelector("#stat-pending").textContent = count((r) => r.verifyStatus === "Pending");
  document.querySelector("#stat-approved").textContent = count((r) => r.verifyStatus === "Approved");
}

function filteredRows() {
  return allRows.filter((r) => {
    if (activeFilter !== "all") {
      const matchesPkg = ["free", "premium", "vip"].includes(activeFilter) && r.package === activeFilter;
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
