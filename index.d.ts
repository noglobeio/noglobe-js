import type { Calls } from "./calls.js";
export * from "./calls.js";

export interface Options {
  /** Such as "https://files.example.com". */
  endpoint: string;
  accessKey: string;
  secretKey: string;
  /** "us-east-1" unless the server is configured differently. */
  region?: string;
}

export interface ClientOptions extends Options {
  /** The address in links, if people reach the server under another one. */
  publicEndpoint?: string;
}

export interface UploadOptions {
  /** Without it, the ending of the key decides. */
  contentType?: string;
  metadata?: Record<string, string>;
  /** Seconds to keep the file, 60 to 315360000; then the server deletes it. */
  expiresIn?: number;
  /** false: fail with the code "PreconditionFailed" if the key exists. */
  overwrite?: boolean;
  /** Needed for a stream: its length in bytes. */
  size?: number;
}

export interface UploadFormOptions {
  /** The allowed key prefix; `${filename}` is appended for the uploaded file's name. */
  keyPrefix?: string;
  /** The largest upload in bytes. */
  maxBytes?: number;
  /** Seconds the form stays valid, 1 to 604800; 3600 by default. */
  expiresIn?: number;
  /** The required `Content-Type`. */
  contentType?: string;
  now?: Date;
}

export interface UploadForm {
  /** The form action, for `<form method=post enctype=multipart/form-data>`. */
  url: string;
  /** The hidden inputs to render before `<input type=file name=file>`. */
  fields: Record<string, string>;
}

/** Any web stream of bytes, also `Readable.toWeb()` of node:stream, which has a type of its own. */
export interface ByteStream {
  readonly locked: boolean;
  cancel(reason?: any): Promise<void>;
  getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> };
}

export interface UploadResult {
  etag: string;
  versionId: string | null;
  expiresAt: Date | null;
}

export interface ObjectInfo {
  size: number;
  contentType: string | null;
  etag: string;
  lastModified: Date;
  versionId: string | null;
  expiresAt: Date | null;
  metadata: Record<string, string>;
}

export interface ObjectEntry {
  key: string;
  size: number;
  etag: string;
  lastModified: Date;
}

/** The server refused a request. */
export class NoglobeError extends Error {
  /** The HTTP status; 0 for the code "Redirect", when an upload was answered with a redirect. */
  status: number;
  /** Stable code such as "NoSuchKey" or "AccessDenied". */
  code: string;
  requestId: string;
}

/** Files and links, for applications. */
export class NoglobeClient {
  constructor(options: ClientOptions);
  upload(bucket: string, key: string, data: string | ArrayBuffer | ArrayBufferView | Blob | ByteStream, options?: UploadOptions): Promise<UploadResult>;
  uploadFile(bucket: string, key: string, path: string, options?: UploadOptions): Promise<UploadResult>;
  /**
   * A signed HTML form for a browser to upload a file straight to `bucket`,
   * without this key reaching the browser. Put `url` and `fields` in
   * `<form action=url method=post enctype=multipart/form-data>` with the fields
   * as hidden inputs and `<input type=file name=file>` last.
   */
  createUploadForm(bucket: string, options?: UploadFormOptions): Promise<UploadForm>;
  /** The content: `.body` is a stream; or `.text()`, `.arrayBuffer()`, `.json()`. */
  download(bucket: string, key: string): Promise<Response>;
  /** Writes a file, which appears only when it is complete. */
  downloadFile(bucket: string, key: string, path: string): Promise<void>;
  getInfo(bucket: string, key: string): Promise<ObjectInfo>;
  exists(bucket: string, key: string): Promise<boolean>;
  /** Also succeeds if there is no such file. */
  delete(bucket: string, key: string): Promise<void>;
  /** Every file whose key begins with the prefix. */
  list(bucket: string, prefix?: string): AsyncGenerator<ObjectEntry>;
  /**
   * A link that opens this file for anybody who has it, without an account, for
   * so many seconds (at most 366 days). With `downloadAs`, browsers save the
   * file under that name.
   */
  createLink(bucket: string, key: string, expiresIn: number, options?: { downloadAs?: string; now?: Date }): Promise<string>;
  /** A link that takes a PUT with the content, again and again until it ends, for at most 7 days. */
  createUploadLink(bucket: string, key: string, expiresIn: number): Promise<string>;
}

export interface NoglobeAdmin extends Calls {}
/** Buckets, users, access keys, policies and the cluster. */
export class NoglobeAdmin {
  constructor(options: Options);
  /** Any other call of the management API. */
  request(method: string, path: string, options?: { query?: Record<string, unknown>; body?: unknown }): Promise<any>;
}
