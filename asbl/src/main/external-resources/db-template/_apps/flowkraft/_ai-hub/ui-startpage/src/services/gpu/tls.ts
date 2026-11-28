import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import https from "node:https";

/*
 * Encryption to a rented machine. Its server (vLLM, Whisper) is started with a certificate the hub made for THIS rental (makeCert), handed over in
 * the rent call (through the key-proxy's `vast` service, HTTPS); the hub and the key-proxy then trust exactly that certificate and nothing else (a
 * pinned certificate: a man in the middle cannot show it, so the machine's address need not be in it). No warning, no switch.
 * The certificate is put together here with Node's own crypto (no package): an EC P-256 key, a self-signed X.509 v3 certificate valid 14 days,
 * marked as its own authority so that it can be the one trusted.
 */

// ---------------------------------------------------------------- DER, the few pieces a certificate needs
const len = (n: number): Buffer => {
  if (n < 0x80) return Buffer.from([n]);
  const b: number[] = [];
  for (let x = n; x > 0; x >>= 8) b.unshift(x & 0xff);
  return Buffer.from([0x80 | b.length, ...b]);
};
const tlv = (tag: number, body: Buffer) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
const seq = (...parts: Buffer[]) => tlv(0x30, Buffer.concat(parts));
const set = (...parts: Buffer[]) => tlv(0x31, Buffer.concat(parts));
const int = (b: Buffer) => tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
const oid = (dotted: string): Buffer => {
  const [a, b, ...rest] = dotted.split(".").map(Number);
  const out = [a * 40 + b];
  for (const n of rest) {
    const groups: number[] = [];
    for (let x = n; ; x = Math.floor(x / 128)) { groups.unshift(x % 128); if (x < 128) break; }
    out.push(...groups.map((g, i) => (i < groups.length - 1 ? g | 0x80 : g)));
  }
  return tlv(0x06, Buffer.from(out));
};
const utf8 = (s: string) => tlv(0x0c, Buffer.from(s, "utf8"));
const time = (d: Date) => tlv(0x18, Buffer.from(d.toISOString().replace(/[-:T]/g, "").replace(/\.\d+Z$/, "Z"), "ascii")); // GeneralizedTime
const bits = (b: Buffer) => tlv(0x03, Buffer.concat([Buffer.from([0]), b]));
const ECDSA_SHA256 = seq(oid("1.2.840.10045.4.3.2"));
const pem = (label: string, der: Buffer) => `-----BEGIN ${label}-----\n${der.toString("base64").match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;

/** A new key and a self-signed certificate for one rental (PEM). `name` is only a label in it: the pin, not the name, is what is checked. */
export function makeCert(name = "ai-hub-gpu", now = Date.now()): { cert: string; key: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const subject = seq(set(seq(oid("2.5.4.3"), utf8(name))));
  const serial = randomBytes(16); serial[0] &= 0x7f;
  const caTrue = seq(oid("2.5.29.19"), tlv(0x01, Buffer.from([0xff])), tlv(0x04, seq(tlv(0x01, Buffer.from([0xff])))));
  const tbs = seq(
    tlv(0xa0, int(Buffer.from([2]))),
    int(serial),
    ECDSA_SHA256,
    subject,
    seq(time(new Date(now - 3600e3)), time(new Date(now + 14 * 86400e3))),
    subject,
    publicKey.export({ type: "spki", format: "der" }),
    tlv(0xa3, seq(caTrue)),
  );
  const signature = sign("sha256", tbs, privateKey); // DER-encoded ECDSA
  return { cert: pem("CERTIFICATE", seq(tbs, ECDSA_SHA256, bits(signature))), key: privateKey.export({ type: "pkcs8", format: "pem" }) as string };
}

export type Answer = { ok: boolean; status: number; text: () => Promise<string> };
/**
 * One HTTPS call to the machine, trusting only `ca` (its pinned certificate). The whole answer is read (the hub's own calls are short: the health
 * check and a test request; the Whisper GPU's test sound and "Try them" send a few seconds of audio as `multipart`). Without `ca` the ordinary
 * fetch (the tests' fakes over HTTP).
 */
export async function gpuFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer>; timeoutMs?: number } = {}, ca?: string): Promise<Answer> {
  if (!ca) {
    const r = await fetch(url, { method: init.method, headers: init.headers, body: init.body, signal: AbortSignal.timeout(init.timeoutMs ?? 10000) });
    return { ok: r.ok, status: r.status, text: () => r.text() };
  }
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method: init.method ?? "GET", agent: false,
      headers: { ...(init.headers ?? {}), ...(init.body ? { "content-length": String(Buffer.byteLength(init.body)) } : {}) },
      ca, checkServerIdentity: () => undefined,
    }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d: Buffer) => parts.push(d));
      res.on("end", () => { const text = Buffer.concat(parts).toString("utf8"); resolve({ ok: (res.statusCode ?? 0) < 400, status: res.statusCode ?? 0, text: async () => text }); });
      res.on("error", reject);
    });
    req.setTimeout(init.timeoutMs ?? 10000, () => req.destroy(Object.assign(new Error("timeout"), { name: "TimeoutError" })));
    req.on("error", reject);
    req.end(init.body);
  });
}

/** A multipart/form-data body (text fields and one file), for gpuFetch: the boundary is random, so no field can contain it by chance. */
export function multipart(fields: Record<string, string | string[]>, file: { name: string; type: string; data: Uint8Array }): { body: Uint8Array<ArrayBuffer>; contentType: string } {
  const boundary = `----aihub${randomBytes(12).toString("hex")}`;
  const parts: Uint8Array[] = [];
  const add = (s: string) => parts.push(Buffer.from(s, "utf8"));
  for (const [k, v] of Object.entries(fields)) for (const one of Array.isArray(v) ? v : [v]) add(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${one}\r\n`);
  add(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`);
  parts.push(file.data);
  add(`\r\n--${boundary}--\r\n`);
  return { body: new Uint8Array(Buffer.concat(parts)), contentType: `multipart/form-data; boundary=${boundary}` };
}
