# noglobe for JavaScript and TypeScript

[noglobe](https://noglobe.io) stores files on your own servers. It speaks the S3 API and has a web
console. Files are called *objects*; they lie in *buckets*, and each has a *key*, which is its name
in the bucket, such as `2026/12/customer-1842.pdf`.

With this library a Node.js program

- stores files, reads, lists and deletes them,
- lets files end by themselves after a time,
- makes links that open one file without an account, until they end,
- administers the storage: buckets, users, access keys, policies, the cluster.

## What it needs

- Node.js 20 or newer. The library has no dependencies and contains its TypeScript types. It is an ES
  module: use `import`.
- A noglobe server, version 0.5 or newer. [Start one](https://noglobe.io/docs/quick-start.html) in a
  few minutes to try it.
- An access key: two texts that belong to one application, a name (the *access key*) and a secret (the
  *secret key*). There is no login and nothing to close; the library signs each request with the key.

**The secret key must never reach a browser.** The library is for servers, jobs and scripts. Whatever
is in a web page, its scripts or a mobile app can be read by anybody who has it. The browser gets a
link instead, which your server makes with `createLink` or `createUploadLink`: see [Links](Links.md).

## The shortest useful program

```js
import { NoglobeClient } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

await storage.upload("statements", "hello.txt", "Hello");
console.log(await storage.createLink("statements", "hello.txt", 3600));
```

It stores a small text and prints a link to it that works for an hour (3600 seconds).
[Getting started](Getting-started.md) explains how to get the bucket and the key.

## Two classes

| Class | For | `endpoint` |
|---|---|---|
| `NoglobeClient` | applications: files and links | the address of the S3 API |
| `NoglobeAdmin` | administration: buckets, users, keys, policies, cluster | the address of the console |

On a single server both addresses are usually the same.

## The pages

| Page | What it answers |
|---|---|
| [Getting started](Getting-started.md) | Install it, make a bucket and a key, run the first program |
| [Send a file to a customer](Send-a-file-to-a-customer.md) | The whole case: a PDF, a link in a mail, a scheduled job, Express, Next.js, TypeScript |
| [Files](Files.md) | Every method for files, with all options and errors |
| [Links](Links.md) | Links to download and upload, uploads directly from a browser |
| [Administration](Administration.md) | Buckets, users, keys, policies; a table of all calls |
| [Errors and retries](Errors-and-retries.md) | What can go wrong, what is tried again, time limits |
| [Configuration](Configuration.md) | All options, certificates, proxies, testing your application |
| [Upgrading from 0.4](Upgrading-from-0.4.md) | Why there is no login any more, old and new names |

## What it does not do

- One upload is at most 5 GiB. Larger files need an S3 SDK, which sends them in parts: see
  [Files](Files.md#larger-files).
- It has no methods to copy a file, to read a part of one, or to download an older version of one.
  S3 SDKs can do this with the same address and key.
- A running call cannot be cancelled.

The code is written in the [noglobe repository](https://github.com/noglobeio/noglobe), folder
`clients/js`. Please open issues and pull requests there.
