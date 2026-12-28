# Aether Gen 2

Bot Mineflayer untuk Minecraft Java Edition. Aether memilih aksi lokal setiap 500 ms.
Saat mob berbahaya yang dikenali mendekat dalam 7 blok, bot mencoba menjauh.
Saat makanan ≤16/20, bot mencari makanan siap santap di inventaris.
Setelah aman, bot kembali mengerjakan perintah terakhir atau menunggu jika pemain belum terlihat.
Navigasi tidak menggali atau memasang blok. Bot belum bisa mencari bahan atau membuat alat.

## Menjalankan

Gunakan Node.js 22.9+ (disarankan 24) dan server yang mengizinkan bot.

```sh
npm ci
cp .env.example .env
# Edit .env sebelum menjalankan
npm test
npm start
```

- Isi MC_HOST dan MC_PORT. Untuk server online, gunakan MC_AUTH=microsoft dan MC_USERNAME akun bot, lalu ikuti petunjuk login terminal. Mode offline hanya untuk server uji tepercaya karena nama pemain bisa dipalsukan.
- Isi PLAYERS dengan nama pemain yang boleh memberi perintah, dipisahkan koma. Perintah gerak terbaru menggantikan perintah sebelumnya. Balasan terlihat di chat publik.
- Opsional, isi GROQ_API_KEY dan pilih GROQ_MODEL yang mendukung JSON. Jangan commit .env atau .auth.

## Contoh chat

| Pesan | Respons |
| --- | --- |
| Aether ikut aku | Terus mengikuti pengirim |
| Aether sini | Mendekat sekali |
| Aether stop | Batalkan perintah pemain, termasuk keputusan Groq yang tertunda. Refleks bertahan hidup tetap aktif |
| Aether status | Cek HP, makanan, dan aksi |
| Aether tas | Lihat isi inventaris |
| Aether bantuan | Tampilkan opsi |

Hanya teks setelah sapaan Aether dari pemain yang diizinkan dan gagal dikenali lokal yang dikirim ke Groq. Maksimal satu permintaan per 10 detik, batas waktu 6 detik. Groq hanya memilih salah satu aksi di atas. Jika tidak yakin, layanan gagal, atau kunci kosong, bot menampilkan bantuan. Bot tidak menjalankan kode atau perintah server buatan model.
