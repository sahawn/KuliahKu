# KuliahKu · Soft Indigo + Cloud Sync

Paket upgrade ini dibuat untuk struktur repository `sahawn/KuliahKu` yang saat ini memakai HTML, CSS, JavaScript biasa, dan `localStorage`.

## Isi paket dan cara memasang

**Ganti file lama:**
- `index.html`
- `style.css`
- `sw.js`

**Tambahkan file baru:**
- `cloud-sync.js`
- `firebase-config.js`
- `firebase-config.example.js`
- `firestore.rules`
- `PANDUAN-UPGRADE.md`

**Jangan ganti `app.js`.** Fitur mata kuliah, pertemuan, kehadiran, rangkuman, To-Do, catatan, notifikasi, backup/restore, dan integrasi Google Calendar yang sudah ada tetap dipakai. Cloud Sync dipasang sebagai modul tambahan.

Unggah file sesuai daftar di atas ke root repository GitHub Pages. Setelah itu lanjutkan konfigurasi Firebase di bawah.

## 1. Buat dan konfigurasi Firebase

1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat project baru, misalnya `kuliahku-jajang`.
2. Tambahkan aplikasi Web dari Project Overview, lalu salin konfigurasi yang ditampilkan.
3. Buka **Authentication → Sign-in method** dan aktifkan provider **Google**. Isi email dukungan project bila diminta.
4. Di **Authentication → Settings → Authorized domains**, pastikan host GitHub Pages kamu terdaftar: `sahawn.github.io`. Tambahkan domain lain juga bila memakai custom domain.
5. Buka **Firestore Database → Create database**. Pilih mode produksi.
6. Di tab **Rules**, ganti aturan dengan isi file `firestore.rules` dari paket ini, lalu klik Publish.

### Isi firebase-config.js

Buka `firebase-config.js` di repository dan ganti seluruh nilai contoh dengan konfigurasi aplikasi Web dari Firebase Console. Bentuknya kurang lebih seperti ini:

```js
window.KULIAHKU_FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "project-kamu.firebaseapp.com",
  projectId: "project-kamu",
  storageBucket: "project-kamu.firebasestorage.app",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
```

`apiKey` Firebase Web bukan private key dan memang akan terlihat di browser. Keamanan data tetap harus ditegakkan lewat Firestore Security Rules. **Jangan pernah** menaruh service-account JSON, private key, atau kredensial server di repository atau file JavaScript browser.

## 2. Cara kerja sinkronisasi

- Data tetap disimpan di `localStorage` pada setiap perangkat. Firebase menambahkan salinan cloud agar data bisa dipakai lintas perangkat.
- Masuk dari panel **Pengaturan → Sinkronisasi Antarperangkat** dengan akun Google yang sama di semua perangkat.
- Saat pertama kali menghubungkan perangkat, KuliahKu akan meminta pilihan bila data lokal dan cloud sama-sama berisi data. Pilih sumber yang benar sebelum melanjutkan.
- Sebelum data cloud diterapkan ke perangkat, paket membuat salinan data lokal di `localStorage` dengan awalan `kuliahku-v1-sebelum-cloud-`.
- Perubahan lokal akan dikirim otomatis setelah jeda singkat. Perubahan dari perangkat lain diterapkan otomatis bila perangkat ini tidak sedang punya perubahan tertunda.
- Bila dua perangkat mengubah data pada saat bersamaan, sinkronisasi berhenti sementara dan panel memberi pilihan **Gunakan data cloud**, **Gabungkan**, atau **Kirim data perangkat ini**. Pilihan gabung menyatukan item berdasarkan ID. Karena aplikasi awal belum menyimpan riwayat penghapusan per item, item yang dihapus pada salah satu sisi mungkin muncul lagi setelah proses gabung.
- Keluar dari akun Google tidak menghapus data lokal maupun data cloud.

Dokumen cloud berada di `users/{uid}/kuliahku/main`. Firestore Rules membatasi akses hanya kepada akun yang UID-nya cocok dengan pemilik dokumen.

## 3. Google Calendar tetap terpisah

Login Google pada panel Cloud Sync **tidak otomatis memberi izin Google Calendar**. Integrasi Calendar lama tetap menggunakan OAuth Client ID yang diisi melalui menu **Pengaturan** aplikasi.

1. Di Google Cloud Console, gunakan project yang sesuai dan aktifkan **Google Calendar API**.
2. Buat OAuth Client ID bertipe **Web application** untuk fitur Calendar.
3. Tambahkan JavaScript origin `https://sahawn.github.io` (tanpa `/KuliahKu/`). Jika memakai domain sendiri, tambahkan origin domain tersebut juga.
4. Salin OAuth Client ID ke kolom **Google OAuth Client ID** pada menu Pengaturan KuliahKu.
5. Buka menu Kalender dan tekan **Hubungkan / muat agenda**. Berikan izin Calendar yang diminta.

Izin Firebase Google Sign-In dan izin Calendar sengaja dipisah agar akses kalender hanya diminta ketika fitur kalender digunakan. Google Identity Services menggunakan token yang diminta saat pengguna memulai tindakan terkait, dan token dapat perlu diminta ulang setelah kedaluwarsa.

## 4. Setelah deploy

1. Buka `https://sahawn.github.io/KuliahKu/` (sesuaikan URL Pages bila berbeda).
2. Buka Pengaturan dan cek bahwa panel Cloud Sync muncul.
3. Login, pilih opsi migrasi yang sesuai, lalu tes dari perangkat kedua menggunakan akun yang sama.
4. Bila browser masih menampilkan tampilan lama, tutup tab aplikasi lalu buka kembali agar Service Worker versi baru aktif.
5. Tetap gunakan **Unduh cadangan** secara berkala. Sinkronisasi cloud bukan pengganti backup mandiri.

## Catatan batasan paket

- Paket ini mempertahankan aplikasi vanilla JavaScript dan tidak memindahkannya ke React atau framework lain.
- Cloud Sync mencakup mata kuliah/pertemuan, To-Do, dan catatan. Pengaturan OAuth Google Calendar tetap lokal pada perangkat.
- Firebase Web SDK dimuat dari CDN resmi versi 13.4.0. Saat mengubah versinya, samakan nomor versi pada tiga tag script Firebase di `index.html`.
- Gunakan Firestore Rules dari paket ini. Jangan mengaktifkan aturan publik seperti `allow read, write: if true`.
