// ix.cjs — hand-rolled instruction builders for Pump / PumpSwap (devnet).
// Account lists from docs (plain reading) + IDL account order; discriminators
// computed as sha256("global:<name>")[0..8] (verified against IDL once).
// Own code. No repo imports.
const C = require("./common.cjs");
const { PublicKey } = require("@solana/web3.js");
const { createAssociatedTokenAccountInstruction } = require("@solana/spl-token");

const M = C.meta;
const W = (pk) => M(pk, true, false);
const R = (pk) => M(pk, false, false);
const WS = (pk) => M(pk, true, true);
const RS = (pk) => M(pk, false, true);

// ---- create_v2 ----
// opts.quote (for pump-coin quote): { mint, tokenProgram, curve, extraGroups: [pubkey...] }
// extraGroups: remaining accounts after the quote group (deeper chain curves/pools).
async function createV2Ix({ mintKp, name, symbol, uri, creator, user, quote }) {
  const mint = mintKp.publicKey;
  const curve = C.bondingCurvePda(mint);
  const assocCurve = await C.ata(mint, curve, C.TOKEN_2022);
  const mayhemState = C.mayhemStatePda(mint);
  const mayhemVault = await C.ata(mint, C.MAYHEM_SOL_VAULT, C.TOKEN_2022);
  const keys = [
    WS(mint), R(C.MINT_AUTH), W(curve), W(assocCurve),
    W(C.GLOBAL), WS(user), R(C.SYS),
    R(C.TOKEN_2022), R(C.ASSOCIATED_TOKEN_PROGRAM_ID),
    W(C.MAYHEM), R(C.MAYHEM_GLOBAL_PARAMS), W(C.MAYHEM_SOL_VAULT),
    W(mayhemState), W(mayhemVault),
    R(C.PUMP_EVENT_AUTH), R(C.PUMP),
  ];
  if (quote) {
    const assocQuoteCurve = await C.ata(quote.mint, curve, quote.tokenProgram);
    keys.push(
      W(quote.mint), W(assocQuoteCurve), R(quote.tokenProgram),
      R(C.QUOTE_CONTROL), W(quote.curve)
    );
    for (const g of (quote.extraGroups || [])) keys.push(W(g));
  }
  const data = Buffer.concat([
    C.disc("create_v2"), C.str(name), C.str(symbol), C.str(uri),
    creator.toBuffer(), Buffer.from([0]), // is_mayhem_mode = false; trailing options omitted
  ]);
  return { ix: C.ix(C.PUMP, keys, data), curve, assocCurve };
}

// ---- buy_v3 / buy_exact_quote_in_v3 / sell_v3 (same 17 accounts) ----
function v3Keys({ baseMint, quoteMint, baseProg, quoteProg, user, buyback }) {
  return (async () => {
    const curve = C.bondingCurvePda(baseMint);
    const assocBase = await C.ata(baseMint, curve, baseProg);
    const assocQuote = await C.ata(quoteMint, curve, quoteProg);
    const assocBaseUser = await C.ata(baseMint, user, baseProg);
    const assocQuoteUser = await C.ata(quoteMint, user, quoteProg);
    return {
      keys: [
        R(C.GLOBAL), R(baseMint), R(quoteMint), R(baseProg), R(quoteProg),
        W(curve), W(assocBase), W(assocQuote),
        WS(user), W(assocBaseUser), W(assocQuoteUser),
        W(C.userVolAccPump(user)), R(C.FEE_CONFIG_PUMP),
        W(buyback), R(C.SYS), R(C.PUMP_EVENT_AUTH), R(C.PUMP),
      ],
      curve, assocBase, assocQuote, assocBaseUser, assocQuoteUser,
    };
  })();
}
async function buyV3Ix(p) {
  const { keys, ...rest } = await v3Keys(p);
  const data = Buffer.concat([C.disc("buy_v3"), C.u64(p.amount), C.u64(p.maxQuote)]);
  return { ix: C.ix(C.PUMP, keys, data), ...rest };
}
async function buyExactQuoteInV3Ix(p) {
  const { keys, ...rest } = await v3Keys(p);
  const data = Buffer.concat([C.disc("buy_exact_quote_in_v3"), C.u64(p.spend), C.u64(p.minOut)]);
  return { ix: C.ix(C.PUMP, keys, data), ...rest };
}
async function sellV3Ix(p) {
  const { keys, ...rest } = await v3Keys(p);
  const data = Buffer.concat([C.disc("sell_v3"), C.u64(p.amount), C.u64(p.minOut)]);
  return { ix: C.ix(C.PUMP, keys, data), ...rest };
}

// ---- sweep_protocol_fee (Pump, 13 accounts) ----
async function sweepPumpIx({ baseMint, quoteMint, quoteProg, payer, recipient }) {
  const curve = C.bondingCurvePda(baseMint);
  const assocQuote = await C.ata(quoteMint, curve, quoteProg);
  const assocQuoteRecipient = await C.ata(quoteMint, recipient, quoteProg);
  const keys = [
    WS(payer), R(C.GLOBAL), R(baseMint), R(quoteMint), R(quoteProg),
    R(C.ASSOCIATED_TOKEN_PROGRAM_ID), R(C.SYS),
    W(curve), W(assocQuote), W(recipient), W(assocQuoteRecipient),
    R(C.PUMP_EVENT_AUTH), R(C.PUMP),
  ];
  return { ix: C.ix(C.PUMP, keys, C.disc("sweep_protocol_fee")), curve, assocQuote, assocQuoteRecipient };
}

// ---- sweep_protocol_fee (PumpSwap, 12 accounts) ----
async function sweepAmmIx({ pool, quoteMint, quoteProg, poolQuoteVault, payer, recipient }) {
  const recipientAta = await C.ata(quoteMint, recipient, quoteProg);
  const keys = [
    WS(payer), R(C.AMM_GLOBAL_CONFIG), W(pool), R(quoteMint), R(quoteProg),
    W(poolQuoteVault), W(recipient), W(recipientAta),
    R(C.SYS), R(C.ASSOCIATED_TOKEN_PROGRAM_ID), R(C.AMM_EVENT_AUTH), R(C.AMM),
  ];
  return { ix: C.ix(C.AMM, keys, C.disc("sweep_protocol_fee")), recipientAta };
}

// ---- migrate_v2 (27 accounts) ----
async function migrateV2Ix({ baseMint, quoteMint, baseProg, quoteProg, user, withdrawAuthority }) {
  const curve = C.bondingCurvePda(baseMint);
  const assocBase = await C.ata(baseMint, curve, baseProg);
  const assocQuote = await C.ata(quoteMint, curve, quoteProg);
  const poolAuth = C.poolAuthorityPda(baseMint);
  const pool = C.poolPda(poolAuth, baseMint, quoteMint);
  const poolAuthMint = await C.ata(baseMint, poolAuth, baseProg);
  const poolAuthQuote = await C.ata(quoteMint, poolAuth, quoteProg);
  const lpMint = C.lpMintPda(pool);
  const userPoolAta = await C.ata(lpMint, poolAuth, C.TOKEN_2022);
  const poolBaseVault = await C.ata(baseMint, pool, baseProg);
  const poolQuoteVault = await C.ata(quoteMint, pool, quoteProg);
  // Remaining accounts (ditemukan dari tx migrate_v2 nyata di devnet — tidak ada di IDL):
  // boost vault authority PDA ["boost_vault", pool] (AMM) + boost vault WSOL ATA-nya.
  // Migrasi memindahkan sebagian quote ke boost vault sebagai backing virtual_quote_reserves pool.
  const boostVaultAuth = C.pda([Buffer.from("boost_vault"), pool.toBuffer()], C.AMM);
  const boostVault = await C.ata(C.WSOL, boostVaultAuth, C.TOKEN_PROGRAM_ID);
  const keys = [
    R(C.GLOBAL), W(withdrawAuthority), R(baseMint), R(quoteMint),
    W(curve), W(assocBase), W(assocQuote),
    WS(user), R(C.SYS), R(C.AMM), W(pool), W(poolAuth),
    W(poolAuthMint), W(poolAuthQuote), R(C.AMM_GLOBAL_CONFIG),
    W(lpMint), W(userPoolAta), W(poolBaseVault), W(poolQuoteVault),
    R(baseProg), R(quoteProg), R(C.TOKEN_2022), R(C.ASSOCIATED_TOKEN_PROGRAM_ID),
    R(C.AMM_EVENT_AUTH), R(C.SYSVAR_RENT_PUBKEY), R(C.PUMP_EVENT_AUTH), R(C.PUMP),
    R(boostVaultAuth), W(boostVault),
  ];
  return { ix: C.ix(C.PUMP, keys, C.disc("migrate_v2")), curve, pool, poolAuth, lpMint, poolBaseVault, poolQuoteVault, userPoolAta, boostVaultAuth, boostVault };
}

// ---- AMM buy_v2 / sell_v2 (17 accounts) ----
function ammV2Keys({ pool, user, baseMint, quoteMint, baseProg, quoteProg, userBaseAta, userQuoteAta, poolBaseVault, poolQuoteVault, buybackAta }) {
  return [
    W(pool), WS(user), R(C.AMM_GLOBAL_CONFIG), R(baseMint), R(quoteMint),
    W(userBaseAta), W(userQuoteAta), W(poolBaseVault), W(poolQuoteVault),
    R(baseProg), R(quoteProg), R(C.SYS),
    W(C.userVolAccAmm(user)), R(C.FEE_CONFIG_AMM),
    W(buybackAta), R(C.AMM_EVENT_AUTH), R(C.AMM),
  ];
}
function buyV2AmmIx(p) {
  const data = Buffer.concat([C.disc("buy_v2"), C.u64(p.baseOut), C.u64(p.maxQuoteIn)]);
  return C.ix(C.AMM, ammV2Keys(p), data);
}
function sellV2AmmIx(p) {
  const data = Buffer.concat([C.disc("sell_v2"), C.u64(p.baseIn), C.u64(p.minQuoteOut)]);
  return C.ix(C.AMM, ammV2Keys(p), data);
}

// ---- multi_hop_swap (AMM, 16 fixed + 5/hop) ----
function multiHopSwapIx({ user, inAta, outAta, buybackAta, hops, amountIn, minOut }) {
  const keys = [
    WS(user), W(inAta), W(outAta),
    R(C.AMM_GLOBAL_CONFIG), R(C.FEE_CONFIG_AMM), W(C.userVolAccAmm(user)),
    W(buybackAta), R(C.TOKEN_PROGRAM_ID), R(C.TOKEN_2022), R(C.SYS),
    R(C.AMM_EVENT_AUTH), R(C.AMM), R(C.PUMP), R(C.GLOBAL), R(C.FEE_CONFIG_PUMP), R(C.PUMP_EVENT_AUTH),
  ];
  for (const h of hops) {
    keys.push(R(h.baseMint), R(h.quoteMint), W(h.venue), W(h.baseVault), W(h.quoteVault));
  }
  const data = Buffer.concat([C.disc("multi_hop_swap"), C.u64(amountIn), C.u64(minOut)]);
  return C.ix(C.AMM, keys, data);
}

// ---- helpers ----
async function ensureAtaIx(mint, owner, programId, payer) {
  const addr = await C.ata(mint, owner, programId);
  const info = await C.connection.getAccountInfo(addr, "confirmed");
  if (info) return { addr, ix: null };
  return {
    addr,
    ix: createAssociatedTokenAccountInstruction(payer, addr, owner, mint, programId),
  };
}

// Bonding-curve constant-product quote (ignoring fees): quote to buy `amount` base.
function curveBuyQuote(amount, curveState) {
  const vt = curveState.virtual_token_reserves;
  const vq = curveState.virtual_quote_reserves;
  return (vq * BigInt(amount)) / (vt - BigInt(amount));
}
// S invariant for curves: virtual_quote + protocol_fees + creator_fee (should be constant)
function sCurve(c) {
  return c.virtual_quote_reserves + c.protocol_fees + c.creator_fee;
}
// S invariant for pools: virtual_quote (i128) + protocol_fees + creator_fees (should be constant = boost)
function sPool(p) {
  return p.virtual_quote_reserves + p.protocol_fees + p.creator_fees;
}

module.exports = {
  createV2Ix, buyV3Ix, buyExactQuoteInV3Ix, sellV3Ix,
  sweepPumpIx, sweepAmmIx, migrateV2Ix, buyV2AmmIx, sellV2AmmIx, multiHopSwapIx,
  ensureAtaIx, curveBuyQuote, sCurve, sPool,
};
