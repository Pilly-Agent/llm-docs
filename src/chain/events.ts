import { createHash } from "node:crypto";
import type { CreateEventBc, TradeEventBc } from "@pump-fun/pump-sdk";
import { pumpSdk } from "./sdk";

const { PUMP_PROGRAM_ID, PUMP_SDK } = pumpSdk;

export type PumpEvent =
  | { kind: "create"; data: CreateEventBc }
  | { kind: "trade"; data: TradeEventBc }
  | { kind: "complete"; mint: string };

const discriminator = (name: string) => createHash("sha256").update(`event:${name}`).digest().subarray(0, 8);

const CREATE = discriminator("CreateEvent");
const TRADE = discriminator("TradeEvent");
const COMPLETE = discriminator("CompleteEvent");

const PUMP = PUMP_PROGRAM_ID.toBase58();

/**
 * Decodes the pump events in one transaction's logs.
 *
 * Any program can write a `Program data:` line carrying pump's discriminator,
 * so a line is only read while the pump program is the one executing. The
 * invoke stack is rebuilt from the `invoke` and `success` / `failed` lines.
 */
export function parsePumpLogs(logs: string[]): PumpEvent[] {
  const stack: string[] = [];
  const events: PumpEvent[] = [];

  for (const line of logs) {
    const invoke = /^Program (\w+) invoke \[\d+\]$/.exec(line);
    if (invoke) {
      stack.push(invoke[1]!);
      continue;
    }
    if (/^Program \w+ (success$|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    if (!line.startsWith("Program data: ") || stack.at(-1) !== PUMP) continue;

    const event = decode(Buffer.from(line.slice("Program data: ".length), "base64"));
    if (event) events.push(event);
  }
  return events;
}

function decode(raw: Buffer): PumpEvent | null {
  const head = raw.subarray(0, 8);
  const body = raw.subarray(8);
  try {
    if (head.equals(CREATE)) return { kind: "create", data: PUMP_SDK.decodeCreateEventBc(body) };
    if (head.equals(TRADE)) return { kind: "trade", data: PUMP_SDK.decodeTradeEventBc(body) };
    if (head.equals(COMPLETE)) {
      // user (32) then mint (32)
      const event = PUMP_SDK.decodeCompleteEventBc(body);
      return { kind: "complete", mint: event.mint.toBase58() };
    }
  } catch {
    return null; // a layout this SDK version does not know
  }
  return null;
}
