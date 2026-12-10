import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { PublicKey, type Connection } from "@solana/web3.js";
import { z } from "zod";
import { answer } from "../assist/chat";
import { coinReport } from "../assist/report";
import type { Complete } from "../brain/llm";
import type { CoinBook } from "../market/book";
import { buildBuy, buildSell, tokenProgramOf } from "../trade/build";
import { compile } from "../trade/unsigned";
import { rateLimit } from "./limit";

const address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "not a Solana address");
const slippagePercent = z.number().min(0.5).max(30).default(5);

export const chatRequest = z
  .object({
    question: z.string().trim().min(1).max(1_000),
    mint: address.optional(),
    history: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4_000) }).strict())
      .max(6)
      .default([]),
  })
  .strict();

export const txRequest = z.discriminatedUnion("side", [
  z.object({ side: z.literal("buy"), mint: address, user: address, sol: z.number().min(0.001).max(100), slippagePercent }).strict(),
  z.object({ side: z.literal("sell"), mint: address, user: address, percent: z.number().min(1).max(100), slippagePercent }).strict(),
]);

export type AppDeps = {
  connection: Connection;
  book: CoinBook;
  /** null when no model is configured: reports and trading still work */
  complete: Complete | null;
  trustProxy?: boolean;
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const require = createRequire(import.meta.url);
const file = (path: string) => readFileSync(new URL(path, import.meta.url));

/**
 * The public side of Pilly. It reads chain data, answers questions and builds
 * unsigned transactions. It holds no key and cannot move anyone's funds.
 */
export function createApp({ connection, book, complete, trustProxy = false }: AppDeps) {
  const assets: Record<string, [string, Buffer]> = {
    "/": ["text/html; charset=utf-8", file("../../web/index.html")],
    "/app.js": ["text/javascript", file("../../web/app.js")],
    "/pilly.png": ["image/png", file("../../assets/pilly.png")],
    // served from the installed package, so the page loads no third party code
    "/web3.js": ["text/javascript", readFileSync(join(dirname(require.resolve("@solana/web3.js")), "index.iife.min.js"))],
  };
  const requests = rateLimit(60);
  const chats = rateLimit(10);

  async function api(req: IncomingMessage, url: URL, client: string): Promise<unknown> {
    if (!requests(client)) throw new HttpError(429, "too many requests, try again in a minute");

    const coin = /^\/api\/coin\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && coin) {
      return coinReport(connection, book, address.parse(coin[1]));
    }

    if (req.method === "POST" && url.pathname === "/api/chat") {
      const body = chatRequest.parse(await json(req));
      if (!complete) throw new HttpError(503, "no model is configured on this server");
      if (!chats(client)) throw new HttpError(429, "too many questions, try again in a minute");
      const report = body.mint ? await coinReport(connection, book, body.mint) : null;
      return { answer: await answer(complete, body.question, report, body.history), report };
    }

    if (req.method === "POST" && url.pathname === "/api/tx") {
      return buildTransaction(connection, txRequest.parse(await json(req)));
    }

    throw new HttpError(404, "not found");
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const asset = req.method === "GET" ? assets[url.pathname] : undefined;
    if (asset) return send(res, 200, asset[0], asset[1]);

    const forwarded = trustProxy ? String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1)?.trim() : "";
    const client = forwarded || req.socket.remoteAddress || "unknown";
    try {
      send(res, 200, "application/json", JSON.stringify(await api(req, url, client)));
    } catch (error) {
      const status = error instanceof HttpError ? error.status : error instanceof z.ZodError ? 400 : 502;
      const message = error instanceof z.ZodError ? error.issues[0]!.message : (error as Error).message;
      send(res, status, "application/json", JSON.stringify({ error: message }));
    }
  });
}

/** Builds and simulates a transaction for the user's own wallet to sign. */
export async function buildTransaction(connection: Connection, request: z.infer<typeof txRequest>) {
  const user = new PublicKey(request.user);
  const mint = new PublicKey(request.mint);

  let order;
  if (request.side === "buy") {
    const lamports = BigInt(Math.round(request.sol * 1e9));
    order = await buildBuy(connection, user, mint, lamports, request.slippagePercent);
  } else {
    const program = await tokenProgramOf(connection, mint);
    const accounts = await connection.getParsedTokenAccountsByOwner(user, { mint, programId: program });
    const balance = accounts.value.reduce(
      (sum, a) => sum + BigInt(a.account.data.parsed.info.tokenAmount.amount as string),
      0n,
    );
    const tokens = (balance * BigInt(Math.round(request.percent * 100))) / 10_000n;
    if (tokens === 0n) throw new HttpError(400, "this wallet holds none of that coin");
    order = await buildSell(connection, user, mint, tokens, request.slippagePercent);
  }

  const { transaction } = await compile(connection, user, order.instructions);
  const simulation = await connection.simulateTransaction(transaction, { sigVerify: false });
  if (simulation.value.err) {
    throw new HttpError(400, `the trade would fail: ${JSON.stringify(simulation.value.err)}. Check your SOL balance`);
  }
  return { venue: order.venue, transaction: Buffer.from(transaction.serialize()).toString("base64") };
}

async function json(req: IncomingMessage): Promise<unknown> {
  // a cross site form cannot send this type without a preflight, which fails
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "send application/json");
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 32_000) throw new HttpError(413, "request too large");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

function send(res: ServerResponse, status: number, type: string, body: string | Buffer) {
  res.writeHead(status, {
    "content-type": type,
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(body);
}
