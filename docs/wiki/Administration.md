# Administration

`NoglobeAdmin` does what administrators do in the console: buckets, users, groups, access keys, policies,
settings and the cluster. Applications that only store files do not need it.

- [The key it needs](#the-key-it-needs)
- [Common tasks](#common-tasks): [a bucket](#make-a-bucket), [files that end](#let-a-bucket-clean-itself-up),
  [a key for an application](#give-an-application-its-own-key), [replace a key](#replace-a-key),
  [a policy for several users](#a-policy-for-several-users), [a person](#an-account-for-a-person),
  [a folder](#delete-a-whole-folder), [state of the cluster](#look-after-the-cluster)
- [All calls](#all-calls)
- [`request` for the rest](#request-for-the-rest)

## The key it needs

For buckets and their settings a key needs the `s3:` actions, as for files. Everything about people, keys,
policies and the cluster needs an access key with **its own policy** that names the `iam:` or `admin:`
actions. Other keys get `AccessDenied`, also those of the user `root`.

Make it in the console: **My access keys**, **Create access key**, type **Service account**. Put the policy
into the field **Session policy** and name only what the program does. This one is enough for the tasks on
this page:

```json
{ "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow",
      "Action": ["s3:CreateBucket", "s3:ListBucket", "s3:PutLifecycleConfiguration", "s3:DeleteObject"],
      "Resource": "*" },
    { "Effect": "Allow",
      "Action": ["iam:CreateUser", "iam:GetUser", "iam:AttachUserPolicy", "iam:CreateServiceAccount",
        "iam:ListAccessKeys", "iam:UpdateAccessKey", "iam:DeleteAccessKey",
        "iam:CreatePolicy", "iam:CreateGroup", "iam:AttachGroupPolicy", "iam:AddUserToGroup",
        "iam:SimulatePolicy", "admin:ServerInfo"],
      "Resource": "*" }] }
```

- You can only put rights into a key that you have yourself, and you must be signed in with a second factor.
- The key cannot change the user it belongs to, and cannot give others more administrative rights than it
  has.
- It works without a second factor. Keep it like the password of an administrator, let it expire, and give
  it only to the program that administers, never to the one that stores files.

More: [users and policies](https://noglobe.io/docs/users-and-policies.html).

## Common tasks

The examples belong together and need this beginning. The address is that of the console; on a single server it
is usually the same as for files.

```js
import { NoglobeAdmin, NoglobeError } from "@noglobe/client";

const admin = new NoglobeAdmin({
  endpoint: "https://console.example.com",
  accessKey: process.env.NOGLOBE_ADMIN_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_ADMIN_SECRET_KEY,
});
```

How the methods are called: what is part of the address comes first (`"statements"`), everything else in one
object. Times in answers are numbers, in seconds since 1970: `new Date(created_at * 1000)`.

### Make a bucket

```js
try {
  await admin.createBucket({ name: "statements" });
} catch (error) {
  if (!(error instanceof NoglobeError && error.status === 409)) throw error; // it exists already
}
const { objects, bytes } = await admin.getBucket("statements");
console.log(objects, "files,", bytes, "bytes");
```

`versioning: true` keeps old versions of files, `encryption: true` encrypts new files on the disks,
`object_lock: true` allows files that nobody can delete for a time. Object lock cannot be turned off again.

### Let a bucket clean itself up

For a single file, `expiresIn` at the upload is enough. A rule applies to all files in a bucket or under a
prefix, also to those that others upload:

```js
await admin.setBucketLifecycle("statements", {
  rules: [
    { id: "inbox-after-7-days", enabled: true, prefix: "inbox/", expire_days: 7 },
    { id: "unfinished-uploads", enabled: true, prefix: "", abort_days: 3 },
  ],
});
```

This replaces **all** rules of the bucket; an empty list removes them. The server deletes once a day, after midnight
UTC. Other fields: `expire_date`, `larger_than`, `smaller_than`, `tags`, and for versions
`noncurrent_days`, `noncurrent_keep`, `expire_markers`.

### Give an application its own key

A user without a password cannot sign in to the console and only owns keys. That suits an application. The
key gets a policy of its own and may do only what both allow, the user's policies and its own:

```js
await admin.createUser({ name: "billing", policies: ["ReadWrite"] });

const policy = {
  Version: "2012-10-17",
  Statement: [
    { Effect: "Allow", Action: ["s3:PutObject", "s3:GetObject"], Resource: "arn:aws:s3:::statements/*" },
    { Effect: "Allow", Action: "s3:ListBucket", Resource: "arn:aws:s3:::statements" },
  ],
};
const key = await admin.createAccessKey("billing", {
  description: "statement mailer",
  policy: JSON.stringify(policy),
  expires_in_days: 365,
});
console.log("access key:", key.access_key_id);
// key.secret_key is in this answer only. Store it where the application finds it; do not print it.
```

A policy is always given as a text, so use `JSON.stringify`. Links end together with the key, so do not let it
expire earlier than they should.

### Replace a key

Make a new key as above and give it to the application. Then turn the old ones off:

```js
const { access_keys } = await admin.listUserAccessKeys("billing");
const old = access_keys.filter((k) => k.access_key_id !== key.access_key_id);
for (const k of old) await admin.setAccessKeyStatus(k.access_key_id, { status: "inactive" });
```

If something still needs an old key, `status: "active"` brings it back. When nothing has complained for a
while, delete them for good:

```js
for (const k of old) await admin.deleteAccessKey(k.access_key_id);
```

Turning a key off ends all links that were made with it, at once.

### A policy for several users

```js
const document = JSON.stringify({
  Version: "2012-10-17",
  Statement: [
    { Effect: "Allow", Action: "s3:GetObject", Resource: "arn:aws:s3:::statements/*" },
    { Effect: "Allow", Action: "s3:ListBucket", Resource: "arn:aws:s3:::statements" },
  ],
});
const check = await admin.validatePolicy({ document });
if (!check.valid) throw new Error(`${check.path}: ${check.message}`);

await admin.setPolicy({ name: "read-statements", document });
await admin.createGroup({ name: "support" });
await admin.attachGroupPolicy("support", { policy: "read-statements" });
await admin.addGroupMember("support", { user: "billing" });

const answer = await admin.simulatePolicy({
  user: "billing",
  action: "s3:GetObject",
  resource: "arn:aws:s3:::statements/2026/12/customer-1842.pdf",
});
console.log(answer.allowed, answer.reason);
```

`setPolicy` makes a policy or replaces the one with this name. `simulatePolicy` tells what the server would
decide, without doing anything.

### An account for a person

```js
await admin.createUser({
  name: "anna",
  password: process.env.FIRST_PASSWORD, // at least 12 characters
  policies: ["ReadOnly"],
});
const user = await admin.getUser("anna");
console.log(user.name, user.status, user.policies);
```

`setUserStatus("anna", { status: "disabled" })` locks the account, its keys and the links made with them;
`"active"` opens it again. The policies that exist from the beginning are listed under
[built-in policies](https://noglobe.io/docs/users-and-policies.html#built-in-policies).

### Delete a whole folder

```js
let more = true;
while (more) {
  const step = await admin.deleteObjects("statements", { prefix: "2025/" });
  more = step.more;
}
```

`prefix` must end in `/`. Instead of it, `keys` takes a list of up to 1000 keys. There is no question before it
deletes.

### Look after the cluster

```js
const cluster = await admin.getCluster();
for (const disk of cluster.disks) console.log(disk.id, disk.status, disk.free_bytes, "bytes free");
```

## All calls

Every call returns a promise. *Needs* is the action that the policy of the key must allow; "–" means that
any key can call it.

**Buckets**

| Call | Does | Needs |
|---|---|---|
| `listBuckets()` | List buckets | – |
| `createBucket({ name, versioning?, object_lock?, encryption? })` | Create a bucket | `s3:CreateBucket` |
| `getBucket(bucket)` | Details of a bucket | `s3:ListBucket` |
| `deleteBucket(bucket)` | Delete an empty bucket | `s3:DeleteBucket` |
| `getBucketPolicy(bucket)` | Read the bucket policy | `s3:GetBucketPolicy` |
| `setBucketPolicy(bucket, { document })` | Replace the bucket policy | `s3:PutBucketPolicy` |
| `deleteBucketPolicy(bucket)` | Remove the bucket policy | `s3:DeleteBucketPolicy` |
| `setBucketVersioning(bucket, { enabled })` | Turn versioning on or suspend it | `s3:PutBucketVersioning` |
| `setBucketEncryption(bucket, { enabled })` | Encrypt new objects on disk | `s3:PutEncryptionConfiguration` |
| `setBucketObjectLock(bucket, { default })` | Turn object lock on, or change the default retention | `s3:PutBucketObjectLockConfiguration` |
| `getBucketLifecycle(bucket)` | Read the lifecycle rules | `s3:GetLifecycleConfiguration` |
| `setBucketLifecycle(bucket, { rules })` | Replace the lifecycle rules; an empty list removes them | `s3:PutLifecycleConfiguration` |
| `setBucketTags(bucket, { tags })` | Replace the tags of a bucket | `s3:PutBucketTagging` |
| `setBucketCors(bucket, { rules })` | Replace the rules for web pages of other origins; an empty list removes them | `s3:PutBucketCors` |

**Files, versions and unfinished uploads**

| Call | Does | Needs |
|---|---|---|
| `deleteObjects(bucket, { keys?, prefix? }?)` | Delete up to 1000 keys, or a folder: repeat it while more is true | `s3:DeleteObject` |
| `setObjectTags(bucket, { key, tags })` | Replace the tags of an object | `s3:PutObjectTagging` |
| `listObjectVersions(bucket, { key })` | Versions of one object, newest first | `s3:ListBucketVersions` |
| `changeObjectVersion(bucket, { key, id, action })` | Make a version the current one, or delete it for good | to restore: `s3:GetObjectVersion`, `s3:PutObject`; to delete: `s3:DeleteObjectVersion` |
| `listDeletedObjects(bucket, { prefix?, after? }?)` | Objects hidden by a delete marker | `s3:ListBucketVersions` |
| `restoreDeletedObject(bucket, { key, id })` | Bring a deleted object back | `s3:DeleteObjectVersion` |
| `listUnfinishedUploads(bucket)` | Unfinished multipart uploads | `s3:ListBucketMultipartUploads` |
| `abortUpload(bucket, { key, id })` | Abort a multipart upload | `s3:AbortMultipartUpload` |

**Sharing, as in the console**

| Call | Does | Needs |
|---|---|---|
| `getSharing(bucket, { key? }?)` | What people without an account can read | `s3:ListBucket` |
| `setPublicAccess(bucket, { path, public })` | Make an object, a folder or the bucket public or private | `s3:PutObjectAcl`, `s3:GetObject`; for a folder or bucket also `s3:PutBucketPolicy` |
| `createShareLink(bucket, { key, seconds, download })` | Create a link to an object | `s3:GetObject` |
| `deleteShareLink(bucket, { id })` | End a link | – for own links; for others `s3:PutBucketPolicy` |

**Notifications and replication**

| Call | Does | Needs |
|---|---|---|
| `getBucketNotifications(bucket)` | Read the notification rules and what waits to be sent | `s3:GetBucketNotification` |
| `setBucketNotifications(bucket, { rules })` | Replace the notification rules; the field queue is ignored | `s3:PutBucketNotification` |
| `getBucketReplication(bucket)` | Read the replication rules and what waits to be sent | `s3:GetReplicationConfiguration` |
| `setBucketReplication(bucket, { rules })` | Replace the replication rules; the field queue is ignored | `s3:PutReplicationConfiguration` |
| `syncBucketReplication(bucket, { id })` | Copy all objects again that the other side does not have | `s3:PutReplicationConfiguration` |
| `listTargets()` | List web hooks and S3 servers | `admin:ManageConfig` |
| `createTarget({ name, kind, url, region?, access_key?, secret?, ca? })` | Add a web hook or an S3 server | `admin:ManageConfig` |
| `updateTarget(target, { kind, url, region?, access_key?, secret?, ca? })` | Change a target | `admin:ManageConfig` |
| `deleteTarget(target)` | Remove a target that no bucket uses | `admin:ManageConfig` |
| `testTarget(target)` | Try to reach a target with its credentials | `admin:ManageConfig` |

**Users**

| Call | Does | Needs |
|---|---|---|
| `listUsers()` | List users | `iam:ListUsers` |
| `createUser({ name, password?, policies?, groups? })` | Create a user | `iam:CreateUser`; with `policies` also `iam:AttachUserPolicy`, with `groups` `iam:AddUserToGroup` |
| `getUser(user)` | Details of a user | `iam:GetUser` |
| `deleteUser(user)` | Delete a user | `iam:DeleteUser` |
| `setUserStatus(user, { status })` | Enable or disable a user | `iam:UpdateUser` |
| `setUserPassword(user, { password })` | Set a user's password | `iam:SetUserPassword` |
| `resetUserMfa(user)` | Remove a user's second factor | `iam:DeactivateMFADevice` |
| `attachUserPolicy(user, { policy })` | Attach a policy | `iam:AttachUserPolicy` |
| `detachUserPolicy(user, policy)` | Detach a policy | `iam:DetachUserPolicy` |
| `listUserSessions(user)` | Open sessions of a user | `iam:GetUser` |
| `listSessions()` | Every open session | `iam:ListUsers` |
| `deleteSession(session_id)` | End a session | `iam:UpdateUser` |

**Access keys**

| Call | Does | Needs |
|---|---|---|
| `createAccessKey(user, { description?, expires_in_days?, policy? }?)` | Create an access key or service account | `iam:CreateAccessKey`; with `policy` `iam:CreateServiceAccount` |
| `listUserAccessKeys(user)` | List a user's access keys | `iam:ListAccessKeys` |
| `listAccessKeys()` | Every access key | `iam:ListAccessKeys` |
| `setAccessKeyStatus(key_id, { status })` | Enable or disable a key | `iam:UpdateAccessKey` |
| `deleteAccessKey(key_id)` | Delete a key | `iam:DeleteAccessKey` |

**Groups**

| Call | Does | Needs |
|---|---|---|
| `listGroups()` | List groups | `iam:ListGroups` |
| `createGroup({ name })` | Create a group | `iam:CreateGroup` |
| `getGroup(group)` | Details of a group | `iam:GetGroup` |
| `deleteGroup(group)` | Delete a group | `iam:DeleteGroup` |
| `addGroupMember(group, { user })` | Add a member | `iam:AddUserToGroup` |
| `removeGroupMember(group, user)` | Remove a member | `iam:RemoveUserFromGroup` |
| `attachGroupPolicy(group, { policy })` | Attach a policy | `iam:AttachGroupPolicy` |
| `detachGroupPolicy(group, policy)` | Detach a policy | `iam:DetachGroupPolicy` |

**Policies**

| Call | Does | Needs |
|---|---|---|
| `listPolicies()` | List policies | `iam:ListPolicies` |
| `setPolicy({ name, document })` | Create or change a policy | `iam:CreatePolicy`; to change one `iam:CreatePolicyVersion` |
| `getPolicy(policy)` | A policy with its versions | `iam:GetPolicy` |
| `deletePolicy(policy)` | Delete a policy | `iam:DeletePolicy` |
| `validatePolicy({ document })` | Check a document without saving | – |
| `getPolicyCatalogue()` | Known actions, conditions and operators | – |
| `simulatePolicy({ user, action, resource, context? })` | Would this request be allowed? | `iam:SimulatePolicy` |

**Single sign-on**

| Call | Does | Needs |
|---|---|---|
| `listIdentityProviders()` | List providers | `admin:ConfigureIdentity` |
| `createIdentityProvider({ display_name, enabled, issuer, client_id, scopes, username_claim, create_users, … })` | Add a provider | `admin:ConfigureIdentity` |
| `getIdentityProvider(provider)` | A provider | `admin:ConfigureIdentity` |
| `updateIdentityProvider(provider, { display_name, enabled, issuer, client_id, scopes, username_claim, create_users, … })` | Change a provider | `admin:ConfigureIdentity` |
| `deleteIdentityProvider(provider)` | Remove a provider | `admin:ConfigureIdentity` |
| `testIdentityProvider({ issuer })` | Read a provider's configuration | `admin:ConfigureIdentity` |

**Security and cluster**

| Call | Does | Needs |
|---|---|---|
| `getSecurityOverview()` | Findings for the security center | `iam:ListUsers` |
| `getSystemInfo()` | Version and disks of this node | `admin:ServerInfo` |
| `getCluster()` | Nodes, disks and repairs | `admin:ServerInfo` |
| `startDiskCheck()` | Check all stored data now | `admin:ManageDisks` |
| `setRebalancing({ running })` | Start or stop moving data to disks and nodes that were added | `admin:ManageDisks` |
| `declareDiskLost({ disk_id })` | Declare a missing disk lost | `admin:ManageDisks` |
| `removeNode(node)` | Remove a stopped node | `admin:ManageTopology` |

`listBuckets` shows only buckets that the key may see. `createShareLink` makes the kind of link that the
console makes: it is stored on the server and can be ended alone with `deleteShareLink`. Its `address` has no
host in front if the server has no `public_url`. For links in mails, [`createLink`](Links.md) is
usually better: it asks nobody, and there can be as many as you like.

The types of all arguments and answers are in the package, so an editor shows them. What the calls do in detail:
[management API](https://noglobe.io/docs/console-api.html) and
[its reference](https://noglobe.io/docs/api-reference.html).

## `request` for the rest

`request(method, path, { query, body })` sends any call of the management API, for example one that is
newer than this version of the library. The path begins after `/_noglobe/v1`.

```js
const { entries } = await admin.request("GET", "/buckets/statements/objects", { query: { prefix: "2026/" } });
console.log(entries.length);
```

It returns the parsed answer, or `undefined` if there is none. In TypeScript the type is `any`. Names in the path
must be encoded with `encodeURIComponent`. Calls under `/auth` are for people who are signed in and
refuse keys.
