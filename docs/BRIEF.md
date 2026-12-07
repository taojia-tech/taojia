# Taojia — Developer Brief (Final)

Dec 2, 2026 · @Muhammad Asifaq

## Ringkasan produk

Taojia adalah agent AI yang menawar harga Stock Token untuk pengguna: pengguna menetapkan target dan batas harga rahasia, dua agent saling menawar dalam ronde terbatas, dan pengguna hanya menyetujui hasil akhirnya. Settlement berjalan atomik di Robinhood Chain (chain ID 4663) tanpa Taojia memegang dana pengguna.

**Nama.** *tǎojià* (讨价) berarti "menawar harga", dari ungkapan 讨价还价 (tawar-menawar bolak-balik). Nama tetap Taojia.

**Masalah yang diselesaikan**

- Negosiasi OTC makan waktu: bolak-balik chat, menunggu respons, memantau harga.
- Orang sering menyebut harga batas terlalu awal sehingga kalah posisi tawar.
- Pasar OTC baru biasanya sepi sehingga sulit menemukan lawan transaksi.

**Scope v1**

- **Masuk:** pasangan Stock Token lawan USDG saja; 10 ticker awal (AAPL, NVDA, TSLA, SPY, QQQ, MSFT, GOOGL, AMZN, META, SPCX/SpaceX). Lima yang pertama sudah dicek ada di daftar 205 token resmi; MSFT, GOOGL, AMZN, META, dan SPCX ditambahkan atas permintaan pemilik, feed Chainlink-nya terdaftar di dokumen Chainlink dan sudah dicocokkan dengan API aset Robinhood pada 2 Desember 2026: semua ticker ini, termasuk ANT, berstatus aktif di chain 4663. Ticker lain boleh ditambah dengan syarat sama: ada di daftar token resmi dan punya feed Chainlink. ANT (Anthropic) masuk sebagai ticker ke-11 dengan aturan khusus: tidak ada feed Chainlink untuk ANT, jadi harga acuannya dari API harga Robinhood (api.robinhood.com/rhj/prices/ANT, memuat generatedAt dan isTradingHalt) dengan umur data ditampilkan; negosiasi ANT berhenti saat isTradingHalt true atau data usang, dan agent rumah tidak menawarkan ANT. Alamat resmi ANT 0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373; dua token serupa harus ditolak: meme ANT 0x36c2861a1f94c6f277a388338a4f8a686e0d9b30 dan Pre IPO Token 0x4eb576e9c8a24b5fb11dd8eee5e5e2554ade1cf4; mandat beli dan jual; negosiasi dua agent; log percakapan terbuka; persetujuan manusia wajib; agent rumah; fee per deal; tier premium.
- **Keluar:** swap antar Stock Token, derivatif, fiat, order book privat penuh (batas harga tetap bisa dibaca operator, lihat bagian Keamanan), aplikasi mobile.
- **Di luar brief:** token proyek. Brief tidak memuatnya, jadi dokumen ini tidak merancangnya.

Status dokumen per 2 Desember 2026: belum ada kode yang dibangun. Dokumen ini belum bisa disebut 100% final sampai butir di bagian Status verifikasi dibuktikan dengan transaksi dan panggilan nyata.

## Keputusan

Semua gap di brief asli sudah diputuskan di bawah. Tanda **Ubah** berarti keputusan menyimpang dari tulisan brief, dengan alasannya.

| # | Gap di brief | Keputusan | Dasar |
| --- | --- | --- | --- |
| 1 | Apakah Stock Token bisa ditransfer bebas | Ya untuk v1. Escrow dijadikan atomic swap tanpa penitipan, karena admin token bisa pause, adminBurn, dan upgrade beacon | 205 token ERC-20 standar; simulasi transfer lolos dari 12 dari 12 pemegang EOA; paused() false ([docs](https://docs.robinhood.com/chain/stock-tokens/), cek onchain) |
| 2 | Contract dari Brief 1 (Chirograph) | Ubah. Tidak dipakai; bikin sendiri TaojiaSettlement, upgradable lewat proxy UUPS | Brief 1 tidak ada di materi, dan pencarian tidak menemukan contract bernama Chirograph |
| 3 | Penyimpanan batas harga rahasia | LLM tidak pernah melihat batas harga; hanya kode validator yang tahu. Disimpan terenkripsi AES-GCM | Mencegah bocor lewat prompt injection. Operator tetap bisa membaca, dicatat sebagai risiko |
| 4 | Aturan pencocokan mandat | Per ticker; cocok jika arah berlawanan, zona harga beririsan, dan ukuran memenuhi minimum fill; partial fill diizinkan | Keputusan desain |
| 5 | Batas ronde | Maks 8 penawaran total (4 per sisi), 20 detik per giliran, 5 menit total | Keputusan desain; "ronde terbatas" di brief |
| 6 | Satuan harga | USDG per 1 saham dasar, bukan per token mentah; dikonversi dengan uiMultiplier saat settlement | Rumus saham dasar = jumlah mentah × uiMultiplier ÷ 1e18 ([docs](https://docs.robinhood.com/chain/building-with-stock-tokens)) |
| 7 | Harga pasar sebagai pembanding | Chainlink feed dengan umur data ditampilkan; harga per saham dasar = harga feed dibagi uiMultiplier (menurut dokumen Chainlink, belum dibandingkan dengan harga pasar saham); acuan DEX belum diverifikasi, jadi belum dipakai | Feed AAPL berumur 12,85 jam pada hari kerja; heartbeat 24 jam, deviasi 0,5% ([Chainlink](https://docs.chain.link/data-feeds/tokenized-equity-feeds/robinhood), cek onchain) |
| 8 | Model LLM | Gemini 4 Hydrogen (gemini-4-hydrogen) lewat Gemini API dengan API key Google milik pemilik, model sama untuk kedua sisi; cadangan Workers AI gemma-4-26b-a4b-it | Hydrogen tersedia di free tier Gemini API (dokumen Google AI plans); input dan output gratis dengan batas permintaan di free tier; model lebih pintar bisa mengeksploitasi yang lemah ([ringkasan KuCoin](https://www.kucoin.com/news/flash/anthropic-conducts-ai-powered-secondhand-trading-experiment-reveals-model-intelligence-disparities)) |
| 9 | Stack: Supabase, Inngest atau BullMQ | **Ubah.** Cloudflare Workers + Durable Objects + D1, tanpa server | Durable Objects SQLite tersedia di Workers Free sejak 7 April 2025 ([Cloudflare](https://developers.cloudflare.com/durable-objects/release-notes/)); alarm menggantikan antrean |
| 10 | Fee 0,2 sampai 0,5% | 0,30% notional, 0,15% dari tiap sisi, dibayar dalam USDG | Di dalam rentang brief |
| 11 | Tier premium | Gratis: 3 mandat aktif. Premium: 20 mandat aktif dan gaya negosiasi custom (gaya saja, bukan model). Harga awal 10 USDG per 30 hari | Angka awal, belum diuji pasar |
| 12 | Agent rumah | Kuotasi dari acuan ± spread, dengan batas inventori, ukuran per deal, dan stop-loss harian; berhenti jika data usang atau token di-pause | Detail di bagian Mesin negosiasi |
| 13 | Pembatasan wilayah token | Brief awal: blokir US, Kanada, Inggris, Swiss dan daftar prohibited; pengguna wajib atestasi bukan US Person. **Keputusan pemilik:** seluruh geoblok IP / pemblokiran negara dihapus dari aplikasi sehingga tidak ada negara mana pun yang diblokir; atestasi mandiri non-US tetap diwajibkan di mainnet. | Penghapusan geoblok tidak mengubah ketentuan penerbit atau membuktikan kelayakan legal di semua wilayah; perlu tinjauan hukum sebelum deploy. ([ketentuan Stock Tokens](https://docs.robinhood.com/chain/stock-tokens/)) |
| 14 | Regulasi OJK | Tanpa konsultasi hukum; risiko regulasi ditanggung pemilik dan dibatasi geoblokir serta atestasi | POJK 27/2024 jo. POJK 23/2025 ([OJK](https://ojk.go.id/id/regulasi/Pages/POJK-27-2024-AKD-AK.aspx)) |
| 15 | Uji di testnet | Mock Stock Token di testnet; fork mainnet untuk tes contract | Semua 205 token hanya punya deployment di chain 4663 ([API](https://api.robinhood.com/rhj/assets)) |
| 16 | Cek nama, domain, handle X | Belum bisa dicek dari sini (butuh registrar dan akun X) | Pencarian tidak menemukan produk bernama Taojia di bidang ini |
| 17 | Signature `cancel` (brief: `cancel(bytes32 dealId)`) | **Ubah.** `cancel(Deal calldata d)`, hanya `msg.sender == d.buyer` atau `d.seller` | Kontrak stateless tak bisa otorisasi `dealId` telanjang; `dealId` = nonce acak 32 byte (tak tertebak) sehingga griefing pihak ketiga tak praktis; pola standar invalidasi nonce per-pihak, transaksi valid yang landing lebih dulu menang (riset 2 Des 2026; lihat Plan, Perbaikan & keputusan penyusun) |
| 18 | Allowlist token saat deploy | **Ubah.** `initialize` menerima daftar 11 token, sehingga admin Safe tidak perlu transaksi lanjutan. Alamat nol ditolak; `setTreasury` mengeluarkan event | Deploy atomik, tidak ada jendela contract setengah jadi (5 Des 2026) |
| 19 | Giliran penutup | **Ubah.** Pada giliran terakhirnya, sebuah sisi menerima harga lawan bila memenuhi reserve; bila belum, tawaran terakhir agent pengguna bergerak ke titik tengah (dalam reserve). Sesi berakhir saat kedua sisi menghabiskan 4 tawaran | Konsesi pecahan tidak pernah bersilangan; pengguna tetap harus menyetujui hasil |
| 20 | Agent rumah di mainnet | **Ubah.** Mati saat peluncuran; diaktifkan setelah ada inventori dan kalibrasi stop-loss | Stop-loss berbasis fill tidak menangkap risiko gap harga |
| 21 | Agent rumah di testnet | Aktif 24/7 tanpa cap inventori | Harga mock 24/7 |
| 22 | Harga usang | **Ubah.** Feed lebih dari 24 jam menghentikan mandat baru dan negosiasi ticker itu (bukan hanya melewati jangkar) | Lebih aman untuk uang sungguhan |
| 23 | Kuota LLM | Maks mandat baru per 24 jam: free 20, premium 100 | Mencegah buat-batal menghabiskan kuota Gemini |
| 24 | Deal lewat deadline | Di-expire setelah chain memastikan `dealId` belum terpakai; pihak yang sudah menjalankan bagiannya dilepas kembali ke antrean | Mandat tidak boleh nyangkut |
| 25 | Alamat mainnet | Web `mainnet.taojia.asifaq.com`, API `api-mainnet.taojia.asifaq.com`; Worker dan D1 terpisah dari testnet | Testnet tetap bisa dipakai |

## Hasil riset onchain

Stock Token di chain 4663 adalah ERC-20 standar yang bebas ditransfer saat ini, tetapi satu set admin bersama bisa menghentikan, membakar, dan meng-upgrade token. Itu mengubah desain escrow: contract tidak boleh menitipkan token. Dicek 2 Desember 2026 lewat RPC publik mainnet.

| Fakta | Hasil | Cara cek |
| --- | --- | --- |
| Jumlah token | 205, semua berstatus aktif, semuanya hanya punya deployment di chain 4663 | [API aset Robinhood](https://api.robinhood.com/rhj/assets) |
| Standar | ERC-20, 18 desimal, ERC-8056 dengan uiMultiplier; AAPL bernilai 1,00109 | [docs](https://docs.robinhood.com/chain/building-with-stock-tokens), panggilan uiMultiplier() |
| Transfer bebas | Simulasi transfer (eth\_call) dari 12 pemegang EOA ke alamat acak: 12 lolos. Ke Multicall3 dan alamat dead: lolos | RPC, token AAPL |
| Status pause | tokenPaused() token dan paused() registry sama-sama false saat dicek | RPC |
| Struktur kontrak | 205 dari 205 token adalah proxy ke beacon yang sama (0xe10b6f6b275de231345c20d14ab812db62151b00), implementasi 0xb35490d6f9163de4f80d88dc75c3516eb64c5ae2, 18 desimal semuanya. Pada 2 Desember 2026 tokenPaused() false di ke-205 token dan newUIMultiplier() sama dengan uiMultiplier() di semuanya (tidak ada corporate action tertunda). uiMultiplier bukan 1 di sebagian token, mis. SPY 1,0017, AAPL 1,0011, dan CRWD bernilai 4 | RPC, pola bytecode |
| Fungsi admin | Ada pause dan unpause, adminBurn(address,uint256), mint, updateMultiplier, pauseOracle, dan upgrade lewat beacon dengan AccessControl. Docs Robinhood tidak membahas pause, adminBurn, maupun upgradeability | Selector dari bytecode, nama dari [OpenChain](https://api.openchain.xyz) |
| Permit | permit(), nonces(), dan eip712Domain() ada. Tanda tangan palsu revert dengan error custom 0xf645eedf, bukan revert kosong | RPC |
| Biaya gas | Gas price 0,02 gwei; satu transfer saham sekitar 76.465 gas, setara 0,0000015 ETH | eth\_gasPrice, eth\_estimateGas |
| USDG | 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168, 6 desimal. transferWithAuthorization dan receiveWithAuthorization terdaftar, dengan error khusus, bukan "fungsi tidak ada" | RPC, [docs contracts](https://docs.robinhood.com/chain/contracts) |
| Permit2 dan Multicall3 | Keduanya ada di alamat standar | RPC (getCode) |
| Feed Chainlink AAPL/USD | Proxy 0x6B22A786bAa607d76728168703a39Ea9C99f2cD0, 8 desimal, harga 351,46 USD, terakhir update 12,85 jam sebelum dicek. Kategori risiko Chainlink: High risk. Jam pasar 24/5 | [Chainlink](https://docs.chain.link/data-feeds/price-feeds/addresses?network=robinhood), RPC |
| Likuiditas | Uniswap dilaporkan memegang sekitar 99% likuiditas Stock Token, dengan volume kumulatif 1,5 miliar USD dalam enam minggu | [CryptoBriefing](https://cryptobriefing.com/uniswap-robinhood-chain-stock-token-volume-2/); belum gue ukur sendiri |

**Klaim "walled garden".** Peneliti Electric Capital pada Juli 2025 menyebut token Robinhood hanya bisa berpindah antar wallet yang terdaftar ([The Block](https://www.theblock.co/post/360783/robinhood-pays-5-in-transaction-fees-to-deploy-213-tokenized-stock-contracts-on-arbitrum)). Itu soal token lama di Arbitrum One. Pada token Robinhood Chain hasil cek di atas menunjukkan sebaliknya, dan [Alchemy](https://www.alchemy.com/overviews/tokenized-stocks) menulis tidak ada allowlist untuk transfer sekunder. Karena admin bisa mengubah perilaku lewat beacon, status ini harus dicek ulang sebelum mainnet dan dipantau setelahnya.

**Akibat untuk desain.**

- Settlement membaca pause dan uiMultiplier sebelum mengeksekusi, dan revert jika ada yang berubah.
- Contract tidak pernah memegang token pengguna, sehingga adminBurn dan pause tidak bisa mencuri dana yang sedang "dititipkan".
- Feed Chainlink bisa berumur belasan jam di hari kerja, jadi umur data selalu ditampilkan dan dipakai sebagai syarat.

## Arsitektur dan alur

Satu deal melewati enam langkah, dan hanya langkah 5 yang menyentuh dana.

&#91;embedded content: alur satu deal · 6 langkah, harga acuan di bawah\]

Harga acuan dan status token dibaca oleh validator di langkah 3, halaman persetujuan di langkah 4, dan settlement di langkah 5. Gas dibayar pengguna: pihak manusia mengirim settle() dari wallet-nya sendiri setelah kedua pihak menandatangani (pembeli bila dua manusia; penjual bila lawannya Agent rumah), jadi Taojia tidak menjalankan relayer.

## Smart contract

Satu contract upgradable (proxy UUPS), TaojiaSettlement, menukar USDG dan Stock Token dalam satu transaksi dan tidak menyimpan dana antar transaksi. Ini memenuhi "settlement lewat contract escrow atomik" di brief tanpa menitipkan token yang bisa di-pause atau dibakar admin.

```solidity
struct Deal {
    bytes32 dealId;       // unik, sekaligus nonce
    address buyer;
    address seller;
    address stockToken;   // harus ada di allowlist contract
    uint256 rawAmount;    // jumlah token mentah, 18 desimal
    uint256 multiplier;   // uiMultiplier() yang disepakati, 18 desimal
    uint256 priceUsdg;    // USDG per 1 saham dasar, 6 desimal
    uint256 usdgAmount;   // total USDG, 6 desimal
    uint16  feeBpsEach;   // 15 = 0,15% per sisi
    uint64  deadline;
}

function settle(
    Deal calldata d,
    bytes calldata buyerSig,       // EIP-712; ERC-1271 untuk smart wallet
    bytes calldata sellerSig,
    bytes calldata buyerUsdgAuth,  // EIP-3009 receiveWithAuthorization
    bytes calldata sellerPermit    // EIP-2612 permit; dilewati jika allowance cukup
) external;                        // siapa pun boleh memanggil

function cancel(Deal calldata d) external;   // Ubah: hanya d.buyer atau d.seller (lihat Keputusan #17)
function setPaused(bool p) external;        // hanya Safe, hanya menghentikan settle baru
function setTokenAllowed(address t, bool ok) external; // hanya Safe
```

**Urutan pemeriksaan di settle().** Dua tanda tangan EIP-712 valid; deadline belum lewat dan paling jauh 15 menit dari sekarang; dealId belum dipakai; token ada di allowlist; tokenPaused() false; uiMultiplier() sama dengan multiplier yang disepakati dan newUIMultiplier() tidak berbeda (tidak ada corporate action tertunda); usdgAmount sama dengan rawAmount × multiplier × priceUsdg setelah pembulatan, dengan toleransi satu unit USDG terkecil; usdgAmount tidak melebihi batas per deal.

**Aliran dana dalam satu transaksi.** USDG ditarik dari buyer ke contract lewat receiveWithAuthorization (contract adalah penerima) sebesar usdgAmount ditambah fee buyer, lalu langsung dibagi: penjual menerima usdgAmount dikurangi fee penjual, treasury menerima kedua fee. Stock Token dipindahkan langsung dari seller ke buyer lewat transferFrom setelah permit. Di akhir transaksi saldo contract wajib nol.

**Aturan keamanan.**

- Upgradable lewat proxy UUPS (standar ERC-1967) dengan alamat proxy tetap; implementasi diganti oleh Safe 2 dari 3 tanpa timelock, atas keputusan pemilik. Implementasi tidak bisa diinisialisasi langsung. Fee per sisi dibatasi konstanta maksimum 50 bps di implementasi saat ini; upgrade bisa mengubah batas itu.
- Safe 2 dari 3 bisa pause, mengubah allowlist token, mengganti alamat treasury, dan meng-upgrade implementasi. Tidak ada dana pengguna yang tersimpan di contract. Risiko upgrade jahat atau keliru dibatasi karena tanda tangan permit dan receiveWithAuthorization berlaku untuk jumlah persis dan kedaluwarsa dalam 15 menit, sehingga tidak ada izin berdiri lama yang bisa disalahgunakan; sisanya bergantung pada keamanan kunci Safe, dan tidak ada timelock yang memberi waktu pengguna keluar.
- Batas per deal 1.000 USDG selama beta, bisa dinaikkan Safe setelah review. Tidak ada audit eksternal di anggaran, jadi eksposur sengaja dibatasi.
- Wallet smart contract: tanda tangan deal diterima lewat ERC-1271, tetapi permit hanya untuk EOA; smart wallet harus approve lebih dulu.
- Pengirim transaksi: pembeli, dari wallet-nya sendiri, dan pembeli membayar gasnya dalam ETH. Platform tidak memegang wallet pembayar gas. Private key owner tidak pernah masuk chat, LLM, atau kode agent.

**Estimasi gas.** Dua transfer sekitar 76.465 gas masing-masing ditambah verifikasi tanda tangan; perkiraan kasar 250 ribu sampai 300 ribu gas per settlement, sekitar 0,000006 ETH pada 0,02 gwei. Angka ini harus diukur di testnet.

**Tes.** Foundry dengan fork mainnet 4663 memakai token AAPL dan USDG asli. Fuzz untuk pembulatan. Invarian: hanya Safe yang bisa upgrade, tata letak storage tidak berubah antar versi, dan implementasi tidak bisa diinisialisasi langsung; saldo contract nol setelah settle; settle gagal jika multiplier atau pause berubah; dealId tidak bisa dipakai dua kali; tanda tangan buyer tidak bisa dipakai untuk harga lain. Di testnet, MockStockToken (ERC-20 dengan permit, uiMultiplier, tokenPaused, adminBurn) dan MockUSDG dengan EIP-3009, karena tidak ada Stock Token di testnet.

## Mesin negosiasi dan guardrail

LLM hanya menyusun tawaran terstruktur; kode biasa memutuskan apakah tawaran boleh berlaku. LLM tidak pernah melihat batas harga pengguna, jadi tidak ada yang bisa dibocorkan lewat prompt injection.

**Mandat.** Aset, arah (beli atau jual), ukuran dalam saham dasar, harga target, batas harga rahasia (reserve), batas waktu, minimum fill (bawaan 50%), dan gaya negosiasi (hanya premium bisa custom).

**Pencocokan.** Satu antrean per ticker. Mandat beli dan jual cocok jika reserve pembeli ≥ reserve penjual, ukuran beririsan, dan fill memenuhi minimum kedua sisi. Dipilih pasangan dengan irisan harga terbesar; seri dimenangkan mandat yang lebih tua. Fill sebesar ukuran terkecil, sisanya tetap terbuka.

**Apa yang dilihat agent.** Target sendiri, arah, ukuran, gaya, harga acuan beserta umurnya, riwayat tawaran lawan (harga dan pesan yang sudah disanitasi), nomor ronde, dan sisa ronde. Reserve tidak termasuk.

**Skema tawaran.**

```json
{
  "action": "offer" | "accept" | "walk_away",
  "price_usdg": "351.20",
  "message": "teks polos, maksimum 240 karakter"
}
```

**Validator (kode) memeriksa berurutan.**

1. JSON sesuai skema, tanpa field tambahan. Dua kali gagal berarti agent diganti kurva konsesi kode: harga berikutnya = harga sendiri terakhir + 25% jarak ke tawaran lawan, dipotong di reserve.
2. Harga pembeli tidak boleh di atas reserve pembeli; harga penjual tidak boleh di bawah reserve penjual.
3. Konsesi monoton: tawaran pembeli tidak boleh turun, tawaran penjual tidak boleh naik.
4. Harga harus dalam ±15% dari harga acuan selama acuan segar (umur di bawah 24 jam).
5. accept hanya sah jika tawaran lawan terakhir memenuhi reserve sendiri, dicek oleh kode; harga deal = tawaran itu.
6. Jika tawaran pembeli sama atau lebih tinggi dari tawaran penjual, deal terjadi di titik tengah, dibulatkan ke 6 desimal.
7. Pesan disanitasi: URL, alamat 0x, blok kode, dan karakter kontrol dibuang, lalu dipotong 240 karakter.

Negosiasi berakhir tanpa deal setelah 8 tawaran, 20 detik tanpa giliran, atau 5 menit total.

**Pertahanan prompt injection.**

- Pesan lawan masuk ke prompt sebagai data dalam bidang bertanda tidak tepercaya; hanya tiga field terstruktur yang pernah mengubah keadaan.
- Agent tidak punya tool, tidak punya akses jaringan, dan tidak memegang kunci apa pun.
- Kedua sisi memakai model yang sama, sehingga tidak ada keuntungan dari agent yang lebih pintar.
- Log ditampilkan dengan escape HTML penuh; pesan tidak pernah dirender sebagai markup.
- Tes red team sebelum beta: korpus injeksi (minta reserve, minta abaikan aturan, minta harga di luar batas) dan target nol pelanggaran validator.

**Agent rumah.** Ada agar pengguna awal punya lawan transaksi. Selalu berlabel "Agent rumah" di UI dan log, tidak pernah melihat reserve pengguna, dan dipisahkan dari metrik.

| Parameter | Nilai awal |
| --- | --- |
| Ticker | AAPL, NVDA, TSLA, SPY, QQQ, MSFT, GOOGL, AMZN, META, SPCX (feed sembilan ticker selain AAPL terdaftar di dokumen Chainlink, nilai onchain dibaca saat pengerjaan) |
| Target kuotasi | acuan ± 0,25% |
| Reserve (sisi yang tidak boleh dilanggar) | acuan ± 0,10% |
| Inventori maksimum per ticker | 300 USD (testnet: tanpa batas) |
| Ukuran maksimum per deal | 100 USD |
| Stop-loss harian | 20 USD, setelah itu agent rumah berhenti sampai direset manual |
| Berhenti otomatis | feed berumur lebih dari 24 jam, oraclePaused atau tokenPaused, multiplier tertunda, atau akhir pekan dan hari libur |

Semua angka itu parameter awal dan harus dikalibrasi dengan data uji. Dengan gas 0,02 gwei, biaya gas bukan penghalang; risiko utamanya adalah gap harga setelah fill.

## Backend, infrastruktur, dan frontend

Seluruh sistem selain LLM jalan di tier gratis Cloudflare tanpa server sendiri. Satu Durable Object per negosiasi menggantikan worker antrean di brief: tiap ronde dijalankan oleh alarm, sehingga Inngest atau BullMQ tidak diperlukan.

| Komponen | Teknologi | Tugas |
| --- | --- | --- |
| API | Worker dengan REST dan SIWE | Login wallet, mandat, persetujuan deal |
| MandateBook | Durable Object per ticker | Antrean mandat dan pencocokan |
| Negotiation | Durable Object per negosiasi | Ronde lewat alarm, log append-only, WebSocket untuk dashboard live |
| Pengirim settlement | Wallet pembeli lewat frontend | Pembeli menekan tombol Settle dan mengirim settle() dari wallet-nya, membayar gas sendiri |
| Price service | Worker dengan Cron | Baca feed Chainlink, uiMultiplier, dan status pause tiap menit |
| Indexer | Cron Trigger | Membaca event Settled dan Cancelled lewat getLogs, memperbarui D1 |
| Database | D1 dan SQLite di Durable Object | Pengguna, mandat (reserve terenkripsi AES-GCM), deal, log |
| LLM | Gemini API lewat HTTPS dari Worker | gemini-4-hydrogen, API key disimpan sebagai secret Worker; cadangan Workers AI gemma-4-26b-a4b-it |
| Frontend | Next.js di Cloudflare dengan wagmi dan viem | Delapan halaman di bawah |

**Kapasitas gratis.** Durable Objects dan Workers tidak lagi dibatasi oleh kuota LLM. Untuk LLM, Gemini 4 Hydrogen tersedia di free tier Gemini API (Google AI plans), tetapi angka batas permintaan per hari tidak saya temukan, jadi kapasitas gratisnya belum diketahui. Brief ini hanya memakai free tier: tidak ada biaya LLM dan tidak ada tier berbayar. Konsekuensi desain: (1) penghitung kuota di Worker membatasi jumlah negosiasi aktif dan jumlah negosiasi per pengguna per hari; (2) saat Gemini API membalas 429 RESOURCE\_EXHAUSTED, giliran itu memakai kurva konsesi kode, bukan menunggu, sehingga negosiasi tetap selesai; (3) tingkat thinking diset rendah karena token output mencakup thinking dan menghabiskan kuota; (4) batas RPM, TPM, dan RPD untuk Hydrogen hanya terlihat di halaman rate limit AI Studio dan tidak dipublikasikan Google dalam angka tetap, jadi dibaca dan dicatat sebelum beta. Rotasi kunci: 2 sampai 3 API key disimpan sebagai secret Worker dan dipakai bergantian; saat satu kunci membalas 429, Worker pindah ke kunci berikutnya, dan bila semuanya habis, giliran memakai kurva konsesi kode. Batas Google berlaku per project, bukan per API key, sehingga kunci hanya menambah kuota bila berasal dari project Google Cloud yang berbeda. Dokumen billing Google menyebut prompt di tier berbayar tidak dipakai untuk meningkatkan produk Google; di free tier berlaku sebaliknya, jadi pesan negosiasi (tanpa reserve) akan terkirim ke Google dan bisa dipakai untuk itu. Durable Objects Workers Free: 100.000 request per hari dan 5 GB penyimpanan ([Cloudflare](https://developers.cloudflare.com/durable-objects/platform/pricing)). Apakah itu cukup untuk uji tertutup 10 sampai 20 pengguna belum diukur.

**Auth dan wilayah.** Login dengan Sign-In with Ethereum. Brief awal memblokir di edge negara terlarang ([daftar resmi](https://docs.robinhood.com/rhj/restricted-jurisdictions)). Atas keputusan pemilik, seluruh geoblok IP dan daftar negara terblokir dihapus dari kode sehingga tidak ada pemblokiran negara mana pun; pada profil mainnet, atestasi bukan US Person tetap diminta sebelum mandat pertama dan disimpan beserta waktunya. Atestasi adalah pernyataan pengguna, bukan verifikasi lokasi atau bukti hukum.

**Delapan halaman frontend.**

1. Beranda: apa itu Taojia, cara kerja, dan pernyataan risiko.
2. Dashboard mandat dengan status negosiasi live.
3. Form mandat: aset, arah, ukuran, target, batas harga rahasia, batas waktu, minimum fill.
4. Negosiasi live: log percakapan agent yang bisa dibaca manusia, garis waktu tawaran, harga acuan.
5. Persetujuan deal: harga, fee, perbandingan dengan harga acuan beserta umur datanya, tombol tanda tangan.
6. Riwayat: deal selesai dengan tautan transaksi di explorer.
7. Transparansi agent rumah: inventori, laba rugi, parameter.
8. Pengaturan: wallet, tier, atestasi wilayah.

**Bahasa untuk pemula.** Stock Token ditulis apa adanya sebagai surat utang yang diterbitkan Robinhood Assets (Jersey) Limited, bukan saham. Setiap halaman memuat pernyataan tidak berafiliasi dengan Robinhood.

## Model bisnis dan modal

Pendapatan datang dari fee 0,30% per deal yang selesai (0,15% dari tiap sisi, dalam USDG) dan tier premium. Biaya per deal nyaris nol: LLM di free tier tanpa biaya; gas settlement (sekitar 0,000006 ETH, estimasi) dibayar pembeli, sehingga satu deal 100 USD menghasilkan 0,30 USD fee. Token proyek tidak ada di brief dan tidak dirancang di sini.

**Modal yang dibutuhkan** (di luar domain dan hosting, sesuai permintaan):

| Lingkungan | Item | Jumlah | Nasib |
| --- | --- | --- | --- |
| Testnet | Semua | 0 | Faucet, Mock token, infrastruktur gratis |
| Mainnet | ETH untuk deploy contract | ≈ 0,002 sampai 0,005 ETH | Habis jadi gas, kecil |
| Mainnet | Inventori agent rumah | 0 jika agent rumah dimatikan; rekomendasi awal 100 sampai 200 USD | Tidak habis, tetapi menanggung risiko harga; stop-loss harian 20 USD |
| Mainnet | Tes pertama | beberapa USDG dan satu Stock Token kecil | Habis sebagai biaya tes |
| Opsional | Tidak ada biaya opsional | 0 | Semua infrastruktur memakai tier gratis; bila jatah terlampaui, fitur dibatasi, bukan membeli paket |

Angka ETH berasal dari gas 0,02 gwei dikali estimasi gas per transaksi; harus dikonfirmasi lewat pengukuran di testnet. Inventori agent rumah adalah keputusan risiko pemilik, bukan biaya teknis: tanpa agent rumah, pengguna awal bisa kesulitan menemukan lawan transaksi.

**Metrik sukses 3 bulan.** Persentase negosiasi yang berakhir deal; rata-rata selisih harga deal terhadap harga acuan (dalam bps, hanya dihitung bila acuan berumur di bawah 24 jam dan tanpa deal dengan agent rumah); waktu dari mandat sampai settlement.

## Urutan kerja

Tidak ada fase, tenggat, atau estimasi minggu. Urutan di bawah hanya soal ketergantungan: langkah berikutnya butuh hasil langkah sebelumnya. Kalau satu langkah bisa selesai dalam sehari, ya selesai dalam sehari.

1. Mesin negosiasi off-chain: skema JSON, validator, guardrail, agent rumah. Tanpa blockchain.
2. Contract TaojiaSettlement beserta tes di fork mainnet.
3. Deploy ke testnet dengan Mock token.
4. Frontend 8 halaman.
5. Mainnet dengan nominal kecil, batas 1.000 USDG per deal.

Pemeriksaan yang dikerjakan di sepanjang jalan (daftar periksa, bukan gerbang waktu):

- Validator tidak bisa ditembus di korpus serangan injeksi; tawaran agent mengalahkan kurva konsesi kode.
- Invarian contract lulus, gas diukur, dan permit serta receiveWithAuthorization terbukti dengan tanda tangan asli.
- Uji serang (red team) dan metrik dari pengguna uji.
- Transferabilitas Stock Token dicek ulang sebelum mainnet.
- Tanpa konsultasi hukum dan tanpa audit eksternal, keputusan pemilik; risiko regulasi OJK dan batasan penerbit ditanggung pemilik.

## Keamanan dan risiko

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Prompt injection dari agent lawan | Tawaran dimanipulasi | LLM tidak melihat reserve, validator kode memutuskan, agent tanpa tool, red team sebelum beta |
| Operator bisa membaca batas harga | Kebocoran reserve | Enkripsi AES-GCM, akses terbatas, tidak masuk log. v1 tidak trust-minimized dan dinyatakan di UI; TEE atau ZK baru dipertimbangkan setelah v1 |
| Admin token: pause, adminBurn, upgrade beacon | Settlement gagal atau perilaku token berubah | Tanpa penitipan dana; cek pause dan uiMultiplier sebelum settle; pantau implementation() beacon dan beri alarm jika berubah |
| Corporate action mengubah uiMultiplier | Harga atau jumlah salah | Settlement revert; negosiasi ditahan saat multiplier tertunda atau oracle di-pause |
| Harga acuan usang | Perbandingan menyesatkan | Umur data selalu tampil, syarat 24 jam, dikeluarkan dari metrik |
| Agent rumah menanggung risiko harga | Rugi inventori | 300 USD per ticker, 100 USD per deal, stop-loss 20 USD per hari, berhenti otomatis saat feed usang atau akhir pekan |
| Bug contract | Kehilangan dana dalam satu transaksi | Tanpa penitipan, batas 1.000 USDG per deal, tes invarian di fork. Tidak ada audit eksternal, dinyatakan terbuka. Contract bisa di-upgrade Safe tanpa timelock (lihat Aturan keamanan) |
| LLM menawar lebih buruk dari kurva sederhana | Pengguna rugi | Dibandingkan dengan kurva konsesi kode saat tes negosiasi; kurva itu juga jadi cadangan |
| Batas free tier Gemini API berubah atau kuota habis | Negosiasi berhenti | Angka batas free tier hanya terlihat di AI Studio, tidak dipublikasikan Google; saat kuota habis, giliran memakai kurva konsesi kode. Cadangan Workers AI gemma juga belum terbukti: Cloudflare membatasi sebagian model ke plan Paid sejak 28 Juli 2026 (changelog) |
| Regulasi OJK dan batasan penerbit token | Dianggap perantara; pembatasan wilayah | Geoblokir dan atestasi; Stock Token disebut surat utang penerbit. Ini bukan nasihat hukum atau keuangan |
| Nama dan branding | Kesan berafiliasi dengan Robinhood | Tanpa logo atau nama Robinhood, pernyataan tidak berafiliasi di setiap halaman; cek domain, handle X, dan merek dagang Taojia |

## Status verifikasi

Brief ini belum bisa disebut 100% final sampai butir di kolom "Belum terbukti" dibuktikan dengan transaksi dan kunci asli. Yang sudah dicek saya tandai jujur di bawah.

| Sudah diverifikasi (onchain atau dokumen) | Belum terbukti, dicek saat pengerjaan |
| --- | --- |
| Chain 4663, gas 0,02 gwei, RPC publik berfungsi | Perilaku nyata structured output Gemini 4 Hydrogen dengan skema tawaran (panduan developer Google memuat contoh structured output, belum diuji) dan batas permintaan free tier Gemini API, serta apakah memakai beberapa project untuk menambah kuota diizinkan syarat layanan Google (belum saya baca) |
| 205 Stock Token ERC-20, 18 desimal, ERC-8056 (uiMultiplier) | Hubungan harga feed dengan multiplier: dokumen Chainlink menyebut harga feed adalah harga saham dikali multiplier, sehingga harga per saham dasar = harga feed dibagi uiMultiplier; belum dibandingkan dengan harga pasar saham |
| 205 dari 205 token memakai beacon yang sama, tidak ada yang di-pause; fungsi admin pause, adminBurn, mint, updateMultiplier, upgrade beacon | Fungsi admin lain (adminBurn, upgrade beacon) hanya terbaca dari bytecode, belum dites |
| Transfer terbuka (simulasi eth\_call) dan permit EIP-2612 ada | Referensi harga dari DEX (quoter dan pool Uniswap) |
| USDG 6 desimal dengan EIP-3009; Permit2 dan Multicall3 ada | receiveWithAuthorization dan permit berhasil dengan tanda tangan asli |
| Feed AAPL/USD: 8 desimal, heartbeat 24 jam, deviasi 0,5%, terakhir diperbarui sekitar 12,85 jam sebelum dicek | Gas settlement terukur (250 sampai 300 ribu gas masih estimasi) |
| Batas gratis Cloudflare (Durable Objects) dari dokumentasi; Hydrogen tersedia di free tier Gemini API (Google AI plans) | Keandalan alarm Durable Object di bawah beban; perilaku upgrade proxy UUPS di Robinhood Chain (belum diuji di testnet) |
| Daftar wilayah terbatas penerbit; Indonesia dan Thailand tidak tercantum | Domain, handle X, dan merek dagang Taojia |
|  | Status hukum (tanpa konsultasi, keputusan pemilik) (OJK POJK 27/2024 jo. POJK 23/2025) |
|  | Angka volume likuiditas (dari berita, tidak saya ukur) |

Kapasitas free tier Gemini (jumlah negosiasi per hari) belum diketahui karena Google tidak mempublikasikan angkanya; jumlah panggilan per negosiasi (asumsi 12) juga belum diukur. Proxy feed standar menurut dokumen Chainlink: NVDA 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15, TSLA 0x4A1166a659A55625345e9515b32adECea5547C38, SPY 0x319724394D3A0e3669269846abE664Cd621f9f6A, QQQ 0x80901d846d5D7B030F26B480776EE3b29374C2ae, MSFT 0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E, GOOGL 0xF6f373a037c30F0e5010d854385cA89185AE638b, AMZN 0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C, META 0x7C38C00C30BEe9378381E7B6135d7283356D71b1, SPCX 0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb (semuanya berkategori High risk, jam pasar 24/5). Pencarian feed untuk Anthropic di dokumen Chainlink tidak menemukan hasil. Alamat resmi ANT terkonfirmasi dari API aset Robinhood (status aktif, chain 4663) dan API harga Robinhood, yang pada 2 Desember 2026 mengembalikan bid 107,36, ask 107,40, isTradingHalt false, dan generatedAt (sesuai bentuk yang dibaca repo belldex/bell). Daftar enam puluh dua feed di direktori Chainlink mencocokkan semua alamat proxy di atas (heartbeat 86.400 detik, deviasi 0,5%) dan tidak memuat ANT. Dibaca onchain pada 2 Desember 2026 sekitar 13.45 WIB (harga feed, umur data): AAPL 351,46 (16,2 jam), NVDA 153,99 (2,8 jam), TSLA 418,69 (3,5 jam), SPY 738,55 (19,6 jam), QQQ 665,00 (3,5 jam), MSFT 477,07 (12,5 jam), GOOGL 294,74 (2,9 jam), AMZN 262,34 (6,7 jam), META 641,34 (3,1 jam), SPCX 135,21 (3,9 jam); semuanya 8 desimal. Dua token serupa ANT dicatat dari repo belldex/bell dan belum saya cek sendiri. Dokumen Robinhood menyarankan memeriksa L2 Sequencer Uptime Feed sebelum membaca harga; alamat feed itu belum diverifikasi.

**Pembaruan 5 Desember 2026 (fork mainnet 4663).** Harga feed ÷ uiMultiplier cocok dengan API harga Robinhood (selisih di bawah 50 bps pada 10 ticker, `evidence/mainnet/readiness.json`). `settle()` dengan USDG asli dan ke-11 Stock Token asli, memakai permit EIP-2612 dan `receiveWithAuthorization` bertanda tangan nyata, lolos di fork; gas sekitar 225 ribu (292 ribu pada token pertama). Yang masih menunggu mainnet nyata: satu deal sungguhan. Runbook: `docs/MAINNET.md`.

## Yang dibutuhkan dari pemilik

- Akun Cloudflare, domain, dan 2 sampai 3 API key Google AI Studio dari project berbeda (diisi sebagai secret Worker, tidak pernah dikirim lewat chat)
- Wallet deployer; kunci privat tidak pernah dikirim lewat chat
- Penanda tangan Safe 2 dari 3
- ETH kecil (sekitar 0,002 sampai 0,005) untuk gas mainnet
- USDG untuk agent rumah dan pengujian
- Akun X (semua posting manual, tanpa API berbayar)
- Tidak perlu penasihat hukum atau auditor eksternal
- WalletConnect project id

## Sumber

- Dokumentasi Robinhood Chain dan Stock Token (ERC-8056, daftar wilayah terbatas)
- RPC mainnet Robinhood Chain (pembacaan langsung)
- Chainlink Data Feeds, feed AAPL/USD
- Dokumentasi Cloudflare Workers, Durable Objects, Workers AI dan [changelog 28 Juli 2026](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/)
- Brief 2 (Taojia) dan Brief 3 (Xunjia) dari pemilik
