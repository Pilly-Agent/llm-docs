import type { Connection } from "@solana/web3.js";
import { parsePumpLogs, type PumpEvent } from "./events";
import { pumpSdk } from "./sdk";

/** Streams pump program events. Returns a function that unsubscribes. */
export function subscribePump(connection: Connection, onEvent: (event: PumpEvent) => void) {
  const id = connection.onLogs(
    pumpSdk.PUMP_PROGRAM_ID,
    ({ logs, err }) => {
      if (err) return;
      for (const event of parsePumpLogs(logs)) onEvent(event);
    },
    "confirmed",
  );
  return () => connection.removeOnLogsListener(id);
}
