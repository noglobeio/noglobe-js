# Files

Every method of `NoglobeClient` for files. Links have [their own page](Links.md).

The examples of this page belong together and need this beginning:

```js
import { NoglobeClient, NoglobeError } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
const DAY = 86_400; // seconds
```

- [The methods](#the-methods)
- [Buckets and keys](#buckets-and-keys)
- [Upload](#upload): [from memory](#from-memory), [a file](#a-file-from-the-disk), [a stream](#a-stream),
  [content type](#content-type), [metadata](#metadata), [files that end](#files-that-end),
  [not overwriting](#not-overwriting), [larger files](#larger-files)
- [Information about a file](#information-about-a-file)
- [Does a file exist?](#does-a-file-exist)
- [Download](#download)
- [List](#list)
- [Delete](#delete)

## The methods

| Method | Returns | The key needs |
|---|---|---|
| `upload(bucket, key, data, options?)` | `etag`, `versionId`, `expiresAt` | `s3:PutObject` |
| `uploadFile(bucket, key, path, options?)` | the same | `s3:PutObject` |
| `download(bucket, key)` | a [`Response`](https://developer.mozilla.org/en-US/docs/Web/API/Response) | `s3:GetObject` |
| `downloadFile(bucket, key, path)` | nothing | `s3:GetObject` |
| `getInfo(bucket, key)` | size, type, dates, metadata | `s3:GetObject` |
| `exists(bucket, key)` | `true` or `false` | `s3:GetObject` and `s3:ListBucket` |
| `list(bucket, prefix?)` | the files, one after the other | `s3:ListBucket` |
| `delete(bucket, key)` | nothing | `s3:DeleteObject` |

All of them are asynchronous: write `await`, and `for await` for `list`. If the server refuses,
they throw a `NoglobeError`; a wrong argument throws a `TypeError` or `RangeError` before anything is
sent. [Errors and retries](Errors-and-retries.md) explains both.

`s3:ListBucket` belongs to the bucket (`arn:aws:s3:::statements`), the others to the files in it
(`arn:aws:s3:::statements/*`). A key without `s3:ListBucket` does not learn whether a file is missing:
it gets `AccessDenied` instead of "not found".

## Buckets and keys

A bucket name has 3 to 63 characters: lower-case letters, digits, dots and hyphens. The library does
not make buckets when it stores files; make them in the console or with
[`createBucket`](Administration.md#make-a-bucket).

A key is any text of up to 1024 bytes, also with spaces and letters of any language. `/` is an ordinary
character that the console shows as a folder; there are no folders to create. A key cannot be empty and
cannot have `.` or `..` between two slashes.

Keys are visible in links and in logs. Do not put names, birth dates or card numbers into them; a
customer number that means nothing to others is better.

## Upload

### From memory

`data` is a string, bytes (`Buffer`, `Uint8Array`, `ArrayBuffer`) or a `Blob`. A string is stored as
UTF-8.

```js
const pdf = Buffer.from("%PDF-1.7 …"); // from your PDF library

const stored = await storage.upload("statements", "2026/12/customer-1842.pdf", pdf, {
  metadata: { invoice: "2026-1842" },
  expiresIn: 90 * DAY,
});
console.log(stored.etag, stored.expiresAt);
```

When the call returns, the file is safely on the disks of the server. Before that nobody sees
anything of it: a broken upload leaves no half of a file, and an older file under this key stays as it
was.

| Option | Meaning | Without it |
|---|---|---|
| `contentType` | what the file is, for example `application/pdf` | the ending of the key decides: [content type](#content-type) |
| `metadata` | short texts to keep with the file: [metadata](#metadata) | none |
| `expiresIn` | seconds until the server deletes it, 60 to 315360000: [files that end](#files-that-end) | it stays |
| `overwrite` | `false`: fail if there is a file already: [not overwriting](#not-overwriting) | `true`: replace it |
| `size` | length in bytes, only for a [stream](#a-stream) | |

| Result | Meaning |
|---|---|
| `etag` | a mark of the content, with its quotation marks: `"9dd4e461…"`. Another content has another mark |
| `versionId` | the version, if the bucket keeps versions, otherwise `null` |
| `expiresAt` | a `Date`: when the server deletes the file, otherwise `null` |

### A file from the disk

```js
await storage.uploadFile("statements", "2026/12/customer-1843.pdf", "./statement.pdf", {
  expiresIn: 90 * DAY,
});
```

The options and the result are the same. The content type comes from the ending of the **key**, not
from the ending of the path. The file is read twice, once for its checksum and once to send it, so it
must not change in between. If the path does not exist, the usual error of Node.js comes
(`ENOENT`).

The file goes to the server piece by piece and is not held in memory: a program that uploaded 500 MB needed
about 130 to 170 MB in all.

### A stream

For content that comes piece by piece, pass a `ReadableStream` and its `size` in bytes. The server
needs the length in advance. Streams of `node:fs` or of a request are of another kind; `Readable.toWeb`
converts them.

```js
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

const { size } = await stat("./statement.pdf");
await storage.upload(
  "statements",
  "2026/12/customer-1844.pdf",
  Readable.toWeb(createReadStream("./statement.pdf")),
  { size },
);
```

If the stream turns out to be longer or shorter than `size`, the call fails and nothing is stored. A
stream can be read only once, so a broken connection is not tried again: make a new stream and
upload again. If you have a file, `uploadFile` is simpler and does this by itself.

### Content type

It tells browsers what to do with the file. Without `contentType` the ending of the key decides:

| Ending | Content type |
|---|---|
| `pdf` | `application/pdf` |
| `txt`, `csv`, `html` | `text/plain`, `text/csv`, `text/html`, each with `; charset=utf-8` |
| `json`, `xml`, `zip` | `application/json`, `application/xml`, `application/zip` |
| `png`, `jpg`, `jpeg`, `gif`, `webp`, `svg` | `image/png`, `image/jpeg`, `image/jpeg`, `image/gif`, `image/webp`, `image/svg+xml` |
| `mp4`, `mp3` | `video/mp4`, `audio/mpeg` |
| `docx`, `xlsx` | the types of Word and Excel files |
| anything else | `application/octet-stream`, which browsers save instead of showing |

```js
await storage.upload("statements", "notes/2026-12", "# December", {
  contentType: "text/markdown; charset=utf-8",
});
```

### Metadata

Short texts that stay with the file, for example the number of the invoice. `getInfo` returns them.

- Names have letters, digits and hyphens. They come back in **lower case**.
- Values are plain ASCII text without line breaks. For anything else, use `encodeURIComponent` before
  and `decodeURIComponent` after.
- All of it together is at most 2 KiB.
- It cannot be changed later without uploading the file again.
- Whoever opens a link to the file can read its metadata in the headers of the answer.

```js
await storage.upload("statements", "notes/meta.txt", "x", {
  metadata: { Department: encodeURIComponent("Müştəri xidməti") },
});
const { metadata } = await storage.getInfo("statements", "notes/meta.txt");
console.log(decodeURIComponent(metadata.department));
```

### Files that end

With `expiresIn` the server deletes the file by itself after that many seconds, from 60 seconds to 3650
days. From then on nobody can read it, and links to it stop working. No clean-up job is needed.

- The time belongs to this one upload. If you upload again under the same key, the new file has its own
  time, or none.
- To change the time, upload the file again.
- "Delete everything in this bucket after 90 days" is a rule of the bucket:
  [lifecycle](Administration.md#let-a-bucket-clean-itself-up).
- In a bucket with versions, only this version is deleted; older ones stay in the list of versions.

### Not overwriting

Normally an upload replaces a file with the same key. With `overwrite: false` it fails instead, and the
old file stays. If several programs try at the same moment, exactly one wins.

```js
try {
  await storage.upload("statements", "2026/12/customer-1842.pdf", pdf, { overwrite: false });
} catch (error) {
  if (!(error instanceof NoglobeError && error.code === "PreconditionFailed")) throw error;
  console.log("there is a file already, it was not changed");
}
```

Such an upload is not tried again by itself when the connection breaks: it may have arrived, and the
second attempt would then wrongly say that the file existed before.

### Larger files

One upload is at most 5 GiB. The server refuses a larger one; because it then stops reading, you may
see a broken connection (`fetch failed`) instead of a clear message. Larger files are sent in parts,
which any S3 SDK does. Its settings are the same endpoint, region and keys, with path-style addresses:
[any S3 client](https://noglobe.io/docs/clients.html).

## Information about a file

```js
const info = await storage.getInfo("statements", "2026/12/customer-1842.pdf");
console.log(info.size, info.contentType, info.lastModified, info.expiresAt, info.metadata);
```

| Field | Meaning |
|---|---|
| `size` | bytes |
| `contentType` | as given at the upload |
| `etag` | the mark of the content, as from `upload` |
| `lastModified` | a `Date`: when it was uploaded |
| `versionId` | the version, or `null` |
| `expiresAt` | a `Date`: when the server deletes it, or `null` |
| `metadata` | an object; empty if there is none |

If there is no such file, the error has the status 404 and the code `NotFound`. (`download` says
`NoSuchKey` or `NoSuchBucket`; answers to `getInfo` and `exists` have no text that could tell them
apart.)

## Does a file exist?

```js
if (await storage.exists("statements", "2026/12/customer-1842.pdf")) console.log("it is there");
```

`false` means that the server said "not found", also if the bucket does not exist. Every other
problem is an error, never `false`.

The key needs `s3:ListBucket` too (*List all files* in the console). Without it, a missing file is
`AccessDenied`, and `exists` throws that error.

Between `exists` and the next call another program can change something. To store a file only if there
is none, use [`overwrite: false`](#not-overwriting).

## Download

`download` returns a `Response`, the same class that `fetch` returns:

```js
const text = await (await storage.download("statements", "notes/2026-12")).text();
const bytes = new Uint8Array(await (await storage.download("statements", "2026/12/customer-1842.pdf")).arrayBuffer());
console.log(text, bytes.length);
```

`.text()`, `.json()`, `.arrayBuffer()` and `.blob()` read everything into memory. `.body` is a stream for
large files; here it goes through a program piece by piece:

```js
const large = await storage.download("statements", "2026/12/customer-1843.pdf");
let count = 0;
for await (const piece of large.body) count += piece.length;
console.log(count, "bytes read");
```

If the connection breaks in the middle, reading throws an error; the library cannot continue by itself
there. If you need only the size or the type, use `getInfo`.

To get a file onto the disk:

```js
await storage.downloadFile("statements", "2026/12/customer-1843.pdf", "./copy.pdf");
```

The folder must exist. An existing file is replaced. The content is first written next to it under a
name that ends in `.part`, and gets its real name only when it is complete, so nobody finds half a file
under it.

If there is no such file, the error is 404 with the code `NoSuchKey`, and nothing is written.

## List

```js
for await (const file of storage.list("statements", "2026/12/")) {
  console.log(file.key, file.size, file.lastModified, file.etag);
}
```

It gives every file whose key begins with the prefix, also those in "folders" below, sorted by key.
Without a prefix you get the whole bucket. The library asks for 1000 files at a time and continues while
you read, so also a long list needs little memory. `break` stops it.

A list does not contain `expiresAt`, `contentType` and `metadata`; ask `getInfo` for those. To have all
of it as an array:

```js
const files = [];
for await (const file of storage.list("statements", "2026/")) files.push(file);
console.log(files.length, "files,", files.reduce((sum, file) => sum + file.size, 0), "bytes");
```

An empty result is not an error. A bucket that does not exist is one: `NoSuchBucket`.

## Delete

```js
await storage.delete("statements", "2026/12/customer-1844.pdf");
```

It also succeeds if there is no such file. Links to the file stop working at once. In a bucket that
keeps versions, the file is hidden and can be brought back in the console.

To delete everything under a prefix:

```js
for await (const { key } of storage.list("statements", "notes/")) await storage.delete("statements", key);
```

For many thousands of files, [`deleteObjects`](Administration.md#delete-a-whole-folder) of
`NoglobeAdmin` is faster: it deletes up to 1000 with one request.
