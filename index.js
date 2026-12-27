// noglobe object storage for JavaScript. How it behaves: clients/DESIGN.md in
// the noglobe repository.
import { calls } from "./calls.js";

const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const DAY = 86_400;
const TYPES = {
  __proto__: null, // the ending "constructor" is not a type
  pdf: "application/pdf", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", html: "text/html; charset=utf-8",
  json: "application/json", xml: "application/xml", zip: "application/zip", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", mp3: "audio/mpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** The server refused a request. */
export class NoglobeError extends Error {
  constructor(status, code, message, requestId = "") {
    super(message);
    this.name = "NoglobeError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

const utf8 = new TextEncoder();
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (b) => hex(await crypto.subtle.digest("SHA-256", b));
const hmac = async (key, text) => {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, utf8.encode(text)));
};
const encode = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const queryText = (query) =>
  Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => [encode(k), encode(String(v))])
    .sort(([a], [b]) => (a < b ? -1 : 1)).map((p) => p.join("=")).join("&");
const amzDate = (at) => at.toISOString().replace(/[-:]|\.\d+/g, "");

function origin(address, name = "endpoint") {
  const u = new URL(address);
  if (!/^https?:$/.test(u.protocol) || u.username || u.pathname !== "/" || u.search || u.hash)
    throw new TypeError(`${name} must be like https://files.example.com`);
  return u;
}

function objectPath(bucket, key) {
  if (typeof bucket !== "string" || !/^[a-z0-9][a-z0-9.-]+$/.test(bucket)) throw new TypeError("this is not a bucket name");
  if (typeof key !== "string" || !key) throw new TypeError("the key is empty");
  const parts = key.split("/");
  if (parts.some((p) => p === "." || p === "..")) throw new TypeError('a key cannot have "." or ".." between slashes');
  return `/${bucket}/${parts.map(encode).join("/")}`;
}

function seconds(value, least, most, name = "expiresIn") {
  if (!Number.isInteger(value) || value < least || value > most)
    throw new RangeError(`${name} must be ${least} to ${most} seconds`);
  return value;
}

/** Signs and sends; what both classes have in common. */
class Connection {
  #access;
  #secret;
  #day = {};

  constructor({ endpoint, accessKey, secretKey, region = "us-east-1" }) {
    if (!accessKey || !secretKey) throw new TypeError("accessKey and secretKey are needed");
    this.url = origin(endpoint);
    this.region = region;
    this.#access = accessKey;
    this.#secret = secretKey;
  }

  async #sign(date, canonical) {
    const day = date.slice(0, 8);
    if (this.#day.day !== day) {
      let key = utf8.encode(`AWS4${this.#secret}`);
      for (const part of [day, this.region, "s3", "aws4_request"]) key = await hmac(key, part);
      this.#day = { day, key };
    }
    const text = `AWS4-HMAC-SHA256\n${date}\n${day}/${this.region}/s3/aws4_request\n${await sha256(utf8.encode(canonical))}`;
    return hex(await hmac(this.#day.key, text));
  }

  async link(base, method, path, expires, query, at) {
    const date = amzDate(at);
    const q = queryText({
      ...query,
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${this.#access}/${date.slice(0, 8)}/${this.region}/s3/aws4_request`,
      "X-Amz-Date": date,
      "X-Amz-Expires": expires,
      "X-Amz-SignedHeaders": "host",
    });
    const signature = await this.#sign(date, `${method}\n${path}\n${q}\nhost:${base.host}\n\nhost\nUNSIGNED-PAYLOAD`);
    return `${base.origin}${path}?${q}&X-Amz-Signature=${signature}`;
  }

  /** Signed form fields for a browser POST upload of a file to `bucket`. */
  async uploadPolicy(bucket, { keyPrefix = "", maxBytes, expiresIn = 3600, contentType, now = new Date() } = {}) {
    if (typeof bucket !== "string" || !/^[a-z0-9][a-z0-9.-]+$/.test(bucket)) throw new TypeError("this is not a bucket name");
    if (typeof keyPrefix !== "string") throw new TypeError("keyPrefix must be a string");
    const date = amzDate(now);
    const day = date.slice(0, 8);
    const life = seconds(expiresIn, 1, 7 * DAY);
    const expiration = new Date(now.getTime() + life * 1000).toISOString();
    const credential = `${this.#access}/${day}/${this.region}/s3/aws4_request`;
    const conditions = [{ bucket }, ["starts-with", "$key", keyPrefix]];
    if (maxBytes !== undefined) {
      if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new TypeError("maxBytes must be a positive integer");
      conditions.push(["content-length-range", 0, maxBytes]);
    }
    if (contentType !== undefined) conditions.push({ "Content-Type": contentType });
    const policy = btoa(JSON.stringify({ expiration, conditions }));
    let key = utf8.encode(`AWS4${this.#secret}`);
    for (const part of [day, this.region, "s3", "aws4_request"]) key = await hmac(key, part);
    const signature = hex(await hmac(key, policy));
    const fields = {
      key: `${keyPrefix}${"${filename}"}`,
      "x-amz-algorithm": "AWS4-HMAC-SHA256",
      "x-amz-credential": credential,
      "x-amz-date": date,
      policy,
      "x-amz-signature": signature,
    };
    if (contentType !== undefined) fields["Content-Type"] = contentType;
    return fields;
  }

  /** `body`: nothing, bytes, a Blob, or a stream with a `size`. */
  async send(method, path, { query = {}, headers = {}, body, size, repeat = true } = {}) {
    const stream = body instanceof ReadableStream;
    let hash = EMPTY;
    if (stream) hash = "UNSIGNED-PAYLOAD";
    else if (body instanceof Blob) hash = await digest(body);
    else if (body !== undefined) hash = await sha256(body);
    const q = queryText(query);
    for (let attempt = 1; ; attempt++) {
      const date = amzDate(new Date());
      const all = { ...headers, host: this.url.host, "x-amz-content-sha256": hash, "x-amz-date": date };
      const signed = Object.keys(all).filter((n) => /^(host|content-type|x-(amz|noglobe)-.*)$/.test(n)).sort();
      const signature = await this.#sign(
        date,
        `${method}\n${path}\n${q}\n${signed.map((n) => `${n}:${all[n].trim().replace(/ +/g, " ")}\n`).join("")}\n${signed.join(";")}\n${hash}`,
      );
      delete all.host;
      all.authorization = `AWS4-HMAC-SHA256 Credential=${this.#access}/${date.slice(0, 8)}/${this.region}/s3/aws4_request, SignedHeaders=${signed.join(";")}, Signature=${signature}`;
      // With a body, only these two keep fetch of Node.js from holding a copy of all that it sends.
      const init = { method, headers: all, body, ...(body === undefined ? { redirect: "manual" } : { redirect: "error", window: null }) };
      if (stream) Object.assign(init, { duplex: "half", body: exactly(body, size) });
      const again = repeat && !stream && attempt < 3;
      let r;
      try {
        r = await fetch(`${this.url.origin}${path}${q && `?${q}`}`, init);
      } catch (e) {
        if (e.cause?.message === "unexpected redirect")
          throw new NoglobeError(0, "Redirect", `the server answered with a redirect: the endpoint ${this.url.origin} is probably wrong`);
        if (!again) throw e;
      }
      if (r?.ok) return r;
      if (r && !(again && [500, 502, 503, 504].includes(r.status))) throw await failure(method, r);
      await r?.body?.cancel();
      await new Promise((done) => setTimeout(done, 200 * 3 ** (attempt - 1) * (0.5 + Math.random())));
    }
  }

  toJSON() {
    return { endpoint: this.url.origin, region: this.region };
  }
}

/** SHA-256 of a Blob without holding all of it in memory, if Node.js is there. */
async function digest(blob) {
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256");
  for await (const piece of blob.stream()) h.update(piece);
  return h.digest("hex");
}

/** Fails if a stream has another length than it was said to have. */
function exactly(stream, size) {
  let left = size;
  return stream.pipeThrough(new TransformStream({
    transform(piece, c) {
      left -= piece.byteLength;
      if (left < 0) throw new RangeError("the stream is longer than its size");
      c.enqueue(piece);
    },
    flush() {
      if (left) throw new RangeError("the stream is shorter than its size");
    },
  }));
}

async function failure(method, r) {
  const id = r.headers.get("x-amz-request-id") ?? "";
  const text = method === "HEAD" ? "" : await r.text();
  let code = { 403: "AccessDenied", 404: "NotFound", 412: "PreconditionFailed" }[r.status] ?? "Unknown";
  let message = r.statusText || `status ${r.status}`;
  try {
    const answer = JSON.parse(text);
    code = answer.error ?? code;
    message = answer.message ?? message;
  } catch {
    code = tag(text, "Code") ?? code;
    message = tag(text, "Message") ?? message;
  }
  return new NoglobeError(r.status, code, message, id);
}

const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const tag = (xml, name) =>
  new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1]
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, h, n) => (n ? ENTITIES[n] ?? all : String.fromCodePoint(d ? +d : parseInt(h, 16))));

const date = (unix) => (unix ? new Date(unix * 1000) : null);

/** Files and links, for applications. */
export class NoglobeClient {
  #c;
  #public;

  constructor(options) {
    this.#c = new Connection(options);
    this.#public = options.publicEndpoint ? origin(options.publicEndpoint, "publicEndpoint") : this.#c.url;
  }

  async upload(bucket, key, data, { contentType, metadata = {}, expiresIn, overwrite = true, size } = {}) {
    const path = objectPath(bucket, key);
    const headers = { "content-type": contentType ?? TYPES[/\.([^./]+)$/.exec(key)?.[1].toLowerCase()] ?? "application/octet-stream" };
    for (const [name, value] of Object.entries(metadata)) {
      if (!/^[A-Za-z0-9-]+$/.test(name)) throw new TypeError(`metadata: "${name}" is not a name of letters, digits and -`);
      if (!/^([!-~]([ -~]*[!-~])?)?$/.test(value)) throw new TypeError(`metadata: the value of "${name}" is not plain ASCII text`);
      headers[`x-amz-meta-${name.toLowerCase()}`] = String(value);
    }
    if (expiresIn !== undefined) headers["x-noglobe-expires-in"] = String(seconds(expiresIn, 60, 3650 * DAY));
    if (!overwrite) headers["if-none-match"] = "*";
    let body = data;
    if (typeof data === "string") body = utf8.encode(data);
    else if (data instanceof ReadableStream) {
      if (!Number.isInteger(size) || size < 0) throw new TypeError("a stream needs its size");
      headers["content-length"] = String(size);
    } else if (!(data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data))) {
      throw new TypeError("data must be a string, bytes, a Blob or a ReadableStream");
    }
    const r = await this.#c.send("PUT", path, { headers, body, size, repeat: overwrite });
    await r.arrayBuffer();
    return {
      etag: r.headers.get("etag"),
      versionId: r.headers.get("x-amz-version-id"),
      expiresAt: date(r.headers.get("x-noglobe-expires-at")),
    };
  }

  async uploadFile(bucket, key, path, options) {
    const { openAsBlob } = await import("node:fs");
    return this.upload(bucket, key, await openAsBlob(path), options);
  }

  /**
   * A signed HTML form for a browser to upload a file straight to `bucket`,
   * without this key reaching the browser. `keyPrefix` ends the allowed key
   * prefix (`${"${filename}"}` is replaced by the uploaded file's name);
   * `maxBytes` caps the size; `expiresIn` is seconds. Returns `{ url, fields }`
   * to put in `<form action=url method=post enctype=multipart/form-data>` with
   * the fields as hidden inputs and `<input type=file name=file>` last.
   */
  async createUploadForm(bucket, options = {}) {
    const fields = await this.#c.uploadPolicy(bucket, options);
    return { url: `${this.#public.origin}/${bucket}`, fields };
  }

  /** A `Response`: `.body` is a stream; `.text()`, `.arrayBuffer()`, `.json()`. */
  async download(bucket, key) {
    return this.#c.send("GET", objectPath(bucket, key));
  }

  async downloadFile(bucket, key, path) {
    const { open, rename, rm } = await import("node:fs/promises");
    const r = await this.download(bucket, key);
    const part = `${path}.${crypto.randomUUID()}.part`;
    try {
      const f = await open(part, "wx");
      try {
        let size = 0;
        for await (const piece of r.body ?? []) size += (await f.write(piece)).bytesWritten;
        const whole = r.headers.get("content-encoding") ? size : Number(r.headers.get("content-length"));
        if (size !== whole) throw new Error("the download is not complete");
        await f.sync();
      } finally {
        await f.close();
      }
      await rename(part, path);
    } catch (e) {
      await rm(part, { force: true });
      throw e;
    }
  }

  async getInfo(bucket, key) {
    const { headers: h } = await this.#c.send("HEAD", objectPath(bucket, key));
    const metadata = {};
    for (const [name, value] of h) if (name.startsWith("x-amz-meta-")) metadata[name.slice(11)] = value;
    return {
      size: Number(h.get("content-length")),
      contentType: h.get("content-type"),
      etag: h.get("etag"),
      lastModified: new Date(h.get("last-modified")),
      versionId: h.get("x-amz-version-id"),
      expiresAt: date(h.get("x-noglobe-expires-at")),
      metadata,
    };
  }

  async exists(bucket, key) {
    try {
      await this.#c.send("HEAD", objectPath(bucket, key));
      return true;
    } catch (e) {
      if (e instanceof NoglobeError && e.status === 404) return false;
      throw e;
    }
  }

  async delete(bucket, key) {
    await this.#c.send("DELETE", objectPath(bucket, key));
  }

  async *list(bucket, prefix = "") {
    const path = objectPath(bucket, "x").slice(0, -2);
    let token;
    do {
      const query = { "encoding-type": "url", "list-type": "2", "max-keys": "1000", prefix, "continuation-token": token };
      const xml = await (await this.#c.send("GET", path, { query })).text();
      for (const [, entry] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs))
        yield {
          key: decodeURIComponent(tag(entry, "Key").replace(/\+/g, " ")),
          size: Number(tag(entry, "Size")),
          etag: tag(entry, "ETag"),
          lastModified: new Date(tag(entry, "LastModified")),
        };
      const more = tag(xml, "IsTruncated") === "true";
      token = more ? tag(xml, "NextContinuationToken") : undefined;
      if (more && !token) throw new Error("the list is cut off: the server gave no token for the rest");
    } while (token);
  }

  async createLink(bucket, key, expiresIn, { downloadAs, now = new Date() } = {}) {
    const query = {};
    if (downloadAs !== undefined)
      query["response-content-disposition"] = `attachment; filename="${downloadAs.replace(/[^A-Za-z0-9 ._-]/gu, "_")}"; filename*=UTF-8''${encode(downloadAs)}`;
    return this.#c.link(this.#public, "GET", objectPath(bucket, key), seconds(expiresIn, 1, 366 * DAY), query, now);
  }

  async createUploadLink(bucket, key, expiresIn) {
    return this.#c.link(this.#public, "PUT", objectPath(bucket, key), seconds(expiresIn, 1, 7 * DAY), {}, new Date());
  }

  toJSON() {
    return this.#c.toJSON();
  }
}

/** Buckets, users, access keys, policies and the cluster. */
export class NoglobeAdmin {
  #c;

  constructor(options) {
    this.#c = new Connection(options);
  }

  /** Any call of the management API; the methods named in calls.js use this. */
  async request(method, path, { query, body } = {}) {
    const r = await this.#c.send(method, `/_noglobe/v1${path}`, {
      query,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : utf8.encode(JSON.stringify(body)),
      repeat: method === "GET",
    });
    const text = await r.text();
    return text ? JSON.parse(text) : undefined;
  }

  toJSON() {
    return this.#c.toJSON();
  }
}

for (const [name, [method, path, inQuery]] of Object.entries(calls)) {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  NoglobeAdmin.prototype[name] = async function (...args) {
    let full = path;
    for (const n of names) {
      const v = args.shift();
      if (typeof v !== "string" || !v) throw new TypeError(`${name}: ${n} is missing`);
      full = full.replace(`{${n}}`, () => encode(v));
    }
    const given = args.shift() ?? {};
    const query = Object.fromEntries(inQuery.map((k) => [k, given[k]]));
    const rest = Object.entries(given).filter(([k]) => !inQuery.includes(k));
    const body = method === "GET" || method === "DELETE" ? undefined : Object.fromEntries(rest);
    return this.request(method, full, { query, body });
  };
}
