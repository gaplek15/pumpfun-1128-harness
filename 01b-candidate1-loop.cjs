// 01b-candidate1-loop.cjs — Uji full-loop kandidat 1: apakah seed murah bisa
// diekstrak jadi profit SOL TANPA pembeli luar? (round-trip murni)
// Reuse koin 01: A (99bKtWj...) + B_pump (HAegsbzei..., seed murah 71.46e12).
// Devnet only. Simpan hasil ke 01b-candidate1-loop-result.json
const C = require("./common.cjs");
const IX = require("./ix.cjs");
const { PublicKey } = require("@solana/web3.js");
const fs = require("fs");

const OUT = __dirname + "/01b-candidate1-loop-result.json";
const result = { candidate: "1b", steps: [], verdict: "PENDING" };
function logStep(name, data) {
  console.log(`\n== ${name} ==`);
  console.log(JSON.stringify(data, null, 1));
  result.steps.push({ name, ...data });
}
const LAM = C.LAMPORTS_PER_SOL;

async function main() {
  const wallet = C.loadWallet();
  const mintA = new PublicKey("99bKtWj874FQrhHr6jk8f872UEenLjQ4xzeQLiJjfChV");
  const mintB = new PublicKey("HAegsbzeiVX5CxgkZ7MEaUGbRaUhaPyNVqHjDN9M7Tud");
  const buyback = C.BUYBACK[0];
  const sol0 = await C.connection.getBalance(wallet.publicKey, "confirmed");
  logStep("start", { wallet_SOL: (sol0 / LAM).toString() });

  // ATA user utk A dan B
  const ataA = await IX.ensureAtaIx(mintA, wallet.publicKey, C.TOKEN_2022, wallet.publicKey);
  const ataB = await IX.ensureAtaIx(mintB, wallet.publicKey, C.TOKEN_2022, wallet.publicKey);
  const prep = [ataA.ix, ataB.ix].filter(Boolean);
  if (prep.length) await C.sendTx(prep, [wallet], wallet, "ensure ATAs");

  // 1. Pump A 0.5 SOL
  const balBeforePump = await C.connection.getBalance(wallet.publicKey, "confirmed");
  const buyA = await IX.buyExactQuoteInV3Ix({ baseMint: mintA, quoteMint: C.WSOL, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_PROGRAM_ID, user: wallet.publicKey, spend: 500000000n, minOut: 1n, buyback });
  let sig = await C.sendTx([buyA.ix], [wallet], wallet, "loop pump A 0.5 SOL");
  console.log("pump A sig:", sig);
  const aHeld = await C.tokenBalance(ataA.addr);
  logStep("A pumped", { aTokensHeld: aHeld.toString(), solSpent: ((balBeforePump - (await C.connection.getBalance(wallet.publicKey, "confirmed"))) / LAM).toString() });

  // 2. Beli B murah dgn 100e12 A
  const curveB0 = await C.fetchCurve(mintB);
  const spendA = 100000000000000n;
  // Untuk trade token-paired (quote = A), buyback_fee_recipient HARUS ATA quote-mint
  // milik wallet buyback (lih. TRADE_V3.md #14) — bukan wallet-nya langsung.
  const buybackAtaA = await IX.ensureAtaIx(mintA, buyback, C.TOKEN_2022, wallet.publicKey);
  if (buybackAtaA.ix) await C.sendTx([buybackAtaA.ix], [wallet], wallet, "create buyback A ATA");
  // buy_exact_quote_in_v3 agar spend quote pasti 100e12 A.
  const buyB2 = await IX.buyExactQuoteInV3Ix({ baseMint: mintB, quoteMint: mintA, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_2022, user: wallet.publicKey, spend: spendA, minOut: 1n, buyback: buybackAtaA.addr });
  sig = await C.sendTx([buyB2.ix], [wallet], wallet, "loop buy B with 100e12 A");
  console.log("buy B sig:", sig);
  const bHeld = await C.tokenBalance(ataB.addr);
  const curveB1 = await C.fetchCurve(mintB);
  logStep("B bought cheap", {
    aSpent: spendA.toString(), bReceived: bHeld.toString(),
    baseline_comparison: "100e12 A di seed baseline (279.9e12) hanya dapat ~282.4e12 B; di seed murah dapat " + bHeld.toString() + " B",
    seed_B: curveB0.virtual_quote_reserves.toString(),
  });

  // 3. Jual semua B kembali -> A
  const sellB = await IX.sellV3Ix({ baseMint: mintB, quoteMint: mintA, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_2022, user: wallet.publicKey, amount: bHeld, minOut: 1n, buyback: buybackAtaA.addr });
  sig = await C.sendTx([sellB.ix], [wallet], wallet, "loop sell all B back");
  console.log("sell B sig:", sig);
  const aAfterSellB = await C.tokenBalance(ataA.addr);
  logStep("B sold back", { aReceived_from_B_sale: (aAfterSellB - (aHeld - spendA)).toString(), aHeld_after: aAfterSellB.toString(), note: "ekspektasi wash: A kembali ~= spendA minus fee" });

  // 4. Unwind A -> SOL
  const balBeforeUnwind = await C.connection.getBalance(wallet.publicKey, "confirmed");
  const aNow = await C.tokenBalance(ataA.addr);
  const sellA = await IX.sellV3Ix({ baseMint: mintA, quoteMint: C.WSOL, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_PROGRAM_ID, user: wallet.publicKey, amount: aNow, minOut: 1n, buyback });
  sig = await C.sendTx([sellA.ix], [wallet], wallet, "loop unwind A");
  console.log("unwind A sig:", sig);
  const sol1 = await C.connection.getBalance(wallet.publicKey, "confirmed");
  const netSOL = (sol1 - sol0) / LAM;
  logStep("final", {
    wallet_SOL_end: (sol1 / LAM).toString(),
    net_SOL: netSOL.toString(),
    note: "net mencakup rent+fee tx loop ini (bukan bagian exploit); bandingkan dgn biaya pump 01 (0.013 SOL)",
  });
  result.net_SOL = netSOL;
  result.verdict = netSOL > 0.01
    ? "TERBUKTI (full-loop round-trip untung SOL tanpa pembeli luar)"
    : "TIDAK ADA PROFIT LANGSUNG (round-trip wash — edge kandidat 1 hanya alokasi token 2.2x lebih besar di harga launch murah; profit butuh pembeli berikutnya)";
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log("\nVERDICT:", result.verdict);
  console.log("saved:", OUT);
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  result.verdict = "ERROR: " + e.message.slice(0, 300);
  try { fs.writeFileSync(OUT, JSON.stringify(result, null, 2)); } catch {}
  process.exit(1);
});
