# ระบบสมัครเข้าร่วมอบรมออนไลน์

เว็บ HTML/CSS/JS ธรรมดา (ไม่มี build step) + Firebase (Hosting + Firestore + Authentication) + Google Apps Script (สะพานอัปโหลดสลิปไป Google Drive)

## โครงสร้างโปรเจกต์

```
public/                    ← เนื้อหาที่ deploy ขึ้น Firebase Hosting
  index.html                หน้าแรก (Hero, Pricing, FAQ)
  register.html             สมัครอบรม (5 ขั้นตอน)
  status.html                ตรวจสอบสถานะด้วยเบอร์โทร
  contact.html                ติดต่อเรา
  admin/
    index.html                หน้า Login แอดมิน (Firebase Auth)
    dashboard.html             Dashboard + ตาราง + อนุมัติ/ปฏิเสธ + Export CSV
  css/styles.css             Design System (Neomorphism Blue & White)
  js/
    firebase-config.js        ค่าคอนฟิก Firebase + GAS (ต้องกรอกเอง)
    common.js                  ค่าคงที่ + helper UI ที่ใช้ร่วมกัน
    registration.service.js    อ่าน/เขียน Firestore
    upload.service.js          ส่งไฟล์สลิปไปยัง GAS
    register.js / status.js / admin.js / admin-login.js
    vendor/qrcode.min.js        QR Code library (เก็บไว้ในโปรเจกต์เอง ไม่พึ่ง CDN ภายนอก
                                 เพื่อความเสถียรเมื่อใช้งานจริง)

gas/
  Code.gs                   Google Apps Script (deploy แยกที่ script.google.com)

firebase.json / .firebaserc / firestore.rules / firestore.indexes.json
```

## ขั้นตอนติดตั้ง (ทำครั้งเดียว)

### 1) ตั้งค่า Firebase

1. เปิด [Firebase Console](https://console.firebase.google.com/u/0/project/education-register-18-19/overview)
2. **Build → Firestore Database** → Create database (โหมด production)
3. **Build → Authentication** → Sign-in method → เปิดใช้งาน Email/Password
4. **Authentication → Users → Add user** สร้างบัญชีแอดมิน (อีเมล + รหัสผ่าน)
5. **Project settings → General → Your apps** → เพิ่ม Web app (ไอคอน `</>`) → คัดลอกค่า `firebaseConfig`
6. นำค่าไปกรอกใน [public/js/firebase-config.js](public/js/firebase-config.js) (apiKey, messagingSenderId, appId)

### 2) ติดตั้ง Google Apps Script (สะพานไป Drive)

1. เปิด https://script.google.com/ → New project
2. คัดลอกโค้ดทั้งหมดใน [gas/Code.gs](gas/Code.gs) ไปวางทับ `Code.gs`
3. **Project Settings (⚙️) → Script Properties → Add property**
   - `UPLOAD_TOKEN` = ตั้งค่าเป็นสตริงสุ่มยาว ๆ เอง (เช่น `openssl rand -hex 24`)
4. **Deploy → New deployment**
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. คัดลอก **Web app URL** ที่ได้
6. นำ URL ไปกรอกที่ `GAS_UPLOAD_URL` และนำ `UPLOAD_TOKEN` (ค่าเดียวกับข้อ 3) ไปกรอกที่ `UPLOAD_TOKEN` ใน [public/js/firebase-config.js](public/js/firebase-config.js)
7. ตรวจสอบว่าบัญชี Google ที่รัน Apps Script (Execute as: Me) มีสิทธิ์เข้าถึงโฟลเดอร์ Drive ID `1OOhPx842SMkkIqZUTL94abtrRY-6YsUj`

### 3) Deploy Firestore Rules + Hosting

ติดตั้ง Firebase CLI (ครั้งเดียว):

```bash
npm install -g firebase-tools
firebase login
```

Deploy:

```bash
firebase deploy --only firestore:rules,firestore:indexes,hosting
```

เว็บจะอยู่ที่ `https://education-register-18-19.web.app`

### 4) ทดสอบก่อนใช้งานจริง

- [ ] สมัครแพ็กเกจ Free (ไม่ต้องอัปโหลดสลิป) → ได้เลขทะเบียน
- [ ] สมัครแพ็กเกจ Premium/VIP พร้อมอัปโหลดสลิป → ไฟล์ขึ้นใน Google Drive folder ที่กำหนด
- [ ] สมัครเบอร์เดิมซ้ำ → ต้องขึ้น error "เคยลงทะเบียนไว้แล้ว"
- [ ] ตรวจสอบสถานะด้วยเบอร์ที่สมัคร → เจอข้อมูล
- [ ] ตรวจสอบสถานะด้วยเบอร์ที่ไม่เคยสมัคร → ขึ้น "ไม่พบข้อมูล"
- [ ] Login แอดมิน → เห็น Dashboard + ตารางผู้สมัคร
- [ ] อนุมัติ/ไม่อนุมัติ → สถานะเปลี่ยนถูกต้อง
- [ ] Export CSV → เปิดใน Excel ภาษาไทยไม่เพี้ยน

## หมายเหตุด้านสถาปัตยกรรม

- **ไม่มี Login สำหรับผู้สมัคร** ตามข้อกำหนด — เว็บคุยกับ Firestore ตรง ๆ ผ่าน Firebase SDK
- **Document ID ของ `registrations` = เบอร์โทรศัพท์** โดยตั้งใจ เพื่อให้:
  - ค้นหาสถานะทำได้แค่ `get()` เอกสารเดียวที่รู้เบอร์ตรงกันเท่านั้น (กัน scan ข้อมูลคนอื่น)
  - กันเบอร์ซ้ำในตัว (สมัครซ้ำเบอร์เดิม = ระบบปฏิเสธอัตโนมัติผ่าน Firestore Rules)
- **สลิปอัปโหลดก่อนสร้างข้อมูลลงทะเบียนเสมอ** เพราะผู้สมัครไม่มีสิทธิ์ update เอกสารของตัวเองหลังสร้างแล้ว
- **Firebase แพลน Spark (ฟรี)** เพียงพอสำหรับระบบนี้ทั้งหมด ไม่ต้องอัปเกรด Blaze
- ราคา/แพ็กเกจ, PromptPay, เลขบัญชี แก้ไขได้ที่ [public/js/common.js](public/js/common.js)
