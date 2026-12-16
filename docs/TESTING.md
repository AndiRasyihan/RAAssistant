# RA Assistant – checklist pengujian (QA)

Versi: **0.2.7** · Diuji: 17 Des 2026 · Windows 11 Home 26300 · laptop pengembang (1920×1080).

Status: ✅ lulus · ⚠️ lulus dengan catatan · ❌ gagal · ⏭️ belum diuji di putaran ini (lulus di putaran sebelumnya).

## Otomatis

| Perintah | Cakupan | Hasil |
| --- | --- | --- |
| `npm test` | 35 unit test: jadwal sholat vs **jadwal resmi Kemenag** (Jakarta & Makassar, 4 musim), urutan waktu & Imsak, kota bawaan, Hijriah; libur nasional 2026 vs SKB 3 Menteri; iCal (all-day, batal, link rapat, RRULE mingguan); OTP (ID/EN) & bukan-OTP; parsing notifikasi; hapus clipboard saat reboot; teks mirip OTP tidak disimpan; parsing LRC; pembersihan judul YouTube & kueri lirik; agregasi waktu layar (tengah malam, kunci/tidur, gabung aplikasi, pangkas 14 hari); parser sesi Copilot (ask_user, izin, baris terpotong, JSON rusak); jenis perangkat Bluetooth dari class-of-device/kategori/nama (headphone, TWS, speaker, mouse, keyboard, stik game, ponsel, BLE); jenis PnP & pengabaian HID Bluetooth/disk internal; diff + ringkas satu notifikasi per colokan (huruf drive, kabel charge-only); jenis koneksi monitor (HDMI, DP/USB‑C, internal); parsing `netsh wlan` (tersambung, terputus, fallback nama profil) ; pengawas CPU (lonjakan berkelanjutan saja, sekali lapor, proses hilang dilupakan) | ✅ 35/35 |
| `npm run qa:lifecycle` | Island bertahan dari WM_CLOSE (Alt+F4 / "End task"), renderer dimatikan paksa, peluncuran kedua (tetap 1 instance), menutup jendela Pengaturan; **tanpa tombol taskbar** saat mulai, saat island difokus (mengetik), setelah dibuat ulang & setelah peluncuran kedua; versi terpasang yang memegang island (bukan salinan dev); tidak ada task logon lama | ✅ 13/13 versi terpasang (0.2.2 lama: 8/13 → bug terdeteksi) |
| `RA Assistant.exe --qa-stress` (saat RA berjalan) | 2.700 notifikasi/OSD/status agen, ganti bahasa ×2; mencatat memori & jumlah listener ke `events.log` | ✅ tanpa kebocoran (lihat bawah) |
| `npm run qa:perf` (`--qa-perf`) | CPU island/GPU/main per keadaan (ringkas, 10 tab, agen sibuk, badai notifikasi, animasi perangkat); gagal bila > anggaran (island 20 %, GPU 10 %, main 10 % satu core) atau ada RUNAWAY di `perf.log` | ✅ 17/17 versi terpasang 0.2.5 (ringkas 0,3 %, notch 0,4 %, puncak animasi perangkat 11,5 %) |
| `RA Assistant.exe --qa-profile` | Profil CPU 15 dtk main + island, fungsi terpanas ke `perf.log` | ✅ |
| `RA Assistant.exe --qa-devices` | Memutar 11 animasi perangkat dan menyimpan bingkainya ke `%TEMP%\ra_dv` (bisa saat layar terkunci) | ✅ 11/11 (dev & terpasang) |
| `RA Assistant.exe --qa-tabs` | Membuka semua tab island satu per satu, bingkai ke `%TEMP%\ra_tabs` | ✅ 10/10 tab tampil dengan data |
| `RA Assistant.exe --qa-settings=<bagian>[:end]` | Membuka bagian Pengaturan & menyimpan tangkapan ke `%TEMP%\ra_settings.png` | ✅ |

## Bug yang ditemukan & diperbaiki di putaran ini

| # | Bug | Perbaikan |
| --- | --- | --- |
| 1 | **Notch hilang** padahal proses RA masih jalan: jendela island bisa ditutup (Alt+F4 saat mengetik di island, "End task", WM_CLOSE) dan tidak pernah dibuat ulang; setelahnya error "Object has been destroyed" tiap 120 ms | Island menolak ditutup; dibuat ulang otomatis bila tertutup/crash/hang; watchdog 15 dtk; membuka RA lagi memunculkan island; semua kejadian dicatat di `events.log` |
| 2 | Setelah ganti bahasa, semua tombol tab terpasang dua kali (mis. **+1 gelas menambah 2**) | Island dimuat ulang bersih saat bahasa berganti |
| 3 | Waktu **Terbit 2–3 menit terlambat** & Dhuha 1 menit lebih awal dibanding Kemenag | Ihtiyath disetel ulang; semua waktu kini ≤1 menit dari Kemenag, Maghrib tidak pernah lebih awal |
| 4 | Waktu layar: setelah bangun dari sleep, waktu di layar kunci dihitung "aktif"; "mulai" bisa tercatat saat layar terkunci | Status terkunci diingat melewati sleep; jam mulai hanya dari pemakaian nyata |
| 5 | Autostart **ON** di pengaturan tetapi pintasan Startup hilang → RA tidak ikut menyala saat Windows mulai | Versi terpasang menyinkronkan pintasan Startup dengan pengaturan setiap kali dibuka |
| 6 | Animasi (running text, mata maskot, equalizer) tetap berjalan saat island tersembunyi/mengecil → CPU terbuang | Animasi dijeda saat tidak terlihat |
| 7 | Island ikut memperbarui UI setiap kali log agen berubah walau isinya sama | Pembaruan agen hanya dikirim bila ada yang berubah |
| 9 | Animasi terus-menerus (pendar tema, spinner, titik berpikir, kedip mata) digambar ulang 60×/detik tanpa GPU → renderer ±1,9 % CPU | Animasi latar kini bertahap 6–12 fps; renderer turun ke ±0,8 % |
| 8 | Island bisa "macet terbuka" setelah mengetik/menyeret di luar island; File Explorer selebar layar dianggap layar penuh | (perubahan tertunda yang sudah ada, diperiksa & di-commit) |

### Putaran 0.2.1–0.2.2

| # | Bug | Perbaikan |
| --- | --- | --- |
| 10 | Island muncul di **taskbar** setiap kali mengetik di island (Electron `setFocusable(true)` memanggil `SetSkipTaskbar(false)`), lalu "Close window" dari taskbar menargetkannya | `skipTaskbar` dipasang ulang setelah setiap perubahan fokus |
| 11 | Tombol "Keluar" di Pengaturan langsung menutup RA tanpa konfirmasi | Konfirmasi Keluar/Batal (default Batal); sumber keluar dicatat; `app.quit()` dari jalur lain ditolak (logoff/shutdown tetap boleh) |
| 12 | `Get-PnpDeviceProperty` dengan array InstanceId mengembalikan ID yang tertukar → status Bluetooth bisa salah perangkat | Dipanggil lewat pipeline (pemetaan benar) |
| 13 | Notifikasi pendek yang antre saat panel terbuka tampil basi beberapa menit kemudian | Notifikasi perangkat kedaluwarsa setelah 12 dtk & tidak ditahan saat Fokus/Rapat |
| 14 | Saat Wi‑Fi putus, notifikasi "Internet terputus" bertumpuk dengan animasi Wi‑Fi | Notifikasi internet ditunda 4,5 dtk & dilewati bila animasi Wi‑Fi baru saja tampil |

### Putaran 0.2.3

| # | Bug | Perbaikan |
| --- | --- | --- |
| 15 | Island **masih muncul di taskbar** (perbaikan 0.2.1 belum cukup): `skipTaskbar` Electron hanya memakai `ITaskbarList::DeleteTab`, yang bisa dikembalikan Explorer | Island, pil timer & overlay lirik kini *tool window* (`WS_EX_TOOLWINDOW`), sehingga Windows tidak pernah memberinya tombol taskbar / Alt+Tab |
| 16 | Task Scheduler lama "RA Assistant AutoStart" (dari versi kode sumber awal) menjalankan **salinan dev** saat logon; versi terpasang lalu keluar diam-diam sebagai instance kedua → "aplikasinya hilang" | Task dihapus; versi terpasang menghapusnya otomatis bila masih ada; instance kedua & setiap keluar proses kini tercatat di `events.log` |

### Putaran 0.2.4 (laporan: "tiba-tiba berat, CPU 30–50%")

Diuji ulang: semua tab, badai notifikasi, animasi perangkat, agen sibuk, Wi‑Fi putus-sambung, badai event perangkat (ISO pasang/lepas tiap 1,3 dtk), dan **2× sleep→bangun sungguhan** (Modern Standby) dengan profiler CPU sesudah bangun. Lonjakan 30–50 % tidak muncul lagi di pengujian; JS main & island 99 % idle sesudah bangun. Perbaikan defensif + pengawas:

| # | Temuan | Perbaikan |
| --- | --- | --- |
| 17 | Teks berjalan (`.mqi`) satu-satunya animasi terus-menerus 60 fps; tanpa GPU tiap frame menyusun ulang seluruh jendela transparan — bisa berjalan berjam-jam (lirik / langkah agen panjang) | Teks berjalan 2× bolak-balik lalu berhenti; jalan lagi saat isi berubah |
| 18 | Animasi tetap jalan saat layar terkunci / standby, lalu bertumpuk dengan pemindaian perangkat & jaringan saat bangun | Semua animasi dijeda saat terkunci/standby, lanjut 3 dtk setelah bangun |
| 19 | Wi‑Fi putus-sambung setelah bangun (7× per menit di `events.log`) memicu animasi berulang | Maks. 3 notifikasi Wi‑Fi per menit, sisanya dicatat |
| 20 | Sesi Copilot panjang (hingga 61 MB) dibaca penuh saat mulai (±0,4 dtk CPU & memori per sesi) | Pembacaan awal hanya 3 MB terakhir |
| 21 | Tidak ada data saat lonjakan terjadi (aplikasi di-"End task") | **Pengawas CPU bawaan**: tiap 10 dtk mengukur main, renderer per jendela, GPU & helper PowerShell; bila >15 % satu core selama 30 dtk → `perf.log` (pesan helper, IPC, state, animasi aktif island) + mitigasi aman (helper dimulai ulang, animasi island dijeda lalu island dimuat ulang, GPU → island dibuat ulang) |

### Putaran 0.2.5

Uji beban campuran 30 menit di 0.2.4 (versi terpasang): pengawas CPU yang baru menangkap renderer island naik pelan sampai **15–20 % satu core** dalam mode notch browser, tanpa pemicu apa pun (lihat `perf.log`: 5 teks berjalan + glow tema tetap jalan).

| # | Temuan | Perbaikan |
| --- | --- | --- |
| 22 | Teks berjalan di panel tab yang **tertutup**, tab tidak aktif dan kotak toast kosong tetap beranimasi; tanpa GPU tiap frame menggambar ulang jendela transparan 760×560 | Semua animasi yang tak terlihat dijeda (panel tertutup, tab non-aktif, toast kosong, bar ringkas di bawah toast/panel, glow saat notch) |
| — | Hasil | Island ringkas **4–5,6 % → 0,3 %**, notch browser **17–20 % → 0,4 %**, animasi perangkat 14,7 % → 11,5 % satu core; `qa:perf` kini punya kasus "notch browser" (0 animasi, ≤4 %). Uji beban campuran 30 menit di versi terpasang (demo perangkat, semua tab, fokus, peluncuran kedua, Wi‑Fi putus-sambung ×3, badai event perangkat 60 dtk): rata-rata **0,41 %** CPU total (0.2.4: 1,12 %), puncak 1,58 %, tidak ada proses >5 % CPU total, 0 RUNAWAY |

### Putaran 0.2.6 (malam, otomatis)

| # | Bug (laporan) | Penyebab | Perbaikan & uji |
| --- | --- | --- | --- |
| 23 | Hover membuka island tapi **isi panel kosong**; tooltip tab salah ikon | Musik + glow tema + kedip mata membuat island ±17 % satu core → pengawas perf menjeda *semua* animasi, termasuk fade-in panel yang membeku di opacity 0, lalu memuat ulang island berulang. Tooltip bawaan meleset di jendela transparan ber-zoom | Jeda hanya animasi tak berujung (dibatalkan saat panel dibuka), reload maks. 1×/30 mnt, fade-in tak pernah dari 0; tooltip sendiri. Biaya island saat musik 11–17 % → ±4–5 % satu core. `qa:ui`: semua tab berisi (normal / saat calm / saat asleep), tooltip = nama tab |
| 24 | **Adzan berbunyi tiba-tiba** di luar waktu | `adzan` disimpan sebagai state; setiap island dibuat ulang (crash, reload perf, ganti bahasa) state lama diputar lagi | Tidak diputar ulang saat boot; permintaan >20 dtk diabaikan; logika "jatuh tempo" diuji (tidak telat setelah sleep, tidak di antara waktu sholat). `qa:ui`: island dibuat ulang → adzan tidak berbunyi |
| 25 | Pertanyaan agen hanya tampil **"ask user"** | Copilot kini memakai `ask_user` terstruktur (`message` + `requestedSchema`) | Parser membaca pesan + pilihan (enum/oneOf/boolean); format lama tetap didukung. Unit test + `qa:ui` |
| 26 | **"+1 gelas" tidak bisa diklik**, island malah terbuka | Hover membuka panel setelah 160 ms; pengecualian hanya untuk toast pertanyaan agen | Selama toast tampil, hover tidak membuka panel (dibuka setelah toast selesai). `qa:ui`: hover → tidak terbuka, tombol terkena klik |
| 27 | Agenda di **tanggal selain hari ini** bermasalah | Form tambah mengabaikan tanggal yang dipilih (hanya hari ini…+6); agenda >35 hari tidak pernah ditampilkan | Input tanggal mengikuti pilihan; semua agenda lokal −62…+400 hari ditampilkan. `qa:ui`: tambah 10 hari lagi 09:30 → tersimpan & tampil; 50 hari lagi tampil |
| 28 | **Ikon tak terlihat** (speaker OSD hitam di atas hitam), "semuanya" | SVG tanpa `fill` jatuh ke hitam; teks `#fff` di atas aksen terang; aksen/merah/kuning/biru hardcode di tema Embun; `--muted` kurang di Laguna; sampul terang di Warna Sampul; mata maskot gelap | Ikon mewarisi `currentColor`; token turunan per tema (`--on-accent`, `--accent-ink`, `--muted`, `--danger/warn/info-ink`), warna mata disesuaikan, tint sampul lebih gelap. **Audit otomatis** 5 tema × 7 aksen × pil/notch × 5 sampul × 7 warna mata atas ringkas/OSD/toast/perangkat/pertanyaan/semua tab + Pengaturan × 7 aksen → 0 gagal (teks ≥4,5:1, ikon ≥3:1) |
| 29 | Belum ada **notifikasi pembaruan** | — | Cek GitHub Releases (mulai + 6 jam, diam saat offline); island + tray + Pengaturan › Tentang; Perbarui (SHA-512 dari `latest.yml`, pasang senyap, buka lagi) / Nanti / Lewati. `qa-update.js` dengan rilis palsu lokal 0.2.7: notifikasi → pasang → v0.2.7 berjalan ✅ 4/4 |

Ringan (versi terpasang, 15 mnt beban ringan: demo perangkat, semua tab, fokus, peluncuran kedua): CPU total rata-rata **0,73 %** (0.2.5: 1,43–1,5 %), puncak 1,59 %, tidak ada proses >5 %; memori privat 270 MB (0.2.5: 269 MB). `qa:perf` 18/18: ringkas 12,4 % → 3,5 %, ringkas+musik 11,4 % → 4,6 % satu core.

Belum diuji fisik (tanpa interaksi pengguna): klik mouse sungguhan, suara adzan sungguhan, sleep fisik.

### Putaran 0.2.7 ("animasi maskot & loading makin patah-patah")

Penyebab: demi hemat CPU (0.2.4–0.2.6) semua animasi berulang dibuat bertahap 2–8 fps, di atas komposisi perangkat lunak (tanpa GPU), sehingga setiap frame menggambar ulang seluruh jendela island.

Diukur di versi terpasang dengan `--qa-fps` (frame berbeda per detik lewat capturePage, CPU % satu core):

| Mode | Spinner agen | Maskot menari + equalizer | Catatan |
| --- | --- | --- | --- |
| 0.2.6 (bertahap) | 7,6–9 fps · 6 % | 12–19 fps · 9–11 % | patah-patah |
| GPU dinyalakan | 30 fps · island 12 % + GPU 10 % | 52 fps · GPU 13 % | +90 MB RAM proses GPU → **ditolak** |
| **0.2.7 Halus** (bawaan) | **30 fps** · 9–11 % | **30 fps** · 14 % | 30 dtk setelah ada perubahan / saat kursor di island |
| 0.2.7 Halus, island tenang | 15 fps · 7 % | 30 fps saat musik berganti | otomatis setelah 30 dtk tanpa perubahan |
| 0.2.7 Hemat (opsional) | 9 fps · 6 % | 19 fps · 11 % | *Pengaturan → Tampilan → Animasi* |

Caranya: semua animasi berulang berjalan pada satu kisi frame bersama (1/30 dtk, saat tenang 1/15 dtk) sehingga perubahannya jatuh di frame yang sama; equalizer memakai `transform` (tanpa relayout); teks berjalan ikut kisi itu; pengawas perf baru bertindak di island bila >25 % (animasi terlihat tidak lagi dijeda). Hasil pemakaian normal (agen bekerja terus, island tenang): **0,94 % CPU total**, memori Electron 181 MB + 1 helper 143 MB. `qa:perf` 18/18, `qa:ui` 13/13 (juga memperbaiki teks waktu sholat yang sudah lewat: dulu dipudarkan → kontras kurang), `qa:lifecycle` 13/13, `npm test` 39/39.

## Ketahanan & sumber daya (versi terpasang)

| Item | Hasil |
| --- | --- |
| Memori saat diam | ±170 MB private (RA Assistant.exe + helper) ✅ |
| CPU saat diam | main 0,02–0,05 %, helper PowerShell 0,06–0,08 %, renderer ±0,6–0,8 % (sebelumnya ±1,9 %) dengan tema Pendar Sampul + agen Copilot aktif; tetap sama setelah fitur animasi perangkat (event-driven, scan hanya saat ada perubahan) ✅ |
| Stres 2.700 event ×3 putaran + 3× demo perangkat | renderer stabil ±180 MB setelah pemanasan, heap main 7 MB, listener bus tetap 32, handler IPC tetap 71 ✅ |
| Dengar (Whisper) | Hanya hidup saat mendengarkan (±0,6–1 GB), dilepas saat berhenti ✅ |

## Installer (.exe)

| Item | Hasil |
| --- | --- |
| Build `npm run dist` → `dist\RA Assistant Setup 0.2.5.exe` (±109 MB, x64, NSIS, per-user, tanpa admin) | ✅ |
| Pasang (biasa & `/S`), pintasan Start Menu + Desktop → `RA Assistant.exe` | ✅ |
| Pintasan lama versi dev (`electron.exe <folder>`) diarahkan ulang; hanya satu RA yang jalan | ✅ |
| Aplikasi terpasang: island, Pengaturan, tab Ibadah (cocok Kemenag hari itu), Minum, ganti bahasa, helper PowerShell dari `app.asar.unpacked`, transkripsi Dengar, pembuatan `.vsix` ekstensi editor | ✅ |
| Pasang ulang di atas versi lama (upgrade) | ✅ |
| Copot saat RA sedang jalan: proses dihentikan, folder program, 3 pintasan & entri registry hilang; data pengguna dihapus hanya bila dijawab "Ya" | ✅ |
| Tanda tangan digital | ⚠️ tidak ada (SmartScreen akan memperingatkan) |

## Fitur (manual)

| Fitur | Status | Catatan |
| --- | --- | --- |
| Island tampil, hover membuka, notch di browser hanya terbuka bila kursor diam di notch | ✅ | |
| Musik: SMTC, kontrol, lirik (Spotify & YouTube di browser), thumbnail video | ✅ | Lirik bergantung pada ketersediaan di LRCLIB |
| Ibadah: jadwal offline, hitung mundur | ✅ | Adzan & jeda musik ⏭️ |
| Minum: +1/−1 tepat satu gelas | ✅ | |
| Agen: status Copilot, kartu pertanyaan, jawab dari notch | ⏭️ | Diuji di putaran sebelumnya |
| Tangkap: screenshot, ikutkan notch | ⏭️ | |
| Dengar (mik/audio sistem), Salin | ✅ | Mik laptop sempat dibisukan di Windows |
| Waktu layar | ✅ | via unit test + tab Layar |
| Rak & Ponsel | ⏭️ | Ponsel hanya di jaringan Wi‑Fi **Pribadi** |
| Hari ini, cuaca, iCal | ⏭️ / ✅ (parser) | |
| Animasi charger dicolok/dicabut | ✅ | Diuji fisik di versi terpasang (`device charger off/on 98%`) |
| Animasi Wi‑Fi putus/tersambung (nama + sinyal) | ✅ | `netsh wlan disconnect/connect` di versi terpasang; tanpa notifikasi internet ganda |
| Animasi Bluetooth (headphone + baterai) | ✅ | Diuji fisik: headphone diputus & disambung lagi |
| Animasi USB dicolok/dicabut | ✅ | Diuji fisik dengan keyboard USB; flashdisk/ponsel/kamera via unit test |
| Animasi monitor eksternal (HDMI / USB‑C) | ⚠️ | Belum ada monitor untuk uji fisik; logika lewat unit test, kueri WMI monitor diperiksa |
| Event perangkat (WM_DEVICECHANGE) memicu scan | ✅ | Diuji dengan memasang/melepas image ISO |
| Island tidak muncul di taskbar setelah mengetik di island | ✅ | Penyebab dikonfirmasi di kode sumber Electron 45 |

## Cara menjalankan ulang

```powershell
npm test                     # unit test
npm run qa:lifecycle         # RA harus sedang berjalan
npm run qa:ui                # 13 cek UI + audit kontras (±23 rb cek)
npm run qa:perf              # CPU per keadaan island
& "$env:LOCALAPPDATA\Programs\RA Assistant\RA Assistant.exe" --qa-fps   # fps + CPU animasi → %TEMP%\ra_fps.json
node scripts/qa-update.js <folder rilis uji> <versi>   # alur pembaruan lewat rilis palsu lokal
& "$env:LOCALAPPDATA\Programs\RA Assistant\RA Assistant.exe" --qa-stress   # lalu lihat %APPDATA%\RAAssistant\events.log
& "$env:LOCALAPPDATA\Programs\RA Assistant\RA Assistant.exe" --qa-devices  # bingkai animasi di %TEMP%\ra_dv
& "$env:LOCALAPPDATA\Programs\RA Assistant\RA Assistant.exe" --qa-tabs     # bingkai semua tab di %TEMP%\ra_tabs
npm run dist                 # buat installer
```
