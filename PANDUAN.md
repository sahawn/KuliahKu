# Pasang KuliahKu (tanpa Crostini)
## 1. Hosting di GitHub Pages
1. Ekstrak zip di aplikasi Files.
2. Buat repo baru di github.com (publik), lalu Add file > Upload files, unggah semua isi folder.
3. Settings > Pages > Deploy from a branch > main / root > Save.
4. Buka https://USERNAME.github.io/NAMA-REPO/ lalu klik ikon Install di address bar.

## 2. Sambungkan Google Calendar (sekali saja)
1. Buka console.cloud.google.com, buat project.
2. Aktifkan "Google Calendar API".
3. Atur OAuth consent screen (External, mode Testing), tambahkan emailmu sebagai Test user.
4. Credentials > Create OAuth client ID > Web application.
5. Authorized JavaScript origins: https://USERNAME.github.io (tanpa nama repo).
6. Salin Client ID ke menu Pengaturan, lalu buka menu Kalender.

## Catatan
- Data tersimpan di Chromebook ini saja (belum sinkron antarperangkat). Rutin unduh cadangan.
- Notifikasi aplikasi hanya muncul saat aplikasi terbuka. Untuk yang pasti, kirim jadwal ke Google Calendar.
- Akun Google kampus bisa saja memblokir akses; pakai akun pribadi jika begitu.
