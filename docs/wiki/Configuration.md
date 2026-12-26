# Configuration

## The options

Both classes take one object:

```js
import { NoglobeAdmin, NoglobeClient } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "http://storage.internal:9000",
  publicEndpoint: "https://files.example.com",
  region: "us-east-1",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

const admin = new NoglobeAdmin({
  endpoint: "https://console.example.com",
  region: "us-east-1",
  accessKey: process.env.NOGLOBE_ADMIN_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_ADMIN_SECRET_KEY,
});
```

| Option | Class | Meaning | Without it |
|---|---|---|---|
| `endpoint` | both | address of the server: `https://` or `http://`, the name, and the port if it is not the usual one. No path. For `NoglobeClient` the address of the S3 API, for `NoglobeAdmin` that of the console | an error |
| `accessKey` | both | the access key | an error |
| `secretKey` | both | the secret key | an error |
| `region` | both | the region that is set on the server | `us-east-1` |
| `publicEndpoint` | `NoglobeClient` | the address in [links](Links.md#publicendpoint-another-address-for-people), if people reach the server under another one | `endpoint` |

They are checked when the object is made: a wrong address or a missing key is a `TypeError`. Whether the
server exists and the key is right shows at the first request. The library reads no environment variables and no files by
itself.

Use `https://` for everything but tests on your own computer. Over `http://` others in the network
can read files and links.

## The secret key

- It belongs on servers only: never into a web page, a component that runs in the browser, or an app. For
  browsers there are [links](Links.md).
- Do not write it into the code. Read it from the environment or from the place your platform has for
  secrets.
- `console.log(storage)` and `JSON.stringify(storage)` do not show it.

## One object for the whole program

Make one object when the program starts, and use it everywhere, also for many requests at the same
time. It keeps no state between calls, opens nothing and needs no `close`. The connections belong to `fetch` of
Node.js, which reuses them.

Calls that do not depend on each other can run together. For many files, send a few at a time:

```js
const names = Array.from({ length: 20 }, (_, i) => `batch/file-${i}.txt`);
const waiting = [...names];
const worker = async () => {
  for (let key = waiting.shift(); key; key = waiting.shift()) await storage.upload("statements", key, "content");
};
await Promise.all([worker(), worker(), worker(), worker()]); // four at the same time
```

`worker_threads` do not share objects: make one in each thread.

## Certificates of your own authority

The library trusts the certificates that Node.js trusts. If your server has one from an authority of your
company, start Node.js with the certificate of this authority in a PEM file:

```sh
NODE_EXTRA_CA_CERTS=/etc/ssl/company-ca.pem node app.js
```

The variable must be in the environment when Node.js starts. In a file for `--env-file` it has no effect.
Checking certificates cannot be switched off in the library.

## Proxies

`fetch` in Node.js does not use a proxy by itself. From Node.js 24 on, a variable turns it on:

```sh
NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.example.com:3128 node app.js
```

`HTTP_PROXY` is for addresses with `http://`, and `NO_PROXY` names hosts that are reached directly. We tested
`HTTP_PROXY` and `HTTPS_PROXY` with Node.js 24 and 26, without a password at the proxy. In Node.js 20 the
variables do nothing.

Another matter is a proxy in front of the *server* (nginx and others): it must pass on the `Host` header
and the path unchanged, or every request fails with `SignatureDoesNotMatch`.

## Time limits and attempts

They cannot be changed: [Errors and retries](Errors-and-retries.md#time-limits) says what they are.

## Other environments

The library is made for Node.js and tested there, with versions 20, 22, 24 and 26. It was not tested with Bun,
Deno, or the edge runtimes of hosting companies. In Next.js, use the normal Node.js runtime, which is the
default.

## Test an application that uses the library

### Without a server

Let your code receive the storage instead of importing it. In a test, give it a small replacement that keeps files
in memory. In TypeScript, `Pick` names the methods that you need:

```ts
// invoice.ts
import type { NoglobeClient } from "@noglobe/client";

export type Storage = Pick<NoglobeClient, "upload" | "createLink">;

export async function storeInvoice(storage: Storage, id: number, pdf: Uint8Array): Promise<string> {
  const key = `invoices/${id}.pdf`;
  await storage.upload("statements", key, pdf, { expiresIn: 90 * 86_400 });
  return storage.createLink("statements", key, 30 * 86_400);
}
```

```ts
// invoice.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { storeInvoice, type Storage } from "./invoice.ts";

test("an invoice is kept for 90 days", async () => {
  const files = new Map<string, number | undefined>();
  const storage: Storage = {
    async upload(bucket, key, data, options) {
      files.set(`${bucket}/${key}`, options?.expiresIn);
      return { etag: '"test"', versionId: null, expiresAt: null };
    },
    async createLink(bucket, key) {
      return `https://files.example.com/${bucket}/${key}`;
    },
  };
  assert.equal(await storeInvoice(storage, 7, new Uint8Array([1])), "https://files.example.com/statements/invoices/7.pdf");
  assert.equal(files.get("statements/invoices/7.pdf"), 7_776_000);
});
```

Node.js 24 runs this as it is: `node --test invoice.test.ts`. To import a file with its ending `.ts`,
`tsconfig.json` needs `allowImportingTsExtensions` together with `noEmit`.

`createLink` needs no server, so in tests you can also use a real `NoglobeClient` with an invented key for it.
With the option `now` the link is the same each time.

### With a server

This also finds wrong keys and missing permissions. Run a noglobe server on your computer
([quick start](https://noglobe.io/docs/quick-start.html)), with a bucket and a key only for tests, and give both to the tests
through the environment. Let each run use a prefix of its own, and let the files end by themselves:

```js
import assert from "node:assert/strict";

const prefix = `test-${crypto.randomUUID()}/`;
await storage.upload("statements", `${prefix}a.txt`, "hello", { expiresIn: 600 });
assert.equal(await (await storage.download("statements", `${prefix}a.txt`)).text(), "hello");
```
