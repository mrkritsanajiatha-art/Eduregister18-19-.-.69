// =====================================================================
// Shared constants & UI helpers
// =====================================================================

export const PACKAGES = {
  free:    { key: "free",    name: "Free",       price: 0,   emoji: "👀" },
  premium: { key: "premium", name: "Premium",    price: 599, vipPrice: 419, emoji: "⭐" },
  vip:     { key: "vip",     name: "VIP Member", price: 499, emoji: "👑" },
  // แพ็กเกจรวม: ราคาพิเศษเมื่อสมัคร Premium + VIP พร้อมกัน (ปกติแยกซื้อ 1,098 บาท)
  bundle:  { key: "bundle",  name: "Premium + VIP", price: 979, originalPrice: 1098, emoji: "🎁" },
};

export const PAYMENT = {
  scbAccount: "4-1016-8624-0",
  scbName: "สมาพันธ์แพลตฟอร์มการศึกษาและอาชีพแห่งประเทศไทย",
  promptpay: "0626078601",
};

export const NEWS_SOURCES = ["Facebook", "LINE OA", "หนังสือราชการ", "เพื่อนแนะนำ", "อื่น ๆ"];

// ─── Price calculation ────────────────────────────────────────
export function priceOf(pkgKey, isVip) {
  const p = PACKAGES[pkgKey];
  if (!p) return 0;
  if (pkgKey === "premium" && isVip) return p.vipPrice;
  return p.price;
}

export function formatBaht(n) {
  return n.toLocaleString("th-TH") + " บาท";
}

// ─── Toast ────────────────────────────────────────────────────
export function toast(message, type = "info", ms = 3200) {
  let wrap = document.querySelector(".toast-wrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "toast-wrap";
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-live", "polite");
    document.body.appendChild(wrap);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .3s, transform .3s";
    el.style.opacity = "0";
    el.style.transform = "translateX(120%)";
    setTimeout(() => el.remove(), 300);
  }, ms);
}

// ─── Validation ───────────────────────────────────────────────
export const validators = {
  phone: (v) => /^[0-9]{10}$/.test(v) || "กรุณากรอกเบอร์โทร 10 หลัก",
  email: (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || "รูปแบบอีเมลไม่ถูกต้อง",
  required: (v) => (v && v.trim().length > 0) || "กรุณากรอกข้อมูล",
};

// ─── Mobile nav toggle ────────────────────────────────────────
export function initNav() {
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".nav");
  if (toggle && nav) toggle.addEventListener("click", () => nav.classList.toggle("open"));
}

// ─── Keyboard accessibility for clickable <div> elements ──────
// ทำให้ div ที่ทำหน้าที่เป็นปุ่ม (เช่น pricing card, FAQ) กด Enter/Space ได้
// และ focus ได้ด้วยแป้นพิมพ์ ตามข้อกำหนด Keyboard Navigation / WCAG AA
export function makeKeyboardClickable(el, role = "button") {
  el.setAttribute("tabindex", "0");
  el.setAttribute("role", role);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      el.click();
    }
  });
}

// ─── ปุ่ม "ดูเพิ่มเติม" ในการ์ดแพ็กเกจ (เปิด/ปิดรายละเอียดของการ์ดตัวเอง) ─
export function initCardMoreToggles() {
  document.querySelectorAll(".card-more-toggle").forEach((btn) => {
    const panel = document.getElementById(btn.dataset.target);
    if (!panel) return;
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", (e) => {
      e.stopPropagation(); // กันไม่ให้ทะลุไปโดน click ของการ์ด (เลือกแพ็กเกจ) ถ้ามี
      const open = panel.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
      btn.querySelector(".label").textContent = open ? "ย่อรายละเอียด" : "ดูเพิ่มเติม";
    });
  });
}

// ─── Status label helpers ─────────────────────────────────────
export function verifyBadge(status) {
  const map = {
    Pending:  ["badge-pending", "รอตรวจสอบ"],
    Approved: ["badge-approved", "อนุมัติแล้ว"],
    Rejected: ["badge-rejected", "ไม่อนุมัติ"],
  };
  const [cls, label] = map[status] || ["badge-pending", status || "รอตรวจสอบ"];
  return `<span class="badge-status ${cls}">${label}</span>`;
}

export function paymentBadge(status) {
  const map = {
    Pending: ["badge-pending", "รอชำระ/ตรวจสอบ"],
    Paid:    ["badge-paid", "ชำระแล้ว"],
    Exempt:  ["badge-approved", "ไม่มีค่าใช้จ่าย"],
  };
  const [cls, label] = map[status] || ["badge-pending", status || "รอตรวจสอบ"];
  return `<span class="badge-status ${cls}">${label}</span>`;
}
