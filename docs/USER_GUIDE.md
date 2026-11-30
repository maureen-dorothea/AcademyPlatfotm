# Panduan Pengguna — Platform T&D PT. Indah Kiat Pulp & Paper Tbk.

Panduan singkat dan praktis untuk semua pengguna platform otomasi *Training & Development* (SOP DR/OP/02).

> **Coba dulu tanpa risiko:** buka demo di https://maureen-dorothea.github.io/AcademyPlatfotm/ (data contoh, tanpa server).

---

## 1. Anda termasuk yang mana?

| Anda adalah... | Perlu akun? | Bagian panduan |
|---|---|---|
| **Operator / Peserta pelatihan** | Tidak | [Bagian 3](#3-operator--peserta-tanpa-akun) |
| **Instruktur** | Ya | [Bagian 4](#4-instruktur) |
| **Admin Seksi** | Ya | [Bagian 5](#5-admin-seksi) |
| **Ka. Seksi (Kepala Seksi)** | Ya | [Bagian 6](#6-ka-seksi) |
| **Superadmin (T&D / HRIS)** | Ya | [Bagian 7](#7-superadmin-td--hris) |

Hak akses setiap peran berbeda. Menu yang tidak diizinkan tidak akan muncul, atau akan menampilkan pesan **"Akses ditolak"**.

---

## 2. Dasar-dasar untuk pengguna ber-akun

### 2.1 Login pertama kali
1. Buka alamat aplikasi dari tim T&D/IT.
2. Masukkan **NIK** dan **kata sandi awal** dari Superadmin.
3. Sistem **memaksa Anda mengganti kata sandi** pada login pertama. Pilih kata sandi baru yang kuat, lalu lanjut.
4. Anda masuk ke **Dashboard**.

> ⚠️ **Jangan pernah membagikan kata sandi** atau memakai akun orang lain. Jika perlu mewakili rekan, gunakan fitur **Delegasi** (lihat Bagian 5–6). Semua tindakan tercatat atas nama Anda.

### 2.2 Mengenal tampilan
- **Menu kiri** (di ponsel: tombol ☰), dikelompokkan menjadi:
  - **Operasional:** Dashboard, RATT & Hari-H, Evaluasi & TEI
  - **Kepatuhan & SAP:** ATC & Ekspor SAP, Matriks Sertifikasi, Retraining, Ikatan Dinas
  - **Tata Kelola:** Approval & TTD Digital, Master Karyawan, Delegasi & Pengguna
- **Bilah atas:** menampilkan **Lingkup** akses Anda (seksi mana yang boleh dilihat), nama, NIK, peran, dan tombol **Keluar**.
- **Banner kuning** muncul jika Anda sedang bertindak sebagai **delegasi** untuk orang lain, lengkap dengan masa berlakunya.

### 2.3 Dashboard
Ringkasan cepat: jumlah event RATT, event berjalan, **antrian remedial**, celah sertifikasi, retraining tertunda, dan peringatan ikatan dinas.

---

## 3. Operator / Peserta (tanpa akun)

Anda **tidak perlu login**. Kehadiran dan penilaian dilakukan lewat **kartu RFID** atau **QR code** di ponsel.

### 3.1 Absen masuk (Check-In)
Pilih salah satu cara yang diinstruksikan instruktur:

**A. Tap kartu RFID** — tempelkan kartu karyawan ke pembaca di ruang kelas. Selesai.

**B. Scan QR absensi**
1. Scan QR yang ditampilkan instruktur dengan kamera ponsel.
2. Masukkan **NIK** Anda.
3. Kirim.

> ⏱️ **QR absensi baru aktif 10 menit setelah pelatihan dimulai.** Jika muncul pesan *belum aktif*, tunggu waktu yang ditampilkan lalu coba lagi.
> Jika muncul pesan **sudah absen**, kehadiran Anda sudah tercatat — tidak perlu mengulang.
> Jika NIK/kartu tidak dikenali, hubungi instruktur atau Admin Seksi.

### 3.2 Penilaian akhir sesi (Exit QR)
Di akhir pelatihan:
1. Scan **QR keluar** dari instruktur.
2. Masukkan **NIK**.
3. Isi **5 pertanyaan reaksi (L1)** dengan skala 1–5.
4. Isi **Post-Test (L2)**, nilai 0–100.
5. Kirim.

Hasil:
- Nilai **≥ 70 → LULUS**.
- Nilai **< 70 → REMEDIAL** (Anda akan dijadwalkan ulang oleh tim T&D).
- Hanya peserta yang **sudah tercatat hadir** yang bisa mengisi penilaian ini, baik absen lewat RFID maupun QR.

---

## 4. Instruktur

Tugas utama: menjalankan sesi pelatihan hari-H dan memberi tanda tangan digital.

### 4.1 Persiapan (sekali saja): daftarkan tanda tangan
1. Buka **Approval & TTD Digital**.
2. Gambar tanda tangan Anda di kotak yang tersedia (jari/stylus/mouse), lalu **Simpan**.
3. Tanda tangan ini otomatis dipakai pada dokumen resmi setelah Anda menyetujuinya.

### 4.2 Menjalankan pelatihan
1. Buka **RATT & Hari-H** dan pilih event Anda.
2. Cek daftar peserta: **Utama** dan **Cadangan (Buffer)**.
3. Tekan **Mulai Training**. Sistem mencatat waktu mulai dan menghitung kapan QR absensi aktif (**+10 menit**).
4. Absensi peserta:
   - **RFID:** peserta tap kartu.
   - **QR:** tampilkan QR absensi setelah menit ke-10.
5. Menjelang akhir, tampilkan **QR Keluar** agar peserta mengisi L1 + Post-Test.
6. Tekan **Selesai** setelah semua beres.

### 4.3 Situasi darurat di hari-H
| Masalah | Solusi |
|---|---|
| Peserta utama berhalangan | **Quick Swap** — tukar dengan peserta cadangan; alasan dicatat. |
| Instruktur berganti | **Ganti Instruktur** — isi instruktur baru + alasan. |
| Pelatihan harus diundur | **Reschedule** — isi tanggal baru + alasan; sistem membuat **permohonan persetujuan DR/FM/08**. |

### 4.4 Dokumen
Buka **Approval & TTD Digital** untuk menyetujui dokumen. Tanda tangan **hanya muncul pada PDF setelah ada persetujuan resmi**; dokumen belum disetujui tidak akan bertanda tangan.

---

## 5. Admin Seksi

Mengelola jadwal dan peserta untuk **seksi Anda saja**. Data seksi lain tidak dapat dilihat atau diubah.

### 5.1 Membuat jadwal pelatihan (RATT)
1. **RATT & Hari-H → Tambah Event**.
2. Isi: kode event, judul, **kategori** (Internal / ATC / LDP / Eksternal), seksi sasaran, *pain point*, tanggal rencana, instruktur, ruang, jumlah katering.
3. Centang **L3 wajib** untuk pelatihan penting/kunci (akan ada evaluasi atasan setelah 60 hari).
4. Tambahkan peserta **Utama** dan **Cadangan** (harus terdaftar di Master Karyawan).

### 5.2 Pengingat otomatis
Sistem mengirim email otomatis: **H-14, H-3, H-2 (katering terkunci), H-1**. Pastikan jumlah katering benar sebelum **H-2**.

### 5.3 Evaluasi & TEI
- Buka **Evaluasi & TEI** untuk melihat nilai L1/L2/L3, **antrian remedial**, dan skor TEI.
- **L3 (setelah 60 hari):** atasan langsung peserta (Ka. Seksi/supervisor) mengisi 4 pertanyaan perilaku kerja.
- Rumus TEI:
  - **Sementara** = 30% L1 + 70% L2
  - **Final** = 20% L1 + 40% L2 + 40% L3
- Kategori TEI akhir: **Optimal** ≥ 85 · **Efektif** 70–84 · **Cukup** 60–69 · **Tidak efektif** < 60.

### 5.4 ATC & Ekspor SAP
1. Buka **ATC & Ekspor SAP**.
2. Isi tabel (seperti spreadsheet): NIK, kode modul, tanggal, nilai teori, nilai praktik.
3. **Kompeten** jika **teori ≥ 70 dan praktik ≥ 70**; selain itu *Belum Kompeten*.
4. Klik **Ekspor SAP** untuk mengunduh file `.xlsx` siap unggah ke SAP HR.

### 5.5 Delegasi (cuti/tugas luar)
Di **Delegasi & Pengguna**, beri akses sementara kepada rekan: pilih orang, seksi, **tanggal mulai–berakhir**, dan alasan. Akses otomatis berakhir; **jangan bagikan kata sandi**.

---

## 6. Ka. Seksi

Fokus pada persetujuan, evaluasi perilaku, dan kepatuhan.

- **Evaluasi L3 (H+60):** buka **Evaluasi & TEI**, nilai perilaku kerja anggota tim setelah pelatihan.
- **Persetujuan dokumen:** buka **Approval & TTD Digital** untuk menyetujui **DR/FM/05** (daftar hadir), **DR/FM/07** (laporan ketidakhadiran), **DR/FM/08** (memo reschedule). Daftarkan tanda tangan Anda terlebih dahulu.
- **Retraining:** verifikasi bahwa peserta pelatihan eksternal sudah membagikan ilmunya (lihat 6.1).
- **Delegasi:** dapat mengelola delegasi di **Delegasi & Pengguna**.

### 6.1 Retraining (berbagi ilmu pasca pelatihan eksternal)
- Batas waktu: **31 Desember** tahun yang sama.
- Selesai **1 Oktober–31 Desember** → batas bergeser ke **31 Maret tahun berikutnya**.
- Pengingat dikirim otomatis **21 hari** sebelumnya. Peserta dapat melampirkan tautan slide; Ka. Seksi **memverifikasi**.

---

## 7. Superadmin (T&D / HRIS)

Akses ke seluruh pabrik.

### 7.1 Kelola pengguna
**Delegasi & Pengguna →** buat akun (NIK, nama, peran, seksi). Akun baru wajib ganti kata sandi saat login pertama. Nonaktifkan akun yang tidak lagi dipakai.

### 7.2 Sinkronisasi Master Karyawan (dari SAP HR)
1. Ekspor data karyawan dari SAP HR (CSV/XLSX).
2. Buka **Master Karyawan → Impor**.
3. Kolom yang dibutuhkan: `nik, full_name, department, section, position, shift_group, superior_nik, email, rfid_uid, employment_status` (`ACTIVE` / `RESIGNED` / `TRANSFERRED`).
4. Hasil impor menampilkan jumlah **ditambah / diperbarui / dinonaktifkan**.

Karyawan yang **resign/pindah** otomatis memengaruhi perhitungan sertifikasi dan memicu peringatan ikatan dinas.

### 7.3 Matriks Sertifikasi (kepatuhan regulasi)
- **Celah (Gap)** = Kebutuhan − pemegang sertifikat **yang masih aktif bekerja**.
- Peringatan kedaluwarsa: **H-90, H-60, H-30**, dan *Expired*.
- Tersedia perbandingan penawaran vendor termurah.

### 7.4 Ikatan Dinas
Catat NIK, judul pelatihan, tanggal mulai/akhir ikatan, dan biaya. Jika karyawan tidak lagi aktif sebelum ikatan berakhir, status berubah menjadi **OFFBOARDING ALERT**.

### 7.5 Paket Audit
Buat **PDF resmi** langsung dari browser (tanpa server): DR/FM/05, DR/FM/07, DR/FM/08, serta **Paket Audit Satu Klik** yang menggabungkan semuanya. PDF **menolak** menampilkan tanda tangan jika belum ada persetujuan.

---

## 8. Tanya-Jawab Singkat

**Lupa kata sandi?** Hubungi Superadmin untuk reset; Anda akan diminta menggantinya lagi saat login.

**QR bilang "belum aktif"?** Absensi QR baru terbuka 10 menit setelah pelatihan dimulai.

**Kartu RFID tidak terbaca?** Absen via QR + NIK, lalu laporkan ke Admin Seksi agar RFID di Master Karyawan diperbarui.

**Saya tidak melihat data seksi lain?** Ini disengaja: akses dibatasi per seksi. Perlu akses sementara? Minta **delegasi**.

**Nilai saya REMEDIAL, lalu?** Tim T&D akan menjadwalkan remedial; hubungi Admin Seksi Anda.

**Ke mana melapor kendala sistem?** Hubungi tim T&D / IT plant.

---

## 9. Ringkasan Peran

| Fitur | Operator | Instruktur | Admin Seksi | Ka. Seksi | Superadmin |
|---|:--:|:--:|:--:|:--:|:--:|
| Absen & isi penilaian (QR/RFID) | ✅ | | | | |
| Jalankan sesi hari-H | | ✅ | ✅ | | ✅ |
| Buat jadwal RATT | | | ✅ (seksi sendiri) | | ✅ |
| Daftar tanda tangan & setujui dokumen | | ✅ | ✅ | ✅ | ✅ |
| Evaluasi L3 | | | | ✅ | ✅ |
| Delegasi | | | ✅ | ✅ | ✅ |
| Impor Master Karyawan & kelola pengguna | | | | | ✅ |
| Lingkup data | Diri sendiri | Sesi sendiri | Seksi sendiri | Seksi sendiri | Seluruh pabrik |

> Catatan: hak akses rinci dapat disesuaikan; jika sebuah menu tidak muncul, berarti peran Anda tidak memiliki izin untuk itu.
