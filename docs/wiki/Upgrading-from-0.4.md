# Upgrading from 0.4

Version 0.5 of the library works differently from 0.4 and needs a server of version 0.5 or newer. Programs written
for 0.4 must be changed; this page shows how.

## Why there is no login any more

The library 0.4 did what a person does in the console: it signed in with a user name, a password and often a
second factor, and held a session that ended at some time. A program had to keep the password of a person and
the secret of the second factor, sign in again when the session was over, and sign out.

From 0.5 on, a program has an **access key** and signs each request with it. Nothing is opened, nothing ends in the
middle of a job, and a key can be limited to one bucket and disabled without locking out a person. Files, which
needed an S3 SDK in 0.4 for all but simple cases, have a class of their own now.

## Step by step

1. **Upgrade the server** to 0.5: [upgrades](https://noglobe.io/docs/installation.html#upgrades).
2. **Make access keys.** For files: **Buckets**, your bucket, **Connect an application**. For
   administration: **My access keys**, type **Service account**, with a policy that names the `iam:` or
   `admin:` actions the program needs ([Administration](Administration.md#the-key-it-needs)). One key for each
   program.
3. **Install the new version:** `npm install @noglobe/client@0.5`.
4. **Replace the class.** `Noglobe` became two: `NoglobeClient` for files and links, `NoglobeAdmin` for
   everything else. Remove `login`, `logout` and `totp`.
5. **Rename the methods** with the [table below](#old-and-new-names), and read [what behaves
   differently](#what-behaves-differently).
6. **Delete the old secrets:** the password and the secret of the second factor in the settings of the program.
   If a user existed only for it, disable that user.

Before:

```js
import { Noglobe } from "@noglobe/client";

const c = new Noglobe("https://storage.example.com");
await c.login("admin", process.env.PASSWORD, { secret: process.env.TOTP_SECRET });
await c.createBucket({ name: "photos" });
await c.putObject("photos", { key: "cat.jpg", overwrite: true }, bytes);
await c.logout();
```

After:

```js
import { NoglobeAdmin, NoglobeClient } from "@noglobe/client";

const admin = new NoglobeAdmin({
  endpoint: "https://console.example.com",
  accessKey: process.env.NOGLOBE_ADMIN_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_ADMIN_SECRET_KEY,
});
await admin.createBucket({ name: "photos" });

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
await storage.upload("photos", "cat.jpg", bytes);
```

## What behaves differently

- **An upload replaces a file by default.** `putObject` refused with 409 `ObjectExists` unless you gave
  `overwrite: true`. `upload` replaces the file unless you give `overwrite: false`; then the error is 412
  `PreconditionFailed`.
- **`createLink` means something else.** In 0.4 it asked the server for a link that the server stores. Now
  `createLink` of `NoglobeClient` calculates a link with the access key, with other arguments. The old call is
  `createShareLink` of `NoglobeAdmin`.
- **The content type** comes from the ending of the key now. `putObject` stored everything as
  `application/octet-stream`.
- **`etag` has quotation marks** in `upload`, `getInfo` and `list`: `"9dd4e461…"`, as in S3.
- **Lists have no pages.** `list` gives all files below a prefix, not one folder level with `next`.
- **Dates** of `NoglobeClient` are `Date` objects. `NoglobeAdmin` still returns seconds.
- **Some requests are repeated** after a broken connection: [what is tried again](Errors-and-retries.md#what-is-tried-again).
- **`NoglobeError`** has `requestId` in addition.

## Old and new names

### Sign-in

| 0.4 | 0.5 |
|---|---|
| `new Noglobe(address)` | `new NoglobeClient({ endpoint, accessKey, secretKey })`, `new NoglobeAdmin({ … })` |
| `login`, `logout`, `totp` | not needed |
| `startMfaEnrollment`, `finishMfaEnrollment`, `getSession`, `changePassword`, `listSignInProviders` | gone: they belong to a person who is signed in. Use the console |
| `s3Options(key)` | gone. Settings for an S3 SDK: `endpoint`, `region`, `forcePathStyle: true` and `credentials` with `accessKeyId` and `secretAccessKey` |

### Files: now in `NoglobeClient`

| 0.4 | 0.5 |
|---|---|
| `putObject(bucket, { key, overwrite }, data)` | `upload(bucket, key, data, options)`, `uploadFile(bucket, key, path, options)` |
| `getObject(bucket, { key })` | `download(bucket, key)`, `downloadFile(bucket, key, path)` |
| `getObject(bucket, { key, version })` | gone; use an S3 SDK |
| `getObjectDetails(bucket, { key })` | `getInfo(bucket, key)` |
| `listObjects(bucket, { prefix, after })` | `list(bucket, prefix)`; one folder level: `admin.request("GET", "/buckets/BUCKET/objects", { query })` |
| `beginUpload`, `uploadPart`, `completeUpload` | gone: up to 5 GiB use `upload`, for more an S3 SDK |

### Administration: now in `NoglobeAdmin`

| 0.4 | 0.5 |
|---|---|
| `putBucketPolicy` | `setBucketPolicy` |
| `putBucketLifecycle` | `setBucketLifecycle` |
| `putBucketTags` | `setBucketTags` |
| `putBucketCors` | `setBucketCors` |
| `putBucketNotifications` | `setBucketNotifications` |
| `putBucketReplication` | `setBucketReplication` |
| `putTarget` | `updateTarget` |
| `putObjectTags` | `setObjectTags` |
| `undeleteObject` | `restoreDeletedObject` |
| `setPublic` | `setPublicAccess` |
| `createLink` | `createShareLink` |
| `endLink` | `deleteShareLink` |
| `listUploads` | `listUnfinishedUploads` |
| `endSession` | `deleteSession` |
| `listUserKeys` | `listUserAccessKeys` |
| `createKey` | `createAccessKey` |
| `setKeyStatus` | `setAccessKeyStatus` |
| `deleteKey` | `deleteAccessKey` |
| `putPolicy` | `setPolicy` |
| `checkPolicy` | `validatePolicy` |
| `simulate` | `simulatePolicy` |
| `putIdentityProvider` | `updateIdentityProvider` |
| `listAllKeys` | `listAccessKeys` |
| `listAllSessions` | `listSessions` |
| `checkDisks` | `startDiskCheck` |
| `rebalance` | `setRebalancing` |

All other calls have the same names and arguments as before, for example `createBucket`, `createUser`,
`addGroupMember` and `getCluster`.
