# noglobe client for JavaScript and TypeScript

[noglobe](https://noglobe.io) is open-source object storage for your own servers, with an
S3-compatible API and a web console. This library is for its management API: buckets,
users, access keys, policies, replication, the cluster. It covers everything the console
can do.

## Install

Node.js 20 or newer. No dependencies, types are included.

```sh
npm install @noglobe/client
```

## Example

```js
import { Noglobe } from "@noglobe/client";
import { S3Client } from "@aws-sdk/client-s3";

const c = new Noglobe("https://storage.example.com");
await c.login("admin", process.env.PASSWORD, { secret: process.env.TOTP_SECRET });

await c.createBucket({ name: "photos" });
await c.createUser({ name: "website", policies: ["ReadOnly"] });
const key = await c.createKey("website", { description: "web server" });
const s3 = new S3Client(c.s3Options(key));

await c.logout();
```

Applications that store objects should use an S3 SDK; `s3Options()` returns the settings
for it.

## Good to know

- Every call of the [console API](https://github.com/noglobeio/noglobe/blob/main/docs/wiki/Console-API.md)
  has a method: names in the path come first, everything else in one object.
- Failures throw a `NoglobeError` with `status` and a stable `code` such as
  `AccessDenied`.
- `putObject` takes a string, a buffer or a `Blob`. For a file: `openAsBlob()`
  from `node:fs`.
- Meant for servers and scripts, not for browsers.

The calls are generated: `node clients/generate.mjs` in the noglobe repository.

## More

- [Using noglobe from applications](https://noglobe.io/docs/clients.html)
- [The management API](https://noglobe.io/docs/console-api.html) and
  [all of its calls](https://noglobe.io/docs/api-reference.html)
- [Start a server](https://noglobe.io/docs/quick-start.html) to try it

The version of the library follows its own count; it works with noglobe 0.4. The API may
still change until noglobe 1.0.

## Licence

[Apache-2.0](https://github.com/noglobeio/noglobe-js/blob/main/LICENSE). The code is written in the
[noglobe repository](https://github.com/noglobeio/noglobe/tree/main/clients); please open
issues and pull requests there.
