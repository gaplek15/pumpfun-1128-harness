// 01c-candidate1-unwind.cjs — Lanjutan loop 01b: kurva A sudah complete (akumulasi
// buy test), jadi unwind lewat migrasi + jual di pool. Sekaligus memvalidasi
// perbaikan migrateV2Ix (boost vault remaining accounts).
// Devnet only. Simpan hasil ke 01c-candidate1-unwind-result.json
const C = require("./common.cjs");
const IX = require("./ix.cjs");
const { PublicKey } = require("@solana/web3.js");
const fs = require("fs");

const OUT = __dirname + "/01c-candidate1-unwind-result.json";
const result = { candidate: "1c", steps: [], verdict: "PENDING" };
function logStep(name, data) {
  console.log(`\n== ${name} ==`);
  console.log(JSON.stringify(data, null, 1));
  result.steps.push({ name, ...data });
}
const LAM = C.LAMPORTS_PER_SOL;

async function main() {
  const wallet = C.loadWallet();
  const mintA = new PublicKey("99bKtWj874FQrhHr6jk8f872UEenLjQ4xzeQLiJjfChV");
  const buyback = C.BUYBACK[0];
  const solStart = await C.connection.getBalance(wallet.publicKey, "confirmed");
  const curveA = await C.fetchCurve(mintA);
  logStep("start", { wallet_SOL: (solStart / LAM).toString(), curve_complete: curveA.complete, real_token_reserves: curveA.real_token_reserves.toString() });

  // 1. Migrate A (validasi perbaikan boost vault)
  const g = C.decodeGlobal((await C.connection.getAccountInfo(C.GLOBAL, "confirmed")).data);
  const mig = await IX.migrateV2Ix({ baseMint: mintA, quoteMint: C.WSOL, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_PROGRAM_ID, user: wallet.publicKey, withdrawAuthority: new PublicKey(g.withdraw_authority) });
  // pre-create boost vault ATA (migrasi mengisi WSOL ke sana)
  const boostPre = await IX.ensureAtaIx(C.WSOL, mig.boostVaultAuth, C.TOKEN_PROGRAM_ID, wallet.publicKey);
  if (boostPre.ix) await C.sendTx([boostPre.ix], [wallet], wallet, "create boost vault ATA");
  let sig = await C.sendTx([mig.ix], [wallet], wallet, "migrate A");
  console.log("migrate A sig:", sig);
  const pool = await C.fetchPool(mig.pool);
  const poolBaseVault = await C.tokenBalance(mig.poolBaseVault);
  const poolQuoteVault = await C.tokenBalance(mig.poolQuoteVault);
  logStep("A migrated", {
    pool: mig.pool.toBase58(), poolBaseVault: poolBaseVault.toString(), poolQuoteVault: poolQuoteVault.toString(),
    pool_virtual_quote: pool.virtual_quote_reserves.toString(), S_pool: IX.sPool(pool).toString(),
  });

  // 2. Jual semua A di pool
  const ataA = await C.ata(mintA, wallet.publicKey, C.TOKEN_2022);
  const wsolAta = await C.ata(C.WSOL, wallet.publicKey, C.TOKEN_PROGRAM_ID);
  const buybackWsol = await C.ata(C.WSOL, buyback, C.TOKEN_PROGRAM_ID);
  const aBal = await C.tokenBalance(ataA);
  const sellIx = IX.sellV2AmmIx({ pool: mig.pool, user: wallet.publicKey, baseMint: mintA, quoteMint: C.WSOL, baseProg: C.TOKEN_2022, quoteProg: C.TOKEN_PROGRAM_ID, userBaseAta: ataA, userQuoteAta: wsolAta, poolBaseVault: mig.poolBaseVault, poolQuoteVault: mig.poolQuoteVault, buybackAta: buybackWsol, baseIn: aBal, minQuoteOut: 1n });
  sig = await C.sendTx([sellIx], [wallet], wallet, "sell all A on pool");
  console.log("sell A sig:", sig);
  const solEnd = await C.connection.getBalance(wallet.publicKey, "confirmed");
  const wsolBal = await C.tokenBalance(wsolAta);
  logStep("final", {
    aSold: aBal.toString(), wsol_received_lamports: (wsolBal ?? 0n).toString(),
    wallet_SOL_end: (solEnd / LAM).toString(),
    note: "SOL akhir belum termasuk WSOL di ATA user (unwrapping terpisah); total = SOL + WSOL ATA",
  });
  result.mints = { A: mintA.toBase58(), pool: mig.pool.toBase58() };
  result.verdict = "DONE (lihat angka — loop 01b+01c)";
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
