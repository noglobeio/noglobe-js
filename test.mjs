// node ../test-server.mjs -- node test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NoglobeAdmin, NoglobeClient, NoglobeError } from "./index.js";

const DAY = 86_400;
const VECTOR = "https://files.example.com/statements/2026/m%C3%BC%C5%9Ft%C9%99ri%201.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20260102%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20260102T030405Z&X-Amz-Expires=2592000&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22__xar__.pdf%22%3B%20filename%2A%3DUTF-8%27%27%25C3%2587%25C4%25B1xar%25C4%25B1%25C5%259F.pdf&X-Amz-Signature=2a96a70f4aaf81b8a3c3b0c5d7ccce5a92e4a89adb530f809b3f569c6b3af828";
const example = new NoglobeClient({ endpoint: "https://files.example.com", accessKey: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" });
const link = await example.createLink("statements", "2026/müştəri 1.pdf", 30 * DAY, { downloadAs: "Çıxarış.pdf", now: new Date("2026-01-02T03:04:05Z") });
if (process.argv.includes("--vector")) { console.log(link); process.exit(); }
assert.equal(link, VECTOR);
assert.ok(!JSON.stringify(example).includes("EXAMPLEKEY"));
for (const endpoint of ["files.example.com", "ftp://x", "https://x/path", "https://u:p@x"])
  assert.throws(() => new NoglobeClient({ endpoint, accessKey: "a", secretKey: "b" }), TypeError);
await assert.rejects(example.createLink("b1b", "k", 367 * DAY), RangeError);
await assert.rejects(example.createUploadLink("b1b", "k", 8 * DAY), RangeError);
await assert.rejects(example.getInfo("b1b", "a/../b"), TypeError);
const form = await example.createUploadForm("uploads", { keyPrefix: "customer-42/", maxBytes: 1048576, contentType: "image/png", expiresIn: 86400, now: new Date("2026-01-02T03:04:05Z") });
assert.equal(form.url, "https://files.example.com/uploads");
assert.equal(form.fields.key, "customer-42/${filename}");
assert.equal(form.fields["x-amz-signature"], "7e823920262967b004ab52039058f1b0b5a5d31361ee663ca6c5fcbd2ac32d48");
assert.deepEqual(JSON.parse(Buffer.from(form.fields.policy, "base64")).conditions.slice(0, 2), [{ bucket: "uploads" }, ["starts-with", "$key", "customer-42/"]]);

// ---- redirects are not followed; with a body, fetch does not tell the status
let asked = 0;
const elsewhere = createServer((q, r) => { asked++; q.resume().on("end", () => r.writeHead(301, { location: "/other" }).end()); });
await new Promise((done) => elsewhere.listen(0, "127.0.0.1", done));
const moved = { endpoint: `http://127.0.0.1:${elsewhere.address().port}`, accessKey: "a", secretKey: "b" };
const redirect = (e) => e instanceof NoglobeError && e.status === 0 && e.code === "Redirect" && e.message.includes(moved.endpoint);
await assert.rejects(new NoglobeClient(moved).upload("b1b", "k", "x"), redirect);
await assert.rejects(new NoglobeClient(moved).upload("b1b", "k", new Blob(["x"]).stream(), { size: 1 }), redirect);
await assert.rejects(new NoglobeAdmin(moved).createBucket({ name: "b1b" }), redirect);
await assert.rejects(new NoglobeClient(moved).getInfo("b1b", "k"), (e) => e instanceof NoglobeError && e.status === 301);
assert.equal(asked, 4);
elsewhere.closeAllConnections();
elsewhere.close();

const { NOGLOBE_ENDPOINT: endpoint, NOGLOBE_ACCESS_KEY: accessKey, NOGLOBE_SECRET_KEY: secretKey } = process.env;
if (!endpoint) { console.log("ok, without a server"); process.exit(); }
const options = { endpoint, accessKey, secretKey };
const admin = new NoglobeAdmin(options), client = new NoglobeClient(options);
const bytes = async (r) => Buffer.from(await r.arrayBuffer());

// ---- files
await admin.createBucket({ name: "js-test" });
{
  const uf = await client.createUploadForm("js-test", { keyPrefix: "forms/", maxBytes: 1 << 20, contentType: "text/plain" });
  const fd = new FormData();
  for (const [k, v] of Object.entries(uf.fields)) fd.set(k, v);
  fd.set("file", new Blob(["posted by a browser"]), "hello.txt");
  const pr = await fetch(uf.url, { method: "POST", body: fd });
  assert.equal(pr.status, 204, await pr.text());
  assert.equal(await (await client.download("js-test", "forms/hello.txt")).text(), "posted by a browser");
}
const odd = "a b/ü+?&%'()*!~.txt";
const up = await client.upload("js-test", odd, "hello", { metadata: { Owner: "a  b" } });
assert.ok(up.etag && up.expiresAt === null);
assert.equal(await (await client.download("js-test", odd)).text(), "hello");
const info = await client.getInfo("js-test", odd);
assert.deepEqual([info.size, info.contentType, info.metadata, info.etag], [5, "text/plain; charset=utf-8", { owner: "a  b" }, up.etag]);
assert.ok(Math.abs(info.lastModified - Date.now()) < 60_000);
await assert.rejects(client.upload("js-test", odd, "again", { overwrite: false }), { status: 412, code: "PreconditionFailed" });
await client.upload("js-test", "empty", new Uint8Array());
await client.upload("js-test", "x.constructor", "x");
assert.equal((await client.getInfo("js-test", "x.constructor")).contentType, "application/octet-stream");
await client.delete("js-test", "x.constructor");
assert.equal((await client.getInfo("js-test", "empty")).size, 0);
const large = new Uint8Array(3 << 20).fill(7);
await client.upload("js-test", "stream", new Blob([large]).stream(), { size: large.length });
assert.deepEqual(await bytes(await client.download("js-test", "stream")), Buffer.from(large));
await assert.rejects(client.upload("js-test", "x", new Blob(["x"]).stream()), TypeError);
await assert.rejects(client.upload("js-test", "x", new Blob(["xy"]).stream(), { size: 3 }));
assert.equal(await client.exists("js-test", "x"), false);
assert.equal(await client.exists("js-test", odd), true);
await assert.rejects(client.exists("no-such-bucket-1", "x").then((v) => { if (!v) throw new NoglobeError(404); }), { status: 404 });
await assert.rejects(client.download("js-test", "none"), (e) => e instanceof NoglobeError && e.status === 404 && e.code === "NoSuchKey" && e.requestId !== "");
const dir = await mkdtemp(join(tmpdir(), "noglobe-js-"));
await writeFile(join(dir, "in.pdf"), large);
await client.uploadFile("js-test", "in.pdf", join(dir, "in.pdf"));
await client.downloadFile("js-test", "in.pdf", join(dir, "out.pdf"));
assert.deepEqual(await readFile(join(dir, "out.pdf")), Buffer.from(large));
await assert.rejects(client.downloadFile("js-test", "none", join(dir, "none")), { status: 404 });
assert.deepEqual((await readdir(dir)).sort(), ["in.pdf", "out.pdf"]);

// ---- a file that ends, and links to it
const statement = await client.upload("js-test", "statement.pdf", "%PDF-1.7", { expiresIn: 90 * DAY });
assert.ok(Math.abs(statement.expiresAt - Date.now() - 90 * DAY * 1000) < 60_000);
assert.deepEqual((await client.getInfo("js-test", "statement.pdf")).expiresAt, statement.expiresAt);
await assert.rejects(client.upload("js-test", "x", "x", { expiresIn: 5 }), RangeError);
const mail = await fetch(await client.createLink("js-test", "statement.pdf", 60 * DAY, { downloadAs: "Çıxarış.pdf" }));
assert.deepEqual([mail.status, mail.headers.get("content-type"), await mail.text()], [200, "application/pdf", "%PDF-1.7"]);
assert.match(mail.headers.get("content-disposition"), /^attachment; filename="__xar__\.pdf"; filename\*=UTF-8''%C3%87/);
assert.equal((await fetch(await client.createLink("js-test", odd, 60))).status, 200);
const put = await client.createUploadLink("js-test", "from-browser.txt", 60);
assert.equal((await fetch(put, { method: "PUT", body: "sent" })).status, 200);
assert.equal(await (await client.download("js-test", "from-browser.txt")).text(), "sent");
const wrong = new NoglobeClient({ ...options, secretKey: "wrong" });
await assert.rejects(wrong.getInfo("js-test", odd), { status: 403, code: "AccessDenied" });
await assert.rejects(wrong.download("js-test", odd), { code: "SignatureDoesNotMatch" });
assert.equal((await fetch(await wrong.createLink("js-test", odd, 60))).status, 403);

// ---- a list of more than one page
for (let i = 0; i < 1001; i += 77)
  await Promise.all(Array.from({ length: Math.min(77, 1001 - i) }, (_, n) => client.upload("js-test", `many/ü ${i + n}`, "")));
const keys = await Array.fromAsync(client.list("js-test", "many/"), (o) => o.key);
assert.deepEqual([keys.length, new Set(keys).size, keys.includes("many/ü 1000")], [1001, 1001, true]);
await client.delete("js-test", odd);
await client.delete("js-test", odd);
assert.equal(await client.exists("js-test", odd), false);

// ---- administration
const policy = (Action, Resource) => JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action, Resource }] });
await admin.setPolicy({ name: "read-js", document: policy("s3:GetObject", "arn:aws:s3:::js-test/*") });
await admin.createUser({ name: "robot", policies: ["read-js"] });
await admin.createGroup({ name: "team" });
await admin.addGroupMember("team", { user: "robot" });
assert.deepEqual((await admin.getGroup("team")).members, ["robot"]);
assert.equal((await admin.simulatePolicy({ user: "robot", action: "s3:GetObject", resource: "arn:aws:s3:::js-test/x" })).allowed, true);
const key = await admin.createAccessKey("robot", { description: "js" });
const robot = { endpoint, accessKey: key.access_key_id, secretKey: key.secret_key };
assert.equal(await (await new NoglobeClient(robot).download("js-test", "from-browser.txt")).text(), "sent");
await assert.rejects(new NoglobeClient(robot).upload("js-test", "x", "x"), { status: 403, code: "AccessDenied" });
await assert.rejects(new NoglobeAdmin(robot).listUsers(), { status: 403, code: "AccessDenied" });
await admin.setAccessKeyStatus(key.access_key_id, { status: "inactive" });
await assert.rejects(new NoglobeClient(robot).download("js-test", "from-browser.txt"), { status: 403 });
await admin.deleteAccessKey(key.access_key_id);
await admin.removeGroupMember("team", "robot");
await admin.deleteGroup("team");
await admin.deleteUser("robot");
await admin.deletePolicy("read-js");
await admin.setBucketLifecycle("js-test", { rules: [{ id: "r", enabled: false, prefix: "", expire_days: 1 }] });
assert.equal((await admin.getBucketLifecycle("js-test")).rules[0].expire_days, 1);
await admin.setBucketTags("js-test", { tags: { team: "media" } });
assert.deepEqual((await admin.getBucket("js-test")).tags, { team: "media" });
await admin.setObjectTags("js-test", { key: "in.pdf", tags: { a: "b" } });
assert.equal((await admin.listObjectVersions("js-test", { key: "in.pdf" })).versions.length, 1);
assert.equal((await admin.getCluster()).scrub.days, 30);
assert.equal((await admin.request("GET", "/buckets")).buckets.length, 1);
await assert.rejects(admin.deleteBucket("js-test"), { status: 409 });
for (let more = true; more; ) ({ more } = await admin.deleteObjects("js-test", { prefix: "many/" }));
for await (const { key } of client.list("js-test")) await client.delete("js-test", key);
await admin.deleteBucket("js-test");
await assert.rejects(admin.getBucket("js-test"), (e) => e instanceof NoglobeError && e.status === 404);
console.log("ok");
