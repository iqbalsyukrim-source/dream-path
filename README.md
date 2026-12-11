# Dream Path

PWA (Progressive Web App) untuk mengejar cita-cita: memecah goal besar (cita-cita, Grand Goal, WIG, VIG)
menjadi target tahunan, kuartal, bulanan, mingguan, dan harian yang **dihitung ulang otomatis**
dari posisi Anda sekarang, target, dan sisa waktu.

- Bekerja **offline** setelah dibuka sekali.
- Data hanya tersimpan **di perangkat** (localStorage). Gunakan menu *Lainnya → Ekspor cadangan* secara berkala.
- Tanpa server, tanpa akun, tanpa library eksternal.

## Isi folder

| File | Fungsi |
|---|---|
| `index.html` | Kerangka halaman |
| `style.css` | Tampilan (otomatis gelap/terang mengikuti HP) |
| `app.js` | Seluruh logika: perencanaan dinamis, halaman, grafik, editor tahapan |
| `templates.js` | 13 template bawaan (tahapan, pertanyaan kondisi awal, kata kunci) |
| `sw.js` | Service worker untuk mode offline |
| `manifest.webmanifest` | Info aplikasi agar bisa di-install |
| `icons/` | Ikon aplikasi |

## Cara online-kan dengan GitHub Pages

1. Buat repository baru di GitHub (misalnya `dream-path`), lalu unggah semua isi folder ini ke repository tersebut.
2. Buka **Settings → Pages** di repository.
3. Pada *Build and deployment*, pilih **Deploy from a branch**, branch `main`, folder `/ (root)`, lalu **Save**.
4. Tunggu 1–2 menit. Aplikasi tersedia di `https://<username>.github.io/dream-path/`.

## Cara install di Android

1. Buka link di atas dengan **Chrome** di HP.
2. Ketuk menu **⋮** lalu pilih **Instal aplikasi** atau **Tambahkan ke layar utama**.
3. Ikon Dream Path muncul di layar utama dan bisa dibuka tanpa internet.

## Saat memperbarui aplikasi

Setelah mengubah file, naikkan versi cache di `sw.js` (misalnya `dreampath-v1` menjadi `dreampath-v2`),
lalu unggah ulang. HP akan memakai versi baru setelah aplikasi dibuka 1–2 kali.

## Cara target dihitung (ringkas)

- **Goal angka**: setiap hari aplikasi mengambil posisi terakhir Anda (catatan sampai kemarin), lalu membuat
  rencana baru dari posisi itu ke target sampai tenggat, mengikuti pola kemajuan (rata, pelan di awal, atau cepat di awal).
  Semua target periode diambil dari rencana yang sama, jadi angkanya selalu konsisten.
  Tertinggal berarti target berikutnya naik. Lebih cepat berarti target berikutnya turun.
- **Template**: tahapan disusun otomatis dari template. Tahapan dilewati kalau kondisi awalnya sudah dicentang
  ("sudah punya IELTS"), dan tahapan opsional dilewati kalau durasinya terlalu pendek. Semua tahapan bisa disunting,
  dan susunan sendiri bisa disimpan sebagai "Template saya".
- **Goal tahapan**: waktu dibagi ke setiap tahapan sesuai bobot. Kalau tertinggal, sisa tahapan dipadatkan ke sisa waktu.
  Kalau lebih cepat, jadwal awal dipertahankan.
