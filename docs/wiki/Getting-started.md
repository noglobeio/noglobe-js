# Getting started

At the end of this page a program of yours has stored a file and printed a link to it.

## 1. Install the library

You need Node.js 20 or newer. In an empty folder:

```sh
npm init -y
npm pkg set type=module
npm install @noglobe/client
```

`type=module` lets files that end in `.js` use `import`. Without it, name them `.mjs`.

## 2. Make a bucket and a key

You need a noglobe server of version 0.5 or newer; the
[quick start](https://noglobe.io/docs/quick-start.html) shows how to run one on your own computer.

1. Open the console and sign in.
2. Under **Buckets**, choose **Create bucket** and name it `statements`. It is private: nobody can open
   a file in it without permission.
3. Open the bucket and choose **Connect an application**. Give the application a name, for example
   `statement mailer`.
4. Under **It may**, keep *Store files* and *Read files and create links to them*. For the examples of
   this wiki also choose *List all files* and *Delete files*.
5. Choose how long the key works. Links end together with the key that made them, so the key must
   live longer than your links.
6. **Create key** shows the endpoint, the region, the access key and the secret key. The secret is
   shown only this once.

This key can only use this one bucket. Give each application its own, so that you can disable one
without stopping the others.

## 3. Give the key to the program

Put it into a file `.env` next to the program:

```text
NOGLOBE_ENDPOINT=https://files.example.com
NOGLOBE_ACCESS_KEY=the access key
NOGLOBE_SECRET_KEY=the secret key
```

Add `.env` to `.gitignore`: a secret does not belong into a repository. On a real server use the way
it has for secrets. The secret key also never belongs into code that runs in a browser.

## 4. The first program

Save this as `first.js`:

```js
// first.js
import { NoglobeClient } from "@noglobe/client";

// Which server, and with which key. Nothing is sent yet.
const storage = new NoglobeClient({
  endpoint: process.env.NOGLOBE_ENDPOINT,
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});

// Store a text as a file. The server deletes it after one day (86400 seconds).
const stored = await storage.upload("statements", "first/hello.txt", "Hello from Node.js", {
  expiresIn: 86_400,
});
console.log("stored until", stored.expiresAt.toISOString());

// Ask the server about it.
const info = await storage.getInfo("statements", "first/hello.txt");
console.log(info.size, "bytes,", info.contentType);

// Read it again.
const answer = await storage.download("statements", "first/hello.txt");
console.log(await answer.text());

// Make a link that works for ten minutes.
console.log(await storage.createLink("statements", "first/hello.txt", 600));
```

Run it:

```sh
node --env-file=.env first.js
```

It prints something like this. The date is one day from now, and the end of the link is different each
time:

```text
stored until 2026-12-27T09:30:00.000Z
18 bytes, text/plain; charset=utf-8
Hello from Node.js
https://files.example.com/statements/first/hello.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=…
```

Open the link in a browser: it shows the text, without an account. After ten minutes it shows a page
that says that the link does not work any more. In the console the file is in the bucket, in the folder
`first`.

## TypeScript

The types are in the package; nothing else has to be installed for the library itself. `process.env`
gives `string | undefined`, and the options want a `string`, so check first:

```ts
// first-typed.ts
import { NoglobeClient, type UploadResult } from "@noglobe/client";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const storage = new NoglobeClient({
  endpoint: setting("NOGLOBE_ENDPOINT"),
  accessKey: setting("NOGLOBE_ACCESS_KEY"),
  secretKey: setting("NOGLOBE_SECRET_KEY"),
});

const stored: UploadResult = await storage.upload("statements", "first/typed.txt", "Hello");
console.log(stored.etag);
```

The types of Node.js itself come from `npm install --save-dev typescript @types/node`. In
`tsconfig.json`, `module` must be `nodenext`, or `preserve` if a bundler puts the program together.

## When it does not work

| What you see | What to check |
|---|---|
| `Cannot use import statement outside a module` | Set `"type": "module"` in `package.json`, or name the file `.mjs` |
| `TypeError: Invalid URL` | `endpoint` is empty or has no `https://`. Is the variable set, and `--env-file` given? |
| `TypeError: endpoint must be like https://files.example.com` | The endpoint has a path, a user name or a `?` in it. Leave only the address, with the port if there is one |
| `TypeError: accessKey and secretKey are needed` | The variables of the key are not set |
| `TypeError: fetch failed` | No connection. `error.cause` says why, for example `ECONNREFUSED` (nothing listens there) or `ENOTFOUND` (wrong name) |
| `fetch failed`, cause `UNABLE_TO_VERIFY_LEAF_SIGNATURE` or similar | The certificate comes from an authority that Node.js does not know: see [Configuration](Configuration.md#certificates-of-your-own-authority) |
| `InvalidAccessKeyId`, `SignatureDoesNotMatch` | The access key or the secret key was not copied completely |
| `AuthorizationHeaderMalformed` | The server uses another region: set `region` to the one the console showed |
| `the server answered with a redirect` | `endpoint` is not the final address, often `http://` instead of `https://` |
| `RequestTimeTooSkewed` | The clock of one of the two computers is wrong by more than 15 minutes |
| `NoSuchBucket` | The bucket has another name, or is on another server |
| `AccessDenied` | The key may not do this, or belongs to another bucket |

More about errors: [Errors and retries](Errors-and-retries.md).

Next: [Send a file to a customer](Send-a-file-to-a-customer.md).
