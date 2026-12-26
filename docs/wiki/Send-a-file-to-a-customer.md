# Send a file to a customer

A company sends each customer a statement once a month. A program makes the PDF, stores it and mails a
link. The customer opens the link without an account. The link ends after 30 days, the file is deleted
after 90.

This page has the whole program: a job for a scheduler, then the same storage in a web application with
Express and with Next.js.

- [What you need](#what-you-need)
- [The job](#the-job)
- [Run it with a scheduler](#run-it-with-a-scheduler)
- [Why it is safe to run it twice](#why-it-is-safe-to-run-it-twice)
- [When something fails](#when-something-fails)
- [Let customers download it in your application](#let-customers-download-it-in-your-application):
  [Express](#express), [Next.js](#nextjs)
- [What a link protects, and what it does not](#what-a-link-protects-and-what-it-does-not)

## What you need

A private bucket `statements` and a key for it: [Getting started](Getting-started.md#2-make-a-bucket-and-a-key).
The key needs *Store files*, *Read files and create links to them* and *List all files*. As a policy, this
is:

```json
{ "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject"], "Resource": "arn:aws:s3:::statements/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::statements" }] }
```

`s3:ListBucket` is there for `exists`: without it the server answers "not allowed" instead of "there is
no such file".

The example uses two more packages, [PDFKit](https://pdfkit.org) to make the PDF and
[Nodemailer](https://nodemailer.com) to send the mail. Any others will do.

```sh
npm install @noglobe/client pdfkit nodemailer
```

The settings are in `.env`, which does not belong into the repository:

```text
NOGLOBE_ENDPOINT=https://files.example.com
NOGLOBE_ACCESS_KEY=the access key
NOGLOBE_SECRET_KEY=the secret key
SMTP_URL=smtps://user:password@mail.example.com
```

## The job

One object for the storage, used by the whole program:

```js
// storage.js
import { NoglobeClient } from "@noglobe/client";

export const storage = new NoglobeClient({
  endpoint: process.env.NOGLOBE_ENDPOINT,
  accessKey: process.env.NOGLOBE_ACCESS_KEY,
  secretKey: process.env.NOGLOBE_SECRET_KEY,
});
```

The PDF, as bytes in memory:

```js
// make-statement.js
import PDFDocument from "pdfkit";

export async function makeStatement(customer, month) {
  const doc = new PDFDocument();
  doc.fontSize(20).text(`Statement ${month}`);
  doc.fontSize(12).moveDown().text(`Customer ${customer.id}`);
  doc.text(`Balance: ${customer.balance}`);
  doc.end();
  const pieces = [];
  for await (const piece of doc) pieces.push(piece);
  return Buffer.concat(pieces);
}
```

Store it, make the link, send the mail:

```js
// send-statement.js
import nodemailer from "nodemailer";
import { makeStatement } from "./make-statement.js";
import { storage } from "./storage.js";

const DAY = 86_400; // seconds
const BUCKET = "statements";
const mailer = nodemailer.createTransport(process.env.SMTP_URL);

/** `month` is like "2026-12". */
export async function sendStatement(customer, month) {
  const name = `${month.replace("-", "/")}/customer-${customer.id}`; // 2026/12/customer-1842
  if (await storage.exists(BUCKET, `${name}.sent`)) return "was sent before";

  const pdf = await makeStatement(customer, month);
  await storage.upload(BUCKET, `${name}.pdf`, pdf, { expiresIn: 90 * DAY });

  const link = await storage.createLink(BUCKET, `${name}.pdf`, 30 * DAY, {
    downloadAs: `Statement ${month}.pdf`,
  });
  await mailer.sendMail({
    from: "Example Ltd <statements@example.com>",
    to: customer.email,
    subject: `Your statement for ${month}`,
    text: `Your statement is ready:\n\n${link}\n\nThe link works for 30 days. Please do not forward it: whoever has it can open the statement.`,
  });

  await storage.upload(BUCKET, `${name}.sent`, "", { expiresIn: 90 * DAY });
  return "sent";
}
```

And the job, which does this for everybody and does not stop at the first problem:

```js
// job.js
import { sendStatement } from "./send-statement.js";

// From your database.
const customers = [
  { id: 1842, email: "customer-1842@example.com", balance: "120.00" },
  { id: 1843, email: "customer-1843@example.com", balance: "75.50" },
];

// The month from the command line, or the last one.
const now = new Date();
const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
const month = process.argv[2] ?? last.toISOString().slice(0, 7);

for (const customer of customers) {
  try {
    console.log(customer.id, await sendStatement(customer, month));
  } catch (error) {
    console.error(customer.id, "failed:", error.code ?? "", error.message, error.requestId ?? "");
    process.exitCode = 1; // tells the scheduler that something is missing
  }
}
```

```sh
node --env-file=.env job.js 2026-12
```

```text
1842 sent
1843 sent
```

## Run it with a scheduler

It is an ordinary program: it starts, works and ends, with the exit code 0 if all went well and 1 if not.
Every scheduler can run it. A line for `cron`, at 6 o'clock on the first day of each month:

```text
0 6 1 * * cd /srv/statements && /usr/bin/node --env-file=.env job.js >> job.log 2>&1
```

`cron` knows only a few folders for programs, so give the whole path of `node` (`command -v node` shows
it). Do not write the link into the log: whoever reads the log could open the file.

## Why it is safe to run it twice

If the job breaks off after half of the customers, start it again:

- The key is made of the month and the customer, so a second run writes the same file again and not
  another one. A link that was already mailed opens the file that was stored last.
- After the mail, the job stores an empty file that ends in `.sent`. The next run finds it and skips the
  customer. It ends together with the statement.

Two limits are left. If the program is killed between the mail and the `.sent` file, this one customer gets
a second mail. And two jobs that run at the same moment can both send: let only one run at a
time, which most schedulers have a setting for. If your application has a database, it is a good place
for the note "sent", too.

If a statement must never change after it was made, upload it with `overwrite: false`:
[not overwriting](Files.md#not-overwriting).

## When something fails

Short failures repair themselves: the library tries an upload up to three times if the connection breaks
or the server is overloaded. What is left arrives in the `catch` of the job:

| Error | What to do |
|---|---|
| `TypeError: fetch failed` | The server was not reachable. Run the job again later |
| `NoglobeError` with `AccessDenied`, `InvalidAccessKeyId` or `SignatureDoesNotMatch` | The key is wrong, disabled or may not do this. It will fail for all customers |
| `NoglobeError` with `NoSuchBucket` | The bucket is missing |
| an error of the mail server | The statement is stored but no mail was sent. The next run sends it |

All codes: [Errors and retries](Errors-and-retries.md).

## Let customers download it in your application

If customers have an account with you, they can get the file there. Your application checks who they are,
makes a link that lives for five minutes, and sends the browser to it. The file goes directly from the storage to
the customer.

The browser only ever sees the link. **The access key and the secret key stay on the server.**

### Express

```sh
npm install express
```

```js
// server.js
import express from "express";
import { NoglobeError } from "@noglobe/client";
import { signedInCustomer } from "./sign-in.js"; // yours: the customer of this request, or null
import { storage } from "./storage.js";

const DAY = 86_400; // seconds
const app = express();

// A customer opens the own statement: GET /statements/2026-12
app.get("/statements/:month", async (req, res) => {
  const customer = signedInCustomer(req);
  if (!customer) return res.sendStatus(401);
  if (!/^\d{4}-\d{2}$/.test(req.params.month)) return res.sendStatus(404);

  // The number comes from the sign-in, never from the address: nobody can ask for the file of others.
  const key = `${req.params.month.replace("-", "/")}/customer-${customer.id}.pdf`;
  if (!(await storage.exists("statements", key))) return res.sendStatus(404);

  const link = await storage.createLink("statements", key, 300, {
    downloadAs: `Statement ${req.params.month}.pdf`,
  });
  res.set("cache-control", "no-store").redirect(link);
});

// Another system hands in a finished PDF: PUT /internal/statements/2026-12/1842
app.put(
  "/internal/statements/:month/:id",
  (req, res, next) => (req.get("authorization") === `Bearer ${process.env.INTERNAL_TOKEN}` ? next() : res.sendStatus(401)),
  express.raw({ type: "application/pdf", limit: "20mb" }),
  async (req, res) => {
    const { month, id } = req.params;
    if (!/^\d{4}-\d{2}$/.test(month) || !/^\d+$/.test(id)) return res.sendStatus(404);
    if (!Buffer.isBuffer(req.body)) return res.status(415).send("send a PDF with the type application/pdf");
    const stored = await storage.upload("statements", `${month.replace("-", "/")}/customer-${id}.pdf`, req.body, {
      expiresIn: 90 * DAY,
    });
    res.status(201).json({ expiresAt: stored.expiresAt });
  },
);

// What the storage refused is not the fault of the visitor.
app.use((error, req, res, next) => {
  if (!(error instanceof NoglobeError)) return next(error);
  console.error("storage:", error.status, error.code, error.message, error.requestId);
  res.status(502).send("The file is not available at the moment.");
});

app.listen(process.env.PORT ?? 3000);
```

`INTERNAL_TOKEN` is a long random text that only the other system knows. The example was run with Express 5, which hands an
error in an `async` function to the last block. With Express 4 you have to pass it to `next` yourself.

### Next.js

This is for the App Router and was run with Next.js 16. Keep the storage in a file that only the server can import:

```ts
// lib/storage.ts
import "server-only";
import { NoglobeClient } from "@noglobe/client";

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

let client: NoglobeClient | undefined;

export function storage(): NoglobeClient {
  client ??= new NoglobeClient({
    endpoint: setting("NOGLOBE_ENDPOINT"),
    accessKey: setting("NOGLOBE_ACCESS_KEY"),
    secretKey: setting("NOGLOBE_SECRET_KEY"),
  });
  return client;
}
```

`import "server-only"` makes the build fail if a component for the browser imports this file by mistake.
**Never give these variables a name that begins with `NEXT_PUBLIC_`**: Next.js copies such values into the
code for the browser. The object is made at the first request, so that the build does not need the key.

The route sends a customer who is signed in to the file:

```ts
// app/statements/[month]/route.ts
import { NoglobeError } from "@noglobe/client";
import { signedInCustomer } from "@/lib/sign-in"; // yours: the customer of this request, or null
import { storage } from "@/lib/storage";

export async function GET(request: Request, { params }: { params: Promise<{ month: string }> }) {
  const customer = await signedInCustomer(request);
  if (!customer) return new Response("Please sign in.", { status: 401 });
  const { month } = await params;
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response("Not found.", { status: 404 });

  const key = `${month.replace("-", "/")}/customer-${customer.id}.pdf`;
  try {
    if (!(await storage().exists("statements", key))) return new Response("Not found.", { status: 404 });
    const link = await storage().createLink("statements", key, 300, { downloadAs: `Statement ${month}.pdf` });
    return new Response(null, { status: 302, headers: { location: link, "cache-control": "no-store" } });
  } catch (error) {
    if (!(error instanceof NoglobeError)) throw error;
    console.error("storage:", error.status, error.code, error.message, error.requestId);
    return new Response("The file is not available at the moment.", { status: 502 });
  }
}
```

In a page, an ordinary link is enough: `<a href="/statements/2026-12">December 2026</a>`. Do not use the
`Link` component of Next.js for it, which may load the address in advance.

To let customers send you files without passing them through Next.js, make a link for the upload in a
route in the same way: [a link to upload](Links.md#a-link-to-upload).

## What a link protects, and what it does not

- The bucket stays private. The link opens this one file and nothing else, and only until it ends.
- **Whoever has the link can open the file.** The library cannot know who that is. If the mail is
  forwarded, the link goes with it.
- The key and the file name can be read in the link. That is why the key has a customer number and no
  name.
- For very sensitive files, mail no link to the file at all: mail a link to your application, let the
  customer sign in, and make a link for a few minutes there.
- To end a link early, delete the file, or disable the access key, which ends all links made with it.
