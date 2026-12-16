# Dependency review

Registry review: December 15, 2026. Sources: npm registry, crates.io API, official Rust stable channels, Node release index and Stellar CLI GitHub releases.

December 16 UI update: Geist and Geist Mono variable fonts use locally bundled Fontsource 5.3.1 packages. A new audit identified GHSA-rfgr-cjwv-66j6 in Freighter's exact semver 7.7.1 dependency. A package-scoped override selects semver 7.8.6 while retaining Freighter 6.0.1. Installation and audit pass with zero known vulnerabilities. After rebuilding the patched dependency, all 11 browser scenarios passed, including signed wallet contribution and refund through the test bridge.

| Component         | Installed / selected                       | Registry result                                                                           |
| ----------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Node              | 26.15.0 LTS, project-local Windows runtime | Latest LTS; Node 27 entries are alpha prereleases                                         |
| npm               | 12.2.3, project-local                      | Latest stable                                                                             |
| Rust / Cargo      | 1.100.1 stable GNU and MSVC                | Latest stable                                                                             |
| rustup            | 1.29.3                                     | Latest stable                                                                             |
| Soroban Rust SDK  | 30.0.0                                     | Latest stable                                                                             |
| Stellar CLI       | 30.0.1                                     | Latest stable                                                                             |
| Stellar JS SDK    | 17.5.0                                     | Latest stable                                                                             |
| Freighter API     | 6.0.1                                      | Latest stable                                                                             |
| React / React DOM | 19.3.1                                     | Latest stable                                                                             |
| Vite              | 8.4.4                                      | Latest stable                                                                             |
| Playwright        | 1.66.0                                     | Latest stable                                                                             |
| TypeScript        | 6.0.3, pinned                              | 7.0.2 exists, but current typescript-eslint 8.76.0 requires TypeScript >=4.8.4 and <6.1.0 |

The TypeScript 7 upgrade was attempted and npm rejected the dependency tree on that peer requirement. TypeScript 6.0.3 was restored. No forced peer-dependency bypass is used.

`npm update` refreshed compatible transitive packages. `npm audit` returned zero known vulnerabilities. `cargo update --dry-run --verbose` found no compatible Rust lockfile updates. Soroban dependencies intentionally pin older arbitrary/derive_arbitrary, stellar-strkey and crypto-common versions; forcing incompatible versions would alter the SDK's supported dependency graph.

The project-local Node runtime is under ignored `tools/node-v26.15.0-win-x64`. Its official Windows archive was verified against Node's SHA-256 manifest. Existing system Node 24.15.0 was left available for other projects. In PowerShell, prepend the local runtime directory to PATH before invoking npm to use the updated runtime. `.node-version` records the selected version for version managers.

The checked-in WASM was originally built with Rust 1.98.1 and is identified by its checksum. Rebuilding unchanged Rust source with Rust 1.100.1 produces hash `f9009b502200b78dae1c712891502d077f73b747e159dbb0a1ceb3478230c5cd` (15,876 bytes), while the deployed contract uses the published `ff7ed...` artifact (15,873 bytes). The changed compiler output has not been deployed; the published address continues to identify the original verified WASM. Future deployments must record the new hash and run the full chain suite first.
