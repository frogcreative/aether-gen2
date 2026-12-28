# Catatan patch Aether Gen 2

## v1.2.0 — Chat publik dengan Groq

- Semua pemain bisa memanggil Aether meski PLAYERS kosong. Tugas pengumpulan, inventaris, pulang dan mode survival tetap khusus PLAYERS.
- Groq menjawab pertanyaan di chat dan mengenali permintaan gerak. Perintah standar tetap lokal. Ada jeda pemakaian AI per pemain dan server.
- Tambah dukungan format chat berperingkat, identitas pengirim Java, panggilan @Aether dan diagnostik CHAT_DEBUG.

## v1.1.2 — Chat Bedrock dan navigasi pantai

Pertahankan awalan titik pada nama pemain di chat berperingkat. Aether menerima panggilan di depan atau belakang perintah. Ketik `players` di terminal untuk mengecek nama yang perlu dimasukkan ke PLAYERS. Bot mencoba berenang ke pantai, mengecek jalur sebelum menjelajah, dan memberi jeda saat gagal berulang. 41 tes lokal lulus. Simulasi protokol menguji perintah pemain bertitik dengan awalan [MEMBER]. Pergerakan di server publik belum diuji.

## v1.1.1 — Versi klien untuk ViaProxy

MC_VERSION=26.1 mengunci protokol klien ke 775. Nilai bawaan auto mempertahankan deteksi otomatis. Tambahkan log versi saat login dan [panduan VPS](README.md#vps-ubuntu-atau-debian-dengan-viaproxy). 38 tes lokal, handshake 26.1, dan simulasi 1.16.5 lulus. Koneksi ke server 26.3 melalui ViaProxy belum diuji.

## v1.1.0 — Login server dan pilihan GUI

Tambahkan SERVER_PASSWORD di .env lokal untuk mengaktifkan /register dan /login berdasarkan petunjuk server. Bot menunggu konfirmasi sebelum kembali bekerja. SERVER_DIALOGS mengatur klik slot, isian anvil atau sign, serta balasan pesan sistem, judul, dan dialog Java berbasis perintah. Gunakan menu, pilih, isi, jawab, tutup, atau lanjut di terminal untuk menangani pilihan manual. Formulir native kompleks belum didukung.

37 tes lokal lulus. Simulasi protokol Java 1.16.5 berhasil menjalankan pendaftaran, login, klik menu dan melanjutkan survival. Lihat [panduan konfigurasi](README.md#login-plugin-server-dan-dialog) untuk contoh aturan.

## v1.0.0 — Integrasi survival dan pemulihan tugas

Setelah tugas selesai atau buntu, Aether kembali ke mode sebelumnya. Bot membatasi tugas hingga 30 menit, mencoba naik dari tambang lewat beberapa titik, menyiapkan besi sebelum pencarian berlian, membuat obor jika ada bahan, dan mencoba mengganti beliung aus. Groq opsional dapat memberi satu saran pemulihan per tugas tanpa menerima nama atau koordinat pemain dari data pemulihan.

30 tes lokal lulus, termasuk simulasi pesanan 10 besi dan pemeriksaan jumlah barang. Simulasi protokol lokal lulus untuk spawn, makan, menebang, berhenti, dan lanjut. Survival jangka panjang, pertarungan, dan penggalian di server vanilla belum diuji. Jalankan `npm ci` setelah memperbarui kode. Lihat README untuk opsi yang perlu diaktifkan.

## [v0.8.0](https://github.com/frogcreative/aether-gen2/commit/f30d2d8d68c12b2c26d84b456b5137a2ae442cd8) — Kepribadian dan memori pemain

Aether mengenali sapaan, nama panggilan dan gaya formal atau santai. Riwayat menyimpan jumlah tugas dan hasil terakhir per pemain tanpa transkrip. Gunakan `Aether lupakan aku` untuk menghapus profil. Tes mencakup pemisahan profil dan penghapusan.

## [v0.7.0](https://github.com/frogcreative/aether-gen2/commit/c2de3831c9e0d3da2ef8bc3f16ad8d89216eb1a5) — Pondok dan kebun

HUT_SIZE=5 memilih pondok 55 papan dengan ruang dalam 3×3. Ukuran 3 tetap bawaan. AUTO_FARM=true menambahkan pembuatan cangkul dan penanaman di samping air jika ada bibit. Tes memeriksa penyangga atap dan penanaman.

## [v0.6.0](https://github.com/frogcreative/aether-gen2/commit/7b1f642c1922db9d1a34d2c9fb12bdf1a7190c89) — Pertahanan dan gerak

Bot memakai cooldown senjata dari mineflayer-pvp, mencoba serangan saat turun dari lompatan, bergerak menyamping, dan memakai perisai yang tersedia. Pertahanan jarak dekat juga berlaku saat mengikuti pemain. Sprint mengikuti jarak dan stamina. PARKOUR=true mengaktifkan lompatan Pathfinder. Tes mengecek cooldown dan pengecualian pemain serta creeper.

## [v0.5.0](https://github.com/frogcreative/aether-gen2/commit/0853977a7c0476f8c5ce948f2e8cd55bee81449d) — Tambang dan inventaris

AUTO_MINE=true mengizinkan tangga turun maksimal 128 langkah dan dua cabang enam blok per tugas besi atau berlian. Bot memeriksa bahaya, memakai obor yang dibawa dan mencoba kembali. Hotbar mengutamakan alat utuh. Permintaan dapat memakai stok peti bot. AUTO_DISCARD=true mengizinkan membuang tanah dan batuan biasa saat inventaris hampir penuh. Tes mencakup rute, bahaya dan prioritas alat.

## [v0.4.0](https://github.com/frogcreative/aether-gen2/commit/0df22ea78a902fa3bb972de8cd276f6fbe08bb06) — Perencana tugas pemain

Perintah seperti `Aether cariin gw 10 iron` menerima 1–64 ingot besi, berlian, atau cobblestone. Bot menyiapkan alat, mencari bahan, lalu menjatuhkannya di dekat peminta. Pencarian dibatasi jika berulang kali buntu. Tes memeriksa jumlah dan identitas penerima.

## v0.3.0 — Pondok, peralatan besi, dan gerak jarak dekat

### Fitur baru

- Aether membuat pondok 3×3 dari 23 papan di tanah datar. Gunakan `Aether pulang` untuk kembali ke pondok yang sudah selesai.
- Bot membuat furnace, memasak daging, melebur besi, dan mengambil hasilnya. Proses yang terputus dapat dilanjutkan saat furnace terjangkau.
- Setelah membuat beliung besi, bot dapat menambang bijih berlian yang terlihat. Pencarian terbatas pada bijih terbuka.
- Aether dapat menangkis ancaman dengan menyerang satu zombie, husk, drowned, atau zombie villager jika punya pedang dan kondisi cukup sehat. Bot tetap menghindari creeper dan kelompok monster.
- Bot bisa menyimpan bahan berlebih di peti dan memanen serta menanam ulang tanaman matang jika ada benih.
- Memori lokal menyimpan lokasi pondok, peti, furnace, dan pekerjaan yang tertunda. Bot menghindari posisi blok yang gagal dijangkau selama 30 detik, termasuk setelah tersambung kembali.

### Gerakan dan pengaturan

- `mineflayer-movement` 0.4.2 membantu mengikuti pemain hingga delapan blok di medan datar. Pathfinder mengambil alih untuk medan sulit, perjalanan jauh, dan posisi kerja.
- `SMOOTH_FOLLOW`, `AUTO_DEFEND`, dan `AUTO_BUILD` aktif secara bawaan. Panen kebun memerlukan `AUTO_FARM=true`.
- Setelah memperbarui kode, jalankan `npm ci` untuk memasang dependensi. Pertahankan isi `.env` lama dan periksa pengaturan baru di `.env.example`.

### Pengujian

19 tes lokal lulus. Simulasi protokol menguji spawn, makan, menebang, berhenti, dan lanjut.
Pengujian pondok, furnace, pertanian, pertarungan, dan bijih memakai lingkungan simulasi.
Permainan penuh di server vanilla belum diuji.

## [v0.2.0](https://github.com/frogcreative/aether-gen2/commit/0b1541684edc34329d5b86d4303b891bb589bca6) — Survival mandiri

- Tambah pengumpulan kayu, pembuatan peralatan batu, pencarian makanan, berburu, dan tidur.
- Tambah pemilihan alat, makan otomatis, pemasangan armor, serta perintah `Aether survival` dan `Aether stop`.
- 10 tes lokal dan simulasi protokol lulus.

## [v0.1.0](https://github.com/frogcreative/aether-gen2/commit/08d324d8fdfae7c70e987ede9a75f60dff6cc0c2) — Versi awal

- Tambah bot Minecraft Java berbasis Mineflayer, perintah pemain, dan navigasi Pathfinder.
- Tambah Groq sebagai bantuan opsional untuk menafsirkan perintah yang ambigu.
- Empat tes lokal lulus.
