//! ARCHITECTURE:
//!   ROLE: UTXO-native CKB Type Script validating 68-byte MerchantBondCell issuance, repayment, and maturity.
//!   CALLED BY: CKB-VM during MerchantBondCell issuance, repayment updates, and maturity default transitions.
//!   CALLS: ckb_std high_level syscalls for CellDep Type Hash authentication, capacity pinning, and since checks.
//!   ASSETS & STATE: Enforces 35% max bond cap over verified 90d receipts, monotonic repayment, and cell capacity preservation.
//!   SECURITY INVARIANT: Guards Pitfalls #01, #02 (output.type_().is_none), #07 (capacity), #09/#17/#20 (since), #22 (Type Hash), #23.

#![cfg_attr(not(any(feature = "library", test)), no_std)]
#![cfg_attr(not(test), no_main)]

#[cfg(any(feature = "library", test))]
extern crate alloc;

use alloc::vec::Vec;
use ckb_std::{
    ckb_constants::Source,
    error::SysError,
    high_level::{
        load_cell_capacity, load_cell_data, load_cell_lock_hash, load_cell_type_hash,
        load_input_since, load_script, load_witness_args,
    },
};

#[cfg(not(any(feature = "library", test)))]
ckb_std::entry!(program_entry);
#[cfg(not(any(feature = "library", test)))]
ckb_std::default_alloc!(16384, 1258306, 64);

const RECEIPT_DATA_LEN: usize = 145;
const RECEIPT_VERSION: u8 = 1;
const BOND_DATA_LEN: usize = 68;
const BOND_VERSION: u8 = 1;
const MAX_COUPON_BPS: u16 = 5000;
const MAX_BOND_CAP_PCT: u128 = 35;

const STATUS_FUNDRAISING: u8 = 0;
const STATUS_ACTIVE: u8 = 1;
const STATUS_REPAID: u8 = 2;
const STATUS_DEFAULTED: u8 = 3;

const WITNESS_PLAIN_PAYMENT_FLAG: u8 = 0x01;

#[repr(i8)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    IndexOutOfBound = 1,
    ItemMissing = 2,
    LengthNotEnough = 3,
    Encoding = 4,
    InvalidArgs = 5,
    InvalidGroupCount = 6,
    InvalidBondDataLength = 7,
    InvalidBondField = 8,
    DuplicateReceiptProof = 9,
    VolumeOverflow = 10,
    InsufficientVerifiedVolume = 11,
    PrincipalExceedsCap = 12,
    UnexpectedOutputTypeScript = 13,
    CapacityTheft = 14,
    ImmutableBondFieldModified = 15,
    RepaymentDecreased = 16,
    InvalidStatusTransition = 17,
    InvalidSinceFlags = 18,
    InvalidEpochFraction = 19,
    NotYetMature = 20,
}

impl From<SysError> for Error {
    fn from(err: SysError) -> Self {
        match err {
            SysError::IndexOutOfBound => Self::IndexOutOfBound,
            SysError::ItemMissing => Self::ItemMissing,
            SysError::LengthNotEnough(_) => Self::LengthNotEnough,
            SysError::Encoding => Self::Encoding,
            _ => Self::Encoding,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct BondData {
    version: u8,
    merchant_lock_hash: [u8; 32],
    principal_usd_cents: u64,
    coupon_bps: u16,
    maturity_epoch: u64,
    verified_90d_volume_cents: u64,
    repaid_usd_cents: u64,
    status: u8,
}

fn is_all_zero(bytes: &[u8]) -> bool {
    bytes.iter().all(|&b| b == 0)
}

fn parse_bond(data: &[u8]) -> Result<BondData, Error> {
    if data.len() != BOND_DATA_LEN {
        return Err(Error::InvalidBondDataLength);
    }
    let version = data[0];
    let mut merchant_lock_hash = [0u8; 32];
    merchant_lock_hash.copy_from_slice(&data[1..33]);
    let principal_usd_cents =
        u64::from_le_bytes(data[33..41].try_into().map_err(|_| Error::Encoding)?);
    let coupon_bps = u16::from_le_bytes(data[41..43].try_into().map_err(|_| Error::Encoding)?);
    let maturity_epoch =
        u64::from_le_bytes(data[43..51].try_into().map_err(|_| Error::Encoding)?);
    let verified_90d_volume_cents =
        u64::from_le_bytes(data[51..59].try_into().map_err(|_| Error::Encoding)?);
    let repaid_usd_cents =
        u64::from_le_bytes(data[59..67].try_into().map_err(|_| Error::Encoding)?);
    let status = data[67];

    if version != BOND_VERSION
        || is_all_zero(&merchant_lock_hash)
        || principal_usd_cents == 0
        || coupon_bps == 0
        || coupon_bps > MAX_COUPON_BPS
        || maturity_epoch == 0
        || verified_90d_volume_cents == 0
        || status > STATUS_DEFAULTED
    {
        return Err(Error::InvalidBondField);
    }

    Ok(BondData {
        version,
        merchant_lock_hash,
        principal_usd_cents,
        coupon_bps,
        maturity_epoch,
        verified_90d_volume_cents,
        repaid_usd_cents,
        status,
    })
}

fn count_cells(source: Source) -> Result<usize, Error> {
    let mut count = 0usize;
    loop {
        match load_cell_capacity(count, source) {
            Ok(_) => count += 1,
            Err(SysError::IndexOutOfBound) => return Ok(count),
            Err(e) => return Err(e.into()),
        }
    }
}

/// Pitfall #02: If WitnessArgs.output_type carries plain-CKB payment verification marker [0x01, output_index],
/// verify the referenced payment output targets merchant_lock_hash and has NO Type Script attached.
fn verify_optional_plain_ckb_payment(merchant_lock_hash: &[u8; 32]) -> Result<(), Error> {
    let witness_args = match load_witness_args(0, Source::GroupOutput) {
        Ok(w) => w,
        Err(SysError::IndexOutOfBound) | Err(SysError::ItemMissing) => return Ok(()),
        Err(e) => return Err(e.into()),
    };
    let Some(output_type) = witness_args.output_type().to_opt() else {
        return Ok(());
    };
    let raw = output_type.raw_data();
    if raw.is_empty() {
        return Ok(());
    }
    if raw[0] == WITNESS_PLAIN_PAYMENT_FLAG {
        if raw.len() != 2 {
            return Err(Error::Encoding);
        }
        let target_idx = raw[1] as usize;
        let lock_hash = load_cell_lock_hash(target_idx, Source::Output)?;
        if &lock_hash != merchant_lock_hash {
            return Err(Error::InvalidBondField);
        }
        // Pitfall #02: Plain CKB payment outputs MUST NOT carry a hostile Type Script
        if load_cell_type_hash(target_idx, Source::Output)?.is_some() {
            return Err(Error::UnexpectedOutputTypeScript);
        }
    }
    Ok(())
}

fn verify_issuance(expected_receipt_type_hash: &[u8; 32]) -> Result<(), Error> {
    let data = load_cell_data(0, Source::GroupOutput)?;
    let bond = parse_bond(&data)?;

    if (bond.status != STATUS_FUNDRAISING && bond.status != STATUS_ACTIVE)
        || bond.repaid_usd_cents != 0
    {
        return Err(Error::InvalidStatusTransition);
    }

    // Pitfall #22: Authenticate TripleEntryReceiptCell deps ONLY by Type Script Hash, never by 145B shape!
    // Pitfall #01: Track seen payment_hashes so the same receipt cannot be double-counted.
    let mut seen_payment_hashes: Vec<[u8; 32]> = Vec::new();
    let mut total_verified_volume: u64 = 0;
    let mut dep_idx: usize = 0;

    loop {
        let type_hash_opt = match load_cell_type_hash(dep_idx, Source::CellDep) {
            Ok(t) => t,
            Err(SysError::IndexOutOfBound) => break,
            Err(e) => return Err(e.into()),
        };

        if let Some(type_hash) = type_hash_opt {
            if &type_hash == expected_receipt_type_hash {
                let receipt_data = load_cell_data(dep_idx, Source::CellDep)?;
                if receipt_data.len() == RECEIPT_DATA_LEN && receipt_data[0] == RECEIPT_VERSION {
                    let receipt_merchant = &receipt_data[1..33];
                    if receipt_merchant == bond.merchant_lock_hash {
                        let mut payment_hash = [0u8; 32];
                        payment_hash.copy_from_slice(&receipt_data[97..129]);
                        if seen_payment_hashes.iter().any(|h| h == &payment_hash) {
                            return Err(Error::DuplicateReceiptProof);
                        }
                        seen_payment_hashes.push(payment_hash);

                        let usd_cents = u64::from_le_bytes(
                            receipt_data[129..137]
                                .try_into()
                                .map_err(|_| Error::Encoding)?,
                        );
                        total_verified_volume = total_verified_volume
                            .checked_add(usd_cents)
                            .ok_or(Error::VolumeOverflow)?;
                    }
                }
            }
        }
        dep_idx += 1;
    }

    if total_verified_volume == 0 || bond.verified_90d_volume_cents != total_verified_volume {
        return Err(Error::InsufficientVerifiedVolume);
    }

    // Enforce max 35% working-capital bond cap with overflow-safe u128 arithmetic
    let lhs = (bond.principal_usd_cents as u128) * 100u128;
    let rhs = (bond.verified_90d_volume_cents as u128) * MAX_BOND_CAP_PCT;
    if lhs > rhs {
        return Err(Error::PrincipalExceedsCap);
    }

    verify_optional_plain_ckb_payment(&bond.merchant_lock_hash)?;
    Ok(())
}

/// Pitfalls #09, #17, #20: Read since from exact GroupInput[0], validate absolute epoch flags,
/// reject 0/0 epoch fraction (length == 0) and index >= length, and enforce epoch >= maturity_epoch.
fn verify_maturity_since(maturity_epoch: u64) -> Result<(), Error> {
    let since = load_input_since(0, Source::GroupInput)?;

    // Bit 63: relative flag MUST be 0 (absolute locktime)
    let is_relative = (since >> 63) & 1;
    // Bits 62..61: metric flag MUST be 0b01 (epoch number with fraction)
    let metric = (since >> 61) & 0b11;
    // Bits 60..56: reserved bits MUST be 0
    let reserved = (since >> 56) & 0b1_1111;

    if is_relative != 0 || metric != 0b01 || reserved != 0 {
        return Err(Error::InvalidSinceFlags);
    }

    let epoch_length = (since >> 40) & 0xFFFF;
    let epoch_index = (since >> 24) & 0xFFFF;
    let epoch_number = since & 0xFF_FFFF;

    // Pitfall #17: Reject 0/0 epoch fractions (denominator == 0) or index >= length
    if epoch_length == 0 || epoch_index >= epoch_length {
        return Err(Error::InvalidEpochFraction);
    }

    if epoch_number < maturity_epoch {
        return Err(Error::NotYetMature);
    }

    Ok(())
}

fn verify_update() -> Result<(), Error> {
    // Pitfall #07: Pin output_capacity >= input_capacity to prevent capacity theft on permissionless updates
    let input_capacity = load_cell_capacity(0, Source::GroupInput)?;
    let output_capacity = load_cell_capacity(0, Source::GroupOutput)?;
    if output_capacity < input_capacity {
        return Err(Error::CapacityTheft);
    }

    let old_data = load_cell_data(0, Source::GroupInput)?;
    let new_data = load_cell_data(0, Source::GroupOutput)?;
    let old_bond = parse_bond(&old_data)?;
    let new_bond = parse_bond(&new_data)?;

    // Immutable terms check
    if old_bond.version != new_bond.version
        || old_bond.merchant_lock_hash != new_bond.merchant_lock_hash
        || old_bond.principal_usd_cents != new_bond.principal_usd_cents
        || old_bond.coupon_bps != new_bond.coupon_bps
        || old_bond.maturity_epoch != new_bond.maturity_epoch
        || old_bond.verified_90d_volume_cents != new_bond.verified_90d_volume_cents
    {
        return Err(Error::ImmutableBondFieldModified);
    }

    // Monotonic repayment invariant
    if new_bond.repaid_usd_cents < old_bond.repaid_usd_cents {
        return Err(Error::RepaymentDecreased);
    }

    // Valid status machine transitions
    match (old_bond.status, new_bond.status) {
        (STATUS_FUNDRAISING, STATUS_FUNDRAISING)
        | (STATUS_FUNDRAISING, STATUS_ACTIVE)
        | (STATUS_ACTIVE, STATUS_ACTIVE) => {}
        (STATUS_FUNDRAISING, STATUS_REPAID) | (STATUS_ACTIVE, STATUS_REPAID) => {
            if new_bond.repaid_usd_cents < new_bond.principal_usd_cents {
                return Err(Error::InvalidStatusTransition);
            }
        }
        (STATUS_ACTIVE, STATUS_DEFAULTED) => {
            verify_maturity_since(old_bond.maturity_epoch)?;
        }
        _ => return Err(Error::InvalidStatusTransition),
    }

    verify_optional_plain_ckb_payment(&new_bond.merchant_lock_hash)?;
    Ok(())
}

fn verify() -> Result<(), Error> {
    // Pitfall #03: ALWAYS use .raw_data() on Molecule Bytes
    let script = load_script()?;
    let args = script.args().raw_data();
    if args.len() != 64 {
        return Err(Error::InvalidArgs);
    }
    let mut expected_receipt_type_hash = [0u8; 32];
    expected_receipt_type_hash.copy_from_slice(&args[0..32]);
    let bond_unique_id = &args[32..64];
    if is_all_zero(&expected_receipt_type_hash) || is_all_zero(bond_unique_id) {
        return Err(Error::InvalidArgs);
    }

    let group_inputs = count_cells(Source::GroupInput)?;
    let group_outputs = count_cells(Source::GroupOutput)?;

    match (group_inputs, group_outputs) {
        (0, 1) => verify_issuance(&expected_receipt_type_hash),
        (1, 1) => verify_update(),
        _ => Err(Error::InvalidGroupCount),
    }
}

pub fn program_entry() -> i8 {
    match verify() {
        Ok(()) => 0,
        Err(err) => err as i8,
    }
}
