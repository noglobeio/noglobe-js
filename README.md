# noglobe client for JavaScript

For the management API of [noglobe](https://noglobe.io): users, policies, keys,
buckets. No dependencies; Node.js 20 or newer. Types are included.

Applications that store objects should use an S3 SDK; `s3Options()` returns the
settings for it.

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

- Every call of the [console API](https://github.com/noglobeio/noglobe/blob/main/docs/wiki/Console-API.md)
  has a method: names in the path come first, everything else in one object.
- Failures throw a `NoglobeError` with `status` and a stable `code` such as
  `AccessDenied`.
- `putObject` takes a string, a buffer or a `Blob`. For a file: `openAsBlob()`
  from `node:fs`.
- Meant for servers and scripts, not for browsers.

The calls are generated: `node clients/generate.mjs` in the noglobe repository.
