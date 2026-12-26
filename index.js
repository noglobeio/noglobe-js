// Client for the management API of noglobe. For objects, use an S3 SDK with
// the settings from s3Options().
import { calls } from "./calls.js";

export class NoglobeError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "NoglobeError";
    this.status = status;
    this.code = code;
  }
}

/** The current code for a TOTP secret in base32. */
export async function totp(secret, at = Date.now()) {
  let bits = "";
  for (const c of secret.toUpperCase().replace(/[\s=-]/g, "")) {
    const v = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);
    if (v < 0) throw new TypeError("the TOTP secret is not base32");
    bits += v.toString(2).padStart(5, "0");
  }
  const key = Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => parseInt(b, 2));
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(Math.floor(at / 30000)));
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new DataView(await crypto.subtle.sign("HMAC", k, counter.buffer));
  const n = h.getUint32(h.getUint8(19) & 15) & 0x7fffffff;
  return String(n % 1e6).padStart(6, "0");
}

export class Noglobe {
  #origin;
  #cookie = "";
  #csrf = "";

  /** @param {string} address for example "https://storage.example.com" */
  constructor(address) {
    this.#origin = new URL(address).origin;
  }

  /**
   * Sign in. `mfa` is needed if the account has a second factor: `{ secret }`
   * computes the code, `{ code }` and `{ recovery_code }` are sent as they are.
   */
  async login(user, password, mfa) {
    let s = await this.request("POST", "/auth/login", { body: { user, password } });
    if (s.status === "mfa_required") {
      if (!mfa) throw new NoglobeError(401, "MfaRequired", "this account needs a second factor");
      const body = mfa.secret ? { code: await totp(mfa.secret) } : mfa;
      s = await this.request("POST", "/auth/mfa", { body });
    }
    return s;
  }

  async logout() {
    await this.request("POST", "/auth/logout");
    this.#cookie = this.#csrf = "";
  }

  /** Any call of the API; the methods named in calls.js use this. */
  async request(method, path, { query = {}, body, data, raw = false } = {}) {
    // fetch() sends a stream without its length, which the server needs.
    if (data instanceof ReadableStream) throw new TypeError("pass a Blob, for a file from openAsBlob() of node:fs, instead of a stream");
    const url = new URL(`${this.#origin}/_noglobe/v1${path}`);
    for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers = { origin: this.#origin };
    if (this.#cookie) headers.cookie = this.#cookie;
    if (this.#csrf && method !== "GET") headers["x-csrf-token"] = this.#csrf;
    if (body !== undefined) headers["content-type"] = "application/json";
    else if (data !== undefined) headers["content-type"] = "application/octet-stream";
    const init = { method, headers, redirect: "error", body: body === undefined ? data : JSON.stringify(body) };
    const r = await fetch(url, init);
    const cookie = r.headers.get("set-cookie");
    if (cookie) this.#cookie = cookie.split(";", 1)[0];
    if (r.ok && raw) return r;
    const text = await r.text();
    let answer;
    try {
      answer = text ? JSON.parse(text) : undefined;
    } catch {
      answer = { message: text.slice(0, 200) };
    }
    if (!r.ok) throw new NoglobeError(r.status, answer?.error ?? "Unknown", answer?.message ?? r.statusText);
    if (answer?.csrf_token) this.#csrf = answer.csrf_token;
    return answer;
  }

  /** Settings for `new S3Client()` of @aws-sdk/client-s3. */
  s3Options(key, region = "us-east-1") {
    return {
      endpoint: this.#origin,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId: key.access_key_id, secretAccessKey: key.secret_key },
    };
  }
}

for (const [name, [method, path, inQuery, sends, raw]] of Object.entries(calls)) {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  Noglobe.prototype[name] = async function (...args) {
    let full = path;
    for (const n of names) {
      const v = args.shift();
      if (typeof v !== "string" || !v) throw new TypeError(`${name}: ${n} is missing`);
      full = full.replace(`{${n}}`, encodeURIComponent(v));
    }
    const data = sends ? args.pop() : undefined;
    const given = args.shift() ?? {};
    const query = Object.fromEntries(inQuery.map((k) => [k, given[k]]));
    const rest = Object.entries(given).filter(([k]) => !inQuery.includes(k));
    const body = !sends && method !== "GET" && method !== "DELETE" ? Object.fromEntries(rest) : undefined;
    return this.request(method, full, { query, body, data, raw });
  };
}
