//! ARCHITECTURE:
//!   ROLE: ckb-testtool unit & LusoCryptoLabs exploit security suite for both SilkRail Rust Type Scripts.
//!   CALLED BY: make test / pnpm contracts:test (Phase 2 verification gate).
//!   CALLS: ckb_testtool Context executing compiled RISC-V binaries triple-entry-receipt-type & merchant-bond-type.
//!   ASSETS & STATE: Simulates 145B TripleEntryReceiptCell and 68B MerchantBondCell transactions & attacks.
//!   SECURITY INVARIANT: Proves honest controls pass and every Pitfall (#01,#02,#03,#07,#09,#17,#18,#20,#21,#22,#23) fails with its named error code.

use blake2b_ref::Blake2bBuilder;
use ckb_testtool::ckb_types::{bytes::Bytes, core::TransactionBuilder, packed::*, prelude::*};
use ckb_testtool::context::Context;

const CKB_HASH_PERSONALIZATION: &[u8] = b"ckb-default-hash";
const ATTESTATION_DOMAIN: &[u8] = b"SILKRAIL_RECEIPT_V1";

// Named error codes matching triple-entry-receipt-type
const ERR_RECEIPT_IMMUTABLE: i8 = 6;
const ERR_RECEIPT_DUPLICATE_PAYMENT_HASH: i8 = 11;
const ERR_RECEIPT_INVALID_WITNESS_ATTESTATION: i8 = 13;
const ERR_RECEIPT_OUTPOINT_REPLAY_MISMATCH: i8 = 14;
const ERR_RECEIPT_INVALID_ATTESTATION: i8 = 15;

// Named error codes matching merchant-bond-type
const ERR_BOND_DUPLICATE_RECEIPT_PROOF: i8 = 9;
const ERR_BOND_INSUFFICIENT_VERIFIED_VOLUME: i8 = 11;
const ERR_BOND_PRINCIPAL_EXCEEDS_CAP: i8 = 12;
const ERR_BOND_UNEXPECTED_OUTPUT_TYPE_SCRIPT: i8 = 13;
const ERR_BOND_CAPACITY_THEFT: i8 = 14;
const ERR_BOND_INVALID_SINCE_FLAGS: i8 = 18;
const ERR_BOND_INVALID_EPOCH_FRACTION: i8 = 19;

fn blake2b_256(parts: &[&[u8]]) -> [u8; 32] {
    let mut blake2b = Blake2bBuilder::new(32)
        .personal(CKB_HASH_PERSONALIZATION)
        .build();
    for part in parts {
        blake2b.update(part);
    }
    let mut out = [0u8; 32];
    blake2b.finalize(&mut out);
    out
}

fn encode_receipt(
    merchant_lock_hash: [u8; 32],
    supplier_id_hash: [u8; 32],
    invoice_hash: [u8; 32],
    payment_hash: [u8; 32],
    usd_cents: u64,
    settled_at: u64,
) -> Bytes {
    let mut buf = Vec::with_capacity(145);
    buf.push(1u8);
    buf.extend_from_slice(&merchant_lock_hash);
    buf.extend_from_slice(&supplier_id_hash);
    buf.extend_from_slice(&invoice_hash);
    buf.extend_from_slice(&payment_hash);
    buf.extend_from_slice(&usd_cents.to_le_bytes());
    buf.extend_from_slice(&settled_at.to_le_bytes());
    assert_eq!(buf.len(), 145);
    Bytes::from(buf)
}

fn encode_bond(
    merchant_lock_hash: [u8; 32],
    principal_usd_cents: u64,
    coupon_bps: u16,
    maturity_epoch: u64,
    verified_90d_volume_cents: u64,
    repaid_usd_cents: u64,
    status: u8,
) -> Bytes {
    let mut buf = Vec::with_capacity(68);
    buf.push(1u8);
    buf.extend_from_slice(&merchant_lock_hash);
    buf.extend_from_slice(&principal_usd_cents.to_le_bytes());
    buf.extend_from_slice(&coupon_bps.to_le_bytes());
    buf.extend_from_slice(&maturity_epoch.to_le_bytes());
    buf.extend_from_slice(&verified_90d_volume_cents.to_le_bytes());
    buf.extend_from_slice(&repaid_usd_cents.to_le_bytes());
    buf.push(status);
    assert_eq!(buf.len(), 68);
    Bytes::from(buf)
}

fn build_attestation(
    orchestrator_lock_hash: &[u8; 32],
    first_input_outpoint: &OutPoint,
    receipt_outputs: &[Bytes],
) -> Bytes {
    let outpoint_hash = blake2b_256(&[first_input_outpoint.as_slice()]);
    let mut digest_hasher = Blake2bBuilder::new(32)
        .personal(CKB_HASH_PERSONALIZATION)
        .build();
    for r in receipt_outputs {
        digest_hasher.update(r);
    }
    let mut receipts_digest = [0u8; 32];
    digest_hasher.finalize(&mut receipts_digest);

    let mac = blake2b_256(&[
        ATTESTATION_DOMAIN,
        orchestrator_lock_hash,
        &outpoint_hash,
        &receipts_digest,
    ]);
    let mut payload = Vec::with_capacity(64);
    payload.extend_from_slice(&outpoint_hash);
    payload.extend_from_slice(&mac);
    Bytes::from(payload)
}

fn encode_absolute_epoch_since(epoch_number: u64, epoch_index: u64, epoch_length: u64) -> u64 {
    // Bit 63 = 0 (absolute), bits 62..61 = 0b01 (epoch)
    (0b01u64 << 61)
        | ((epoch_length & 0xFFFF) << 40)
        | ((epoch_index & 0xFFFF) << 24)
        | (epoch_number & 0xFF_FFFF)
}

fn assert_script_error(err: ckb_testtool::ckb_error::Error, expected_code: i8) {
    let msg = format!("{err:?}");
    let needle = format!("error code {expected_code}");
    assert!(
        msg.contains(&needle),
        "Expected script error `{needle}`, got: {msg}"
    );
}

fn setup_base_locks(context: &mut Context) -> (Script, Script, [u8; 32], [u8; 32]) {
    let always_success_out_point = context.deploy_cell(ckb_testtool::builtin::ALWAYS_SUCCESS.clone());
    let orchestrator_lock = context
        .build_script(&always_success_out_point, Bytes::from_static(b"orchestrator"))
        .expect("orchestrator lock");
    let merchant_lock = context
        .build_script(&always_success_out_point, Bytes::from_static(b"merchant"))
        .expect("merchant lock");
    let orch_hash: [u8; 32] = orchestrator_lock.calc_script_hash().unpack();
    let merch_hash: [u8; 32] = merchant_lock.calc_script_hash().unpack();
    (orchestrator_lock, merchant_lock, orch_hash, merch_hash)
}

// ============================================================================
// TRIPLE-ENTRY-RECEIPT-TYPE: HONEST CONTROL + EXPLOIT TESTS
// ============================================================================

#[test]
fn test_receipt_honest_mint_passes() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);

    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let input_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock).build(),
        Bytes::new(),
    );
    let receipt_data = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [4u8; 32], 125_000, 1_796_500_000);
    let attestation = build_attestation(&orch_hash, &input_op, &[receipt_data.clone()]);
    let witness = WitnessArgs::new_builder()
        .output_type(Some(attestation).pack())
        .build();

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(input_op).build())
        .output(
            CellOutput::new_builder()
                .capacity(250_0000_0000u64)
                .lock(merch_lock)
                .type_(Some(receipt_type).pack())
                .build(),
        )
        .output_data(receipt_data.pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let cycles = context.verify_tx(&tx, 10_000_000).expect("honest receipt mint must pass");
    println!("test_receipt_honest_mint_passes cycles: {cycles}");
}

#[test]
fn test_receipt_exploit_pitfall_01_duplicate_payment_hash_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);
    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let input_op = context.create_cell(
        CellOutput::new_builder().capacity(800_0000_0000u64).lock(orch_lock).build(),
        Bytes::new(),
    );
    let r1 = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [9u8; 32], 100_000, 1_796_500_000);
    let r2 = encode_receipt(merch_hash, [2u8; 32], [5u8; 32], [9u8; 32], 100_000, 1_796_500_001);
    let attestation = build_attestation(&orch_hash, &input_op, &[r1.clone(), r2.clone()]);
    let witness = WitnessArgs::new_builder().output_type(Some(attestation).pack()).build();

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(input_op).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock.clone()).type_(Some(receipt_type.clone()).pack()).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build())
        .output_data(r1.pack())
        .output_data(r2.pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_RECEIPT_DUPLICATE_PAYMENT_HASH);
}

#[test]
fn test_receipt_exploit_pitfall_03_23_truncated_witness_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);
    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let input_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock).build(),
        Bytes::new(),
    );
    let receipt_data = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [4u8; 32], 125_000, 1_796_500_000);
    // Pitfall #03/#23 exploit: prepend 4-byte fake length prefix (68B instead of exact 64B raw_data)
    let valid_att = build_attestation(&orch_hash, &input_op, &[receipt_data.clone()]);
    let mut corrupted = vec![64u8, 0, 0, 0];
    corrupted.extend_from_slice(&valid_att);
    let witness = WitnessArgs::new_builder()
        .output_type(Some(Bytes::from(corrupted)).pack())
        .build();

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(input_op).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build())
        .output_data(receipt_data.pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_RECEIPT_INVALID_WITNESS_ATTESTATION);
}

#[test]
fn test_receipt_exploit_pitfall_18_bad_attestation_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);
    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let input_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock).build(),
        Bytes::new(),
    );
    let receipt_data = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [4u8; 32], 125_000, 1_796_500_000);
    let mut tampered = build_attestation(&orch_hash, &input_op, &[receipt_data.clone()]).to_vec();
    tampered[63] ^= 0xFF; // flip last MAC bit -> verifier returns Ok(false)
    let witness = WitnessArgs::new_builder()
        .output_type(Some(Bytes::from(tampered)).pack())
        .build();

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(input_op).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build())
        .output_data(receipt_data.pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_RECEIPT_INVALID_ATTESTATION);
}

#[test]
fn test_receipt_exploit_pitfall_21_replayed_outpoint_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);
    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let original_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );
    let replay_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock).build(),
        Bytes::new(),
    );
    let receipt_data = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [4u8; 32], 125_000, 1_796_500_000);
    // Attestation bound to original_op, replayed on tx spending replay_op
    let replayed_attestation = build_attestation(&orch_hash, &original_op, &[receipt_data.clone()]);
    let witness = WitnessArgs::new_builder()
        .output_type(Some(replayed_attestation).pack())
        .build();

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(replay_op).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build())
        .output_data(receipt_data.pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_RECEIPT_OUTPOINT_REPLAY_MISMATCH);
}

#[test]
fn test_receipt_exploit_append_only_mutation_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);
    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");

    let existing_receipt = encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [4u8; 32], 125_000, 1_796_500_000);
    let existing_op = context.create_cell(
        CellOutput::new_builder()
            .capacity(250_0000_0000u64)
            .lock(orch_lock)
            .type_(Some(receipt_type.clone()).pack())
            .build(),
        existing_receipt.clone(),
    );

    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(existing_op).build())
        .output(CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build())
        .output_data(existing_receipt.pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_RECEIPT_IMMUTABLE);
}

// ============================================================================
// MERCHANT-BOND-TYPE: HONEST CONTROL + EXPLOIT TESTS
// ============================================================================

#[test]
fn test_bond_honest_issuance_and_repayment_passes() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);

    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");
    let receipt_type_hash: [u8; 32] = receipt_type.calc_script_hash().unpack();

    // Two authentic TripleEntryReceiptCells totaling $10,000 (1,000,000 cents) -> 35% cap = $3,500
    let r1_op = context.create_cell(
        CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock.clone()).type_(Some(receipt_type.clone()).pack()).build(),
        encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [11u8; 32], 600_000, 1_796_500_000),
    );
    let r2_op = context.create_cell(
        CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock.clone()).type_(Some(receipt_type).pack()).build(),
        encode_receipt(merch_hash, [2u8; 32], [4u8; 32], [12u8; 32], 400_000, 1_796_500_100),
    );

    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&receipt_type_hash);
    bond_args.extend_from_slice(&[7u8; 32]);
    let bond_type = context
        .build_script(&bond_bin_op, Bytes::from(bond_args))
        .expect("bond type");

    let funding_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );
    // Issue $3,000 (300,000 cents <= 35% of 1,000,000) bond + clean plain-CKB funding output[1]
    let bond_data = encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 1);
    let witness = WitnessArgs::new_builder()
        .output_type(Some(Bytes::from_static(&[0x01, 0x01])).pack())
        .build();

    let tx_issue = TransactionBuilder::default()
        .cell_dep(CellDep::new_builder().out_point(r1_op).build())
        .cell_dep(CellDep::new_builder().out_point(r2_op).build())
        .input(CellInput::new_builder().previous_output(funding_op).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build())
        .output(CellOutput::new_builder().capacity(150_0000_0000u64).lock(merch_lock).build())
        .output_data(bond_data.clone().pack())
        .output_data(Bytes::new().pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx_issue = context.complete_tx(tx_issue);
    let cycles_issue = context.verify_tx(&tx_issue, 10_000_000).expect("honest bond issuance must pass");
    println!("test_bond_honest_issuance cycles: {cycles_issue}");

    // Honest repayment update: repaid 0 -> 120_000, capacity preserved (200 -> 200 CKB)
    let active_bond_op = context.create_cell(
        CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build(),
        bond_data,
    );
    let updated_bond = encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 120_000, 1);
    let tx_repay = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(active_bond_op).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output_data(updated_bond.pack())
        .build();
    let tx_repay = context.complete_tx(tx_repay);
    let cycles_repay = context.verify_tx(&tx_repay, 10_000_000).expect("honest bond repayment must pass");
    println!("test_bond_honest_repayment cycles: {cycles_repay}");
}

#[test]
fn test_bond_exploit_pitfall_22_forged_receipt_data_shape_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);

    let authentic_receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("authentic receipt type");
    let authentic_hash: [u8; 32] = authentic_receipt_type.calc_script_hash().unpack();

    // Forged cell: exact 145B receipt shape & $100k volume, but NO authentic receipt Type Script!
    let forged_op = context.create_cell(
        CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).build(),
        encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [44u8; 32], 10_000_000, 1_796_500_000),
    );

    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&authentic_hash);
    bond_args.extend_from_slice(&[8u8; 32]);
    let bond_type = context.build_script(&bond_bin_op, Bytes::from(bond_args)).expect("bond type");

    let funding_op = context.create_cell(
        CellOutput::new_builder().capacity(300_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );
    let bond_data = encode_bond(merch_hash, 300_000, 1450, 500, 10_000_000, 0, 1);

    let tx = TransactionBuilder::default()
        .cell_dep(CellDep::new_builder().out_point(forged_op).build())
        .input(CellInput::new_builder().previous_output(funding_op).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output_data(bond_data.pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_BOND_INSUFFICIENT_VERIFIED_VOLUME);
}

#[test]
fn test_bond_exploit_pitfall_01_duplicate_receipt_cell_dep_and_overcap_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);

    let receipt_type = context
        .build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec()))
        .expect("receipt type");
    let receipt_hash: [u8; 32] = receipt_type.calc_script_hash().unpack();

    let r1_op = context.create_cell(
        CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock).type_(Some(receipt_type).pack()).build(),
        encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [55u8; 32], 500_000, 1_796_500_000),
    );

    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&receipt_hash);
    bond_args.extend_from_slice(&[9u8; 32]);
    let bond_type = context.build_script(&bond_bin_op, Bytes::from(bond_args)).expect("bond type");

    let funding_op = context.create_cell(
        CellOutput::new_builder().capacity(300_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );

    // Exploit A: Duplicate the same receipt cell_dep twice to fake $10k volume
    let tx_dup = TransactionBuilder::default()
        .cell_dep(CellDep::new_builder().out_point(r1_op.clone()).build())
        .cell_dep(CellDep::new_builder().out_point(r1_op.clone()).build())
        .input(CellInput::new_builder().previous_output(funding_op.clone()).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build())
        .output_data(encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 1).pack())
        .build();
    let tx_dup = context.complete_tx(tx_dup);
    assert_script_error(context.verify_tx(&tx_dup, 10_000_000).unwrap_err(), ERR_BOND_DUPLICATE_RECEIPT_PROOF);

    // Exploit B: Honest 500_000 volume, but borrow 200_000 (40% > 35% cap)
    let tx_cap = TransactionBuilder::default()
        .cell_dep(CellDep::new_builder().out_point(r1_op).build())
        .input(CellInput::new_builder().previous_output(funding_op).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output_data(encode_bond(merch_hash, 200_000, 1450, 500, 500_000, 0, 1).pack())
        .build();
    let tx_cap = context.complete_tx(tx_cap);
    assert_script_error(context.verify_tx(&tx_cap, 10_000_000).unwrap_err(), ERR_BOND_PRINCIPAL_EXCEEDS_CAP);
}

#[test]
fn test_bond_exploit_pitfall_02_hostile_type_script_on_payment_output_rejected() {
    let mut context = Context::default();
    let receipt_bin_op = context.deploy_cell_by_name("triple-entry-receipt-type");
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, merch_lock, orch_hash, merch_hash) = setup_base_locks(&mut context);

    let receipt_type = context.build_script(&receipt_bin_op, Bytes::from(orch_hash.to_vec())).expect("receipt type");
    let receipt_hash: [u8; 32] = receipt_type.calc_script_hash().unpack();
    let hostile_type = orch_lock.clone(); // Any unexpected Type Script attached to payment output

    let r1_op = context.create_cell(
        CellOutput::new_builder().capacity(250_0000_0000u64).lock(merch_lock.clone()).type_(Some(receipt_type).pack()).build(),
        encode_receipt(merch_hash, [2u8; 32], [3u8; 32], [66u8; 32], 1_000_000, 1_796_500_000),
    );
    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&receipt_hash);
    bond_args.extend_from_slice(&[10u8; 32]);
    let bond_type = context.build_script(&bond_bin_op, Bytes::from(bond_args)).expect("bond type");

    let funding_op = context.create_cell(
        CellOutput::new_builder().capacity(500_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );
    let bond_data = encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 1);
    let witness = WitnessArgs::new_builder()
        .output_type(Some(Bytes::from_static(&[0x01, 0x01])).pack())
        .build();

    let tx = TransactionBuilder::default()
        .cell_dep(CellDep::new_builder().out_point(r1_op).build())
        .input(CellInput::new_builder().previous_output(funding_op).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output(CellOutput::new_builder().capacity(150_0000_0000u64).lock(merch_lock).type_(Some(hostile_type).pack()).build())
        .output_data(bond_data.pack())
        .output_data(Bytes::new().pack())
        .witness(witness.as_bytes().pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_BOND_UNEXPECTED_OUTPUT_TYPE_SCRIPT);
}

#[test]
fn test_bond_exploit_pitfall_07_capacity_theft_on_repayment_rejected() {
    let mut context = Context::default();
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, _merch_lock, _orch_hash, merch_hash) = setup_base_locks(&mut context);

    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&[1u8; 32]);
    bond_args.extend_from_slice(&[11u8; 32]);
    let bond_type = context.build_script(&bond_bin_op, Bytes::from(bond_args)).expect("bond type");

    let active_bond_op = context.create_cell(
        CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build(),
        encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 1),
    );
    // Attacker drains 50 CKB capacity from the bond cell during repayment update
    let tx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(active_bond_op).build())
        .output(CellOutput::new_builder().capacity(150_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output_data(encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 50_000, 1).pack())
        .build();
    let tx = context.complete_tx(tx);

    let err = context.verify_tx(&tx, 10_000_000).unwrap_err();
    assert_script_error(err, ERR_BOND_CAPACITY_THEFT);
}

#[test]
fn test_bond_exploit_pitfall_17_20_since_validation_and_honest_default_control() {
    let mut context = Context::default();
    let bond_bin_op = context.deploy_cell_by_name("merchant-bond-type");
    let (orch_lock, _merch_lock, _orch_hash, merch_hash) = setup_base_locks(&mut context);

    let mut bond_args = Vec::with_capacity(64);
    bond_args.extend_from_slice(&[1u8; 32]);
    bond_args.extend_from_slice(&[12u8; 32]);
    let bond_type = context.build_script(&bond_bin_op, Bytes::from(bond_args)).expect("bond type");

    let active_bond = encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 1);
    let defaulted_bond = encode_bond(merch_hash, 300_000, 1450, 500, 1_000_000, 0, 3);

    let dummy_input_op = context.create_cell(
        CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).build(),
        Bytes::new(),
    );
    let bond_op = context.create_cell(
        CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build(),
        active_bond,
    );

    // Exploit A (Pitfall #17): 0/0 epoch fraction (length == 0) on GroupInput[0]
    let bad_zero_denom = encode_absolute_epoch_since(505, 0, 0);
    let tx_zero_denom = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(bond_op.clone()).since(bad_zero_denom).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build())
        .output_data(defaulted_bond.clone().pack())
        .build();
    let tx_zero_denom = context.complete_tx(tx_zero_denom);
    assert_script_error(context.verify_tx(&tx_zero_denom, 10_000_000).unwrap_err(), ERR_BOND_INVALID_EPOCH_FRACTION);

    // Exploit B (Pitfall #20): Put valid since on Input[0] (dummy), leave GroupInput[0] (Input[1]) since=0!
    let valid_since = encode_absolute_epoch_since(505, 0, 1);
    let tx_wrong_idx = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(dummy_input_op.clone()).since(valid_since).build())
        .input(CellInput::new_builder().previous_output(bond_op.clone()).since(0u64).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock.clone()).type_(Some(bond_type.clone()).pack()).build())
        .output_data(defaulted_bond.clone().pack())
        .build();
    let tx_wrong_idx = context.complete_tx(tx_wrong_idx);
    assert_script_error(context.verify_tx(&tx_wrong_idx, 10_000_000).unwrap_err(), ERR_BOND_INVALID_SINCE_FLAGS);

    // Honest Control: Valid absolute epoch since (505, 0/1) directly on GroupInput[0] (Input[1]) -> PASSES!
    let tx_honest = TransactionBuilder::default()
        .input(CellInput::new_builder().previous_output(dummy_input_op).since(0u64).build())
        .input(CellInput::new_builder().previous_output(bond_op).since(valid_since).build())
        .output(CellOutput::new_builder().capacity(200_0000_0000u64).lock(orch_lock).type_(Some(bond_type).pack()).build())
        .output_data(defaulted_bond.pack())
        .build();
    let tx_honest = context.complete_tx(tx_honest);
    let cycles = context.verify_tx(&tx_honest, 10_000_000).expect("honest matured default must pass");
    println!("test_bond_honest_matured_default cycles: {cycles}");
}
