# noglobe for JavaScript and TypeScript

[![npm](https://img.shields.io/npm/v/@noglobe/client)](https://www.npmjs.com/package/@noglobe/client)
[![Licence](https://img.shields.io/npm/l/@noglobe/client)](https://github.com/noglobeio/noglobe-js/blob/main/LICENSE)

[noglobe](https://noglobe.io) is open-source object storage for your own servers, with an S3-compatible API
and a web console. With this library a Node.js program stores files, gives people links to them that end by
themselves, and administers the storage.

```sh
npm install @noglobe/client
```

Node.js 20 or newer, and a noglobe server 0.5 or newer. No dependencies; TypeScript types are included. It is an ES
module: use `import`.

**The secret key must never reach a browser.** The library is for servers, jobs and scripts. A browser gets a
link from `createLink` or `createUploadLink`.

**Contents:** [Send a file to a customer](#send-a-file-to-a-customer) ·
[The key and its policy](#the-key-and-its-policy) · [Files](#files) · [Links](#links) ·
[Administration](#administration) · [Errors](#errors) · [Configuration](#configuration) ·
[Documentation](#documentation)

## Send a file to a customer

Store a statement for 90 days and make a link that works for 30:

```js
// send.js
import { readFile } from "node:fs/promises";
import { NoglobeClient } from "@noglobe/client";

const DAY = 86_400; // seconds

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

const pdf = await readFile("statement.pdf");
await storage.upload("statements", "2026/12/customer-1842.pdf", pdf, { expiresIn: 90 * DAY });

const link = await storage.createLink("statements", "2026/12/customer-1842.pdf", 30 * DAY, {
  downloadAs: "Statement December 2026.pdf",
});
console.log(link); // put this into the mail
```

`statements` is the bucket, a private container for files; `2026/12/customer-1842.pdf` is the key, the name of the
file in it. The customer opens the link without an account or a password, as often as they like. After 30
days the link ends, after 90 days the server deletes the file.

**Whoever has the link can open the file**, also when the mail is forwarded. The key can be read in the link, so do not
put names into it. To end a link early, delete the file or disable the access key.

The whole case, with the mail, a scheduled job that can run twice, Express and Next.js:
[Send a file to a customer](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Send-a-file-to-a-customer.md).

## The key and its policy

There is no login. A program has an access key and signs each request with it. In the console, open the bucket and
choose **Connect an application**: this makes a key for this bucket only. The same as a policy:

```json
{ "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::statements/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::statements" }] }
```

For the program above, `s3:PutObject` and `s3:GetObject` are enough. `delete` needs `s3:DeleteObject`, `list` and
`exists` need `s3:ListBucket`. Give each application its own key. Links end together with the key that made them.

## Files

```js
import { NoglobeClient } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

// From memory, with the content type and own data; from the disk
await storage.upload("statements", "notes/todo.md", "# To do", {
  contentType: "text/markdown; charset=utf-8",
  metadata: { department: "billing" },
});
await storage.uploadFile("statements", "2026/12/customer-1843.pdf", "./statement.pdf");

// Read
const text = await (await storage.download("statements", "notes/todo.md")).text();
await storage.downloadFile("statements", "2026/12/customer-1843.pdf", "./copy.pdf");
const { size, contentType, metadata } = await storage.getInfo("statements", "notes/todo.md");
console.log(text, size, contentType, metadata.department);

// Look and delete
for await (const file of storage.list("statements", "2026/12/")) console.log(file.key, file.size);
if (await storage.exists("statements", "notes/todo.md")) await storage.delete("statements", "notes/todo.md");
```

| Method | Does |
|---|---|
| `upload(bucket, key, data, options?)` | stores a string, bytes, a `Blob`, or a `ReadableStream` with its `size`. Returns `etag`, `versionId`, `expiresAt` |
| `uploadFile(bucket, key, path, options?)` | the same from a file |
| `download(bucket, key)` | a `Response`: `.text()`, `.json()`, `.arrayBuffer()`, or `.body` as a stream |
| `downloadFile(bucket, key, path)` | into a file, which appears only when it is complete |
| `getInfo(bucket, key)` | `size`, `contentType`, `etag`, `lastModified`, `versionId`, `expiresAt`, `metadata` |
| `exists(bucket, key)` | `true` or `false` |
| `delete(bucket, key)` | also succeeds if there is no such file |
| `list(bucket, prefix?)` | every file whose key begins with the prefix, for `for await` |
| `createLink(bucket, key, expiresIn, { downloadAs }?)` | a link to download, 1 second to 366 days |
| `createUploadLink(bucket, key, expiresIn)` | a link to upload with `PUT`, 1 second to 7 days |

Options for uploads: `contentType` (otherwise the ending of the key decides), `metadata`, `expiresIn` (60 seconds to 3650
days), `overwrite: false` (fail if there is a file already). All times are in seconds. One upload is at most 5 GiB; an S3
SDK sends larger files in parts, with the same address and key. More: [Files](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Files.md).

## Links

A browser can send a file directly to the storage. Your server makes the link, the page uses it:

```js
const address = await storage.createUploadLink("statements", "inbox/form-7731.pdf", 600);

// In the browser, where `file` comes from <input type="file">. The bucket needs a CORS rule.
const file = new Blob(["%PDF-1.7 …"], { type: "application/pdf" });
await fetch(address, { method: "PUT", body: file, headers: { "content-type": file.type } });
```

If people reach the storage under another address than your program, give theirs as `publicEndpoint`; it is used in links.
More: [Links](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Links.md).

## Administration

`NoglobeAdmin` manages buckets, users, groups, keys, policies and the cluster:

```js
import { NoglobeAdmin } from "@noglobe/client";

const admin = new NoglobeAdmin({
  endpoint: "https://console.example.com",
  accessKey: process.env.NOGLOBE_ADMIN_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_ADMIN_SECRET_KEY,
});

await admin.createBucket({ name: "reports" });
await admin.createUser({ name: "billing", policies: ["ReadWrite"] });
const key = await admin.createAccessKey("billing", {
  description: "report job",
  policy: JSON.stringify({
    Version: "2012-10-17",
    Statement: [{ Effect: "Allow", Action: ["s3:PutObject", "s3:GetObject"], Resource: "arn:aws:s3:::reports/*" }],
  }),
});
console.log(key.access_key_id); // key.secret_key is shown only this once
```

Names in the path come first, everything else in one object. For users, keys, policies and the cluster, the access key needs
its own policy with the `iam:` or `admin:` actions. All calls:
[Administration](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Administration.md).

## Errors

```js
import { NoglobeError } from "@noglobe/client";

try {
  await storage.download("statements", "2026/12/customer-9999.pdf");
} catch (error) {
  if (error instanceof NoglobeError && error.code === "NoSuchKey") console.log("no such file");
  else throw error;
}
```

If the server refuses, you get a `NoglobeError` with `status`, a fixed `code`, `message` and `requestId`. Without a
connection it is the `TypeError: fetch failed` of Node.js, whose `cause` says why. Wrong arguments are a `TypeError` or
`RangeError` before anything is sent.

A broken connection and the answers 500, 502, 503 and 504 are tried up to three times, if a second attempt can do no harm.
More: [Errors and retries](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Errors-and-retries.md).

## Configuration

| Option | Meaning |
|---|---|
| `endpoint` | `https://files.example.com`: the S3 address for `NoglobeClient`, the console address for `NoglobeAdmin`. Often the same |
| `accessKey`, `secretKey` | the key. Read it from the environment, do not write it into the code |
| `region` | `us-east-1`, unless the server has another one |
| `publicEndpoint` | only `NoglobeClient`: the address in links |

- Make one object and use it in the whole program, also for many requests at once. There is nothing to close.
- A certificate of your own authority: start Node.js with `NODE_EXTRA_CA_CERTS=ca.pem`.
- A proxy, from Node.js 24 on: `NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.example.com:3128`.

More, also about testing your application:
[Configuration](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Configuration.md).

## Documentation

- [Home](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Home.md)
- [Getting started](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Getting-started.md): the bucket, the key and the first program, step by step
- [Send a file to a customer](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Send-a-file-to-a-customer.md): job, Express, Next.js
- [Files](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Files.md)
- [Links](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Links.md)
- [Administration](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Administration.md)
- [Errors and retries](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Errors-and-retries.md)
- [Configuration](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Configuration.md)
- [Upgrading from 0.4](https://github.com/noglobeio/noglobe-js/blob/main/docs/wiki/Upgrading-from-0.4.md): the login is gone, names have changed
- The server: [documentation](https://noglobe.io/docs/clients.html), [quick start](https://noglobe.io/docs/quick-start.html)

## Versions

Version 0.5 of the library needs a noglobe server 0.5 or newer. It is tested with Node.js 20, 22, 24 and 26. The API may still
change until noglobe 1.0.

## Contributing

The code is written in the [noglobe repository](https://github.com/noglobeio/noglobe), folder
[`clients/js`](https://github.com/noglobeio/noglobe/tree/main/clients/js), and copied from there. Please open pull requests there;
issues are welcome in both repositories. The tests need a built server: `node clients/test-server.mjs -- node clients/js/test.mjs`.

## Licence

[Apache-2.0](https://github.com/noglobeio/noglobe-js/blob/main/LICENSE)
