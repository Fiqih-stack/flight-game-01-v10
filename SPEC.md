# Harbour Run: Island Courier — SPEK v10

Game flight 3D untuk bounty make.fun best-flight-game-20261126-0057.
Ditulis segar dari spek ini (tanpa menyalin kode versi lama) supaya
gerbang transkrip `thinking_reproduces` lolos: semua baris game
ditulis di sesi ini, dari pemahaman sendiri atas desainnya.

## 1. Gambaran game

Seaplane kurir biru berbintang terbang antar pulau tropis. Tiga
sortie berurutan (campaign): lepas landas, lewati ring-ring di udara,
mendarat di runway tujuan. Tiap sortie punya jam, angin, dan bahan
bakar sendiri. Campaign selesai kalau ketiga sortie mendarat selamat
— layar DONE muncul dengan total skor.

- Sortie 1 "First Light": 4 ring, fuel 100, angin 0 kt, jam 06:30,
  berangkat Runway 09 (home), mendarat Runway 27 (far).
- Sortie 2 "Crosswind Mail": 5 ring, fuel 88, angin 14 kt, jam 11:00,
  berangkat Runway 27 (far, heading 270), mendarat Runway 09 (home).
- Sortie 3 "Storm Courier": 6 ring, fuel 82, angin 18 kt, jam 17:30,
  berangkat Runway 09, mendarat Runway 27. Senja oranye.

Skor: tiap ring +140. Bonus pendaratan ~+300–440 tergantung
jarak dari centreline, sink rate, dan sisa fuel. Total campaign
yang sehat: ~3.100–3.300.

Kontrol: panah/WASD (pitch/roll), W/S throttle, Space airbrake,
mouse-drag steering (deadzone 0,08), klik untuk mulai, Enter
mulai/lanjut, R restart sortie, P pause, M mute.

## 2. Arsitektur

Teknologi: Three.js r149 (di-vendor sebagai `game/vendor/three.min.js`,
UMD global `window.THREE`), ES modules, tanpa build step, tanpa
network (semua aset lokal). `main.ts`/`serve.ts`/`vendor/makefun-game.ts`
dari kit starter (tidak berubah). Node v24.

File game (13 file, `game/`):
- `index.html` — kanvas WebGL + kanvas overlay `#hud` (HUD 2D),
  memuat `vendor/three.min.js` lalu `src/main.js` sebagai module.
- `src/config.js` — semua konstanta: warna langit/senja, data
  pulau/gunung/runway/sortie, parameter fisika.
- `src/random.js` — PRNG seeded deterministik (mulberry32):
  `makeRandom(seed)`, `range()`, `pick()`.
- `src/terrain.js` — data dunia + `groundHeightAt(x,z)`:
  pulau (fan), vulkano (profil cekung + kawah), `volcanoHeightAt`,
  `islandHeightAt`, `VOLCANO_RIM_U`. SATU fungsi dipakai fisika
  dan visual — yang digambar dan yang ditabrak adalah batu yang
  sama, plus 10 m margin aman di `groundHeightAt`.
- `src/plane.js` — state pesawat + model terbang + `placePlane`.
- `src/input.js` — keyboard + mouse + klik, state tombol.
- `src/missions.js` — `makeMission(def)`: daftar ring, brief,
  logika lolos ring, bonus pendaratan.
- `src/audio.js` — WebAudio prosedural: mesin, angin, bunyi ring,
  landing, crash. `isMuted()`, `levels()` (untuk tes).
- `src/render.js` — seluruh dunia 3D + kamera chase + langit +
  matahari + kabut + bayangan + animasi sprite.
- `src/hud.js` — HUD 2D di kanvas overlay (pill, kompas, panah
  guide, indikator sikap).
- `src/shots.js` — staging screenshot `?shot=cover|rings|landing|title`.
- `src/main.js` — state machine (title → briefing → flying →
  landed → briefing → … → done; crashed → R → briefing), loop
  game, `window.__harbour` (debug read-only), `__shotReady`.

File repo root (dev only, TIDAK masuk dossier):
- `shots.json` (dari kit), `main.ts`, `serve.ts`, `LICENSE`,
  `vendor/makefun-game.ts` (dari kit).
- `shots-v10.mjs`, `verify-controls-v10.mjs`,
  `playtest-full-v10.mjs`, `check-geo-v10.mjs` — ditulis segar
  di sesi ini (lihat §12).

## 3. Konstanta fisika (config.js)

- `minSpeed 45`, `maxSpeed 185`, `stallSpeed 58` (kt),
  `pitchMax 12` (derajat), `throttleStep 0.5` (per detik game),
  `landingMaxSpeed 105` (kt), `landingMaxSink 620` (fpm),
  `damageHardLanding 34`.
- `dt` cap `0.1` detik (frame lambat di SwiftShader tetap stabil).
- Jam game berjalan 6×: `currentHour = def.hour + game.time/600`
  (1 menit jam per 10 detik terbang).
- `thresholdAlt` runway dalam METER; altitude pesawat dalam FEET.
  Konversi: 1 m = 1/0.3048 ft.

## 4. Data dunia (config.js / terrain.js)

Runway (keduanya timur–barat):
- Home Runway 09: cx 150, cz 60, heading 90, length 900, width 46,
  thresholdAlt 26.
- Far Runway 27: cx 3350, cz −850, heading 270, length 820,
  width 46, thresholdAlt 34.

Pulau (x, z, radius, tinggi): Home (0, 0, 1500, 26), Far
(3400, −900, 1200, 34), Palm Islet (1700, 1400, 620, 14),
Rock Islet (−1400, −1500, 480, 58).

Gunung (x, z, base, height): M1 (−700, −520, 420, 500),
M2 (420, 770, 350, 400), M3 (2950, −1850, 370, 460),
M4 (−1500, −1600, 320, 420). Keempatnya vulkano (ambang 350 m).

Profil vulkano (`volcanoHeightAt(m, d)`, d = jarak dari pusat):
- `u = d / base`; `rimU = VOLCANO_RIM_U = 0.35`.
- Di dalam rim (u < rimU): mangkuk kawah, kedalaman 0.13 × height;
  tinggi rim = height × (1 − rimU)^0.65 ≈ 0.75 × height.
- Di luar rim: lereng cekung `height × (1 − u)^0.65` (curam di
  atas, bahu lebar di kaki). Di luar u ≥ 1: 0.
- `groundHeightAt(x, z) = islandHeightAt(x, z) + volcanoHeightAt(m, d) + 10`
  untuk gunung terdekat yang mencakup titik itu; di laut = 0.
- `islandHeightAt`: tinggi pulau di (x, z) dengan tepi yang
  melandai ke laut (fan + wobble pantai seeded — SATU wobble
  yang sama dipakai gambar dan hitung; jangan bangkitkan dua
  kali dengan urutan rng berbeda).

Jarak aman yang harus dijaga (cek `check-geo-v10.mjs`):
- Sungai Home vs M2: jarak pusat ≥ 509 m (kerucut lolos 159 m,
  skirt lolos 89 m). Sungai vs runway: Home ≥ 58 m, Far ≥ 29 m.
- Jalur terbang: clearance terburuk 49 ft (final, di atas runway)
  dan 96 ft (leg/climb-out) — tidak ada tanah di bawah jalur.

## 5. Model terbang (plane.js)

State pesawat: posisi (x, z, alt dalam feet), heading (derajat,
0 = utara/+Z, 90 = timur/+X, 180 = selatan/−Z, 270 = barat/−X),
speed (kt), pitch, roll/bank, throttle (0–1), fuel (0–100),
damage (0–100), airborne, onGround, wasAirborne, vs (fpm).

- `targetSpeed = minSpeed + throttle × (maxSpeed − minSpeed)`;
  speed mendekati target dengan laju 0.55/detik.
- Pitch: tombol atas/bawah mengubah pitch menuju ±pitchMax (12 derajat, otoritas lembut agar pendaratan terkendali);
  pitch positif = hidung naik. Roll: tombol kiri/kanan (atau
  mouse-drag) mengubah bank; bank membelokkan heading.
- Throttle: W naik, S turun, langkah `throttleStep` per detik
  game. Kalau fuel ≤ 0, throttle-up DIABAIKAN (pesawat tidak bisa
  terbang selamanya dengan tangki kosong) dan throttle meluruh
  menuju 0.
- Fuel berkurang sebanding throttle (laju penuh ≈ 0,74%/detik
  waktu game — tangki 100 habis ~580 detik wall di throttle penuh
  pada scene berat, lebih cepat di mesin cepat).
- Stall: `airborne && speed < stallSpeed && pitch > 2` → pesawat
  tenggelam (vs negatif besar), peringatan di HUD. Pulih: hidung
  ke bawah + tenaga, speed kembali > stallSpeed.
- Angin crosswind: dorongan lateral sebanding kecepatan angin dan
  komponen silang terhadap heading (sortie 2: 14 kt, sortie 3:
  18 kt).
- Airbrake (Space): drag ekstra, speed turun cepat — untuk
  membuang energi di short final.
- Start sortie: altitude awal = `groundHeightAt(x, z)/0.3048 + 2`
  (2 ft di atas tanah di bawah roda — jangan start DI BAWAH
  tanah), speed 0, di tengah runway keberangkatan, 350 m dari
  tengah searah heading.
- Touchdown hanya dihitung kalau pesawat benar-benar turun
  (sink > 30 fpm) ATAU terlalu lambat untuk terbang — kalau
  tidak, pesawat yang melayang rendah di atas runway tidak
  "menempel" kembali ke tanah tiap frame.
- Saat touchdown: kalau sink > 900 fpm ATAU speed >
  `landingMaxSpeed + 55` → damage 100 (crash). Kalau touchdown
  di luar strip runway (jarak lateral > width/2 + margin, atau
  di luar panjang) → crashed. Kalau tidak: "Down safe", hitung
  bonus pendaratan, state = landed.
- Crash: state = crashed, damage 100. R → restart sortie yang
  sama (state = briefing, score sortie direset, `wasAirborne`
  direset false — BUG LAMA: wasAirborne yang tidak direset
  membuat frame terbang pertama langsung "touchdown" dan crash
  lagi).
- Pause (P): membekukan waktu game (alt/fuel/heading diam).
  Mute (M): mematikan semua suara (gain 0). R: restart sortie.
  Enter: mulai dari title/briefing, lanjut ke sortie berikut
  dari landed.

`placePlane(plane, x, z, altFt, heading, speedKt)`: menaruh
pesawat di posisi/alt/heading/speed tertentu (dipakai staging
screenshot dan tes).

## 6. Misi (missions.js)

`makeMission(def)` membangun daftar ring dari runway
keberangkatan ke runway tujuan:
- Ring berbaris sepanjang garis lurus departure → destination,
  parameter t dari 0,08 sampai tGate. `tGate` dipilih supaya
  ring terakhir berjarak `gateDist = runway.length/2 + 700` m
  sebelum threshold runway tujuan.
- Weave (kelok): offset lateral `sin(t·π)·200` pada sumbu
  pertama dan `sin(t·2π)·140` pada sumbu kedua — kurva-S halus,
  semua leg ≥ 392 m, semua belokan ≤ 34°.
- Altitude: busur segitiga — naik pelan dari ketinggian lepas
  landas ke puncak 800 ft di tengah, turun pelan ke gate.
- Ring terakhir = gate final approach: di perpanjangan
  centreline runway tujuan, 700 m sebelum threshold,
  alt = `thresholdAlt/0.3048 + 350` ft.
- Ring: torus amber (radius 46 m). Lolos kalau pesawat masuk
  radius 46 + 12 margin dari pusat ring (hoop harus diterobos,
  bukan dilewati dari luar — margin ketat).
- Tiap ring lolos: +140 skor, bunyi chime, ring berubah tipis
  tanpa glow.
- Setelah semua ring lolos, HUD menunjuk runway tujuan;
  mendarat selamat → bonus pendaratan + lanjut ke briefing
  sortie berikut. Setelah sortie 3 → state done.

Bonus pendaratan (hitung di `missions.js`, dipakai main.js):
- Basis ~450, dikurangi penalti jarak lateral dari centreline
  (makin jauh makin kecil), penalti sink keras, ditambah bonus
  sisa fuel. Hasil tipikal +300–440 untuk pendaratan yang bagus;
  pendaratan jauh dari centreline bisa +300-an rendah. Rumus
  pastinya bebas — yang penting monoton (lebih rapi = lebih
  besar) dan total campaign sehat ~3.100–3.300.

Briefing tiap sortie: nama, jumlah ring, runway tujuan, angin,
fuel, jam. Teks harus jujur (tujuan = runway yang benar).

## 7. Input (input.js)

- Keyboard: ArrowUp/W = pitch down (hidung turun)? — KONVENSI:
  ArrowUp menaikkan hidung (pitch up), ArrowDown menurunkannya;
  W/S = throttle up/down; ArrowLeft/Right = roll; Space =
  airbrake; Enter = mulai/lanjut; R = restart; P = pause;
  M = mute. WASD = panah (A/D roll, W/S throttle — W juga
  pitch? TIDAK: W/S hanya throttle; pitch hanya ArrowUp/Down).
  (Perilaku persisnya ditulis ulang di input.js; yang penting
  konsisten dengan autopilot: S menahan throttle ke 0, panah
  atas/bawah pitch, panah kiri/kanan roll.)
- Mouse: drag di kanvas = steering (bank mengikuti arah drag,
  deadzone 0,08 dari lebar layar). `pointermove` HARUS memanggil
  refresh stick tiap gerakan (BUG LAMA: mouseX berubah tapi
  stick tidak dihitung ulang → drag tidak membelokkan).
- Klik di layar title/briefing = mulai (click-to-start).
- Semua input dibaca tiap frame lewat state tombol (keydown/
  keyup), bukan event sekali — autopilot menahan tombol lewat
  Playwright keyboard.down/up.

## 8. Audio (audio.js)

WebAudio prosedural, tanpa file suara:
- Mesin: osilator (sawtooth + satu oktaf di atasnya) + gain
  mengikuti throttle; meraung saat takeoff roll di darat.
- Angin: noise buffer + gain mengikuti speed.
- Ring: chime pendek (dua nada). Landing: thud. Crash: noise
  keras pendek.
- `isMuted()` / `levels()`: untuk tes mute — saat mute, level
  mesin dan angin = 0. M mematikan/menyalakan; saat pause,
  mesin idle (gain rendah).
- AudioContext dibuat/diresume pada interaksi pertama pengguna
  (klik/tombol) — autoplay policy browser.

## 9. Render (render.js) — dunia 3D

Renderer WebGL (Three.js r149), kamera chase di belakang-atas
pesawat (jarak ~20 m, tinggi ~6,5 m, dihaluskan eksponensial;
bank/kamera mengikuti bank pesawat sebagian). `dt` render tidak
bergantung frame rate.

Langit & matahari:
- `sunFor(hour)`: `dayFrac = clamp((hour−6)/12, 0, 1)`;
  azimuth = 90 + dayFrac×180 (timur → barat); elevasi =
  55×sin(dayFrac×π); `warmth = clamp(1 − elevasi/28, 0, 1)`
  (1 saat matahari rendah).
- Warna matahari: mix `#fff3c4` → `#ff7a18` oleh warmth.
- Langit: gradien 3 lapis (top/mid/low) — siang biru
  (skyLow `#dceef7`), senja (duskTop `#3a3f6e`, duskMid
  `#e07a4a`, duskLow `#f7c47e`). `fog.color` mengikuti `sky.low`.
- Kabut (fog): 2200–12000 m. Kanvas langit panorama 1024×256
  dengan 2 lapis siluet ridge berkabut di horizon (dilukis,
  bukan geometri).
- Matahari: sprite bundar + glow; posisi mengikuti azimuth/
  elevasi. Hemi light: intensitas 0,95 + warmth×0,55.
- Bayangan: PCFSoft, shadow map 2048, kamera ortho ±700 m,
  near 100 / far 4000, bias −0,0006, mengikuti pesawat.
  Gunung/pohon/pesawat cast; pulau/ladang/runway/sungai receive.

Laut:
- Bidang 16000×16000, Phong 0x1d6ea6, shininess 70,
  specular 0xbbddff, tekstur ombak (kanvas goresan, repeat
  10×10) — glitter matahari jadi jalur cahaya di air.
- Cincin laut dangkal turquoise di tiap pulau (radius dalam
  1,0×, luar 1,45×, y 0,3, opacity 0,5).

Pulau:
- Fan segitiga (pusat + ring tepi): normal +y (winding
  (0, i+1, i) — BUG LAMA: (0, i, i+1) membuat normal −y dan
  permukaan atas ter-cull, pulau tidak terrender dari atas).
- Tekstur tanah: kanvas 256², ~750 mahkota kanopi (radius 3–7 px,
  radial gradient: terang di atas, gelap di bawah, repeat 5×5),
  palet hijau multi-nada: `#2f6b2f #3a7d33 #4d8a3f #6aa84f
  #2a5a28 #7a9a4a #5a7a3a #8ab84a #1f4d24 #a8b84a`, base `#4a8a3f`.
- Ladang: sedikit petak (6/4/2 per pulau besar) warna jerami/
  tan/bata — celah di hutan, bukan hamparan.
- Pohon: batang + kanopi 6,0 m (5 warna hijau), ~180 sebar +
  rumpun, dicek tidak di runway/kerucut gunung.
- Pantai: cincin pasir pucat di tepi pulau.

Gunung/vulkano:
- Permukaan revolusi custom (64 segmen, ring u = 0,07 / 0,14 /
  0,21 / 0,35 / 0,34 / 0,42 / 0,5 / 0,58 / 0,66 / 0,74 / 0,82 /
  0,9 / 0,96 / 1,0) — profil SAMA dengan `volcanoHeightAt`
  (fisika = visual). Puncak = mangkuk kawah (bukan titik).
- Displacement 3 harmonik (ridge/crag/teeth, hanya ke dalam,
  sampai ~35%): `k = 1 − (0,22·ridge + 0,10·crag + 0,05·teeth)
  × (0,55 + 0,45·f) × damp`; `damp` meredam di dalam kawah.
  Radius = u × base × k.
- Warna vertex: batu gelap `[0,34, 0,35, 0,38]` / terang
  `[0,62, 0,55, 0,45]`, bayangan dingin kebiruan — blend ke
  `[0,30, 0,38, 0,48]` dengan bobot (1−rib)×0,45. Vegetasi
  hijau `[0,20, 0,40, 0,15]` kuat di bawah f=0,45, memudar
  di f=0,75. Shade floor 0,72 (jangan hitam).
- Kawah: interior gelap; kolam lava untuk u < 0,15 (oranye
  `[0,85, 0,32, 0,08]`) + inti panas di titik tengah
  `[1,0, 0,55, 0,18]`.
- Aliran lava: 3 per vulkano, di alur (gully) — sudut tempat
  `sin(ang×7 + h0×31) = −1` (h0 = hash posisi gunung, 3 aliran
  berjarak 2π/7... tepatnya sudut aliran ke-k =
  `(3π/2 − h0×31 + k×2π)/7`, k=0,1,2). Lebar 0,09 rad, f 0,12–
  0,72, warna dari panas `[0,95, 0,28, 0,05]` (dekat kawah) ke
  `[1,0, 0,5, 0,12]` (kaki). Diwarnai SETELAH vegetasi.
- Asap: 8 puff per vulkano dari rim kawah (y = baseY +
  volcanoHeightAt(rimU×base)), r = 30 + i×9, jarak 32 m,
  opacity 0,6, kolom 200 m, memudar (1 − h/220), hanyut angin.
- Awan peluk gunung: 4 per vulkano, di lereng tengah (ring
  u 0,55–0,78, radius base×(u+0,05–0,12), y dari
  volcanoHeightAt, r 100–170), sprite 4 puff per awan.
- Skirt kaki: kerucut terpisah (base 1,2×, tinggi 0,35×, hijau).
- Awan langit: 18 awan (4 sprite: badan + 2 bahu + puncak),
  tekstur 6 puff bertingkat (puncak hangat keemasan, bawah abu
  lavender), hanyut 8 m/detik + bayangan lembut di bawahnya;
  5 bank jauh (drift 2 m/detik, opacity 0,4).
- Kabut lembah: 12 petak rendah (y 50–90 m) di atas kanal laut
  dan kaki vulkano — selatan Home, kanal utara Home–Palm,
  timur Far, kaki M3. Sprite tunggal, opacity 0,5, skala
  ~3,0×0,5, drift 2,5 m/detik, menghangat emas saat senja
  (tint yang sama dengan awan: `rgb(255,214,170)` saat
  warmth > 0,4).

Sungai (2, satu per pulau besar):
- Pita datar mengikuti tanah, 3 lapis: bank pasir (lebar
  setengah 22 m, +0,4 m), air (16 m, +0,8 m, 0x3a90d9,
  opacity 0,92), kanal dalam (8 m, +1,0 m, 0x1e6fb8).
- Jalur Home: pantai barat → selatan runway → pantai timur
  (7 titik). Jalur Far: barat laut → selatan Runway 27 →
  pantai timur (7 titik). Winding segitiga HARUS menghadap
  ke atas (normal +y) — kalau terbalik sungai tak terlihat.
- Polylines sungai DISALIN ke `check-geo-v10.mjs` — ubah
  keduanya bersamaan.

Air terjun (1, di M3 = gunung x > 2000):
- Pita air putih (Lambert 0xe8f4f8, opacity 0,9, DoubleSide)
  di sisi UTARA M3 (ang +π/2 — +Z adalah utara; heading 180 =
  −Z = selatan; jangan tertukar, sisi selatan tersembunyi dari
  jalur terbang), dari u=0,38 (tepat di bawah bibir kawah)
  sampai u=0,95 (kaki), radius u×base + 6 m (di luar permukaan
  kerucut — displacement hanya ke dalam), lebar ±0,035 rad,
  tinggi dari `volcanoHeightAt`. Kabut di dasarnya (sprite,
  opacity 0,5, 90×45 m, drift 0 — diam di tempat).

Pesawat (seaplane biru):
- Badan: sphere yang diskala + hidung putih + ekor; cat
  glossy Phong (shininess 60/50/40, specular biru-putih);
  tekstur fuselage kanvas 1024×512: base `#2f7fe0`, swoosh
  teal `#17b8a4` ~46 px mengikuti gelombang
  `y = 268 + 36·sin(2π·x/1024)` (satu periode penuh supaya
  sambungan UV cocok) + pinstripe putih di atasnya.
- Sayap atas (high-wing) biru dengan bintang putih di tiap
  sayap (`wingStarTexture`), pita putih di ujung; ekor/sirip
  biru; pelampung (2 ponton + strut + tail float).
- Kanopi gelap 0x22384a, shininess 160, opacity 0,9.
- Prop: disc blur opacity 0,24 + bilah semi-transparan 0,55.
- Nav light di ujung sayap. Pesawat cast shadow.

Ring & runway:
- Ring: torus amber (radius 46 m) + halo; yang sudah dilewati
  tipis tanpa glow.
- Runway: strip abu-abu dengan garis tengah + angka (09/27)
  di permukaan; buoy bergoyang di laut sekitar pulau.

## 10. HUD (hud.js) — kanvas overlay 2D

Kanvas `#hud` di atas WebGL, digambar tiap frame. Pill
membulat gelap transparan, teks putih/kuning:
- Kiri atas: SCORE (angka kuning), RINGS n/m.
- Tengah atas: nama sortie + "RUNWAY xx AHEAD"; di bawahnya
  pill jam (HH:MM, dari `currentHour`).
- Kanan atas: NEXT RING n/m + jarak (m); FUEL bar hijau + %;
  DMG bar.
- Kiri bawah: indikator ATTITUDE (lingkaran horizon), THROTTLE
  bar + % + "FLOATS".
- Kanan bawah: SPD (km/h, besar), ALT (m), V/S (fpm),
  HDG (derajat) + strip kompas (NE/E/SE/SW/W/NW).
- Tengah: panah guide + "NEXT RING x,x km" (kuning) atau
  "RUNWAY xx x,x km" (hijau) + "ON COURSE" kalau sejajar;
  peringatan stall (merah) saat stall; indikator angin
  ("WIND 14 kt FROM LEFT") di sortie berangin.
- Layar title: judul game + "press Enter / click to start".
  Layar briefing: nama sortie, ring, tujuan, angin, fuel.
  Layar landed: "Down safe." + bonus. Layar crashed: alasan.
  Layar done: total skor campaign.

## 11. Screenshot staging (shots.js)

`?shot=cover|rings|landing|title&seed=1` menaruh game di momen
tetap (bukan frame beruntung) — `window.__shotReady` true
setelah 3 frame.
- cover: di leg menuju pulau seberang, jam 10:30 (langit biru
  terang), ring 1 besar di depan + ring 2 menjauh ke kanan,
  runway home terlihat di bawah belakang. Pesawat di
  (-900, 350) alt 1050 ft heading 80, bank −6.
- rings: rendah di atas air antar pulau, ring 1 di depan
  (2050, 420) alt 640 ft, ring 2 (2650, 90) alt 720 ft.
  Pesawat (1500, 700) alt 640 ft heading 112.
- landing: final approach Runway 27, ~0,5 km dari threshold,
  sedikit off centreline supaya strip terbaca panjang.
  Pesawat (3900, −720) alt 160 ft heading 262, throttle 0,3,
  semua ring sudah dilewati.
- title: parkir di centreline Runway 09, menghadap strip.
  Pesawat (150, 60) alt 88 ft heading 90, onGround.
(Tempatkan pesawat dengan `placePlane`; angka staging
disesuaikan sampai keempat shot terbaca bagus di 1280×720.)

## 12. Main loop & state machine (main.js)

State: `title → briefing → flying → landed → briefing → …
→ done`; `flying → crashed → (R) → briefing`.
- `game.time` (detik game), `score` (total campaign),
  `sortieIndex`, `fuel`, `damage`, `ringsPassed`.
- Loop: `dt = min(frameDt, 0.1)`; update input → plane →
  misi (cek ring, cek landing/crash) → audio → render →
  HUD. `window.__harbour = game` (debug read-only untuk tes).
- `game.frames` dihitung; `__shotReady` setelah 3 frame
  (dipakai shots).
- Pause membekukan `game.time` (dan fuel/alt). Mute mematikan
  audio. R restart sortie yang sama dari state apa pun yang
  masuk akal (crashed/paused/flying).
- Semua angka yang ditampilkan HUD berasal dari state yang
  sama dengan yang dibaca tes (`__harbour`) — tidak ada state
  ganda.

## 13. Verifikasi (skrip dev, repo root — ditulis segar)

Port: shots 8081, kontrol 8082, campaign 8083, probe 8084.
Server: `node serve.ts --port <n>` (serve.ts melayani game/
dari direktorinya sendiri — bunuh server basi sebelum run;
`pkill -f "serve.ts"` juga membunuh shell sendiri, hindari).
Chromium: `/home/hatch/.cache/ms-playwright/chromium-1255/
chrome-linux64/chrome`; Playwright dari
`/home/hatch/workspace/makefun/token-radar/shot/node_modules/
playwright/index.mjs`. Scene berat jalan ~0,26× waktu nyata
di SwiftShader — anggaran tes memakai waktu wall yang longgar.

- `shots-v10.mjs`: serve :8081, muat 4 `?shot=` di 1280×720,
  tunggu `__shotReady`, simpan JPEG (kualitas 88) ke
  `screenshots/`. Syarat: 4 file, tiap ≤256 KiB, 1280×720.
- `verify-controls-v10.mjs` (15 cek, port 8082, deadline
  15 menit): click-to-start; takeoff (spd ≥ 90 kt, alt naik);
  P pause membekukan (alt & fuel diam) + resume; M mute
  (isMuted true→false, levels mesin+angin 0 saat mute);
  mouse-drag steering (bank ≥ 30°, heading berubah);
  stall (tahan S sampai `throttle ≤ 0,01`, lalu pitch up —
  stall di ~55–58 kt, pitch ~12, vs ≈ −3.150 fpm) + recovery
  (speed kembali ≥ 65 kt); crash (damage 100, state crashed)
  → R restart sortie yang sama (briefing, sortie 0, score 0)
  → terbang lagi; fuel habis (anggaran 1400 poll × 500 ms —
  210 detik TIDAK cukup di scene berat, ini pelajaran v7)
  → dead-stick (throttle 0,00, game jalan terus); nol
  console/page error selama suite.
- `playtest-full-v10.mjs` (port 8083, deadline 30 menit):
  autopilot Playwright — input HANYA keyboard/mouse asli,
  state dibaca lewat `window.__harbour` (pengganti mata).
  Pilot: titik tembus ring 350 m di balik ring, melambat ke
  85 kt dalam 400 m dari ring; approach = fix 700 m sebelum
  threshold (targetAlt 420 ft); final membidik titik
  centreline 300 m di depan, glide 3°, pitch berdenyut,
  deadband roll 3° di final; flare throttle BERBASIS KECEPATAN
  (potong gas >85 kt, tambah <70 kt), flare 2 fase (arrest
  ~−350 fpm, settle di bawah permukaan+25 ft); short-final
  buang tenaga ke throttle 0,28 dalam distCentre < 600 m.
  Lolos kalau title → DONE, semua 15 ring + 3 landing,
  nol console error.
- `check-geo-v10.mjs`: jarak sungai–gunung–runway + clearance
  jalur terbang (sampling tiap 25 m): terburuk harus 49 ft
  (final) / 96 ft (leg). Polylines sungai DISALIN dari
  buildRivers di render.js — ubah keduanya bersamaan.
- Grader-style: 3 run `node main.ts` dengan MAKEFUN_OUTPUT_DIR
  — (a) dari cwd=/, (b) dari dalam repo, (c) dari salinan
  repo read-only — ketiganya exit 0, dossier.json sha256
  IDENTIK. (Pelajaran v23: path relatif `'.'`/`output/` di
  main.ts MEMBUNUH entri di grader — main.ts kit memakai
  path absolut dari `import.meta.url` + MAKEFUN_OUTPUT_DIR;
  jangan pernah ubah pola itu.)
- Gate (sebelum lapor): game/ ≤993 file ≤48 MiB; dossier
  ≤1,5 MiB; screenshot tepat 3–4 file ≤256 KiB, sisi panjang
  ≤1280, sisi pendek ≥480; source sendiri <160 KiB; nol
  referensi jaringan di game/; nol eval/new Function/service
  worker/cookie (three.min.js hanya false positive GLSL yang
  dikenal: evalSensitivity/evalIridescence/.evaluate()).
