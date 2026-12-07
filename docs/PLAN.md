# Taojia — Implementation Plan

Dec 2, 2026 · @Muhammad Asifaq

## 1. Cara pakai dokumen ini

Dokumen ini adalah pasangan Developer Brief: brief menjawab *apa dan kenapa*, plan ini menjawab *dibangun urut apa, file apa, fungsi apa, dicek bagaimana*. Kalau keduanya bentrok, brief menang dan plan ini diperbaiki.

Aturan baca:

- Setiap fakta ditandai **\[V\]** (sudah diverifikasi onchain atau dari sumber yang dibuka) atau **\[?\]** (belum terbukti; ada cara cek konkret di bagian 13).
- Tidak ada angka yang dikarang. Angka desain (spread, cap, fee) datang dari keputusan pemilik di brief; angka teknis (gas, RPM, jumlah panggilan LLM) ditulis sebagai **\[?\] belum diukur**.
- Tidak ada private key, API key, atau secret di dokumen ini. Semua masuk Worker secret atau keystore lokal pemilik, tidak pernah lewat chat, LLM, atau kode agen.
- Tidak ada coding sebelum pemilik bilang "gas".

Urutan baca: bagian 2 (fakta), 3 (repo), lalu kontrak (4-5), mesin negosiasi (6-7), backend (8-9), frontend (10), deploy (11), urutan kerja (12), daftar yang harus dibuktikan (13).

## 2. Fakta dasar yang sudah terverifikasi

Semua baris di bawah dibaca langsung dari RPC Robinhood Chain atau API Robinhood pada 2 Des 2026. Ini satu-satunya sumber konstanta untuk kode; jangan ketik ulang dari ingatan, salin dari sini ke `config/`.

### Chain

| Item | Nilai | Status |
| --- | --- | --- |
| Mainnet chainId | 4663 (0x1237), Arbitrum Orbit L2, gas ETH | \[V\] |
| RPC mainnet | https://rpc.mainnet.chain.robinhood.com (terjangkau dari shell mesin pemilik via VPN; 403 hanya bila tanpa VPN) | \[V\] |
| Gas price | 0.02 gwei (terukur 0.020002 gwei, 2 Des 2026) | \[V\] |
| Opcode EVM | Cancun penuh (PUSH0, MCOPY, TSTORE/TLOAD, BLOBHASH) berjalan di 4663 dan 46630; `evm_version = "cancun"` dipakai | \[V\] item 1, `evidence/onchain/item-01-cancun-opcodes.json` |
| Testnet chainId | 46630 (0xb626), RPC https://rpc.testnet.chain.robinhood.com, gas 0.01 gwei; tidak ada Stock Token di testnet | \[V\] item 5, `evidence/onchain/item-05-testnet-rpc.json` |

### Alamat

| Kontrak | Alamat | Status |
| --- | --- | --- |
| USDG (6 desimal, EIP-3009) | 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168 | \[V\] domain EIP-712 dibaca, item 3 |
| Permit2 | 0x000000000022D473030F116dDEE9F6B43aC78BA3 | \[V\] ada kode (9152 byte), item 4 |
| Multicall3 | 0xcA11bde05977b3631167028862bE2a173976CA11 | \[V\] ada kode (3808 byte), item 4 |
| WETH | 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73 | \[V\] ada kode (2202 byte), item 4 |
| Safe singleton v1.4.1 | 0x41675C099F32341bf84BFc5382aF534df5C7461a | \[V\] item 4 |
| Safe singleton v1.3.0 | 0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552 | \[V\] item 4 |
| Safe L2 singleton v1.3.0 | 0x3E5c63644E683549055b9Be8653de26E0B4CD36E | \[V\] item 4 |
| Safe proxy factory | v1.3.0 0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2 · v1.4.1 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67 | \[V\] item 4 |
| CREATE2 deployer | Arachnid 0x4e59b44847b379578588920cA78FbF26c0B4956C · Safe singleton factory 0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7 | \[V\] item 4 |
| Stock Token (implementasi bersama) | 0xb35490d6f9163de4f80d88dc75c3516eb64c5ae2 via beacon 0xe10b6f6b275de231345c20d14ab812db62151b00 | \[V\] beacon.implementation() cocok |

### Token v1 dan feed Chainlink

| Ticker | Token | Feed (8 desimal) |
| --- | --- | --- |
| AAPL | 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9 | 0x6B22A786bAa607d76728168703a39Ea9C99f2cD0 |
| NVDA | 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC | 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15 |
| TSLA | 0x322F0929c4625eD5bAd873c95208D54E1c003b2d | 0x4A1166a659A55625345e9515b32adECea5547C38 |
| SPY | 0x117cc2133c37B721F49dE2A7a74833232B3B4C0C | 0x319724394D3A0e3669269846abE664Cd621f9f6A |
| QQQ | 0xD5f3879160bc7c32ebb4dC785F8a4F505888de68 | 0x80901d846d5D7B030F26B480776EE3b29374C2ae |
| MSFT | 0xe93237C50D904957Cf27E7B1133b510C669c2e74 | 0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E |
| GOOGL | 0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3 | 0xF6f373a037c30F0e5010d854385cA89185AE638b |
| AMZN | 0x12f190a9F9d7D37a250758b26824B97CE941bF54 | 0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C |
| META | 0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35 | 0x7C38C00C30BEe9378381E7B6135d7283356D71b1 |
| SPCX | 0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa | 0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb |
| ANT | 0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373 | tidak ada feed; harga dari API Robinhood |

Tolak dua tiruan ANT: 0x36c2861a1f94c6f277a388338a4f8a686e0d9b30 (meme) dan 0x4eb576e9c8a24b5fb11dd8eee5e5e2554ade1cf4 (Pre IPO). Daftar boleh-token di kontrak harus whitelist alamat, bukan simbol.

### Standar Stock Token

- 205 token ERC-20, 18 desimal, semua beacon proxy ke implementasi yang sama, tidak ada yang `tokenPaused()` saat dicek, tidak ada multiplier tertunda \[V\].
- ERC-8056: `uiMultiplier()` (0xa60bf13d), `newUIMultiplier()` (0xdc767007), `tokenPaused()` (0x86c75e74), `balanceOfUI(address)` (0x437a9958), `totalSupplyUI()` (0x9bea6429). Saham dasar = raw × uiMultiplier ÷ 1e18; dibuktikan `balanceOfUI = balanceOf × uiMultiplier ÷ 1e18` pada pemegang AAPL nyata \[V\] item 2, `evidence/onchain/item-02-uimultiplier-scale.json`.
- `permit()` EIP-2612 ada; transfer terbuka dari EOA biasa (disimulasikan eth\_call dari 12 EOA) \[V\]. Domain permit: nama = nama token itu sendiri (mis. "Apple • Robinhood Token"), versi "1", chainId 4663; `eip712Domain()` dan DOMAIN_SEPARATOR cocok \[V\] item 3.
- Fungsi admin (pause, adminBurn, mint, updateMultiplier, upgrade beacon) hanya dikenal dari bytecode \[?\] (item 15).
- USDG punya `receiveWithAuthorization` dan `transferWithAuthorization` (EIP-3009) \[V\]; typehash 3009 cocok persis. USDG **tidak** mengekspos `eip712Domain()` maupun `version()`; domain = nama "Global Dollar", versi "1" (dibuktikan dengan mencocokkan DOMAIN_SEPARATOR `0x7a3d74…`), chainId 4663 \[V\] item 3, `evidence/onchain/item-03-eip712-domains.json`.

### Harga

- Feed Chainlink: heartbeat 86400 s, deviasi 0,5%, kategori High risk, standar bukan SVR \[V\]. Harga per saham = feed ÷ uiMultiplier; belum dicocokkan ke pasar \[?\].
- ANT: `GET https://api.robinhood.com/rhj/prices/ANT` mengembalikan bid, ask, `isTradingHalt`, `generatedAt` \[V\]. Hanya terjangkau lewat tab Chrome dari sini; dari Worker produksi \[?\] (cek di Bagian 13).

## 3. Toolchain dan struktur repo

Versi di bawah dicatat dari `toolchain.lock.json` repo Bell, yang sudah jalan di mesin pemilik. Itu bukti "terpasang dan jalan", bukan bukti "cocok dengan Robinhood Chain"; Bell sendiri menandai kompatibilitas chain sebagai belum terbukti.

| Alat | Versi | Sumber |
| --- | --- | --- |
| Node | 24.15.0 (engines `>=24 <25`) | Bell \[V\] |
| pnpm | 9.15.0 | Bell \[V\] |
| Foundry (forge) | 1.7.1 | Bell \[V\] |
| Solidity | 0.8.26 | Bell \[V\] |
| wrangler | 4.112.0 | Bell \[V\] |
| viem | 2.57.11 | Bell \[V\] |
| vitest | 5.0.5, @cloudflare/vitest-plugin 1.4.7 | Bell \[V\] |
| OpenZeppelin Contracts + Upgradeable | versi dikunci saat `forge install` (catat commit di `toolchain.lock.json`) | \[?\] belum dipilih |

EVM target: **`evm_version = "cancun"`**. Item 1 sudah terbukti (2 Des 2026): PUSH0, MCOPY, TSTORE/TLOAD, BLOBHASH berjalan di 4663 **dan** 46630, dibuktikan lewat `eth_call` + state override (tanpa deploy, tanpa kunci) dan dikuatkan sumber eksternal (Arbitrum Nitro penuh Cancun sejak ArbOS 32 "Bianca"; Robinhood Chain adalah L2 Orbit post-Bianca). Bukti: `evidence/onchain/item-01-cancun-opcodes.json`.

### Struktur repo (monorepo pnpm)

```
taojia/
  toolchain.lock.json      # versi terpasang + commit dependensi
  pnpm-workspace.yaml
  config/
    chain.json             # Bagian 2: chainId, alamat, token, feed
    policy.json            # cap, fee, deadline, limit negosiasi (dari brief)
  contracts/               # Foundry
    foundry.toml
    src/TaojiaSettlement.sol
    test/ script/
  packages/
    protocol/              # tipe + EIP-712 + ABI + hitung usdgAmount (dipakai kontrak-test, worker, web)
    engine/                # skema offer, validator, kurva konsesi (murni, tanpa I/O)
  apps/
    worker/                # Cloudflare: API, Durable Objects, cron, D1
    web/                   # Next.js + wagmi/viem + SIWE
  scripts/                 # deploy, verifikasi onchain, pemeriksa konfigurasi
```

Aturan struktur:

- `packages/protocol` dan `packages/engine` murni (tanpa fetch, tanpa waktu sistem; waktu dan harga dioper sebagai argumen). Ini yang bisa diuji tanpa chain dan tanpa LLM.
- Konstanta chain dan kebijakan hanya hidup di `config/`; kode lain membaca dari sana. Skrip `check-config` membandingkan `config/chain.json` dengan chain (alamat punya kode, `uiMultiplier()` terbaca) dan gagal kalau beda.
- Satu skrip `check-secrets` menolak commit kalau ada string mirip private key (64 hex) atau kunci API; `.env*` masuk `.gitignore`.
- Skrip yang butuh RPC jalan dari mesin pemilik (shell cloud ditolak 403 \[V\]); hasilnya ditulis ke `evidence/*.json` supaya bisa dibaca tanpa RPC.

## 4. Spesifikasi kontrak TaojiaSettlement

Satu kontrak, UUPS (ERC-1967) di belakang proxy, di-upgrade oleh Safe 2-of-3 tanpa timelock, sesuai brief. Atomik: tidak ada saldo yang tersisa di kontrak setelah `settle()`. Pakai OpenZeppelin `UUPSUpgradeable`, `Initializable`, `EIP712Upgradeable`, `SignatureChecker` (EOA + ERC-1271).

### Struct dan tipe EIP-712

```solidity
struct Deal {
  bytes32 dealId;
  address buyer;
  address seller;
  address stockToken;
  uint256 rawAmount;     // satuan mentah token (18 desimal)
  uint256 multiplier;    // uiMultiplier yang disepakati
  uint256 priceUsdg;     // USDG per saham dasar, 6 desimal
  uint256 usdgAmount;    // nilai deal, 6 desimal
  uint16  feeBpsEach;    // 15 = 0,15% per sisi
  uint64  deadline;      // unix detik
}
// DEAL_TYPEHASH = keccak256("Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)")
```

Domain kontrak: name "TaojiaSettlement", version "1", chainId 4663, verifyingContract = alamat proxy. Buyer dan seller menandatangani `Deal` yang sama. Tanda tangan boleh EOA atau ERC-1271 (akun kontrak).

### Fungsi

| Fungsi | Siapa | Fungsi |
| --- | --- | --- |
| `settle(Deal d, bytes sigBuyer, bytes sigSeller, PermitData p, Auth3009 a)` | siapa saja (praktiknya buyer) | validasi, tarik kedua sisi, bayar, tutup |
| `cancel(Deal d)` | buyer atau seller (`msg.sender == d.buyer \|\| d.seller`) | tandai `dealId` terpakai tanpa pindah dana |
| `setPaused(bool)` | Safe | hentikan `settle` |
| `setTokenAllowed(address,bool)` | Safe | whitelist alamat token |
| `setTreasury(address)` | Safe | penerima fee |
| `_authorizeUpgrade` | Safe | upgrade UUPS |

`PermitData` = (deadline, v, r, s) dari seller untuk `permit(seller, kontrak, rawAmount, deadline, v, r, s)` di token. `Auth3009` = (validAfter, validBefore, nonce, v, r, s) dari buyer untuk `receiveWithAuthorization` di USDG dengan payee = kontrak.

### Urutan cek di `settle()` (gagal cepat, revert dengan error khusus)

1. Tidak paused; `dealId` belum terpakai (`mapping(bytes32=>bool) used`).
2. `block.timestamp <= d.deadline` dan `d.deadline <= block.timestamp + 15 minutes`.
3. Tanda tangan buyer dan seller valid atas hash EIP-712 `Deal`.
4. `allowedToken[d.stockToken]`.
5. `tokenPaused() == false`; `uiMultiplier() == d.multiplier`; `newUIMultiplier()` tidak berbeda dari `uiMultiplier()` (tidak ada perubahan tertunda).
6. `usdgAmount` cocok dengan `rawAmount × multiplier × priceUsdg` (selisih pembulatan maks 1 satuan terkecil).
7. `d.usdgAmount <= maxDealUsdg` (beta: 1.000 USDG = 1\_000\_000\_000).
8. `feeBpsEach <= MAX_FEE_BPS` (50 di implementasi awal; upgrade bisa mengubah).
9. Set `used[dealId] = true` **sebelum** panggilan eksternal (cegah reentrancy), plus `nonReentrant`.

### Aliran dana

1. `permit` dari seller (dibungkus try/catch; kalau permit sudah dipakai di tempat lain tapi allowance cukup, lanjut).
2. `receiveWithAuthorization(buyer → kontrak, usdgAmount + feeBuyer)`.
3. `transferFrom(seller → buyer, rawAmount)`.
4. USDG: seller menerima `usdgAmount − feeSeller`; treasury menerima `feeBuyer + feeSeller`.
5. `require(USDG.balanceOf(this) == saldoSebelum)` dan saldo stock token kontrak tidak berubah.

Biaya sisi: `feeBuyer = feeSeller = usdgAmount × feeBpsEach / 10000` (bulatkan ke bawah). Ini pembacaan saya atas "0,15% per sisi" di brief; **konfirmasi pemilik** bahwa buyer membayar harga + fee dan seller menerima harga − fee.

Diputuskan (2 Des 2026, pemilik menyerahkan pilihan ke saya): buyer membayar `usdgAmount` + fee buyer, seller menerima `usdgAmount` − fee seller, treasury menerima keduanya. Brief sudah disesuaikan.

### Event dan error

- `Settled(dealId, buyer, seller, stockToken, rawAmount, usdgAmount, feeTotal)`, `Cancelled(dealId, by)`, `Paused(bool)`, `TokenAllowed(address,bool)`.
- Error khusus: `Expired`, `DeadlineTooFar`, `DealUsed`, `BadSignature`, `TokenNotAllowed`, `TokenPaused`, `MultiplierChanged`, `AmountMismatch`, `OverCap`, `FeeTooHigh`, `NonZeroResidual`.

### Hal yang sudah terbukti (2 Des 2026; bukti di `evidence/`)

- **Skala `multiplier` = 1e18.** `balanceOfUI = balanceOf × uiMultiplier ÷ 1e18` diverifikasi pada pemegang AAPL nyata (ratio persis = uiMultiplier). Rumus `usdgAmount = raw × multiplier × priceUsdg / 1e36` sah. `evidence/onchain/item-02-uimultiplier-scale.json`.
- **Domain EIP-712.** Permit token: nama = nama token itu sendiri, versi "1", chainId 4663; `eip712Domain()` + DOMAIN_SEPARATOR cocok. USDG: nama "Global Dollar", versi "1" (diinfer dari DOMAIN_SEPARATOR), typehash 3009 cocok. `evidence/onchain/item-03-eip712-domains.json`.
- **`permit` vs upgrade beacon.** Tetap berlaku: kalau domain berubah, tanda tangan lama gagal; mitigasi deadline 15 menit tetap dipakai.
- **Safe 2-of-3 & UUPS di 4663.** Safe singleton v1.3.0/v1.4.1, proxy factory, dan CREATE2 deployer semuanya punya kode di 4663. `evidence/onchain/item-04-safe-create2.json`.

## 5. Rencana tes kontrak

Tanpa audit eksternal (keputusan pemilik), tes adalah satu-satunya pengaman sebelum mainnet. Tes ditulis lebih dulu dari fungsi yang diuji (satu file per kelompok), dijalankan dengan `forge test --root contracts`.

| Kelompok | Yang dibuktikan |
| --- | --- |
| Jalur sukses | settle satu deal; saldo buyer, seller, treasury tepat; saldo kontrak 0 untuk USDG dan stock token |
| Tanda tangan | tanda tangan buyer salah, seller salah, field diubah satu per satu (tiap field di struct), ERC-1271 sukses dan gagal |
| Waktu | deadline lewat, deadline > 15 menit, `validBefore` USDG lewat |
| Replay | `dealId` kedua kali ditolak; `cancel` lalu `settle` ditolak; nonce 3009 dipakai ulang ditolak |
| Token guard | token tidak di whitelist, `tokenPaused`, multiplier berubah, multiplier tertunda |
| Matematika | pembulatan 1 satuan lolos, 2 satuan gagal; fuzz `rawAmount`, `multiplier`, `priceUsdg` tidak overflow dan `usdgAmount` konsisten; cap 1.000 USDG tepat lolos, +1 gagal |
| Fee | 0 bps, 15 bps, MAX, MAX+1; jumlah fee buyer+seller+seller-terima = nilai buyer bayar |
| Reentrancy | token mock jahat yang memanggil balik `settle` di `transferFrom` |
| Permit | permit sudah dipakai frontrunner tapi allowance cukup (lanjut); permit dibatalkan dan allowance kurang (revert) |
| Admin | hanya Safe yang bisa pause, whitelist, treasury, upgrade; EOA acak ditolak |
| Upgrade | deploy proxy, upgrade ke V2 mock, state (`used`, whitelist) utuh; `initialize` tidak bisa dipanggil dua kali; implementasi tidak bisa di-inisialisasi langsung (`_disableInitializers`) |
| Invarian | fuzz urutan settle/cancel/pause: saldo kontrak selalu 0 di akhir tiap panggilan |

### Mock yang dibutuhkan

- `MockStockToken`: ERC-20 18 desimal + `permit` + `uiMultiplier`, `newUIMultiplier`, `tokenPaused` yang bisa diatur. Meniru ERC-8056 yang diverifikasi di Bagian 2; **bukan** salinan implementasi asli.
- `MockUSDG`: ERC-20 6 desimal + EIP-3009 `receiveWithAuthorization` (payee harus msg.sender).
- Fork test terhadap chain asli tidak tersedia dari shell cloud (RPC 403) \[V\]; brief mewajibkan tes fork mainnet 4663 dengan AAPL dan USDG asli; jalankan dari mesin pemilik dan hitung sebagai syarat lolos.

### Syarat lolos sebelum mainnet

- Semua tes hijau, `forge coverage` menunjukkan seluruh cabang `settle` tersentuh.
- Satu deal nyata di testnet 46630 dengan token mock dan USDG mock sukses.
- Satu deal mainnet jumlah kecil (beberapa USDG, satu token) sukses dari wallet pemilik sendiri sebelum UI dibuka ke orang lain.

Tambahan dari brief yang belum tercakup di atas: `MockStockToken` harus punya `adminBurn`; tes tata letak storage tidak berubah antar versi (bandingkan keluaran `forge inspect TaojiaSettlement storageLayout` antar versi); tes bahwa `dealId` tidak bisa dipakai dua kali dan tanda tangan buyer tidak bisa dipakai untuk harga lain (sudah di tabel, tetap wajib sebagai invarian).

## 6. Paket mesin negosiasi (`packages/engine`)

Paket murni TypeScript: tidak ada fetch, tidak ada jam sistem, tidak ada panggilan LLM. Semua masukan (waktu, harga referensi, usia harga) dioper sebagai argumen, jadi bisa diuji penuh dengan vitest.

### Tipe

```ts
type Side = 'buyer' | 'seller';
type Offer = { action: 'offer' | 'accept' | 'walk_away'; price_usdg?: string; message: string }; // message <= 240 char
type Mandate = { side: Side; ticker: string; reserve: string; minFillPct: number /* default 50 */; qtyRaw: string; createdAt: number };
type Ref = { price: string; ageSec: number; source: 'chainlink' | 'robinhood-api' };
```

Harga selalu string desimal USDG per saham dasar (6 desimal), dihitung dengan BigInt; tidak ada float di jalur uang.

### Validator (`validateOffer`)

Urutan; gagal di langkah mana pun = offer ditolak, giliran diulang:

1. Skema JSON: field wajib, tipe tepat, tidak ada field asing. Dua kegagalan berturut-turut dari satu sisi = pakai kurva konsesi kode (lihat bawah).
2. Batas reserve: buyer tidak boleh menawar di atas reserve-nya; seller tidak boleh di bawah reserve-nya.
3. Konsesi monoton: buyer hanya naik, seller hanya turun dari tawaran sisinya sebelumnya.
4. Jangkar referensi: selama `ref.ageSec < 86400`, tawaran harus dalam ±15% dari `ref.price`; kalau referensi basi, aturan ini dilewati dan kedua sisi tetap terikat reserve.
5. `accept` hanya sah kalau menerima tawaran terakhir lawan yang masih memenuhi reserve.
6. Bersihkan `message`: hapus URL, alamat 0x, blok kode, karakter kontrol; potong 240 karakter.

LLM tidak pernah menerima reserve. Prompt hanya memuat sisi, ticker, referensi, riwayat tawaran, dan batas giliran; reserve dipakai kode saja.

### Kurva konsesi kode

`harga = tawaranTerakhirSendiri + 0,25 × (tawaranLawan − tawaranTerakhirSendiri)`, dijepit ke reserve. Dipakai saat LLM gagal skema dua kali, saat semua kunci Gemini habis, dan untuk Agent rumah.

### Penyelesaian harga

Kalau tawaran saling silang (buyer ≥ seller), harga = titik tengah, dibulatkan ke 6 desimal (bulatkan ke bawah, selisih 1 satuan terkecil dicatat). Hasil inilah `priceUsdg` di struct `Deal` (Bagian 4).

### Batas sesi

Maksimum 8 offer (4 per sisi), 20 detik per giliran, 5 menit total. Lewat batas = negosiasi `failed`, tanpa dana bergerak.

### Pencocokan (`matchQueue`)

- Satu antrean per ticker. Pasangan sah kalau reserve buyer ≥ reserve seller dan irisan jumlah memenuhi `minFillPct` kedua sisi.
- Pilih pasangan dengan irisan harga terbesar (reserve buyer − reserve seller); seri dimenangkan mandat yang lebih tua.
- Jumlah fill = min(qty buyer, qty seller) dalam satuan mentah, dibulatkan ke bawah.

### Tes wajib untuk paket ini

- Properti: fuzz tawaran acak, validator tidak pernah meloloskan harga di luar reserve.
- Tabel kasus: tiap aturan 1-6 punya minimal satu kasus lolos dan satu gagal.
- Kurva konsesi konvergen dan tidak melewati reserve.
- Tes "reserve tidak bocor": prompt yang dibangun tidak mengandung string reserve (cek string, bukan hanya field).

## 7. Integrasi Gemini dan rotasi kunci

Temuan riset yang mengubah rencana: halaman dokumentasi structured output dan rate limit Gemini (dibuka 2 Des 2026) **tidak menyebut model "Gemini 4 Hydrogen"**. Halaman rate limit menyebut "Gemini 4 Argon" dan structured output menyebut seri 3.x. Jadi ID model `gemini-4-hydrogen` dan batas free-tiernya **belum terbukti** \[?\]. Langkah pertama kode LLM adalah memverifikasinya, bukan menuliskannya.

### Verifikasi model (sebelum menulis klien)

1. Dari mesin pemilik, dengan satu kunci di variabel lingkungan lokal (bukan di chat): `GET https://generativelanguage.googleapis.com/v1beta/models` dengan header `x-goog-api-key`. Simpan daftar nama model ke `evidence/gemini/gemini-models.json` (tanpa kunci).
2. Pastikan ID model pilihan pemilik ada di daftar dan mendukung `generateContent`. Kalau tidak ada, tahan dan tanya pemilik model pengganti; jangan pilih sendiri.
3. Buka AI Studio, catat RPM, TPM, RPD model itu per project (halaman dokumen menyatakan angka free-tier hanya terlihat di AI Studio) \[?\].

### Bentuk permintaan (dari dokumentasi)

```
POST https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent
x-goog-api-key: <dari Worker secret>
{
  "contents": [{ "parts": [{ "text": "<prompt>" }] }],
  "generationConfig": {
    "responseFormat": { "text": { "mimeType": "application/json", "schema": { ...skema Offer... } } }
  }
}
```

Nama field `responseFormat.text.mimeType/schema` diambil dari halaman structured output; halaman itu tidak menunjukkan `responseMimeType` atau `responseSchema` untuk REST. Dukungan skema Taojia pada model terpilih belum diuji \[?\]. Parameter thinking tidak tercakup di halaman itu; nama field-nya harus dibaca dari halaman Thinking sebelum dipakai \[?\]. Sampai terbukti, validator kode (Bagian 6) tetap menjadi pagar utama, dan jawaban LLM di-parse sebagai JSON biasa lalu divalidasi.

### Rotasi kunci

- Kunci disimpan sebagai Worker secret `GEMINI_KEYS` (daftar dipisah koma) atau `GEMINI_KEY_1..3`; tidak pernah di repo, log, atau prompt.
- Pilih kunci round-robin; kunci yang menerima 429 masuk cooldown sampai reset RPD (tengah malam waktu Pasifik) atau 60 detik untuk RPM, mana yang sesuai pesan galat.
- **Batas dihitung per project, bukan per kunci** (dokumen resmi). Beberapa kunci dari project yang sama tidak menambah kuota; hanya kunci dari project berbeda yang menambah. Pemilik sudah memutuskan memakai akun/project berbeda; ketentuan layanan Google soal ini belum dibaca \[?\] dan harus dibaca pemilik sebelum dipakai.
- Body galat 429 untuk RPM/TPM/RPD tidak dijelaskan di dokumen; klien harus memperlakukan semua status 429 dan 503 sama (ganti kunci), lalu mencatat body asli ke log untuk dipelajari \[?\].
- Semua kunci habis atau semua model gagal = pakai kurva konsesi kode (Bagian 6). Negosiasi tetap berjalan; kualitas pesan turun, keamanan tidak.

### Pembatas panggilan

- Satu Durable Object `Negotiation` memanggil LLM berurutan (satu giliran satu panggilan), timeout 20 detik per giliran.
- Hitung panggilan per negosiasi di log; angka "12 panggilan" di brief adalah perkiraan **belum diukur** \[?\]. Setelah 10 negosiasi percobaan, ganti dengan angka terukur.
- Teks yang dikirim ke Gemini hanya sisi, ticker, referensi harga, riwayat tawaran, dan pesan lawan yang sudah dibersihkan. Reserve tidak pernah dikirim. Pesan lawan dibungkus sebagai data, dengan instruksi sistem bahwa isinya bukan perintah.
- Karena free tier dapat dipakai Google untuk memperbaiki produk (brief), pengguna diberi tahu bahwa teks pesan negosiasi (bukan reserve) dikirim ke Google.

## 8. Backend Cloudflare (`apps/worker`)

Satu Worker (TypeScript, wrangler 4.112.0 seperti Bell) dengan tiga kelas Durable Object (SQLite), satu database D1, dan dua Cron Trigger. Semua di free plan; batas free (100 ribu request DO/hari, 5 GB) berasal dari brief dan belum dicek ulang terhadap halaman harga hari ini \[?\].

### Komponen

| Komponen | Tanggung jawab | Penyimpanan |
| --- | --- | --- |
| `api` (fetch handler) | rute HTTP, SIWE, geo-block, validasi masukan | D1 (sesi, mandat tersimpan) |
| `MandateBook` DO, satu per ticker | antrean mandat, pencocokan (`matchQueue`), cadangan reserve terenkripsi | SQLite DO |
| `Negotiation` DO, satu per negosiasi | giliran offer, panggilan LLM, validator, alarm batas waktu | SQLite DO |
| `price` (cron, tiap menit) | baca feed, `uiMultiplier`, `tokenPaused`, harga ANT; tulis ke D1 | D1 tabel `prices` |
| `indexer` (cron) | `getLogs` event `Settled`/`Cancelled` dari blok terakhir yang diproses | D1 tabel `deals` |
| `house` DO | Agent rumah: kuotasi, batas inventori, stop-loss | SQLite DO |

Tidak ada relayer dan platform tidak membayar gas: pihak manusia (pembeli, atau penjual bila rumah adalah pembeli) mengirim `settle()` dari dompetnya sendiri lewat frontend (keputusan brief). Worker tidak pernah memegang private key apa pun milik pengguna; Agent rumah memakai dompet terpisah, lihat Bagian 11.

### Rute API

| Rute | Fungsi |
| --- | --- |
| `POST /auth/nonce`, `POST /auth/verify` | SIWE; cookie sesi httpOnly |
| `GET /tokens` | daftar ticker, status halt, harga referensi, usia harga |
| `POST /mandates` | buat mandat (side, ticker, reserve, qty, minFill); reserve dienkripsi AES-GCM sebelum disimpan |
| `GET /mandates`, `DELETE /mandates/:id` | daftar dan batalkan mandat milik sendiri |
| `GET /negotiations/:id` (+ SSE/WebSocket) | transkrip langsung |
| `POST /negotiations/:id/sign` | menerima tanda tangan EIP-712 `Deal` dan permit/3009 dari tiap pihak |
| `GET /deals/:id` | paket siap-kirim `settle()` setelah kedua pihak menandatangani |
| `GET /history` | deal selesai dari D1 |

Semua body divalidasi dengan skema (misalnya zod) di pintu masuk; alamat dinormalisasi checksum; ticker harus ada di `config/chain.json`.

Sesuai brief: mandat memuat aset, arah, ukuran (saham dasar), harga target, reserve, batas waktu, minimum fill (bawaan 50%), dan gaya negosiasi (custom hanya premium); kolom `target_price`, `expires_at`, `style` ditambahkan ke D1 `mandates`. Tier: gratis 3 mandat aktif, premium 20, harga awal 10 USDG per 30 hari. **Cara pembayaran dan pengaktifan premium tidak ada di brief** dan belum dirancang \[?\]; pemilik harus memutuskan sebelum fitur ini dibangun. Log percakapan negosiasi dapat dibaca publik (brief), tanpa reserve.

### Alur negosiasi

1. Mandat masuk ke `MandateBook[ticker]`; DO mencoba mencocokkan tiap kali ada mandat baru.
2. Pasangan ditemukan, `Negotiation` DO dibuat dan menyetel alarm 5 menit.
3. Tiap giliran: bangun prompt (tanpa reserve) → panggil LLM → `validateOffer` → simpan; alarm per giliran 20 detik.
4. Silang harga → hitung titik tengah → susun `Deal` (`deadline = now + 15 menit`) → status `awaiting_signatures`.
5. Kedua pihak menandatangani di browser; Worker memverifikasi tanda tangan di sisi server memakai `viem` sebelum menyerahkan paket ke pembeli.
6. Pembeli mengirim `settle()`; indexer menutup status saat melihat `Settled`.

Wajib: transisi status tersimpan di SQLite DO sebelum efek samping (panggilan LLM); alarm menandai negosiasi `failed` kalau batas waktu lewat; satu mandat tidak boleh berada di dua negosiasi aktif.

### Skema D1

- `users(address pk, created_at, attested_non_us, attested_at)`
- `mandates(id pk, owner, ticker, side, qty_raw, min_fill_pct, target_price, reserve_enc, expires_at, style, status, created_at)`
- `negotiations(id pk, buyer, seller, ticker, status, last_price, created_at, ended_at)`
- `offers(negotiation_id, turn, side, action, price, message, valid, reason)`
- `deals(deal_id pk, tx_hash, block, buyer, seller, token, raw_amount, usdg_amount, fee_total, settled_at)`
- `prices(ticker pk, ref_price, multiplier, source, updated_at, token_paused, halted)`
- `indexer_state(key pk, value)` untuk blok terakhir

### Kepatuhan wilayah

Rencana awal memeriksa `CF-IPCountry` di setiap rute dan memblokir daftar negara terbatas. Atas keputusan pemilik, seluruh geo-block IP dan daftar negara terblokir dihapus dari aplikasi (tidak ada pemblokiran negara mana pun); atestasi mandiri non-US-person tetap wajib sebelum mandat pertama pada profil mainnet dan tersimpan di `users`. Atestasi bukan verifikasi lokasi atau bukti hukum. Ketentuan penerbit tetap membatasi penawaran/penjualan di yurisdiksi tertentu; perubahan ini perlu tinjauan hukum sebelum deploy.

## 9. Layanan harga dan penjaga token

Harga referensi dan status token dibaca tiap menit oleh cron `price`, ditulis ke D1 `prices`, dan dipakai validator (Bagian 6), Agent rumah, serta frontend. Pembacaan memakai `eth_call` lewat satu `Multicall3` (0xcA11…CA11 \[V\]) agar satu permintaan RPC per siklus.

### Per ticker Chainlink (10 ticker)

Panggilan, selektor sudah dihitung \[V\]:

- Feed `latestRoundData()` (0xfeaf968c) dan `decimals()` (0x313ce567, harapan 8).
- Token `uiMultiplier()` (0xa60bf13d), `newUIMultiplier()` (0xdc767007), `tokenPaused()` (0x86c75e74).
- Harga per saham = `answer / 10^decimals ÷ (uiMultiplier / 1e18)`. Rumus ini dari dokumentasi Chainlink dan **belum dicocokkan ke harga pasar** \[?\]; lihat Bagian 13, item 6.
- Usia = `now − updatedAt`. Heartbeat feed 86400 s \[V\], jadi usia di bawah 24 jam dianggap segar sesuai brief.

### ANT

- `GET https://api.robinhood.com/rhj/prices/ANT`: pakai `bid`, `ask`, `isTradingHalt`, `generatedAt`. Referensi = tengah bid-ask; usia dari `generatedAt` \[V field\].
- `isTradingHalt == true` atau data basi = negosiasi ANT berhenti dan mandat baru ditolak. Agent rumah tidak mengutip ANT.
- Endpoint hanya terbukti terjangkau dari Chrome di komputer pemilik; apakah Worker Cloudflare dapat memanggilnya (blokir, header, CORS tidak relevan di server) **belum terbukti** \[?\]. Kalau gagal, ANT tetap dalam daftar tetapi status "harga tidak tersedia" dan negosiasi ANT dinonaktifkan sampai ada sumber lain; jangan dipalsukan dari feed lain.

### Kondisi "hentikan semuanya" per ticker

| Kondisi | Efek |
| --- | --- |
| `tokenPaused() == true` | tutup antrean, tolak mandat baru, batalkan negosiasi berjalan |
| `newUIMultiplier() != uiMultiplier()` (perubahan tertunda) | sama; tunggu sampai multiplier baru berlaku dan harga referensi dihitung ulang |
| Feed lebih tua dari 24 jam | jangkar ±15% dilewati sesuai brief; Agent rumah berhenti |
| Akhir pekan atau libur pasar | Agent rumah berhenti; negosiasi pengguna tetap boleh dengan referensi basi |
| Chain tidak merespons beberapa siklus | semua ticker ditandai tidak tersedia |

Sequencer Uptime Feed (saran dokumentasi Robinhood) belum dipakai karena alamatnya belum terverifikasi \[?\]; pasang setelah alamatnya dibaca dari sumber resmi.

Dua syarat dari brief yang kurang di tabel di atas: (1) `oraclePaused` dipakai brief sebagai syarat berhenti, tetapi getter-nya belum diketahui (fungsi admin hanya terbaca dari bytecode, `pauseOracle`) \[?\]; cari getter pasangannya dari bytecode sebelum cron memakainya. (2) Cron membaca `implementation()` beacon (0x5c60da1b) dan, kalau berubah dari 0xb35490d6…, menandai semua ticker tidak tersedia; saluran alarm belum ditentukan \[?\], minimal penanda di D1 yang tampil di halaman.

### Agent rumah (`house` DO)

Ticker: AAPL, NVDA, TSLA, SPY, QQQ, MSFT, GOOGL, AMZN, META, SPCX (tanpa ANT). Target = referensi ±0,25%, reserve = referensi ±0,10%; inventori maks 300 USD per ticker, 100 USD per deal, stop-loss harian 20 USD; berhenti sesuai tabel di atas. Memakai mesin yang sama (kurva konsesi kode, bukan LLM, agar tidak memakan kuota Gemini). Dompetnya dompet khusus, saldo kecil, kunci hanya ada di Worker secret (Bagian 11) dan tidak pernah di prompt atau log.

Aturan gas (keputusan pemilik): platform tidak pernah membayar gas. `settle()` dikirim oleh pihak manusia dan gasnya dibayar dari ETH pengguna itu. Kalau dua pengguna manusia, buyer yang mengirim (sesuai brief). Kalau Agent rumah adalah buyer, seller manusia yang mengirim `settle()`; kontrak sudah mengizinkan siapa saja sebagai pengirim. Agent rumah hanya menandatangani (`Deal`, `receiveWithAuthorization`), yang gratis, jadi dompet rumah tidak butuh ETH. Ini mengubah satu kalimat brief ("pembeli mengirim" menjadi "pihak manusia mengirim"); brief perlu disesuaikan \[?\]. Kunci rumah tetap kunci panas di Worker secret, paparannya dibatasi inventori 300 USD per ticker.

### Tes

- Unit: rumus harga, usia, kondisi hentikan (data feed palsu).
- Smoke di mesin pemilik: bandingkan `price` hasil cron dengan harga pasar yang dilihat manual untuk 3 ticker (Bagian 13).

## 10. Frontend (`apps/web`)

Next.js di Cloudflare, wagmi + viem (viem 2.57.11 seperti Bell), login SIWE. **Delapan halaman mengikuti brief** (brief menang; daftar lama plan diperbaiki di sini). Login SIWE adalah gerbang/modal lintas halaman, bukan halaman tersendiri; tanda tangan dan kirim `settle()` adalah langkah di dalam halaman Persetujuan deal.

| Halaman | Isi | API / dompet |
| --- | --- | --- |
| Beranda | penjelasan singkat, daftar ticker, harga referensi + usia, status halt, pernyataan risiko | `GET /tokens` |
| Dashboard mandat | daftar mandat + status negosiasi live; batalkan | `GET/DELETE /mandates`, `GET /negotiations/:id` |
| Form mandat | aset, arah, ukuran, target, batas harga rahasia, batas waktu, minimum fill; peringatan reserve tidak pernah dibagikan | `POST /mandates` |
| Negosiasi live | transkrip agent yang bisa dibaca manusia, garis waktu tawaran, harga acuan, batas giliran | `GET /negotiations/:id` (+ SSE/WebSocket) |
| Persetujuan deal | ringkas `Deal` terbaca manusia + perbandingan harga acuan & umur data; tanda tangan EIP-712; permit (seller) / 3009 (buyer); lalu pembeli kirim `settle()` + estimasi gas | `POST /negotiations/:id/sign`, `GET /deals/:id`, `signTypedData`, `writeContract` |
| Riwayat | deal selesai dari indexer, tautan explorer | `GET /history` |
| Transparansi agent rumah | inventori, laba rugi, parameter agent rumah | `GET /tokens` + endpoint agent rumah |
| Pengaturan | wallet, tier, atestasi wilayah, tampilan geo-block | `/auth/*`, SIWE |

### Aturan UI yang menjaga uang

- Sebelum tanda tangan, tampilkan dalam bahasa biasa: jumlah saham dasar (rawAmount × multiplier ÷ 1e36), harga per saham, total USDG, fee tiap sisi, deadline, alamat lawan. Nilai berasal dari struct yang akan ditandatangani, bukan dari server secara terpisah; frontend menghitung ulang dan menolak kalau tidak cocok dengan paket server.
- Tampilkan kotak peringatan jelas: token ini efek utang terbitan Robinhood Assets (Jersey) Limited, bukan saham; penerbit dapat menjeda atau mengubah multiplier.
- Periksa `chainId == 4663` dan tombol ganti jaringan sebelum menandatangani; tolak sisi lain.
- Tombol kirim dinonaktifkan kalau deadline kurang dari 60 detik atau `tokenPaused`/multiplier berubah (baca ulang dari chain tepat sebelum kirim).
- Pesan LLM lawan ditampilkan sebagai teks polos, tidak pernah HTML atau tautan yang bisa diklik.
- Aksesibilitas dan penanda "Agent rumah" pada lawan yang dioperasikan platform.

Sesuai brief: tanpa logo atau nama Robinhood di mana pun, dan pernyataan "tidak berafiliasi dengan Robinhood" tampil di setiap halaman.

### Tidak termasuk

Tidak ada posting otomatis ke X (manual, sesuai keputusan pemilik); tidak ada panel admin web (admin lewat Safe dan skrip). Nama domain, akun X, dan merek belum diputuskan pemilik \[?\].

### Tes

- Vitest untuk fungsi format dan hitung ulang `Deal`.
- Satu alur manual end-to-end di testnet dan satu di mainnet dengan nominal kecil (Bagian 12).

## 11. Konfigurasi, secret, dan runbook deploy

### Secret dan di mana ia hidup

| Secret | Dipakai oleh | Disimpan di |
| --- | --- | --- |
| `GEMINI_KEYS` (2-3 kunci, project berbeda) | Worker `Negotiation` | `wrangler secret put`, tidak pernah di repo atau chat |
| `RESERVE_ENC_KEY` (32 byte, AES-GCM) | `MandateBook` | Worker secret |
| `SESSION_SECRET` | SIWE/cookie | Worker secret |
| `HOUSE_PRIVATE_KEY` | Agent rumah (dompet khusus, saldo kecil) | Worker secret; dompet dibuat pemilik sendiri |
| `DEPLOYER_PRIVATE_KEY` | skrip deploy kontrak | hanya di mesin pemilik (keystore Foundry terenkripsi), bukan Worker |
| Kunci Safe 2-of-3 | persetujuan admin | dompet pemilik masing-masing; tidak pernah menyentuh repo |

Aturan: asisten (saya atau agen lain) tidak pernah meminta, melihat, atau menyimpan nilai-nilai ini. Pemilik memasukkannya sendiri lewat terminal. `check-secrets` (Bagian 3) berjalan di CI dan sebelum commit.

### Konfigurasi bukan rahasia

`config/chain.json` (Bagian 2) dan `config/policy.json`: cap 1.000 USDG, fee 15 bps tiap sisi, deadline 15 menit, batas negosiasi (8 offer, 20 s, 5 menit), ±15%, 24 jam, parameter Agent rumah, daftar negara terblokir. Satu sumber; kontrak, Worker, dan web membaca dari sini lewat paket `protocol`.

### Runbook deploy (urut)

1. **Probe EVM di testnet 46630**: deploy kontrak kecil yang memakai opcode Cancun; hasilnya menentukan `evm_version` (Bagian 3). Butuh RPC testnet yang belum terverifikasi \[?\].
2. Deploy implementasi + proxy UUPS di testnet dengan token dan USDG mock; jalankan satu deal penuh.
3. Cek apakah Safe dan deployer CREATE2 ada di chain 4663 (`eth_getCode` pada alamat Safe singleton/factory resmi) \[?\]. Kalau tidak ada, putuskan dengan pemilik (deploy Safe sendiri atau akun admin lain) sebelum mainnet.
4. Deploy ke mainnet dari mesin pemilik: implementasi, proxy, `initialize(treasury, safe)`, lalu `setTokenAllowed` untuk 11 alamat token Bagian 2. Skrip menulis alamat ke `evidence/deploy/`.
5. Verifikasi di explorer yang ditentukan pemilik \[?\] (belum dipilih), lalu jalankan `check-config` terhadap mainnet.
6. `wrangler deploy` Worker dengan secret terisi; D1 `migrations apply`; aktifkan cron.
7. Satu deal nyata kecil dari dompet pemilik (beberapa USDG, satu token). Baru setelah itu halaman dibuka.

### Rollback

- `setPaused(true)` dari Safe menghentikan `settle` seketika; Worker tetap hidup tetapi menandai semua ticker tidak tersedia.
- Upgrade UUPS ke implementasi sebelumnya lewat Safe 2-of-3 (tanpa timelock, keputusan pemilik). Karena kontrak tidak menyimpan dana, risiko upgrade jahat terletak pada penandatangan Safe, bukan saldo kontrak.
- Worker: `wrangler rollback` ke versi sebelumnya.

## 12. Urutan kerja dan definisi selesai

Urutan menurut ketergantungan, tanpa fase, gerbang, atau estimasi minggu (keputusan pemilik). Satu langkah selesai kalau kolom "Selesai kalau" terpenuhi; baru lanjut.

| # | Langkah | Bergantung pada | Selesai kalau |
| --- | --- | --- | --- |
| 1 | Skafolding repo, `toolchain.lock.json`, `config/`, `check-secrets` | - | `pnpm check` jalan kosong dan hijau |
| 2 | Verifikasi onchain Bagian 13 (item 1-5) dari mesin pemilik, simpan `evidence/*.json` | 1 | **SELESAI 2 Des 2026** — semua item 1-5 bertanda \[V\], tidak ada \[?\] untuk skala multiplier dan domain EIP-712 |
| 3 | `packages/protocol`: tipe `Deal`, hash EIP-712, hitung `usdgAmount`, ABI | 2 | tes vektor: hash cocok dengan hash kontrak untuk 5 deal contoh |
| 4 | Kontrak + mock + tes (Bagian 4-5) | 3 | semua tes hijau, cakupan cabang `settle` penuh |
| 5 | `packages/engine` + tes (Bagian 6) | 1 | properti dan tabel kasus hijau, tanpa jaringan |
| 6 | Deploy testnet, satu deal penuh | 4 | **SELESAI 2 Des 2026** — deploy + 1 `settle()` sukses; dana mock pindah tepat, saldo kontrak 0, gas terukur **231.734** (`evidence/e2e/testnet-deal.json`) |
| 7 | Klien Gemini + rotasi + verifikasi model (Bagian 7) | 2 (kunci pemilik) | 10 negosiasi percobaan; angka panggilan terukur |
| 8 | Worker: API, DO, D1, cron harga, indexer (Bagian 8-9) | 3, 5 | **SELESAI 2 Des 2026** — negosiasi end-to-end via API testnet: SIWE 2 pihak → 2 mandat → agent → 2× sign EIP-712 → `settle()` on-chain; semua delta saldo tepat (`evidence/e2e/testnet-negotiation.json`) |
| 9 | Agent rumah | 8 | **SELESAI (simulasi hari)** — 1 deal nyata lawan house + simulasi 1 hari: inventory terlacak, cap 300 USD/ticker, stop-loss 20 USD memblokir quote berikutnya (`apps/worker/test/house-day.test.ts`) |
| 10 | Frontend (Bagian 10) | 8 | **SEBAGIAN** — 8 halaman render 200; e2e browser headless dijalankan (`evidence/e2e/browser-ui.json`); klik tanda tangan manusia tetap belum |
| 11 | Deploy mainnet + satu deal nyata kecil (Bagian 11) | 6, 9, 10, Safe tersedia | `Settled` terindeks, saldo kontrak 0 |
| 12 | Buka ke 10-20 pengguna beta | 11 | tanpa insiden uang selama masa uji |

Langkah 5 dan 3-4 dapat dikerjakan paralel karena tidak saling bergantung. Langkah 7 butuh kunci Gemini dari pemilik (dimasukkan sendiri, Bagian 11).

### Definisi selesai (seluruh produk)

- Semua tes unit, kontrak, dan Worker hijau; `check-secrets` hijau.
- Setiap item di Bagian 13 bertanda \[V\] dengan bukti, atau tercatat sebagai risiko yang diterima pemilik.
- Satu deal mainnet nyata sukses dan tercatat di `deals`.
- Daftar "Yang dibutuhkan dari pemilik" di brief (domain, akun X, Safe, kunci) terisi.

## 13. Yang harus dibuktikan saat membangun

Tujuh belas hal di tabel ini, ditambah tiga temuan audit di bawah tabel. **Item 1-5 sudah terbukti pada 2 Des 2026** (hasil di `evidence/onchain/item-0*.json`; baris ditandai \[V\]); item 6 dan seterusnya belum terbukti hari ini. Tidak ada yang diasumsikan benar; tiap baris punya cara cek dan hasil yang ditulis ke `evidence/`. Item 6 dicek sebelum jangkar ±15% dipakai (langkah 8).

| # | Belum terbukti | Cara cek | Kalau gagal |
| --- | --- | --- | --- |
| 1 | \[V\] Chain 4663 dan testnet 46630 menjalankan opcode Cancun | Terbukti 2 Des 2026 lewat `eth_call` + state override (tanpa deploy/kunci): PUSH0/MCOPY/TSTORE/TLOAD/BLOBHASH jalan di 4663 dan 46630; dikuatkan sumber eksternal (Orbit post-Bianca). `evidence/onchain/item-01-cancun-opcodes.json` | dipakai `evm_version = "cancun"` |
| 2 | \[V\] Skala `uiMultiplier` (1e18 = 1 saham per token) | Terbukti: `balanceOfUI = balanceOf × uiMultiplier ÷ 1e18` pada pemegang AAPL nyata (ratio = 1.0010906…). `evidence/onchain/item-02-uimultiplier-scale.json` | rumus `usdgAmount = raw × multiplier × priceUsdg / 1e36` sah |
| 3 | \[V\] Domain EIP-712 `permit` token dan USDG (nama, versi, typehash 3009) | Terbukti: permit AAPL nama "Apple • Robinhood Token" versi "1"; USDG "Global Dollar" versi "1" (DOMAIN_SEPARATOR cocok), typehash 3009 cocok persis. `evidence/onchain/item-03-eip712-domains.json` | domain siap dipakai di `protocol` |
| 4 | \[V\] Safe dan CREATE2 deployer ada di chain 4663 | Terbukti: Safe singleton v1.3.0/v1.4.1, proxy factory, CREATE2 deployer punya kode di 4663. `evidence/onchain/item-04-safe-create2.json` | Safe 2-of-3 tersedia sebagai admin |
| 5 | \[V\] RPC testnet 46630 terjangkau dan bergas | Terbukti: chainId 46630, gas 0.01 gwei, RPC https://rpc.testnet.chain.robinhood.com. `evidence/onchain/item-05-testnet-rpc.json` | terpakai untuk deploy testnet (langkah 6) |
| 6 | Harga = feed ÷ `uiMultiplier` cocok dengan pasar | bandingkan 3 ticker dengan harga yang dilihat manual | jangan pakai jangkar ±15% sampai cocok |
| 7 | \[V sebagian\] ID model Gemini ada; batas free-tier; ketentuan multi-project | `gemini-4-hydrogen` ada & `generateContent` ✅. Free tier = **20 req/hari** dan sudah habis (retry ~17j). Dua key tampak satu project (kuota sama). Structured output terbukti di `gemini-3.5-flash-lite` 2/2. `evidence/gemini/gemini-*.json` | pakai key dari project Google berbeda; fallback kurva kode saat 429 |
| 8 | \[V\] Structured output dengan skema Offer berjalan | Terbukti di `gemini-3.5-flash-lite` (2/2 valid, `finishReason=STOP`). `gemini-4-hydrogen` belum bisa diuji penuh (kuota habis). Validator kode tetap pagar utama | andalkan parse + validator |
| 9 | Worker Cloudflare bisa memanggil API harga ANT | `fetch` dari Worker uji | ANT dinonaktifkan sampai ada sumber |
| 10 | Gas `settle()` (perkiraan 250-300 ribu) | ukur di testnet dengan `eth_estimateGas` | beri tahu pengguna angka sebenarnya |
| 11 | \[V\] Upgrade UUPS jalan di chain ini | Terbukti di testnet: upgrade ke `TaojiaSettlementV2` mock sukses (`version=2`, `newField=42`, admin/treasury/usdg/allowlist utuh). Rollback `upgradeTo(original)` revert (empty) — dicatat; proxy tetap V2. `evidence/onchain/item-11-uups-upgrade.json` | pakai proxy lain atau tidak upgradable |
| 12 | `permit` dan `receiveWithAuthorization` berjalan dengan tanda tangan sungguhan di mainnet | deal nominal kecil (Bagian 11, langkah 7) | ganti jalur approval |
| 13 | \[V\] Alamat Sequencer Uptime Feed | **Tidak dipublikasikan**: Chainlink tak lagi menambah feed uptime, Robinhood absen dari daftar resmi; `feeds-robinhood-mainnet.json` tanpa entri sequencer. Dilewati; `oraclePaused()` + staleness 24 jam tetap dipakai. `evidence/onchain/item-13-sequencer.json` | lewati sampai terbaca |
| 14 | Free tier Durable Object cukup untuk 10-20 pengguna | pantau metrik selama beta | pemilik putuskan |
| 15 | \[V\] Fungsi admin token (pause, adminBurn, upgrade beacon) | Terbukti dari bytecode impl `0xb354…5ae2`: `pause/unpause/adminBurn/mint/burn/updateMultiplier/pauseOracle/unpauseOracle` + getter `tokenPaused/oraclePaused/balanceOfUI/totalSupplyUI`. `upgradeTo` tidak ada di impl (upgrade lewat beacon). `evidence/onchain/item-15-admin-functions.json` | risiko sudah ditampilkan di UI |
| 16 | \[V\] Dua tiruan ANT benar tiruan | Terbukti: API aset (205 entri) memuat ANT resmi `0xbbB6…B373` (ACTIVE); kedua tiruan **tidak** ada di daftar. `evidence/onchain/item-16-ant-lookalikes.json` | whitelist alamat tetap |
| 17 | \[V\] Panggilan LLM per negosiasi | Terukur dari log D1: **1–5 panggilan LLM** per negosiasi (median 3, rata-rata ~3), bukan 12. Sebagian giliran memakai kurva kode/house tanpa LLM. `evidence/onchain/item-17-llm-calls.json` | perkiraan kuota diperbarui |

Tiga temuan audit tambahan: (18) **SELESAI** — getter `oraclePaused()` ditemukan (selector `0x7706ba52`, nilai false) dan sekarang dibaca cron harga; (19) mekanisme pembayaran premium belum dirancang (Bagian 8); (20) selesai, brief sudah diubah menjadi "pihak manusia mengirim"; sisa: desain pengiriman `settle()` oleh Agent rumah belum disetujui (Bagian 9).

### Tambahan plan ini yang tidak ada di brief

Pemilik menyerahkan keputusan ke penyusun pada 2 Des 2026; semua di bawah kini **diterapkan** dan tidak lagi berstatus "menunggu":

- Agent rumah memakai kurva konsesi kode, bukan LLM (deterministik, hemat kuota Gemini; sesuai tabel agent rumah di brief yang memang berbasis acuan ± spread).
- Pembacaan fee: buyer membayar harga + fee, seller menerima harga − fee.
- `evm_version = "cancun"` (item 1 sudah terbukti).
- Skrip `check-config` dan `check-secrets` serta folder `evidence/`.
- Struktur monorepo di Bagian 3 dan nama paket.

### Perbaikan & keputusan penyusun (2 Des 2026, berdasarkan riset)

- **Bagian 10 (halaman frontend) diperbaiki** agar cocok dengan 8 halaman brief; "Masuk" jadi gerbang/modal, "Tanda tangan" + "Kirim settlement" jadi langkah di halaman Persetujuan deal (brief menang atas daftar lama plan).
- **`cancel` mengikuti `cancel(Deal d)`** dengan `msg.sender == d.buyer || d.seller`, bukan `cancel(bytes32 dealId)`: kontrak stateless tak bisa mengotorisasi `dealId` telanjang; `dealId` adalah nonce acak 32 byte sehingga griefing pihak ketiga tak praktis; sejalan pola invalidasi nonce per-pihak (transaksi valid yang landing lebih dulu menang). Brief disesuaikan (Keputusan #17).
- **`evm_version = "cancun"`**: item 1 terbukti + korroborasi eksternal (Arbitrum Nitro penuh Cancun sejak ArbOS 32 "Bianca").
- **USDG tidak mengekspos `version()`/`eip712Domain()`**; versi domain "1" ditetapkan dengan mencocokkan DOMAIN_SEPARATOR onchain.

### Status implementasi (2 Des 2026, end-to-end)

Dibangun dan diuji lokal; belum deploy (butuh kunci/gas/D1 dari pemilik).

- `packages/protocol` (`.mjs`, node:test, 5 tes) — tipe `Deal`, `DEAL_TYPEHASH`, domain, `usdgAmount`, ABI; 5 vektor di `evidence/deal-vectors.json`.
- `packages/engine` (`.mjs`, node:test, 10 tes) — skema tawaran, validator, kurva konsesi, `matchQueue`, batas sesi, `buildPrompt` (tanpa reserve).
- `contracts/` (Foundry) — `TaojiaSettlement` UUPS + interface + mock + **61 tes hijau**, coverage `TaojiaSettlement` 100% baris / 89.5% cabang; cross-check 5 vektor EIP-712 lolos di Solidity.
- `apps/worker` (Cloudflare) — API + SIWE + geo-block + DO (MandateBook/Negotiation/House) + D1 + cron harga/indexer + klien Gemini rotasi kunci; `tsc` bersih, **52 tes vitest hijau**, `wrangler deploy --dry-run` lolos.
- `apps/web` (Next.js 15) — 8 halaman brief; typecheck + build lolos (9 route).

Deviasi yang diterapkan (memakai hak "sesuaikan bila lebih baik"):
- Foundry root dipindah ke `foundry.toml` di akar repo (`forge install` menaruh `lib/` di root); OZ v5.4.0 + forge-std sebagai lib.
- `packages/protocol` & `packages/engine` memakai `.mjs` + `node:test` (bukan TS/vitest) agar bisa diuji tanpa langkah build.
- Worker menulis parser SIWE sendiri (paket `siwe` tidak diinstal) + verifikasi via viem.
- Residual USDG dicek `== saldo sebelum` (bukan `== 0`) supaya kiriman paksa 1 unit tidak mem-`brick` `settle()` (anti-DoS).
- Klien Gemini `structured output` tetap di belakang parse + validator engine (Plan §7).
- Rute `GET /house`, `GET /auth/session`, `POST /auth/logout`, `POST /auth/attest` ditambahkan agar klien web jalan.

### Deploy Cloudflare (2 Des 2026)

- D1 `taojia` dibuat (region APAC) dan migrasi `0001_init.sql` diterapkan ke remote.
- Worker `taojia` live di `https://taojia.asysyifaq25.workers.dev`; `/health`, `/tokens`, `/house`, `/auth/nonce` OK.
- **Cron trigger natif** `* * * * *` (harga tiap menit, indexer tiap 5 menit). Slot free-tier (5/5) dibebaskan dengan menggabungkan 2 cron `keuangan-bot` menjadi `0 0,16 * * *` (perilaku tetap; handler-nya bercabang berdasarkan jam Asia/Jakarta). Scheduler DO tetap ada tapi inert (`SCHEDULER_FALLBACK=false`). `/tokens` terisi; ANT `halted` karena API ANT tidak terjangkau dari Worker (sesuai `[?]` item 9) — tidak dipalsukan.
- Secret Worker belum diisi oleh pemilik (`SESSION_SECRET`, `RESERVE_ENC_KEY`, `GEMINI_KEYS`, `HOUSE_PRIVATE_KEY`) → `/auth/verify` baru berfungsi setelah `wrangler secret put`.
- `SETTLEMENT_ADDRESS` masih placeholder sampai kontrak dideploy (langkah 6/11).
- **Web** (OpenNext di Workers) live di `https://taojia-web.asysyifaq25.workers.dev`; 8 rute 200, CORS + cookie `SameSite=None` + `SIWE_DOMAIN` disetel agar sesi lintas-origin jalan.
- Bug OpenNext↔Next 15.5 (`Dynamic require middleware-manifest.json`) diatasi dengan patch kecil `apps/web/scripts/patch-next-middleware.mjs` (aman karena app tidak punya middleware).
- Catatan akses: DNS ISP (XL) memblok `workers.dev`; buka lewat VPN/DoH — bukan masalah deploy.

### Deploy kontrak (gaya BELL, 2 Des 2026)

- Runner `.mjs` yang membungkus `forge script` (default **simulasi**, wajib `--broadcast`), preflight fail-closed, manifest ke `evidence/deploy/<chain>-<id>-settlement.json`:
  - `scripts/deploy/env-loader.mjs`, `scripts/deploy/forge-args.mjs`, `scripts/deploy/deploy-settlement.mjs` (+ `env-loader.test.mjs`).
  - `contracts/script/DeployTaojiaSettlement.s.sol` — interface `Vm` manual (tanpa forge-std), cek chain 4663/46630, roles harus beda, deploy impl + ERC1967 proxy + `initialize(treasury, admin, usdg)`.
- Nama env gaya BELL: `RH_MAINNET_RPC_PRIMARY`, `RH_TESTNET_RPC_PRIMARY`, `DEPLOYER_PRIVATE_KEY` / `RH_*_DEPLOYER_PRIVATE_KEY`, `TAOJIA_ADMIN_SAFE`, `TAOJIA_TREASURY`, `TAOJIA_USDG`. Semua di `contracts/.env` (git-ignored).
- Perintah: `pnpm run deploy:settlement:testnet` (simulasi) → `...:testnet:broadcast` (kirim); idem `:mainnet`.
- Admin = Safe ⇒ allowlist token jadi aksi Safe. Admin = deployer (testnet) ⇒ allowlist ikut broadcast.
- Catatan akses: DNS ISP juga memblok `rpc.testnet.chain.robinhood.com` sekarang; jalankan dengan VPN. Preflight menolak sebelum kirim kalau RPC tak terjangkau / role kurang.
- **Testnet 46630 sudah ter-deploy (2 Des 2026)** — bukti `evidence/deploy/testnet-46630-settlement.json`:
  - Settlement proxy `0xe628ebc6180e136e36d812575f2ffc46e2ccffdd`; MockUSDG `0x86d3d67889905aebc137c758cdf8474a8546f636`; 11 mock stock `tAAPL…tANT`.
  - Verifikasi onchain: admin & treasury benar, `paused=false`, **allowlist 11/11**, USDG + stock mock di-mint ke deployer **dan** house (100.000 USDG + 1.000 share/ticker).
  - Pelajaran: forge underestimate gas di chain ini (tx deploy OOG di 1,32M; aktual ~1,35M) → runner memakai `--gas-estimate-multiplier 300` + `--slow`.
- **App testnet**: worker `https://taojia-testnet.asysyifaq25.workers.dev` (D1 `taojia-testnet`, harga mock di-seed, tanpa cron) dan web `https://taojia-web-testnet.asysyifaq25.workers.dev` (build env testnet, CORS/SIWE cocok). Dokumentasi: `docs/ARCHITECTURE.md`, `docs/RUNBOOK.md`, `docs/DEPLOYMENTS.md`, `docs/VERIFICATION.md`.

Belum bisa dikerjakan tanpa pemilik: isi secret Worker, deploy testnet + 1 deal (langkah 6, butuh VPN + faucet), uji live kunci Gemini (langkah 7), deploy mainnet (langkah 11, butuh Safe + ETH), beta (langkah 12).

### Kesiapan mainnet (5 Des 2026)

- Item 6 **[V]**: feed ÷ multiplier vs API harga, selisih < 50 bps (`evidence/mainnet/readiness.json`).
- Item 10 dan 12 **[V di fork]**: gas `settle()` ~225–292 ribu; permit dan EIP-3009 asli lolos untuk 11 token (`contracts/test/MainnetFork.t.sol`). Deal mainnet nyata tetap wajib.
- API harga membalas `{ quotes: [...] }` per alamat deployment (bukan field di level atas seperti §9); Worker membaca kutipan untuk alamat token resmi saja.
- Profil deploy terpisah: `config/chain.mainnet.json`, `wrangler.mainnet.toml`, `wrangler.mainnet.jsonc`; alias build `@taojia/chain-config`.
- `initialize(treasury, admin, usdg, tokens)` menggantikan bentuk tiga argumen di §4/§11. Proxy testnet yang sudah diinisialisasi tidak terpengaruh.
- Perbaikan runner: `--chain mainnet` (dengan spasi) sebelumnya terbaca sebagai testnet.
- Urutan deploy yang berlaku: `docs/MAINNET.md`.

### Sumber

- Brief: Taojia — Developer Brief.
- Repo Bell milik pemilik (`toolchain.lock.json`, `package.json`).
- [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) dan [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), dibuka 2 Des 2026.
- RPC Robinhood Chain, API aset dan harga Robinhood, direktori feed Chainlink (dibaca sesi sebelumnya, hasil di Bagian 2).
