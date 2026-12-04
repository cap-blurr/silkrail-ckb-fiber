/**
 * ARCHITECTURE:
 *   ROLE: Barrel entry point exporting shared SilkRail constants and formatters.
 *   CALLED BY: scripts/*, apps/api/*, and apps/web/*.
 *   CALLS: ./constants.js
 *   ASSETS & STATE: Re-exports read-only Testnet constants and fixed-point RUSD utilities.
 *   SECURITY INVARIANT: Pure browser-safe ESM exports with zero Node.js or secret dependencies.
 */

export * from "./constants.js";
