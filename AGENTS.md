<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## กฎบังคับ: Lao subtitle regression guard

ทุกงานที่แก้โค้ดในโปรเจกต์นี้ **ไม่ว่าจะเกี่ยวกับซับหรือไม่** (ฟอนต์, สี, UI, motion,
sound, export ฯลฯ) ต้องรัน

```sh
bun run guard:lao        # = bun run scripts/lao-subtitle-guard.ts
```

**ก่อนตอบว่างานเสร็จเสมอ** ถ้าผลแย่ลงกว่า baseline (CER สูงขึ้น หรือมีคำหาย/หลุดกรอบ
จาก layout ของซับ) **ห้ามส่งงานนั้น** ต้องแก้ให้ผ่านก่อน แม้จะเป็นผลข้างเคียงที่ไม่ได้ตั้งใจ

- คลิปทดสอบคงที่: `tests/fixtures/lao-sample.wav`
- baseline: `tests/fixtures/lao-sample.json` (อัปเดตได้ด้วย `--update-baseline` เฉพาะเมื่อผู้ใช้อนุมัติ)
- ต้องมี dev server รันอยู่ที่ `http://localhost:8080` (ส่วนตรวจ layout ใช้เบราว์เซอร์จริง)
- `--layout-only` ข้ามการเรียก STT จริง (ใช้เมื่อไม่มีคีย์ API)
- `--integration-only` รันเฉพาะ (ค)+(ง)

guard ตรวจ 6 ด้าน: (ก) CER การถอดเสียง (ข) layout/burn 84 กรณี
(ค) integration ผ่าน UI จริง — อัปโหลดคลิป กด "สร้างซับด้วย AI" แล้วเรนเดอร์จาก state จริง
(ง) กลุ่มซับที่ "ซ้อนเวลากัน" ต้องไม่หายจาก `findWindow`
(จ) คลิปยาวข้ามรอยต่อ chunk (`tests/fixtures/lao-long.wav`) — ทุกช่วงที่พูดจริงต้องมีซับคลุม
(ฉ) ประโยคลาวปนอังกฤษ (`tests/fixtures/lao-codeswitch.wav`) — คำอังกฤษที่พูดจริงต้องไม่ถูกกรองทิ้ง
    และต้องไม่ถูกทับศัพท์เป็นอักษรลาว
ห้ามลดขอบเขตข้อใดข้อหนึ่งเพื่อให้ผ่าน

## กฎบังคับ: Media regression guard (วิดีโอ/เสียง)

ทุกงานที่แตะการอ่านคลิป เสียง พรีวิว หรือส่งออก (`src/lib/media/**`, ส่วน video/preview/export
ใน `src/routes/app.tsx`) ต้องรัน

```sh
bun run guard:media      # = bun run scripts/media-guard.ts
```

**ก่อนตอบว่างานเสร็จ** ถ้าไม่ผ่าน **ห้ามส่งงานนั้น**

- ต้องมี dev server ที่ `http://localhost:8080` (หรือ `GUARD_APP_URL`) และ ffmpeg/ffprobe
- สร้างคลิปทดสอบเองตอนรัน: HD, HD + เสียงเอฟเฟกต์, มีช่วงเงียบที่ถูกตัด, 4K หมุนด้วย metadata,
  Spatial Audio (แทร็กเสียงหลักเล่นไม่ได้), เฟรมดำต้นคลิป, ส่งออกซ้ำ 3 รอบในหน้าเดิม,
  คลิปที่เสียงไม่ใช่ AAC (PCM 48/96 kHz, MP3, AAC 22/96 kHz, WebM Opus) แล้วอัปโหลด → ส่งออกผ่าน UI จริง
  (Chrome ของ Playwright บน Linux ไม่มีตัวเข้ารหัส AAC เอง จึงได้ทดสอบทางสำรอง WASM AAC ไปด้วย)
  ทั้งใน Chrome และ "Safari บน iPhone" จำลอง (ไม่มี WebCodecs AudioDecoder/AudioEncoder, decodeAudioData
  อ่านวิดีโอทั้งไฟล์ไม่ได้, หน่วยความจำ canvas รวมมีเพดานและไม่คืนจนกว่าจะย่อ canvas เป็น 0 —
  เกินแล้วขึ้น "Canvas has no frame")
- ตรวจ: อ่านเสียงได้ไม่มี error, ขนาดภาพ/จำนวนเฟรมถูก, มีเสียงไม่เงียบและเป็น AAC (Opus ใน MP4
  เล่นบน iPhone แล้วเงียบ), ไม่มีเฟรมดำต้นคลิป, canvas ไม่สะสมเพิ่มทุกครั้งที่ส่งออก
  (canvas ที่สร้างใหม่ต้องคืนด้วย `releaseCanvas` หลังใช้),
  และคลิปหนักใช้ไฟล์พรีวิว 720p (`?proxy=1`) ที่เล่นได้และมีเสียง
- ปัญหาที่ลูกค้า iPhone เคยเจอจริง แต่ละข้อมีสถานการณ์ใน guard แล้ว ห้ามลบหรือลดขอบเขต:
  - ตัวเข้ารหัส AAC ของเครื่องบอกว่าได้ แต่ไม่เขียนเสียง → ไฟล์ต้องไม่เงียบ
    (ถ้าเขียนเสียงไม่ได้ต้องโยน `AUDIO_LOST` ให้แอปไปใช้การส่งออกอีกวิธี ห้ามบันทึกไฟล์เงียบ)
  - "Canvas has no frame" กลางการส่งออก → ต้องกู้ตัวเองแล้วได้ 1080p เฟรมครบ
  - ตัวถอดรหัสหยุดให้ภาพกลางคลิป → ภาพต้องไม่ค้าง (ทุกคลิปทดสอบถูกตรวจ "ภาพค้างนิ่ง" ด้วย)
  - Safari ให้ค่าเสียง AAC ห่อมาใน ES descriptor (ไม่ใช่ 2 ไบต์แบบ Chrome) → ไฟล์ต้องเล่นมีเสียง
    (ค่าเสียง AAC ทุกทางต้องผ่าน `aacAudioSpecificConfig` ก่อนเขียนลงไฟล์)
- ทุก pull request เข้า main รัน typecheck, unit tests และ `guard:lao --layout-only` อัตโนมัติ
  (`.github/workflows/guards.yml`) ถ้าไม่ผ่าน **ห้าม merge**
- `guard:media` ยังรันบนเครื่อง GitHub ไม่ได้ (ช้าเกินจนหมดเวลา) จึง **ต้องรันเองให้ผ่านทั้งชุด
  ก่อน merge ทุกครั้ง** ที่แตะไฟล์ส่วนวิดีโอ/เสียง/ส่งออก
- การจำลองไม่เท่า iPhone จริง: งานที่เสี่ยงกับ iPhone ให้ผู้ใช้ทดสอบบนเครื่องจริงด้วย
ห้ามลดขอบเขตข้อใดข้อหนึ่งเพื่อให้ผ่าน
