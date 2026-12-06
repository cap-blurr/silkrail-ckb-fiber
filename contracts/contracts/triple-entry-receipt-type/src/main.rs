//! ARCHITECTURE:
//!   ROLE: Append-only CKB Type Script validating 145-byte TripleEntryReceiptCell minting and attestation.
//!   CALLED BY: CKB-VM during transaction verification when minting SilkRail trade receipts.
//!   CALLS: ckb_std high_level syscalls and blake2b_ref (ckb-default-hash personalization).
//!   ASSETS & STATE: Validates 145B TripleEntryReceiptData outputs and 64B WitnessArgs.output_type attestation.
//!   SECURITY INVARIANT: Guards Pitfalls #01 (dup payment_hash), #03 (.raw_data), #18 (Ok(false)), #21 (OutPoint replay), #23 (LengthNotEnough).

#![cfg_attr(not(any(feature = "library", test)), no_std)]
#![cfg_attr(not(test), no_main)]

#[cfg(any(feature = "library", test))]
extern crate alloc;

use alloc::vec::Vec;
use blake2b_ref::Blake2bBuilder;
use ckb_std::{
    ckb_constants::Source,
    ckb_types::prelude::*,
    error::SysError,
    high_level::{
        load_cell_data, load_cell_lock_hash, load_input, load_script, load_witness_args, QueryIter,
    },
};

#[cfg(not(any(feature = "library", test)))]
ckb_std::entry!(program_entry);
#[cfg(not(any(feature = "library", test)))]
ckb_std::default_alloc!(16384, 1258306, 64);

const RECEIPT_DATA_LEN: usize = 145;
const ATTESTATION_LEN: usize = 64;
const RECEIPT_VERSION: u8 = 1;
const CKB_HASH_PERSONALIZATION: &[u8] = b"ckb-default-hash";
const ATTESTATION_DOMAIN: &[u8] = b"SILKRAIL_RECEIPT_V1";

#[repr(i8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    IndexOutOfBound = 1,
    ItemMissing = 2,
    LengthNotEnough = 3,
    Encoding = 4,
    InvalidArgs = 5,
    ReceiptImmutable = 6,
    NoReceiptOutputs = 7,
    InvalidReceiptDataLength = 8,
    InvalidReceiptVersion = 9,
    ZeroFieldNotAllowed = 10,
    DuplicatePaymentHash = 11,
    OrchestratorLockMissing = 12,
    InvalidWitnessAttestation = 13,
    OutPointReplayMismatch = 14,
    InvalidAttestation = 15,
}

impl From<SysError> for Error {
    fn from(err: SysError) -> Self {
        match err {
            SysError::IndexOutOfBound => Self::IndexOutOfBound,
            SysError::ItemMissing => Self::ItemMissing,
            // Pitfall #23: Always fail closed on LengthNotEnough
            SysError::LengthNotEnough(_) => Self::LengthNotEnough,
            SysError::Encoding => Self::Encoding,
            _ => Self::Encoding,
        }
    }
}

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

fn is_all_zero(bytes: &[u8]) -> bool {
    bytes.iter().all(|&b| b == 0)
}

fn verify_receipt_attestation(
    orchestrator_lock_hash: &[u8; 32],
    bound_outpoint_hash: &[u8; 32],
    receipts_digest: &[u8; 32],
    provided_mac: &[u8; 32],
) -> Result<bool, Error> {
    let expected_mac = blake2b_256(&[
        ATTESTATION_DOMAIN,
        orchestrator_lock_hash,
        bound_outpoint_hash,
        receipts_digest,
    ]);
    // Constant-time equality comparison
    let mut diff: u8 = 0;
    for i in 0..32 {
        diff |= expected_mac[i] ^ provided_mac[i];
    }
    Ok(diff == 0)
}

fn verify() -> Result<(), Error> {
    // 1. Validate script args: exact 32-byte non-zero orchestrator_lock_hash
    // Pitfall #03: ALWAYS use .raw_data(), NEVER .as_slice() on Molecule Bytes!
    let script = load_script()?;
    let args = script.args().raw_data();
    if args.len() != 32 || is_all_zero(&args) {
        return Err(Error::InvalidArgs);
    }
    let mut orchestrator_lock_hash = [0u8; 32];
    orchestrator_lock_hash.copy_from_slice(&args);

    // 2. Append-only immutability: NO existing receipt cell may be consumed/modified in GroupInput
    match load_cell_data(0, Source::GroupInput) {
        Err(SysError::IndexOutOfBound) => {}
        Ok(_) => return Err(Error::ReceiptImmutable),
        Err(e) => return Err(e.into()),
    }

    // 3. Verify orchestrator secp256k1 input lock authorization (cryptographic tx signer)
    let mut orchestrator_present = false;
    for lock_hash in QueryIter::new(load_cell_lock_hash, Source::Input) {
        if lock_hash == orchestrator_lock_hash {
            orchestrator_present = true;
            break;
        }
    }
    if !orchestrator_present {
        return Err(Error::OrchestratorLockMissing);
    }

    // 4. Validate every GroupOutput receipt cell (145B exact layout + anti-double-count payment_hash)
    let mut seen_payment_hashes: Vec<[u8; 32]> = Vec::new();
    let mut digest_hasher = Blake2bBuilder::new(32)
        .personal(CKB_HASH_PERSONALIZATION)
        .build();
    let mut output_count: usize = 0;

    loop {
        let data = match load_cell_data(output_count, Source::GroupOutput) {
            Ok(d) => d,
            Err(SysError::IndexOutOfBound) => break,
            Err(e) => return Err(e.into()),
        };

        if data.len() != RECEIPT_DATA_LEN {
            return Err(Error::InvalidReceiptDataLength);
        }
        if data[0] != RECEIPT_VERSION {
            return Err(Error::InvalidReceiptVersion);
        }

        let merchant_lock_hash = &data[1..33];
        let supplier_id_hash = &data[33..65];
        let invoice_hash = &data[65..97];
        let payment_hash_slice = &data[97..129];
        let usd_cents = u64::from_le_bytes(data[129..137].try_into().map_err(|_| Error::Encoding)?);
        let settled_at = u64::from_le_bytes(data[137..145].try_into().map_err(|_| Error::Encoding)?);

        if is_all_zero(merchant_lock_hash)
            || is_all_zero(supplier_id_hash)
            || is_all_zero(invoice_hash)
            || is_all_zero(payment_hash_slice)
            || usd_cents == 0
            || settled_at == 0
        {
            return Err(Error::ZeroFieldNotAllowed);
        }

        // Pitfall #01: Prevent double-counting the same Fiber payment_hash across multiple outputs
        let mut payment_hash = [0u8; 32];
        payment_hash.copy_from_slice(payment_hash_slice);
        if seen_payment_hashes.iter().any(|h| h == &payment_hash) {
            return Err(Error::DuplicatePaymentHash);
        }
        seen_payment_hashes.push(payment_hash);

        digest_hasher.update(&data);
        output_count += 1;
    }

    if output_count == 0 {
        return Err(Error::NoReceiptOutputs);
    }

    let mut receipts_digest = [0u8; 32];
    digest_hasher.finalize(&mut receipts_digest);

    // 5. Bind attestation to Inputs[0].previous_output (Pitfall #21 replay protection)
    let first_input = load_input(0, Source::Input)?;
    let out_point = first_input.previous_output();
    let expected_outpoint_hash = blake2b_256(&[out_point.as_slice()]);

    // 6. Load WitnessArgs.output_type from GroupOutput[0] using .raw_data() (Pitfall #03 & #23)
    let witness_args = load_witness_args(0, Source::GroupOutput)
        .map_err(|e| match e {
            SysError::LengthNotEnough(_) => Error::LengthNotEnough,
            _ => Error::InvalidWitnessAttestation,
        })?;
    let output_type_opt = witness_args
        .output_type()
        .to_opt()
        .ok_or(Error::InvalidWitnessAttestation)?;
    let attestation = output_type_opt.raw_data();
    if attestation.len() != ATTESTATION_LEN {
        return Err(Error::InvalidWitnessAttestation);
    }

    let mut provided_outpoint_hash = [0u8; 32];
    provided_outpoint_hash.copy_from_slice(&attestation[0..32]);
    if provided_outpoint_hash != expected_outpoint_hash {
        return Err(Error::OutPointReplayMismatch);
    }

    let mut provided_mac = [0u8; 32];
    provided_mac.copy_from_slice(&attestation[32..64]);

    // Pitfall #18: Explicitly check boolean Ok(false) from verifier!
    if !verify_receipt_attestation(
        &orchestrator_lock_hash,
        &expected_outpoint_hash,
        &receipts_digest,
        &provided_mac,
    )? {
        return Err(Error::InvalidAttestation);
    }

    Ok(())
}

pub fn program_entry() -> i8 {
    match verify() {
        Ok(()) => 0,
        Err(err) => err as i8,
    }
}
