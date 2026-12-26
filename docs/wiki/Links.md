# Links

A link lets somebody without an account open **one** file, or store one, until a time that you choose.
S3 calls this a presigned address. It is also the only thing a browser should get: the secret key
stays on your server.

The examples of this page belong together and need this beginning:

```js
import { NoglobeClient } from "@noglobe/client";

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
const DAY = 86_400; // seconds
```

## A link to download

```js
await storage.upload("statements", "2026/12/customer-1842.pdf", "%PDF-1.7 …", { expiresIn: 90 * DAY });

const link = await storage.createLink("statements", "2026/12/customer-1842.pdf", 30 * DAY, {
  downloadAs: "Statement December 2026.pdf",
});
```

| | |
|---|---|
| `expiresIn` (third argument) | how many seconds the link works, from 1 to 31622400 (366 days). Outside of this: `RangeError` |
| `downloadAs` | the browser saves the file under this name. Without it, the browser shows what it can show, such as a PDF, and the name is the end of the key |
| `now` | a `Date` from which the time counts. Only useful in tests; without it, now |

The name in `downloadAs` may have letters of any language.

**What to know about it:**

- **Whoever has the link can open the file**, as often as they like, also when the mail is forwarded.
  Send it only to the person it is for, and let it live as short as possible.
- It opens this one file and nothing else. Changing anything in it makes it invalid.
- The key and the name in `downloadAs` can be read in the link. Do not put personal data into them.
- It is only for reading with `GET`. A `HEAD` request with it is refused.
- It always opens what is stored under the key now. If you replace the file, a link that is already in a
  mail opens the new one.
- The library calculates the link **without asking the server**. That is fast, but it does not tell you
  whether the file exists or the key may read it. Make the link after the upload has succeeded.

When a link has ended or its file is gone, a browser shows a short page that says so.

### Very sensitive files

Let customers sign in to your application, and make a link for a few minutes when they press
*Download*. A link that ends after five minutes is of little use to somebody who finds it later.
[Send a file to a customer](Send-a-file-to-a-customer.md#let-customers-download-it-in-your-application) has this for
Express and Next.js.

## End a link early

A link cannot be ended alone. There are two ways:

- Delete the file: `await storage.delete("statements", "2026/12/customer-1842.pdf")`. A file that is stored
  under the same key later would open again with the old link, as long as that lives.
- Disable or delete the access key that made it. This ends **all** links of this key, so give each
  application a key of its own.

Links also end together with the key, if the key was made with an end.

The *Share* button of the console makes links of another kind, which can be ended one by one. Programs
can make them too: [`createShareLink`](Administration.md#all-calls) of `NoglobeAdmin`.

## `publicEndpoint`: another address for people

The address in a link is the `endpoint`. If your application reaches the storage under an internal
address that customers cannot use, give the public one too:

```js
const internal = new NoglobeClient({
  endpoint: "http://storage.internal:9000",
  publicEndpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
console.log(await internal.createLink("statements", "2026/12/customer-1842.pdf", 600));
```

Files go to `endpoint`; links begin with `publicEndpoint`. The address is part of what is signed, so you
cannot replace it in a finished link. A proxy between the two must pass on the `Host` header and the
path unchanged.

## A link to upload

`createUploadLink` makes a link that takes one file with the HTTP method `PUT`. This way a browser can
send a file directly to the storage, and it does not have to go through your server.

```js
const address = await storage.createUploadLink("statements", "inbox/form-7731.pdf", 600);

const answer = await fetch(address, { method: "PUT", body: "%PDF-1.7 …", headers: { "content-type": "application/pdf" } });
console.log(answer.status);
```

- It works from 1 second to 604800 seconds (7 days). Ten minutes are enough for a form.
- Until it ends, it can be used **again and again**, and each time replaces the file.
- **Your server decides the key**, the sender only the content. Choose a new key for each upload, for
  example with `crypto.randomUUID()`, so that nobody can replace the file of somebody else.
- The link does not limit the size or the type. Look at the file with `getInfo` before you use it, and
  do not trust the content type that the sender gave.
- The sender can add `x-noglobe-expires-in` with a number of seconds, so that the file
  [ends by itself](Files.md#files-that-end). Other headers that begin with `x-amz-` or `x-noglobe-` are
  refused. If every file must end, use a [rule of the bucket](Administration.md#let-a-bucket-clean-itself-up) instead.

### From a browser

A browser lets a page send something to another address only if that address agrees. The bucket needs a
rule for it (CORS). In the console: **Settings** of the bucket, **Access from web pages (CORS)**; add
the origin of your pages, the method `PUT` and the request header `content-type`. Or once with a
program, whose key needs `s3:PutBucketCors`:

```js
import { NoglobeAdmin } from "@noglobe/client";

const admin = new NoglobeAdmin({
  endpoint: "https://console.example.com",
  accessKey: process.env.NOGLOBE_ADMIN_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_ADMIN_SECRET_KEY,
});
await admin.setBucketCors("statements", {
  rules: [{ origins: ["https://app.example.com"], methods: ["PUT"], headers: ["content-type"], max_age: 3600 }],
});
```

This replaces all CORS rules of the bucket. It gives nobody access: a request still needs a link.

Your server makes the link for people who are signed in, here with Express:

```js
// upload-server.js
import express from "express";
import { NoglobeClient } from "@noglobe/client";
import { signedInCustomer } from "./sign-in.js"; // yours: the customer of this request, or null

const storage = new NoglobeClient({
  endpoint: "https://files.example.com",
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
const app = express();
app.use(express.static("public"));

app.post("/api/upload-link", async (req, res) => {
  if (!signedInCustomer(req)) return res.sendStatus(401);
  const key = `inbox/${crypto.randomUUID()}.pdf`;
  res.json({ key, address: await storage.createUploadLink("statements", key, 600) });
});

app.listen(process.env.PORT ?? 3000);
```

And the page, which contains no key, only asks for the link and uses it:

```html
<!-- public/upload.html -->
<!doctype html>
<meta charset="utf-8">
<title>Send us a document</title>
<input type="file" accept="application/pdf">
<p id="state"></p>
<script type="module">
  const state = document.querySelector("#state");
  document.querySelector("input").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    try {
      const { address } = await (await fetch("/api/upload-link", { method: "POST" })).json();
      const answer = await fetch(address, {
        method: "PUT",
        body: file,
        headers: { "content-type": file.type || "application/octet-stream" },
      });
      if (!answer.ok) throw new Error(`status ${answer.status}`);
      state.textContent = "Sent, thank you.";
    } catch (error) {
      console.error(error);
      state.textContent = "That did not work, please try again.";
    }
  });
</script>
```

If the browser's console says that the request was blocked by CORS, compare the origin in the rule with
the address of your page: scheme, name and port must be the same, without a `/` at the end.
