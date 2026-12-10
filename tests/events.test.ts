import { PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parsePumpLogs } from "../src/chain/events";
import { pumpSdk } from "../src/chain/sdk";

const { PUMP_PROGRAM_ID } = pumpSdk;

const mint = new PublicKey("So11111111111111111111111111111111111111112");
const complete = Buffer.concat([
  createHash("sha256").update("event:CompleteEvent").digest().subarray(0, 8),
  mint.toBuffer(), // user
  mint.toBuffer(), // mint
  mint.toBuffer(), // bonding curve
  Buffer.alloc(8), // timestamp
  mint.toBuffer(), // quote mint
]).toString("base64");

const logs = (program: string) => [
  `Program ${program} invoke [1]`,
  `Program data: ${complete}`,
  `Program ${program} success`,
];

describe("events", () => {
  it("reads events the pump program emitted", () => {
    expect(parsePumpLogs(logs(PUMP_PROGRAM_ID.toBase58()))).toEqual([{ kind: "complete", mint: mint.toBase58() }]);
  });

  it("ignores a look-alike line from another program", () => {
    expect(parsePumpLogs(logs("Fake111111111111111111111111111111111111111"))).toEqual([]);
  });

  it("ignores a line logged inside a program that pump called", () => {
    const pump = PUMP_PROGRAM_ID.toBase58();
    expect(
      parsePumpLogs([
        `Program ${pump} invoke [1]`,
        "Program Other11111111111111111111111111111111111111 invoke [2]",
        `Program data: ${complete}`,
        "Program Other11111111111111111111111111111111111111 success",
        `Program ${pump} success`,
      ]),
    ).toEqual([]);
  });
});
