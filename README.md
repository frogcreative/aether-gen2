# Aether Gen 2 · v1.2.0

[Catatan patch](changelog.md)

Bot Mineflayer untuk Minecraft Java Edition. Aether mulai bekerja setelah masuk ke dunia Survival.
Pengambilan keputusan survival berjalan lokal setiap 500 ms. Groq bersifat opsional untuk menjawab percakapan dan menafsirkan permintaan pemain.

**Gunakan di dunia yang mengizinkan bot mengubah blok dan berburu.** Aether bisa menebang kayu,
menambang batu, memanen melon, mengambil barang, memasang meja atau kasur, dan berburu hewan.
Bot belum bisa membedakan bangunan, peternakan, barang, atau kasur pemain dari sumber daya bebas.
Untuk server bersama, mulai dengan `AUTO_SURVIVAL=false`, `AUTO_HUNT=false`, dan `AUTO_BUILD=false`.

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
| PLAYERS | Nama pemain dengan akses penuh, dipisahkan koma. Kosong berarti hanya akses publik |
| PUBLIC_CHAT | Default true. Isi false untuk membatasi chat ke PLAYERS |
| CHAT_DEBUG | Isi true untuk melihat nama pemanggil dan status penerimaan di terminal |
| AUTO_SURVIVAL | Bawaan true. Jika false, bot menunggu perintah saat masuk |
| AUTO_HUNT | Bawaan true. Jika false, bot tidak berburu meskipun pemain mengaktifkan survival |
| SMOOTH_FOLLOW | Bawaan true. Pilih false untuk selalu mengikuti pemain dengan Pathfinder |
| AUTO_DEFEND | Bawaan true. Bertahan dari mob jarak dekat saat mandiri atau mengikuti pemain |
| AUTO_BUILD | Bawaan true. Pilih false untuk menonaktifkan pembangunan pondok. Bot masih bisa memasang blok kerja |
| AUTO_FARM | Bawaan false. Nyalakan hanya jika bot boleh memanen tanaman di sekitar |
| AUTO_MINE | Bawaan false. Mengizinkan penggalian tangga dan cabang selama tugas besi atau berlian di Overworld |
| AUTO_DISCARD | Bawaan false. Saat tersisa kurang dari dua slot, bot boleh membuang satu tumpukan dirt, gravel, granite, andesite atau diorite biasa |
| PARKOUR | Bawaan false. Mengizinkan lompatan Pathfinder yang lebih berisiko |
| HUT_SIZE | Bawaan 3. Pilih 5 untuk memakai 55 papan dengan ruang dalam 3×3 pada pembangunan baru |
| GROQ_API_KEY, GROQ_MODEL | Opsional. Pilih model yang mendukung output JSON. Simpan kunci di .env dan jangan bagikan folder .auth |

## VPS Ubuntu atau Debian dengan ViaProxy

Contoh ini memakai akun Linux biasa dan ViaProxy yang sudah berjalan di VPS yang sama.
Pastikan ViaProxy mendukung klien 26.1 dan server tujuan 26.3. Atur alamat tujuan di ViaProxy.
Gunakan listener lokal agar port proxy tidak perlu dibuka ke internet.

```bash
sudo apt update
sudo apt install -y git tmux nano curl ca-certificates
# Lewati tiga baris berikut jika Node.js 24 sudah tersedia.
git clone --branch v0.40.3 --depth 1 https://github.com/nvm-sh/nvm.git "$HOME/.nvm"
. "$HOME/.nvm/nvm.sh"
nvm install 24
node -v
git clone https://github.com/frogcreative/aether-gen2.git
cd aether-gen2
npm ci
cp -n .env.example .env
chmod 600 .env
nano .env
```

Contoh untuk listener offline di loopback. Sesuaikan port dengan ViaProxy. Gunakan akun Microsoft jika listener mewajibkan autentikasi Microsoft.

```dotenv
MC_HOST=127.0.0.1
MC_PORT=25568
MC_VERSION=26.1
MC_AUTH=offline
MC_USERNAME=Aether
PLAYERS=NamaKamu
AUTO_SURVIVAL=false
```

`MC_VERSION=auto` mengaktifkan deteksi otomatis. Untuk mengunci protokol, gunakan versi klien yang didukung Mineflayer. Port 25568 hanya contoh. Jalankan `ss -ltn` untuk melihat port yang aktif. Bila server meminta login plugin, lihat bagian berikut.

```bash
tmux new -s aether
# Di dalam tmux
cd ~/aether-gen2
[ ! -s "$HOME/.nvm/nvm.sh" ] || . "$HOME/.nvm/nvm.sh"
npm start
```

Cari log `Protokol Minecraft Java: 26.1`. Coba `Aether status` dari akun pemain yang diizinkan, lalu `Aether survival` jika bot boleh mengubah dunia. Lepas sesi dengan Ctrl+B lalu D. Setelah SSH ulang, jalankan `tmux attach -t aether`. Ctrl+C menghentikan bot. Setelah reboot VPS, jalankan ulang ViaProxy dan bot.
Untuk memperbarui instalasi, hentikan bot lalu jalankan `git pull --ff-only`, `npm ci`, dan `npm start` di folder repo. Pertahankan file `.env` lama.

## Login plugin server dan dialog

`MC_AUTH` mengatur koneksi Minecraft. Jika server memakai plugin seperti AuthMe, tambahkan sandi **khusus akun bot di server tersebut** ke `.env` lokal. Jangan memakai sandi Microsoft, membagikan `.env`, atau menaruh sandi di aturan dialog. Server bisa mencatat perintah dan koneksi offline bisa tidak terenkripsi.

```dotenv
SERVER_PASSWORD=
SERVER_REGISTER=true
SERVER_AUTH_SUCCESS=
SERVER_DIALOGS='[]'
```

- Isi `SERVER_PASSWORD` dengan 1–44 karakter ASCII tanpa spasi untuk mengaktifkan fitur. Gunakan tanda kutip jika sandi berisi `#`. Kosongkan untuk server tanpa autentikasi tambahan.
- Aether menunggu petunjuk server yang memuat `/register` atau `/login`. Bot mengirim `/register <pw> <pw>` atau `/login <pw>` sesuai petunjuk, masing-masing paling banyak sekali per koneksi. `SERVER_REGISTER=false` menonaktifkan pendaftaran baru.
- Bot mengabaikan chat pemain untuk autentikasi. Beberapa server lama mengirim petunjuk sebagai chat biasa sehingga tidak terdeteksi. Aether menunda survival sampai melihat pesan sukses seperti `Login berhasil!` atau `Successfully logged in!`. Jika server punya format lain, isi `SERVER_AUTH_SUCCESS` dengan teks sukses lengkap tanpa kode warna. Jika sandi ditolak, periksa konfigurasi lalu sambungkan ulang.
- Untuk server baru, mulai dengan aturan kosong dan lihat terminal. Sesuaikan judul, item, slot, dan teks dengan server. Saat mengganti server, ganti juga sandi dan aturan.

Contoh satu baris di `.env` untuk GUI dan permintaan bahasa berikutnya:

```dotenv
SERVER_DIALOGS='[{"source":"menu","match":"Pilih Mode","slot":13,"item":"grass_block"},{"source":"system","match":"Pilih bahasa","reply":"/lang id"}]'
```

Setiap aturan berlaku sekali per koneksi. Teks harus cocok penuh, dengan perbedaan kapitalisasi, warna, dan spasi diabaikan.

| Sumber | Nilai yang dicocokkan oleh `match` | Respons |
| --- | --- | --- |
| `players` | Lihat username yang diterima bot, termasuk titik di awal nama Bedrock |
| `menu` | Judul menu | Klik kiri `slot` mulai dari 0 jika `item` cocok dengan ID atau label. Slot inventaris pemain dikecualikan |
| `anvil` | Judul anvil | `input` mengisi teks. Gunakan terminal untuk memilih hasil jika perlu |
| `sign` | Teks awal sisi papan yang dibuka | `input` mengisi satu baris hingga 45 karakter. Gunakan terminal untuk papan kosong |
| `system`, `game_info`, `title`, `subtitle` | Pesan sistem, action bar, judul, atau subjudul | `reply` mengirim teks atau perintah server |
| `dialog` | Judul dialog Java yang tersedia atau label ID di terminal | `reply` mengirim teks atau perintah yang didukung server. Tombol khusus dan formulir native kompleks belum didukung |

Contoh isian otomatis:

```dotenv
SERVER_DIALOGS='[{"source":"anvil","match":"Nama profil","input":"Aether"},{"source":"sign","match":"Nama tim","input":"Birch"}]'
```

### Kontrol terminal lokal

Saat menjalankan `npm start` di terminal interaktif, Aether menampilkan slot dan menunda pekerjaan jika menemukan GUI yang memerlukan keputusan. Gunakan perintah berikut di terminal, bukan di chat Minecraft.

| Perintah | Fungsi |
| --- | --- |
| `players` | Lihat username yang diterima bot, termasuk titik di awal nama Bedrock |
| `menu` | Tampilkan ulang daftar slot dan item |
| `pilih 13` | Klik kiri slot 13 |
| `isi Birch` | Isi anvil atau sign yang sedang aktif |
| `jawab /lang id` | Kirim perintah atau teks, yang bisa terlihat publik. Jangan masukkan sandi di sini |
| `tutup` | Tutup menu inventaris |
| `lanjut` | Lepas jeda lokal jika autentikasi atau dialog sudah selesai. Perintah ini tidak melakukan login dan tidak menutup menu inventaris |

## Perilaku mandiri

- **Keselamatan.** Mencoba naik ke permukaan saat oksigen menipis, menjauh dari mob berbahaya yang dikenali, makan saat lapar atau terluka, dan memakai armor yang tersedia. Bot dapat melanjutkan tugas setelah ancaman berlalu.
- **Peralatan.** Mencari batang kayu, membuat papan, stik, meja crafting, dan beliung kayu. Bot menambang batu terbuka untuk membuat beliung, kapak, dan pedang batu. Jika punya pedang, minimal 14 HP dan 10 poin makanan, bot bisa menghadapi satu zombie, husk, drowned, atau zombie villager dalam jarak 2,9 blok.
- **Makanan.** Menjaga persediaan sekitar tiga item. Bot memilih semak beri matang atau melon sebelum berburu sapi, domba, dan babi. Bot bisa membuat roti dari gandum yang sudah tersedia. Daging bisa dimakan mentah. Bot menghindari ayam mentah dan daging busuk.
- **Malam.** Membuat kasur jika ada tiga wol sewarna dan papan, lalu mencoba tidur di Overworld. Tidur di server multipemain mengikuti aturan server.
- **Eksplorasi.** Mencoba arah lain saat bahan tidak ditemukan. Target yang gagal dijangkau dilewati sementara. Bot beristirahat ketika kebutuhan dan pekerjaan lokal selesai.

## Setelah punya peralatan batu

- **Pondok.** Aether mencari tanah datar di Overworld dan memakai 23 papan untuk pondok 3×3 beratap dengan pintu masuk terbuka. Saat malam tanpa kasur, bot mencoba pulang jika jarak di bawah 32 blok dan makanan di atas 16 poin.
- **Furnace.** Jika membawa daging atau bijih besi, bot mencoba membuat furnace dari delapan cobblestone. Bot memasak satu item per proses dengan batu bara, arang, atau papan. Jika lapar, Aether tetap bisa makan daging mentah yang aman.
- **Bijih.** Bot mencari bijih besi terlihat dalam 16 blok. Dengan tiga ingot besi dan dua stik, bot bisa membuat beliung besi lalu menambang bijih berlian terlihat. Lihat opsi terowongan di bawah.
- **Kebun.** Saat stok makanan menipis dan tersedia benih, bot dapat memanen dan mencoba menanam ulang gandum, wortel, atau kentang matang di lahan yang sudah ada. Bot juga bisa membuat cangkul dan mengolah lahan di samping air. Perintah berhenti atau bahaya bisa memutus proses sebelum penanaman ulang.
- **Peti.** Di sekitar pondok, bot bisa membuat peti untuk menitipkan tanah, kerikil, batuan tertentu, kulit, dan kelebihan cobblestone. Bot masih butuh ruang inventaris untuk crafting.

Bot menyimpan posisi pondok, lokasi pembangunan, furnace, peti, proses peleburan, dan lokasi gagal terakhir di `.aether/` per alamat server, port, nama bot, dan dimensi. Bot hanya membuka peti dan furnace pada posisi yang dicatat saat memasang blok tersebut. Jika dunia direset pada alamat yang sama, pindahkan folder memori lama sebelum menjalankan bot karena koordinat dapat dipakai ulang.

## Navigasi

Untuk mengikuti pemain di medan datar hingga delapan blok, [mineflayer-movement](https://github.com/firejoust/mineflayer-movement) memilih arah dengan raycast. Bila jalur berisiko, bot macet, atau perjalanan lebih jauh, Pathfinder mengambil alih. Bot memakai mineflayer-pathfinder tanpa menggali jalan. Bot memakai mineflayer-tool untuk memilih alat,
mineflayer-auto-eat untuk memilih dan memakan makanan, serta mineflayer-armor-manager untuk armor.
Crafting, penempatan blok, dan tidur memakai API bawaan Mineflayer.

## Perintah chat

Semua pemain bisa memanggil Aether secara default, termasuk jika `PLAYERS=` kosong. Sebut Aether atau username bot di dalam pesan, misalnya `halo @Aether kamu siapa?` atau `follow me aether`. Bot mengabaikan obrolan tanpa panggilan. Pemain umum bisa mengobrol, mengatur profil sendiri, meminta bantuan, mengecek status, memanggil, mengikuti dan menghentikan bot. Mereka tidak bisa membatalkan tugas pengumpulan aktif.

Untuk pengumpulan barang, tas, pulang dan mengaktifkan kembali survival setelah stop, tambahkan nama pemilik ke `PLAYERS`. Cek dengan mengetik `players` di terminal bot. Untuk pengirim `[MEMBER] .Steve: ikuti aku aether`, gunakan `PLAYERS=.Steve` lalu restart. Nama `.Steve` dan `Steve` berbeda. `PLAYERS=*` memberikan akses penuh ke semua orang. Gunakan hanya di server tepercaya karena sebagian server mengirim nama sebagai teks biasa.

Jika bot diam, aktifkan `CHAT_DEBUG=true` dan restart. Jika tertahan login atau menu, selesaikan langkah tersebut dulu. Gunakan `lanjut` di terminal hanya jika sudah berhasil login dan dialog selesai.

| Pesan | Respons |
| --- | --- |
| Aether cariin gw 10 iron | Cari sepuluh ingot besi dan antar |
| Aether cari 2 berlian | Cari dua berlian |
| Aether ambil 32 batu | Cari 32 cobblestone |
| Aether panggil aku Asep | Simpan nama panggilan untuk sapaan |
| Aether gaya formal | Ubah sapaan. Gunakan gaya santai untuk kembali |
| Aether halo | Sapa bot |
| Aether riwayat | Tampilkan jumlah tugas dan hasil terakhir di chat publik |
| Aether lupakan aku | Hapus profil lokal di dimensi ini |
| Aether survival | Mulai atau lanjutkan kerja mandiri |
| Aether pulang | Kembali ke pondok yang sudah selesai lalu menunggu |
| Aether ikut aku | Jeda kerja mandiri dan ikuti pengirim |
| Aether sini | Mendekat sekali lalu menunggu |
| Aether stop | Jeda kerja mandiri dan batalkan perintah pemain serta keputusan Groq tertunda. Refleks keselamatan tetap aktif |
| Aether status | Cek HP, makanan, dan aksi |
| Aether tas | Lihat isi inventaris |
| Aether bantuan | Tampilkan opsi |

Balasan terlihat di chat publik. Perintah gerak terbaru menggantikan perintah sebelumnya.

## Tugas pengumpulan

Satu tugas aktif per bot, sebanyak 1–64 item. Perintah gerak atau tugas baru membatalkan tugas lama.
Bot memeriksa inventaris dan peti yang tercatat, lalu mencari bahan dan membuat alat. Jika bahan cukup, bot mencoba kembali dan menjatuhkan item di dekat peminta. Pemain lain bisa mengambilnya. Status selesai berarti barang dijatuhkan. Jika pemain hilang dari jangkauan, bot mencoba kembali ke titik awal tugas. Batas tugas 30 menit dan bot bisa menyerah lebih awal setelah berulang kali buntu. Kematian atau putus koneksi membatalkan tugas.

**Uji AUTO_MINE di salinan dunia sendiri.** Bot memeriksa blok sekitar, tetapi lava, runtuhan, dan kehilangan barang tetap mungkin. Pencarian dimulai dari posisi bot, turun ke arah +X hingga 128 langkah per rute, lalu mencoba dua cabang sepanjang enam blok. Bot mencoba memasang obor yang tersedia setiap tujuh langkah. Bawa makanan, bahan bakar, kayu, dan alat cadangan. Rute bisa berakhir tanpa menemukan bijih.

Hotbar mengutamakan pedang, beliung dan kapak di tiga slot pertama. Bot mencoba memakai beliung cadangan bila daya tahan tinggal lima atau kurang. Pertahanan menggunakan perhitungan cooldown dari mineflayer-pvp. Bot mencoba serangan saat melompat, langkah samping dan perisai jika tersedia. Tidak ada jaminan serangan kritis.

## Groq dan privasi

Jika kunci diisi, bot mengirim sapaan, pertanyaan dan permintaan yang belum dikenal ke Groq bersama aksi bot saat ini. Panggilan publik memakai kuota pemilik kunci. Perintah pasti seperti `Aether sini` tetap diproses lokal. Tugas yang buntu juga bisa meminta satu saran terbatas untuk melanjutkan, kembali, atau berhenti. Permintaan pemulihan hanya berisi jenis item, jumlah, dan jumlah percobaan. Preferensi serta ringkasan hasil tugas disimpan dalam folder lokal `.aether/`.

Jeda permintaan chat AI 5 detik per pemain dan 2 detik untuk seluruh server. Batas waktu respons 10 detik. Groq tidak bisa mengaktifkan mode
survival, mengirim perintah server, atau menjalankan kode. Jika layanan gagal, bot memberi tahu pemain.

## Pengujian dan batasan

- `npm test` menguji keputusan, pembatalan tugas, dan simulasi crafting memakai resep Minecraft Java 1.16.5 dan 1.21.4.
- `npm run smoke` menjalankan server protokol simulasi di 127.0.0.1 port 25587. Tes memeriksa urutan spawn, pendaftaran, login, klik menu, makan, mulai menggali oak, berhenti, menunggu, dan lanjut.

Simulasi belum mencakup permainan penuh di server vanilla. Bot dapat gagal bertahan jika tidak ada sumber makanan,
terjebak medan, atau dikepung monster. Pondok memiliki bukaan tanpa pintu dan tidak menjamin perlindungan dari mob.
