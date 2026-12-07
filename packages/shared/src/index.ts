/**
 * ARCHITECTURE:
 *   ROLE: Barrel entry point exporting shared SilkRail constants, domain types, and 145B/68B cell codecs.
 *   CALLED BY: scripts/*, apps/api/*, and apps/web/*.
 *   CALLS: ./constants.js, ./types.js, ./codec.js
 *   ASSETS & STATE: Re-exports read-only Testnet constants, domain models, and binary codecs.
 *   SECURITY INVARIANT: Pure browser-safe ESM exports with zero Node.js or secret dependencies.
 */

export * from "./constants.js";
export * from "./types.js";
export * from "./codec.js";

export * from "./fiber-route.js";
