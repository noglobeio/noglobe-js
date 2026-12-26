# Errors and retries

## Three kinds of errors

| Kind | When | What it has |
|---|---|---|
| `NoglobeError` | the server answered and refused | `status`, `code`, `message`, `requestId` |
| `TypeError: fetch failed` | there was no answer: no connection, a broken one, a wrong certificate | `cause`, usually with a `code` such as `ECONNREFUSED` |
| other `TypeError` and `RangeError` | an argument is wrong, for example an empty key or an `expiresIn` that is too long. Nothing was sent | `message` |

Files on your own disk give the usual errors of Node.js, such as `ENOENT`.

```js
import { NoglobeClient, NoglobeError } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

try {
  await storage.downloadFile("statements", "2026/12/customer-9999.pdf", "./statement.pdf");
} catch (error) {
  if (error instanceof NoglobeError && error.status === 404) {
    console.log("there is no such statement");
  } else if (error instanceof NoglobeError) {
    console.error("refused:", error.status, error.code, error.message, "request", error.requestId);
  } else {
    console.error("not reached or not possible:", error.message, error.cause?.code ?? "");
  }
}
```

| Field | Meaning |
|---|---|
| `status` | the HTTP status, a number. 0 only for the code [`Redirect`](#redirects) |
| `code` | a fixed text for programs, such as `NoSuchKey`. Compare this, not the message |
| `message` | a sentence for people. It may change |
| `requestId` | the number of the request. The administrator can find it in the log of the server. Empty for calls of `NoglobeAdmin` |

Do not show `message` to visitors of a web page; write it to your log together with the `requestId`.

## Usual codes

For files (`NoglobeClient`):

| Status and code | Cause | Remedy |
|---|---|---|
| 404 `NoSuchKey` | `download`: there is no such file, or it has ended | Check the key; upper and lower case count |
| 404 `NoSuchBucket` | the bucket does not exist | Make it, or correct the name |
| 404 `NotFound` | `getInfo`: file or bucket do not exist | The same |
| 403 `AccessDenied` | The key may not do this, or it is disabled. Also for a missing file, if the key has no `s3:ListBucket` | Look at the policy of the key; the **Policy simulator** of the console tells why |
| 403 `InvalidAccessKeyId` | the server does not know the access key | Is it the right server? Was the key deleted? |
| 403 `SignatureDoesNotMatch` | wrong secret key, or a proxy changes the `Host` header or the path | Copy the secret again; correct the proxy |
| 403 `RequestTimeTooSkewed` | the clocks differ by more than 15 minutes | Set the clock, best by NTP |
| 400 `AuthorizationHeaderMalformed` | wrong region | Set `region` to that of the server |
| 0 `Redirect`, or a status of 3xx | the server sends requests to another address | Correct `endpoint`: [redirects](#redirects) |
| 412 `PreconditionFailed` | `overwrite: false`, and there is a file | It is what you asked for; see [Files](Files.md#not-overwriting) |
| 400 `MetadataTooLarge` | more than 2 KiB of metadata | Keep less there |
| 400 `KeyTooLongError` | the key has more than 1024 bytes | A shorter key |
| 503 `SlowDown` | too many uploads at the same moment | It was tried three times already. Upload fewer at once |
| 507 `InsufficientStorage` | the disks are full | Tell the administrator |

`getInfo` and `exists` use a request whose answer has no text. The library makes the code from the status
there: `AccessDenied`, `NotFound`, `PreconditionFailed`, and `Unknown` for others. So a wrong secret key is `AccessDenied` in
`getInfo`, but `SignatureDoesNotMatch` in `download`.

For administration (`NoglobeAdmin`):

| Status and code | Cause |
|---|---|
| 400 `BadRequest` | something in the request is wrong; `message` says what |
| 400 `MalformedPolicy` | the document of a policy is not valid; `message` says where |
| 400 `WeakPassword` | the password is too short |
| 401 `Unauthenticated` | `request` with a path that is only for people who are signed in |
| 403 `AccessDenied` | the key lacks the permission that `message` names, or it wants to change its own user |
| 404 `NoSuchEntity`, `NoSuchBucket` | there is no such user, group, policy or bucket |
| 409 `EntityAlreadyExists`, `BucketAlreadyOwnedByYou` | it exists already |
| 409 `BucketNotEmpty` | only an empty bucket can be deleted |

The codes for the signature (`SignatureDoesNotMatch` and so on) are the same as for files.

The rows for 503 and 507 are from the documentation of the server; the other codes in both tables were
seen in tests of this library.

## What is tried again

The library tries a request up to three times, waiting about 0.2 and then 0.6 seconds, if

- there was no connection or it broke before the answer, or
- the server answered 500, 502, 503 or 504.

After that you get the last error. Other answers, such as 403 or 404, are never tried again: they would
be the same.

It does so only if a second attempt cannot do harm:

| Tried again | Not tried again |
|---|---|
| `upload` of texts, bytes and Blobs, `uploadFile` | `upload` of a stream: it can be read only once |
| | `upload` and `uploadFile` with `overwrite: false`: the first attempt may have arrived |
| `download`, `getInfo`, `exists`, `list`, `delete` | the content of a `download`, if the connection breaks while you read it; also in `downloadFile` |
| `NoglobeAdmin`: everything that only reads (`GET`) | `NoglobeAdmin`: everything that changes something |

If a job should survive a longer interruption, run it again later. Uploads under the same key can be repeated without
harm: the last one counts.

After a broken upload with `overwrite: false` you do not know whether it arrived. `getInfo` tells you:
compare `size` and `lastModified`.

## Time limits

The library sets no time limits of its own; those of `fetch` in Node.js apply:

- 10 seconds to make a connection (`error.cause.code` is `UND_ERR_CONNECT_TIMEOUT`),
- 5 minutes without an answer from the server (`UND_ERR_HEADERS_TIMEOUT`).

There is no limit for a whole transfer: a large file may take as long as it needs.

Because connections are tried three times, it can take half a minute until an unreachable server becomes an
error. If a visitor waits for the answer, stop waiting earlier:

```js
const late = (seconds) =>
  new Promise((_, reject) => setTimeout(reject, seconds * 1000, new Error(`no answer after ${seconds} s`)).unref());

const there = await Promise.race([storage.exists("statements", "2026/12/customer-1842.pdf"), late(5)]);
console.log(there);
```

This only stops the waiting; the request itself cannot be cancelled and may still take effect.

## Redirects

The library does not follow redirects, because the signature would be wrong at the new address. They are a
`NoglobeError`, and the remedy is always the same: correct `endpoint`. Usually it begins with `http://` and the server
wants `https://`.

- Calls that send content, such as `upload`, have the code `Redirect` and the status 0. `fetch` does not tell the real
  status there.
- All others, such as `getInfo` and `download`, have the status of the answer, for example 301.
