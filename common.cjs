// common.cjs — harness infra for pump.fun devnet verification.
// Own code written from public docs (plain reading). No repo imports.
// Devnet ONLY. Never mainnet. Never real funds.
const { ProxyAgent, setGlobalDispatcher } = require("undici");
setGlobalDispatcher(new ProxyAgent("http://hatch-egress-proxy:3128"));
const {
  Connection, PublicKey, Keypair, Transaction, TransactionInstruction,
  SystemProgram, SYSVAR_RENT_PUBKEY, ComputeBudgetProgram, LAMPORTS_PER_SOL,
} = require("@solana/web3.js");
const {
  getAssociatedTokenAddress, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID,
} = require("@solana/spl-token");
const crypto = require("crypto");
const fs = require("fs");

const RPC = "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");

const PUMP = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const AMM = new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA");
const FEES = new PublicKey("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ");
const MAYHEM = new PublicKey("MAyhSmzXzV1pTf7LsNkrNwkWKTo4ougAJ1PPg47MD4e");
const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const WSOL = new PublicKey("So11111111111111111111111111111111111111112");
const SYS = SystemProgram.programId;

const GLOBAL = new PublicKey("4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf");
const QUOTE_CONTROL = new PublicKey("6z6GDdfb2AjR9ZhJmAUQ5cipJCVxQvLJhB2H8mCwTFBP");
const FEE_CONFIG_PUMP = new PublicKey("8Wf5TiAheLUqBrKXeYg2JtAFFMWtKdG2BSFgqUcPVwTt");
const FEE_CONFIG_AMM = new PublicKey("5PHirr8joyTMp9JMm6nW7hNDVyEYdkzDqazxPD7RaTjx");
const AMM_GLOBAL_CONFIG = new PublicKey("ADyA8hdefvWN2dbGGWFotbzWxrAvLW83WG6QCVXvJKqw");

const BUYBACK = [
  "5YxQFdt3Tr9zJLvkFccqXVUwhdTWJQc1fFg2YPbxvxeD",
  "9M4giFFMxmFGXtc3feFzRai56WbBqehoSeRE5GK7gf7",
  "GXPFM2caqTtQYC2cJ5yJRi9VDkpsYZXzYdwYpGnLmtDL",
  "3BpXnfJaUTiwXnJNe7Ej1rcbzqTTQUvLShZaWazebsVR",
  "5cjcW9wExnJJiqgLjq7DEG75Pm6JBgE1hNv4B2vHXUW6",
  "EHAAiTxcdDwQ3U4bU6YcMsQGaekdzLS3B5SmYo46kJtL",
  "5eHhjP8JaYkz83CWwvGU2uMUXefd3AazWGx4gpcuEEYD",
  "A7hAgCzFw14fejgCp387JUJRMNyz4j89JKnhtKU8piqW",
].map((s) => new PublicKey(s));

// Old (pre-rotation, 25 Nov) normal fee recipients — from FEE_RECIPIENTS.md
const OLD_RECIPIENTS = [
  "62qc2CNXwrYqQScmEdiZFFAnJR262PxWEuNQtxfafNgV",
  "7VtfL8fvgNfhz17qKRMjzQEXgbdpnHHHQRh54R9jP2RJ",
  "7hTckgnGnLQR6sdH7YkqFTAA7VwTfYFaZ6EhEsU3saCX",
  "9rPYyANsfQZw3DnDmKE3YCQF5E8oD89UXoHn9JFEhJUz",
  "AVmoTthdrX6tKt4nDjco2D775W2YK3sDhxPcMmzUAmTY",
  "CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM",
  "FWsW1xNtWscwNmKv6wVsU1iTzRN6wmmk3MjxRP5tT7hz",
  "G5UZAVbAf46s7cKWoyKu8kYTip9DGTpbLZ2qa9Aq69dP",
].map((s) => new PublicKey(s));

// New (post-rotation, 25 Nov) fee recipients — from FEE_RECIPIENT_ROTATION.md
const NEW_RECIPIENTS = [
  "2aSWZ3QXsNLVVBr1UB1HxSw7sqMRR2pv2qa5ohsTi5Gp",
  "DrcDxWxLi3i7Yd7cTyCyd44DE7pwS9BvFxSsPx1c7XTv",
  "EAN7utdjyxhKVaqA69DRyxW5ffBhnidRZfifmfhwUgPm",
  "Fso3Ggq2Um1pQT6Uzq8wDicgRh62vANYZUT8uqJd2fXh",
  "BWNNnhN6id5j71h5wfkzmXjnV2fgF9zA61FqGJJjnakw",
  "Eh7hTLi6iMbT55jAEYVgtN5QaSb6z9Ytzwxs2LGG5qg4",
  "3Mqk6qHEj7r3TFNFYjCP85a5venbp2mefYQTSKVVchBC",
  "A3cm36KqisUXVTSRCK6VQ7kvXLene4gsbQedhcd5MujQ",
].map((s) => new PublicKey(s));

function pda(seeds, programId) {
  return PublicKey.findProgramAddressSync(seeds, programId)[0];
}
const MINT_AUTH = pda([Buffer.from("mint-authority")], PUMP);
const PUMP_EVENT_AUTH = pda([Buffer.from("__event_authority")], PUMP);
const AMM_EVENT_AUTH = pda([Buffer.from("__event_authority")], AMM);
const MAYHEM_GLOBAL_PARAMS = pda([Buffer.from("global-params")], MAYHEM);
const MAYHEM_SOL_VAULT = pda([Buffer.from("sol-vault")], MAYHEM);
const bondingCurvePda = (mint) => pda([Buffer.from("bonding-curve"), mint.toBuffer()], PUMP);
const poolAuthorityPda = (mint) => pda([Buffer.from("pool-authority"), mint.toBuffer()], PUMP);
const poolPda = (poolAuth, baseMint, quoteMint) =>
  pda([Buffer.from("pool"), Buffer.from([0, 0]), poolAuth.toBuffer(), baseMint.toBuffer(), quoteMint.toBuffer()], AMM);
const lpMintPda = (pool) => pda([Buffer.from("pool_lp_mint"), pool.toBuffer()], AMM);
const userVolAccPump = (user) => pda([Buffer.from("user_volume_accumulator"), user.toBuffer()], PUMP);
const userVolAccAmm = (user) => pda([Buffer.from("user_volume_accumulator"), user.toBuffer()], AMM);
const mayhemStatePda = (mint) => pda([Buffer.from("mayhem-state"), mint.toBuffer()], MAYHEM);

async function ata(mint, owner, programId) {
  // allowOwnerOffCurve=true: banyak owner di sini adalah PDA (curve, pool, poolAuth, vault)
  return getAssociatedTokenAddress(mint, owner, true, programId);
}

// ---- encoding helpers (Borsh, hand-rolled) ----
function disc(name) {
  return crypto.createHash("sha256").update("global:" + name).digest().subarray(0, 8);
}
function u64(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}
function str(s) {
  const t = Buffer.from(s, "utf8");
  const l = Buffer.alloc(4);
  l.writeUInt32LE(t.length);
  return Buffer.concat([l, t]);
}
// Anchor Option<bool>: 1 byte discriminant (0=None,1=Some) + 1 byte bool
function optBool(v) {
  if (v === undefined || v === null) return Buffer.from([0]);
  return Buffer.from([1, v ? 1 : 0]);
}
function optU64(v) {
  if (v === undefined || v === null) return Buffer.from([0]);
  return Buffer.concat([Buffer.from([1]), u64(v)]);
}

// ---- wallet (Miss Wallet Solana, devnet only) ----
function loadWallet() {
  const raw = JSON.parse(
    fs.readFileSync(process.env.HOME + "/workspace/wallets/miss-wallet/solana-id.json", "utf8")
  );
  const kp = Keypair.fromSecretKey(Uint8Array.from(raw));
  if (kp.publicKey.toBase58() !== "284nsKDhjEh8Xg9YVNzeapEPeq6KVtRBxCiZtPZZ34PJ") {
    throw new Error("wallet pubkey mismatch — refusing to sign");
  }
  return kp;
}

// ---- account decoders (field order from IDL types, read via plain viewing) ----
class R {
  constructor(buf) {
    this.b = buf;
    this.o = 8; // skip 8-byte Anchor discriminator
  }
  u64() {
    if (this.o + 8 > this.b.length) return 0n;
    const v = this.b.readBigUInt64LE(this.o);
    this.o += 8;
    return v;
  }
  i128() {
    if (this.o + 16 > this.b.length) return 0n;
    const lo = this.b.readBigUInt64LE(this.o);
    const hi = this.b.readBigInt64LE(this.o + 8);
    this.o += 16;
    return (hi << 64n) | lo;
  }
  u16() {
    if (this.o + 2 > this.b.length) return 0;
    const v = this.b.readUInt16LE(this.o);
    this.o += 2;
    return v;
  }
  u8() {
    if (this.o + 1 > this.b.length) return 0;
    const v = this.b.readUInt8(this.o);
    this.o += 1;
    return v;
  }
  bool() {
    return this.u8() !== 0;
  }
  pubkey() {
    if (this.o + 32 > this.b.length) return "11111111111111111111111111111111";
    const v = new PublicKey(this.b.subarray(this.o, this.o + 32)).toBase58();
    this.o += 32;
    return v;
  }
}

function decodeBondingCurve(buf) {
  const r = new R(buf);
  return {
    virtual_token_reserves: r.u64(),
    virtual_quote_reserves: r.u64(),
    real_token_reserves: r.u64(),
    real_quote_reserves: r.u64(),
    token_total_supply: r.u64(),
    complete: r.bool(),
    creator: r.pubkey(),
    is_mayhem_mode: r.bool(),
    is_cashback_coin: r.bool(),
    quote_mint: r.pubkey(),
    creator_fee_bps: r.u64(),
    can_edit_creator_fee: r.bool(),
    is_holder_reward: r.bool(),
    creator_fee: r.u64(),
    protocol_fees: r.u64(),
    depth: r.u8(),
    initial_virtual_quote_reserves: r.u64(),
    post_complete_base_out: r.u64(),
    post_complete_quote_in: r.u64(),
    created_at_slot: r.u64(),
    tax_exempt_creator: r.pubkey(),
    len: buf.length,
  };
}

function decodeGlobal(buf) {
  const r = new R(buf);
  const o = {
    initialized: r.bool(),
    authority: r.pubkey(),
    fee_recipient: r.pubkey(),
    initial_virtual_token_reserves: r.u64(),
    initial_virtual_sol_reserves: r.u64(),
    initial_real_token_reserves: r.u64(),
    token_total_supply: r.u64(),
    fee_basis_points: r.u64(),
    withdraw_authority: r.pubkey(),
    enable_migrate: r.bool(),
    pool_migration_fee: r.u64(),
    creator_fee_basis_points: r.u64(),
    fee_recipients: Array.from({ length: 7 }, () => r.pubkey()),
    set_creator_authority: r.pubkey(),
    admin_set_creator_authority: r.pubkey(),
    create_v2_enabled: r.bool(),
    whitelist_pda: r.pubkey(),
    reserved_fee_recipient: r.pubkey(),
    mayhem_mode_enabled: r.bool(),
    reserved_fee_recipients: Array.from({ length: 7 }, () => r.pubkey()),
    is_cashback_enabled: r.bool(),
    buyback_fee_recipients: Array.from({ length: 8 }, () => r.pubkey()),
    buyback_basis_points: r.u64(),
    initial_virtual_quote_reserves: r.u64(),
    whitelisted_quote_mints: Array.from({ length: 1 }, () => r.pubkey()),
    creator_fee_configurable: r.bool(),
    max_configurable_creator_fee_bps: r.u64(),
    holder_reward_claim_authority: r.pubkey(),
    is_holder_reward_enabled: r.bool(),
    max_curve_depth: r.u8(),
    min_configurable_creator_fee_bps: r.u64(),
    block0_tax_bps: r.u64(),
    len: buf.length,
  };
  return o;
}

function decodePool(buf) {
  const r = new R(buf);
  return {
    pool_bump: r.u8(),
    index: r.u16(),
    creator: r.pubkey(),
    base_mint: r.pubkey(),
    quote_mint: r.pubkey(),
    lp_mint: r.pubkey(),
    pool_base_token_account: r.pubkey(),
    pool_quote_token_account: r.pubkey(),
    lp_supply: r.u64(),
    coin_creator: r.pubkey(),
    is_mayhem_mode: r.bool(),
    is_cashback_coin: r.bool(),
    virtual_quote_reserves: r.i128(),
    creator_fee_bps: r.u64(),
    can_edit_creator_fee: r.bool(),
    is_holder_reward: r.bool(),
    protocol_fees: r.u64(),
    creator_fees: r.u64(),
    len: buf.length,
  };
}

function decodeAmmGlobalConfig(buf) {
  const r = new R(buf);
  return {
    admin: r.pubkey(),
    lp_fee_basis_points: r.u64(),
    protocol_fee_basis_points: r.u64(),
    disable_flags: r.u8(),
    protocol_fee_recipients: Array.from({ length: 8 }, () => r.pubkey()),
    len: buf.length,
  };
}

// ---- tx helpers ----
function ix(programId, keys, data) {
  return new TransactionInstruction({ programId, keys, data });
}
function meta(pubkey, isWritable, isSigner) {
  return { pubkey, isWritable, isSigner };
}

async function sendTx(ixs, signers, wallet, label) {
  const tx = new Transaction();
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 800000 }));
  for (const x of ixs) tx.add(x);
  tx.feePayer = wallet.publicKey;
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(...signers);
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  // Poll via REST: websocket subscription is broken through the egress proxy
  // (TLS error), so confirmTransaction times out even when the tx lands.
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    let st;
    try { st = await connection.getSignatureStatus(sig, { searchTransactionHistory: false }); } catch { continue; }
    const v = st && st.value;
    if (v && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) {
      if (v.err) {
        const logs = await getLogs(sig);
        throw new Error(`TX FAILED [${label}] sig=${sig} err=${JSON.stringify(v.err)}\nLOGS:\n${logs.join("\n")}`);
      }
      return sig;
    }
    if (v && v.err) {
      const logs = await getLogs(sig);
      throw new Error(`TX FAILED [${label}] sig=${sig} err=${JSON.stringify(v.err)}\nLOGS:\n${logs.join("\n")}`);
    }
    try {
      const h = await connection.getBlockHeight("confirmed");
      if (h > lastValidBlockHeight) break;
    } catch {}
  }
  // Last chance: search history (tx may have landed during the wait)
  const st2 = await connection.getSignatureStatus(sig, { searchTransactionHistory: true });
  const v2 = st2 && st2.value;
  if (v2 && !v2.err && (v2.confirmationStatus === "confirmed" || v2.confirmationStatus === "finalized")) return sig;
  throw new Error(`TX NOT CONFIRMED [${label}] sig=${sig} (block height exceeded; check on-chain before retrying)`);
}

async function getLogs(sig) {
  const t = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  return t && t.meta && t.meta.logMessages ? t.meta.logMessages : [];
}

async function fetchCurve(mint) {
  const info = await connection.getAccountInfo(bondingCurvePda(mint), "confirmed");
  if (!info) return null;
  return decodeBondingCurve(info.data);
}
async function fetchPool(poolPk) {
  const info = await connection.getAccountInfo(poolPk, "confirmed");
  if (!info) return null;
  return decodePool(info.data);
}
async function tokenBalance(ataPk) {
  try {
    const b = await connection.getTokenAccountBalance(ataPk, "confirmed");
    return BigInt(b.value.amount);
  } catch {
    return null;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  connection, PUMP, AMM, FEES, MAYHEM, TOKEN_2022, WSOL, SYS,
  TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, SYSVAR_RENT_PUBKEY,
  GLOBAL, QUOTE_CONTROL, FEE_CONFIG_PUMP, FEE_CONFIG_AMM, AMM_GLOBAL_CONFIG,
  BUYBACK, OLD_RECIPIENTS, NEW_RECIPIENTS,
  MINT_AUTH, PUMP_EVENT_AUTH, AMM_EVENT_AUTH, MAYHEM_GLOBAL_PARAMS, MAYHEM_SOL_VAULT,
  bondingCurvePda, poolAuthorityPda, poolPda, lpMintPda, userVolAccPump, userVolAccAmm,
  mayhemStatePda, pda, ata, disc, u64, str, optBool, optU64, loadWallet,
  decodeBondingCurve, decodeGlobal, decodePool, decodeAmmGlobalConfig,
  ix, meta, sendTx, getLogs, fetchCurve, fetchPool, tokenBalance, sleep,
  LAMPORTS_PER_SOL,
};
