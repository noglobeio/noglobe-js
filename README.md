# noglobe for JavaScript and TypeScript

[noglobe](https://noglobe.io) is open-source object storage for your own servers, with an
S3-compatible API and a web console. With this library an application stores files, gives
people links to them that end by themselves, and administers the storage.

Node.js 20 or newer. No dependencies, types are included.

```sh
npm install @noglobe/client
```

## Send a file to a customer

Store a statement for 90 days and mail a link that works for 30:

```js
import { NoglobeClient } from "@noglobe/client";

const DAY = 86_400; // seconds

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

await storage.upload("statements", "2026/12/customer-1842.pdf", pdf, { expiresIn: 90 * DAY });

const link = await storage.createLink("statements", "2026/12/customer-1842.pdf", 30 * DAY, {
  downloadAs: "Statement December 2026.pdf",
});
// Put the link into the mail. It opens without an account or a password.
```

Files are private: only this link opens this one file, as often as the customer likes. After
30 days the link ends, after 90 days the server deletes the file. Whoever has the link can open
it, so send it only to the customer; to end it earlier, delete the file or disable the key.

Create the key in the console under **Access keys**, with a policy that allows only what the
application does:

```json
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject"], "Resource": "arn:aws:s3:::statements/*" }] }
```

## Files

```js
await storage.uploadFile("photos", "cat.jpg", "/tmp/cat.jpg");
await storage.downloadFile("photos", "cat.jpg", "/tmp/copy.jpg");

const text = await (await storage.download("notes", "todo.txt")).text();
const { size, expiresAt } = await storage.getInfo("notes", "todo.txt");
if (await storage.exists("notes", "old.txt")) await storage.delete("notes", "old.txt");

for await (const file of storage.list("photos", "2026/")) console.log(file.key, file.size);

// A browser can send a file directly: fetch(address, { method: "PUT", body: file })
const address = await storage.createUploadLink("photos", "from-browser.jpg", 600);
```

`upload` takes a string, bytes, a `Blob`, or a `ReadableStream` with its `size`. Options:
`contentType`, `metadata`, `expiresIn`, `overwrite: false`. One upload is at most 5 GiB; for
larger files use an S3 SDK with the same address and key.

## Administration

```js
import { NoglobeAdmin } from "@noglobe/client";

const admin = new NoglobeAdmin({ endpoint: "https://console.example.com", accessKey, secretKey });

await admin.createBucket({ name: "statements" });
await admin.createUser({ name: "billing", policies: ["ReadOnly"] });
const key = await admin.createAccessKey("billing", { description: "billing job" });
```

Names in the path come first, everything else in one object. For users, keys, policies and the
cluster the access key needs a policy of its own that allows the `iam:` or `admin:` actions.

## Good to know

- There is nothing to open or close: each request is signed with the access key. Keep the
  secret key on the server, never in a web page.
- Failures throw a `NoglobeError` with `status`, a stable `code` such as `NoSuchKey` or
  `AccessDenied`, and a `requestId` to find it in the server's log.
- Broken connections and overloaded servers are tried again, up to three times.
- A certificate of your own authority: start Node.js with `NODE_EXTRA_CA_CERTS=ca.pem`.
- If people reach the storage under another address than the application, give it as
  `publicEndpoint`: it is used in links.

## More

- [Using noglobe from applications](https://noglobe.io/docs/clients.html)
- [All calls of the management API](https://noglobe.io/docs/api-reference.html)
- [Start a server](https://noglobe.io/docs/quick-start.html) to try it

Version 0.5 of the library needs noglobe 0.5. The API may still change until noglobe 1.0.

## Licence

[Apache-2.0](https://github.com/noglobeio/noglobe-js/blob/main/LICENSE). The code is written in the
[noglobe repository](https://github.com/noglobeio/noglobe/tree/main/clients); please open
issues and pull requests there.
