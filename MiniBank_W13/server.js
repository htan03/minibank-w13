// MiniBank API v1 (SRS v1.0), test environment. No libraries needed: run with "node server.js".
// Base URL: http://localhost:3000/api   (change the port with PORT=4000 node server.js)
"use strict";
const http = require("http");
const crypto = require("crypto");
const { transferFee, remainingLimit } = require("./src/rules");

const PORT = Number(process.env.PORT) || 3000;
const OTP = "123456";            // test environment (SRS 5, B.5)
const OTP_LIFETIME = 120;        // seconds (REQ-10)
const SESSION_IDLE = 300;        // seconds (REQ-01)
const NAPAS_TIMEOUT = 5000;      // ms; 30 s in production, 5 s in the test environment (NFR-07)
const BANKS = ["MiniBank", "Vietcombank", "Techcombank", "ACB", "BIDV"];
const MESSAGES = {
  E001: "Incorrect username or password.",
  E002: "Your account is locked. Please contact MiniBank to unlock it.",
  E003: "Your session has expired. Please log in again.",
  E101: "Please enter a valid amount.",
  E102: "Amount exceeds the daily limit.",
  E103: "Insufficient balance.",
  E104: "Receiver account not found.",
  E105: "Receiver account must be different from the source account.",
  E106: "Content can have up to 100 characters: letters without accents, digits, spaces and . , - /",
  E108: "OTP has expired. The transfer has failed.",
  E109: "Incorrect OTP 3 times. The transfer has failed.",
  E110: "The receiving bank did not respond. The transfer has failed.",
  E111: "Receiver account is closed.",
  E112: "We could not send the OTP. Please try again.",
  E113: "Please enter a valid receiver account number.",
};

// ---------------------------------------------------------------- test data (Appendix B)
let db;
let clockOffset = 0;   // seconds added by "next day"
let smsOn = true;
const now = () => Math.floor(Date.now() / 1000) + clockOffset;
function dayStart(t) { const d = new Date(t * 1000); d.setHours(0, 0, 0, 0); return Math.floor(d.getTime() / 1000); }

function reset() {
  clockOffset = 0; smsOn = true;
  db = {
    customers: {
      C01: { id: "C01", name: "NGUYEN VAN AN", username: "customer01", password: "MiniBank01", status: "Active", fails: 0, idNumber: "079090000001", phone: "0901000001", email: "customer01@minibank.test" },
      C02: { id: "C02", name: "TRAN THI BINH", username: "customer02", password: "MiniBank02", status: "Active", fails: 0, idNumber: "079090000002", phone: "0901000002", email: "customer02@minibank.test" },
      C03: { id: "C03", name: "LE MINH CHAU", username: "customer03", password: "MiniBank03", status: "Active", fails: 0, idNumber: "079090000003", phone: "0901000003", email: "customer03@minibank.test" },
      C04: { id: "C04", name: "PHAM THU DUNG", username: "customer04", password: "MiniBank04", status: "Active", fails: 0, idNumber: "079090000004", phone: "0901000004", email: "customer04@minibank.test" },
      C05: { id: "C05", name: "HOANG VAN EM", username: "customer05", password: "MiniBank05", status: "Locked", fails: 3, idNumber: "079090000005", phone: "0901000005", email: "customer05@minibank.test" },
      C06: { id: "C06", name: "DANG THI GIANG", username: "customer06", password: "MiniBank06", status: "Active", fails: 0, idNumber: "079090000006", phone: "0901000006", email: "customer06@minibank.test" },
    },
    accounts: {
      "1000000001": { number: "1000000001", owner: "C01", type: "Standard", status: "Active", balance: 10000000 },
      "0123456789": { number: "0123456789", owner: "C02", type: "VIP", status: "Active", balance: 100000000 },
      "1000000002": { number: "1000000002", owner: "C02", type: "Business", status: "Active", balance: 500000000 },
      "1000000003": { number: "1000000003", owner: "C03", type: "Standard", status: "Active", balance: 1000000 },
      "1000000009": { number: "1000000009", owner: "C03", type: "Standard", status: "Closed", balance: 0 },
      "1000000004": { number: "1000000004", owner: "C04", type: "VIP", status: "Active", balance: 80000000 },
      "1000000005": { number: "1000000005", owner: "C05", type: "Standard", status: "Active", balance: 5000000 },
      "1000000006": { number: "1000000006", owner: "C06", type: "VIP", status: "Active", balance: 30000000 },
    },
    transfers: [],
    sessions: {},
    nextId: 1,
    nextTx: 1,
  };
  // C04 has already transferred 45,000,000 today (B.3)
  db.transfers.push({ id: "T0", customerId: "C04", from: "C04", fromAccount: "1000000004", bank: "MiniBank", toAccount: "0123456789",
    receiverName: "TRAN THI BINH", amount: 45000000, fee: 0, content: "PHAM THU DUNG transfer", status: "Completed",
    time: dayStart(now()) + 1, fails: 0, sentAt: null, transactionId: "FT" + ymd(now()) + "000000" });
}
function ymd(t) { const d = new Date(t * 1000); return String(d.getFullYear() % 100).padStart(2, "0") + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
function napasName(bank, no) {
  const list = { "Vietcombank:0071001234567": "NGUYEN THI MAI", "Techcombank:19033334444016": "LE VAN HUNG", "ACB:12345678": "PHAM MINH TUAN",
    "BIDV:31410001234567": "TRAN QUOC BAO", "BIDV:999999999": "LE THI HOA" };
  if (list[bank + ":" + no]) return list[bank + ":" + no];
  if (bank === "ACB" && /^888\d{6}$/.test(no)) return "RECEIVER " + no.slice(3);
  return null;
}
reset();

// ---------------------------------------------------------------- helpers
function send(res, status, body) {
  const text = body === undefined ? "" : JSON.stringify(body, null, 2);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "X-Powered-By": "MiniBank-Node" });
  res.end(text);
}
const err = (code, extra) => Object.assign({ code, message: MESSAGES[code] }, extra || {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function auth(req) {
  const h = req.headers["authorization"] || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  const s = token && db.sessions[token];
  if (!s) return null;
  if (now() - s.lastSeen > SESSION_IDLE) { delete db.sessions[token]; return null; }
  s.lastSeen = now();
  return s;
}
function publicTransfer(t) {
  return { id: t.id, status: t.status, fromAccount: t.fromAccount, bank: t.bank, toAccount: t.toAccount, receiverName: t.receiverName,
    amount: t.amount, fee: t.fee, total: t.amount + t.fee, content: t.content, transactionId: t.transactionId || null };
}
function checkExpired(t) {
  if (t.status === "Waiting OTP" && now() - t.sentAt > OTP_LIFETIME) { t.status = "Failed"; return true; }
  return false;
}
// one database row lock for balance updates
let lock = Promise.resolve();
function withLock(fn) { const run = lock.then(fn); lock = run.catch(() => {}); return run; }

// ---------------------------------------------------------------- routes
async function handle(req, res, body) {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname.replace(/\/+$/, "");
  const m = req.method;
  let r;

  if (m === "GET" && p === "/api/health") return send(res, 200, { status: "UP", time: new Date(now() * 1000).toISOString() });

  // test environment tools (Appendix C)
  if (m === "POST" && p === "/api/test/reset") { reset(); return send(res, 200, { message: "Test data has been reset." }); }
  if (m === "POST" && p === "/api/test/sms") { smsOn = body.on !== false; return send(res, 200, { sms: smsOn ? "On" : "Off" }); }
  if (m === "POST" && p === "/api/test/next-day") {
    clockOffset += dayStart(now()) + 86400 - now();
    db.sessions = {};
    db.transfers.forEach((t) => { if (t.status === "Draft" || t.status === "Waiting OTP") t.status = "Cancelled"; });
    return send(res, 200, { message: "The clock is now " + new Date(now() * 1000).toISOString() });
  }

  // REQ-01, REQ-02
  if (m === "POST" && p === "/api/login") {
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!username || !password) return send(res, 401, err("E001"));
    const c = Object.values(db.customers).find((x) => x.username === username);
    if (!c) return send(res, 401, err("E001"));
    if (c.status === "Locked") return send(res, 423, err("E002"));
    if (password !== c.password) {
      c.fails += 1;
      if (c.fails >= 3) {
        c.status = "Locked";
        for (const k of Object.keys(db.sessions)) if (db.sessions[k].customerId === c.id) delete db.sessions[k];
        return send(res, 423, err("E002"));
      }
      return send(res, 401, err("E001"));
    }
    c.fails = 0;
    const token = crypto.randomBytes(16).toString("hex");
    db.sessions[token] = { customerId: c.id, lastSeen: now() };
    return send(res, 200, { token, customerId: c.id, name: c.name });
  }

  const s = auth(req);
  if (!s) return send(res, 401, err("E003"));
  const me = db.customers[s.customerId];

  if (m === "POST" && p === "/api/logout") {
    for (const k of Object.keys(db.sessions)) if (db.sessions[k] === s) delete db.sessions[k];
    return send(res, 204);
  }
  if (m === "GET" && p === "/api/me") {
    return send(res, 200, { customerId: me.id, name: me.name, username: me.username, email: me.email,
      phone: "*******" + me.phone.slice(-3), idNumber: me.idNumber });
  }

  // REQ-04
  if (m === "GET" && p === "/api/accounts") {
    const list = Object.values(db.accounts).filter((a) => a.owner === me.id).sort((a, b) => a.number.localeCompare(b.number))
      .map((a) => ({ number: a.number, type: a.type, status: a.status, balance: a.balance }));
    return send(res, 200, { accounts: list, remainingDailyLimit: remainingLimit(db.transfers, me.id, dayStart(now())) });
  }
  if (m === "GET" && (r = p.match(/^\/api\/accounts\/(\d+)$/))) {
    const a = db.accounts[r[1]];
    if (!a) return send(res, 404, err("E104"));
    return send(res, 200, { number: a.number, type: a.type, status: a.status, balance: a.balance, ownerName: db.customers[a.owner].name });
  }

  // REQ-07: create a Draft transfer
  if (m === "POST" && p === "/api/transfers") {
    const fromAccount = String(body.fromAccount || "");
    const src = db.accounts[fromAccount];
    if (!src || src.owner !== me.id || src.status !== "Active") return send(res, 403, { code: "FORBIDDEN", message: "fromAccount is not an active account of the logged-in customer." });
    const bank = body.bank === undefined ? "MiniBank" : body.bank;
    if (!BANKS.includes(bank)) return send(res, 400, { errors: [{ field: "bank", code: "BANK", message: "bank must be one of " + BANKS.join(", ") + "." }] });
    const errors = [];
    const to = typeof body.toAccount === "string" ? body.toAccount.trim() : "";
    let receiverName = null;
    if (bank === "MiniBank" ? !/^\d{10}$/.test(to) : !/^\d{6,19}$/.test(to)) errors.push({ field: "toAccount", ...err("E113") });
    else if (bank === "MiniBank") {
      const dst = db.accounts[to];
      if (!dst) errors.push({ field: "toAccount", ...err("E104") });
      else if (dst.status === "Closed") errors.push({ field: "toAccount", ...err("E111") });
      else if (dst.number === src.number) errors.push({ field: "toAccount", ...err("E105") });
      else receiverName = db.customers[dst.owner].name;
    } else {
      receiverName = napasName(bank, to);
      if (!receiverName) errors.push({ field: "toAccount", ...err("E104") });
    }
    const amount = body.amount;
    if (typeof amount !== "number" || !isFinite(amount) || amount <= 0) errors.push({ field: "amount", ...err("E101") });
    else if (amount > 50000000) errors.push({ field: "amount", ...err("E102") });
    let content = typeof body.content === "string" ? body.content.trim() : "";
    if (content.length > 100 || !/^[A-Za-z0-9 .,\-/]*$/.test(content)) errors.push({ field: "content", ...err("E106") });
    if (errors.length) return send(res, 400, { errors });
    if (!content) content = me.name + " transfer";
    const fee = transferFee(bank, amount);
    if (amount + fee > src.balance) return send(res, 400, { errors: [{ field: "amount", ...err("E103") }] });
    if (amount > remainingLimit(db.transfers, me.id, dayStart(now()))) return send(res, 400, { errors: [{ field: "amount", ...err("E102") }] });
    const t = { id: "T" + db.nextId++, customerId: me.id, from: me.id, fromAccount: src.number, bank, toAccount: to, receiverName,
      amount, fee, content, status: "Draft", time: now(), fails: 0, sentAt: null, otp: null, transactionId: null };
    db.transfers.push(t);
    return send(res, 200, publicTransfer(t));
  }
  if (m === "GET" && p === "/api/transfers") {
    const list = db.transfers.filter((t) => t.customerId === me.id).slice(-10).reverse().map(publicTransfer);
    return send(res, 200, { transfers: list });
  }
  if ((r = p.match(/^\/api\/transfers\/(T\d+)(?:\/(submit|confirm|cancel))?$/))) {
    const t = db.transfers.find((x) => x.id === r[1] && x.customerId === me.id);
    if (!t) return send(res, 404, { code: "NOT_FOUND", message: "Transfer not found." });
    const expiredNow = checkExpired(t);
    const action = r[2];
    if (m === "GET" && !action) return send(res, 200, publicTransfer(t));
    if (m === "POST" && action === "cancel") {
      if (t.status !== "Draft" && t.status !== "Waiting OTP") return send(res, 409, { code: "STATE", message: "Only a Draft or Waiting OTP transfer can be cancelled." });
      t.status = "Cancelled";
      return send(res, 200, { id: t.id, status: t.status, message: "The transfer has been cancelled." });
    }
    // REQ-10
    if (m === "POST" && action === "submit") {
      if (t.status !== "Draft") return send(res, 409, { code: "STATE", message: "Only a Draft transfer can be submitted." });
      if (!smsOn) return send(res, 503, err("E112"));
      t.status = "Waiting OTP"; t.otp = OTP; t.sentAt = now();
      return send(res, 200, { id: t.id, status: t.status, phone: "*******" + me.phone.slice(-3), expiresIn: OTP_LIFETIME });
    }
    if (m === "POST" && action === "confirm") {
      if (expiredNow) return send(res, 400, err("E108"));
      if (t.status !== "Waiting OTP") return send(res, 409, { code: "STATE", message: "Only a Waiting OTP transfer can be confirmed." });
      const otp = String(body.otp === undefined ? "" : body.otp);
      if (otp !== t.otp) {
        t.fails += 1;
        if (t.fails >= 3) { t.status = "Failed"; return send(res, 400, err("E109")); }
        const left = 3 - t.fails;
        return send(res, 400, { code: "E107", message: "Incorrect OTP. You have " + left + " attempt(s) left.", attemptsLeft: left });
      }
      if (t.bank !== "MiniBank" && t.bank + ":" + t.toAccount === "BIDV:999999999") {
        await sleep(NAPAS_TIMEOUT);
        t.status = "Failed";
        return send(res, 504, err("E110"));
      }
      return withLock(async () => {
        await sleep(250);   // update the balances in the database
        const src = db.accounts[t.fromAccount];
        if (t.amount + t.fee > src.balance) { t.status = "Failed"; return send(res, 400, err("E103")); }
        if (t.amount > remainingLimit(db.transfers, me.id, dayStart(now()))) { t.status = "Failed"; return send(res, 400, err("E102")); }
        src.balance -= t.amount + t.fee;
        if (t.bank === "MiniBank") db.accounts[t.toAccount].balance += t.amount;
        t.status = "Completed"; t.time = now();
        t.transactionId = "FT" + ymd(now()) + String(db.nextTx++).padStart(6, "0");
        return send(res, 200, { ...publicTransfer(t), message: "Transfer successful", newBalance: src.balance });
      });
    }
  }
  return send(res, 404, { code: "NOT_FOUND", message: "No route for " + m + " " + p });
}

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
  req.on("end", () => {
    let body = {};
    if (raw.trim()) {
      try { body = JSON.parse(raw); } catch (e) { return send(res, 400, { code: "BAD_JSON", message: "The request body is not valid JSON." }); }
    }
    if (body === null || typeof body !== "object") body = {};
    const t0 = Date.now();
    res.on("finish", () => { if (!process.env.QUIET) console.log(new Date().toISOString().slice(11, 19), req.method, req.url, res.statusCode, (Date.now() - t0) + " ms"); });
    handle(req, res, body).catch((e) => { console.error(e); send(res, 500, { code: "SERVER", message: "Internal error." }); });
  });
});
server.listen(PORT, () => console.log("MiniBank API v1 is running at http://localhost:" + PORT + "/api  (Ctrl+C to stop)"));
