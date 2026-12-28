# Aether Gen 2 · v0.2.0

Bot Mineflayer untuk Minecraft Java Edition. Aether mulai bekerja setelah masuk ke dunia Survival.
Pengambilan keputusan survival berjalan lokal setiap 500 ms. Groq bersifat opsional untuk menafsirkan perintah chat.

**Gunakan di dunia yang mengizinkan bot mengubah blok dan berburu.** Aether bisa menebang kayu,
menambang batu, memanen melon, mengambil barang, memasang meja atau kasur, dan berburu hewan.
Bot belum bisa membedakan bangunan, peternakan, barang, atau kasur pemain dari sumber daya bebas.
Untuk server bersama, mulai dengan `AUTO_SURVIVAL=false` dan `AUTO_HUNT=false`.

## Menjalankan

Gunakan Node.js 22.9+ (disarankan 24).

```sh
npm ci
cp .env.example .env
# Edit .env sebelum menjalankan
npm start
```

| Variabel | Fungsi |
| --- | --- |
| MC_HOST, MC_PORT | Alamat server Java. Bawaan localhost dan 25565 |
| MC_AUTH, MC_USERNAME | Pada server online pilih microsoft, isi akun bot dan ikuti petunjuk login terminal. Gunakan offline hanya di server uji tepercaya karena nama pemain bisa dipalsukan |
| PLAYERS | Nama pemain yang boleh memberi perintah, dipisahkan koma. Kosongkan untuk bermain mandiri tanpa perintah chat |
| AUTO_SURVIVAL | Bawaan true. Jika false, bot menunggu perintah saat masuk |
| AUTO_HUNT | Bawaan true. Jika false, bot tidak berburu meskipun pemain mengaktifkan survival |
| GROQ_API_KEY, GROQ_MODEL | Opsional. Pilih model yang mendukung output JSON. Simpan kunci di .env dan jangan bagikan folder .auth |

## Perilaku mandiri

- **Keselamatan.** Mencoba naik ke permukaan saat oksigen menipis, menjauh dari mob berbahaya yang dikenali, makan saat lapar atau terluka, dan memakai armor yang tersedia. Bot dapat melanjutkan tugas setelah ancaman berlalu.
- **Peralatan.** Mencari batang kayu, membuat papan, stik, meja crafting, dan beliung kayu. Bot menambang batu terbuka untuk membuat beliung, kapak, dan pedang batu. Pedang belum dipakai untuk melawan monster.
- **Makanan.** Menjaga persediaan sekitar tiga item. Bot memilih semak beri matang atau melon sebelum berburu sapi, domba, dan babi. Bot bisa membuat roti dari gandum yang sudah tersedia. Daging bisa dimakan mentah. Bot menghindari ayam mentah dan daging busuk.
- **Malam.** Membuat kasur jika ada tiga wol sewarna dan papan, lalu mencoba tidur di Overworld. Tidur di server multipemain mengikuti aturan server.
- **Eksplorasi.** Mencoba arah lain saat bahan tidak ditemukan. Target yang gagal dijangkau dilewati sementara. Saat alat dan stok makanan cukup, bot beristirahat. Jika tas penuh, kosongkan beberapa slot agar pengumpulan berlanjut.

Navigasi memakai mineflayer-pathfinder tanpa menggali jalan. Bot memakai mineflayer-tool untuk memilih alat,
mineflayer-auto-eat untuk memilih dan memakan makanan, serta mineflayer-armor-manager untuk armor.
Crafting, penempatan blok, dan tidur memakai API bawaan Mineflayer.

## Perintah chat

| Pesan | Respons |
| --- | --- |
| Aether survival | Mulai atau lanjutkan kerja mandiri |
| Aether ikut aku | Jeda kerja mandiri dan ikuti pengirim |
| Aether sini | Mendekat sekali lalu menunggu |
| Aether stop | Jeda kerja mandiri dan batalkan perintah pemain serta keputusan Groq tertunda. Refleks keselamatan tetap aktif |
| Aether status | Cek HP, makanan, dan aksi |
| Aether tas | Lihat isi inventaris |
| Aether bantuan | Tampilkan opsi |

Balasan terlihat di chat publik. Perintah gerak terbaru menggantikan perintah sebelumnya.
Hanya teks setelah sapaan Aether dari pemain yang diizinkan dan gagal dikenali lokal yang dikirim ke Groq.
Maksimal satu permintaan per 10 detik dengan batas waktu 6 detik. Groq tidak bisa mengaktifkan mode
survival, mengirim perintah server, atau menjalankan kode. Jika layanan gagal, bot menampilkan bantuan.

## Pengujian dan batasan

- `npm test` menguji keputusan, pembatalan tugas, dan simulasi crafting memakai resep Minecraft Java 1.16.5 dan 1.21.4.
- `npm run smoke` menjalankan server protokol simulasi di 127.0.0.1 port 25587. Tes memeriksa urutan spawn, makan, mulai menggali oak, berhenti, menunggu, dan lanjut.

Simulasi belum mencakup permainan penuh di server vanilla. Bot dapat gagal bertahan jika tidak ada sumber makanan,
terjebak medan, atau dikepung monster. Bot belum membangun rumah, memasak, atau mengelola peti.
