const $ = (id) => document.getElementById(id);
const history = [];
let wallet = null;

async function call(path, body) {
  const response = await fetch(path, body && {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

const mint = () => $("mint").value.trim();

// text is only ever set with textContent: coin data and replies are untrusted
function run(button, output, task) {
  $(button).addEventListener("click", async () => {
    $(button).disabled = true;
    try {
      await task();
    } catch (error) {
      $(output).textContent = error.message;
    } finally {
      $(button).disabled = false;
    }
  });
}

function describe(r) {
  const pct = (v) => (v === null ? "unknown" : `${(v * 100).toFixed(1)}%`);
  return [
    r.symbol ? `${r.name} (${r.symbol})` : r.mint,
    r.graduated ? "graduated to PumpSwap" : `curve ${pct(r.curveProgress)}`,
    r.priceSol === null ? null : `price ${r.priceSol.toExponential(3)} SOL`,
    `creator holds ${pct(r.creatorShare)}, top holder ${pct(r.topHolderShare)}`,
    ...r.checks.map((c) => `${c.pass ? "pass" : "FAIL"}  ${c.id}: ${c.detail}`),
    r.unknown.length ? `not measured: ${r.unknown.join(", ")}` : null,
  ].filter(Boolean).join("\n");
}

run("load", "report", async () => {
  $("report").textContent = "Loading...";
  history.length = 0;
  $("chat").textContent = "";
  $("report").textContent = describe(await call(`/api/coin/${encodeURIComponent(mint())}`));
});

run("ask", "status", async () => {
  const question = $("question").value.trim();
  if (!question) return;
  const reply = await call("/api/chat", { question, mint: mint() || undefined, history: history.slice(-6) });
  history.push({ role: "user", content: question }, { role: "assistant", content: reply.answer.slice(0, 4000) });
  $("chat").textContent += `You: ${question}\nPilly: ${reply.answer}\n\n`;
  $("question").value = "";
});

run("connect", "status", async () => {
  const provider = window.phantom?.solana ?? window.solflare ?? window.solana;
  if (!provider) throw new Error("No Solana wallet found in this browser.");
  await provider.connect();
  wallet = provider;
  $("wallet").textContent = provider.publicKey.toString();
});

async function trade(side, amount) {
  if (!wallet) throw new Error("Connect a wallet first.");
  $("status").textContent = "Building transaction...";
  const built = await call("/api/tx", {
    side,
    mint: mint(),
    user: wallet.publicKey.toString(),
    slippagePercent: Number($("slippage").value),
    ...amount,
  });
  const bytes = Uint8Array.from(atob(built.transaction), (c) => c.charCodeAt(0));
  const transaction = solanaWeb3.VersionedTransaction.deserialize(bytes);
  $("status").textContent = "Approve it in your wallet.";
  const { signature } = await wallet.signAndSendTransaction(transaction);
  $("status").textContent = `Sent. Check it at https://solscan.io/tx/${signature}`;
}

run("buy", "status", () => trade("buy", { sol: Number($("sol").value) }));
run("sell", "status", () => trade("sell", { percent: Number($("percent").value) }));
