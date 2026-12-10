/**
 * The pump SDKs' ESM builds import named exports from a CommonJS package, which
 * Node rejects. Both SDKs ship a CommonJS build, so it is loaded here, once.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const pumpSdk = require("@pump-fun/pump-sdk") as typeof import("@pump-fun/pump-sdk");
export const pumpSwapSdk = require("@pump-fun/pump-swap-sdk") as typeof import("@pump-fun/pump-swap-sdk");
