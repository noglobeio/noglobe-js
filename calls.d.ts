// Written by clients/generate.mjs from docs/api/openapi.json.
export type Error = { error: string; message: string };
export type Session = { status: "ok" | "mfa_required" | "mfa_enrollment_required"; user: string; csrf_token: string };
export type SessionInfo = { user: string; is_root: boolean; permissions: Array<string>; status: "ok" | "mfa_required" | "mfa_enrollment_required"; mfa_enrolled: boolean; has_password: boolean; csrf_token: string; expires_at_unix: number; idle_timeout_secs: number };
export type AccessKey = { access_key_id: string; owner: string; status: "active" | "inactive"; created_at: number; expires_at: number | null; service_account: boolean; description: string };
export type NewAccessKey = AccessKey & { secret_key: string };
export type User = { name: string; is_root: boolean; status: "active" | "disabled"; created_at: number; mfa_enabled: boolean; groups: Array<string>; policies: Array<string>; locked: boolean; password_set: boolean };
export type UserDetail = User & { is_self: boolean; can_manage: boolean; session_count: number; access_keys: Array<AccessKey> };
export type Group = { name: string; created_at: number; members: Array<string>; policies: Array<string> };
export type Bucket = { name: string; created_at: number; objects: number; bytes: number; has_policy: boolean; public: "all" | "some" | null };
export type Link = { id: string; key: string; by: string; created_at: number; expires_at: number; download: boolean; address: string | null };
export type LifecycleRule = { id: string; enabled: boolean; prefix: string; larger_than?: number | null; smaller_than?: number | null; expire_days?: number | null; expire_date?: number | null; expire_markers?: boolean; noncurrent_days?: number | null; noncurrent_keep?: number | null; abort_days?: number | null; tags?: Record<string, string> };
export type CorsRule = { id?: string; origins: Array<string>; methods: Array<string>; headers?: Array<string>; expose?: Array<string>; max_age?: number | null };
export type Queue = { waiting: number; lost: number; error?: string | null; since?: number | null; syncing?: boolean };
export type NotificationRule = { id: string; target: string; events: Array<string>; prefix?: string; suffix?: string; queue?: Queue };
export type ReplicationRule = { id: string; enabled: boolean; target: string; bucket: string; prefix?: string; deletes?: boolean; existing?: boolean; queue?: Queue };
export type Target = { name: string; kind: "webhook" | "s3"; url: string; region: string; access_key: string; has_secret: boolean; ca: string; buckets: Array<string> };
export type DiskCheck = { started_at: number | null; finished_at: number | null; chunks: number; bytes: number; replaced: number; lost: number; lost_objects: Array<string>; stopped: string | null };
export type ObjectVersion = { id: string; latest: boolean; marker: boolean; size: number | null; etag: string | null; modified: number; legal_hold: boolean; retention: unknown };
export type Provider = { id?: string; display_name: string; enabled: boolean; issuer: string; client_id: string; client_secret?: string; scopes: Array<string>; username_claim: string; groups_claim?: string | null; group_mappings?: Record<string, Array<string>>; default_groups?: Array<string>; create_users: boolean; remove_client_secret?: boolean };
export type Cluster = { mode: "standalone" | "distributed"; node: number; leader: number | null; voters: { total: number; online: number; needed: number }; nodes: Array<{ id: number; address: string | null; role: "leader" | "follower" | "joining" | "not a member"; online: boolean; this: boolean }>; disks: Array<{ id: string; node: number | null; status: "online" | "missing" | "lost"; in_use: boolean; size_bytes: number | null; free_bytes: number | null; accepts_data: boolean | null }>; repair: { queued: number; more: boolean }; scrub: { days: number; disks: Record<string, DiskCheck> }; rebalance: { running: boolean; started_at: number | null; finished_at: number | null; checked: number; moved: number; bytes: number; failed: number; waiting: string | null } };

export interface Calls {
  /** Begin two-factor enrollment */
  startMfaEnrollment(args?: { current_password?: string }): Promise<{ secret: string; otpauth_uri: string; enrollment_token: string }>;
  /** Confirm two-factor enrollment */
  finishMfaEnrollment(args: { enrollment_token: string; code: string }): Promise<{ status: string; recovery_codes: Array<string> }>;
  /** Who is signed in, and what they may administer */
  getSession(): Promise<SessionInfo>;
  /** Change your password */
  changePassword(args: { current_password: string; new_password: string }): Promise<any>;
  /** Providers offered on the sign-in page */
  listSignInProviders(): Promise<any>;
  /** List buckets */
  listBuckets(): Promise<{ buckets: Array<Bucket>; can_create: boolean }>;
  /** Create a bucket */
  createBucket(args: { name: string; versioning?: boolean; object_lock?: boolean; encryption?: boolean }): Promise<any>;
  /** Details of a bucket */
  getBucket(bucket: string): Promise<any>;
  /** Delete an empty bucket */
  deleteBucket(bucket: string): Promise<any>;
  /** Read the bucket policy */
  getBucketPolicy(bucket: string): Promise<{ document: string | null }>;
  /** Replace the bucket policy */
  putBucketPolicy(bucket: string, args: { document: string }): Promise<any>;
  /** Remove the bucket policy */
  deleteBucketPolicy(bucket: string): Promise<any>;
  /** Turn versioning on or suspend it */
  setBucketVersioning(bucket: string, args: { enabled: boolean }): Promise<any>;
  /** Encrypt new objects on disk */
  setBucketEncryption(bucket: string, args: { enabled: boolean }): Promise<any>;
  /** Turn object lock on, or change the default retention */
  setBucketObjectLock(bucket: string, args: { default: unknown }): Promise<any>;
  /** Read the lifecycle rules */
  getBucketLifecycle(bucket: string): Promise<{ rules: Array<LifecycleRule> }>;
  /** Replace the lifecycle rules; an empty list removes them */
  putBucketLifecycle(bucket: string, args: { rules: Array<LifecycleRule> }): Promise<any>;
  /** Replace the tags of a bucket */
  putBucketTags(bucket: string, args: { tags: Record<string, string> }): Promise<any>;
  /** Replace the rules for web pages of other origins; an empty list removes them */
  putBucketCors(bucket: string, args: { rules: Array<CorsRule> }): Promise<any>;
  /** Read the notification rules and what waits to be sent */
  getBucketNotifications(bucket: string): Promise<{ rules: Array<NotificationRule>; targets: Array<string> }>;
  /** Replace the notification rules; the field queue is ignored */
  putBucketNotifications(bucket: string, args: { rules: Array<NotificationRule> }): Promise<any>;
  /** Read the replication rules and what waits to be sent */
  getBucketReplication(bucket: string): Promise<{ rules: Array<ReplicationRule>; targets: Array<string> }>;
  /** Replace the replication rules; the field queue is ignored */
  putBucketReplication(bucket: string, args: { rules: Array<ReplicationRule> }): Promise<any>;
  /** Copy all objects again that the other side does not have */
  syncBucketReplication(bucket: string, args: { id: string }): Promise<any>;
  /** List web hooks and S3 servers */
  listTargets(): Promise<{ targets: Array<Target> }>;
  /** Add a web hook or an S3 server */
  createTarget(args: { name: string; kind: "webhook" | "s3"; url: string; region?: string; access_key?: string; secret?: string; ca?: string }): Promise<any>;
  /** Change a target */
  putTarget(target: string, args: { kind: "webhook" | "s3"; url: string; region?: string; access_key?: string; secret?: string; ca?: string }): Promise<any>;
  /** Remove a target that no bucket uses */
  deleteTarget(target: string): Promise<any>;
  /** Try to reach a target with its credentials */
  testTarget(target: string): Promise<{ ok: boolean; message: string }>;
  /** Replace the tags of an object */
  putObjectTags(bucket: string, args: { key: string; tags: Record<string, string> }): Promise<any>;
  /** Versions of one object, newest first */
  listObjectVersions(bucket: string, args: { key: string }): Promise<{ versions: Array<ObjectVersion>; more: boolean }>;
  /** Make a version the current one, or delete it for good */
  changeObjectVersion(bucket: string, args: { key: string; id: string; action: "restore" | "delete" }): Promise<any>;
  /** Objects hidden by a delete marker */
  listDeletedObjects(bucket: string, args?: { prefix?: string; after?: string }): Promise<{ entries: Array<{ key: string; id: string; deleted_at: number }>; next: string | null }>;
  /** Bring a deleted object back */
  undeleteObject(bucket: string, args: { key: string; id: string }): Promise<any>;
  /** List one folder level */
  listObjects(bucket: string, args?: { prefix?: string; after?: string }): Promise<any>;
  /** What people without an account can read */
  getSharing(bucket: string, args?: { key?: string }): Promise<{ enabled: boolean; base: string | null; public: Array<{ path: string; address: string; by: string; at: number }>; links: Array<Link>; can_publish_all: boolean }>;
  /** Make an object, a folder or the bucket public or private */
  setPublic(bucket: string, args: { path: string; public: boolean }): Promise<{ address: string }>;
  /** Create a link to an object */
  createLink(bucket: string, args: { key: string; seconds: number; download: boolean }): Promise<Link>;
  /** End a link */
  endLink(bucket: string, args: { id: string }): Promise<any>;
  /** Details of an object */
  getObjectDetails(bucket: string, args: { key: string }): Promise<any>;
  /** Upload an object (the body is its content) */
  putObject(bucket: string, args: { key: string; overwrite?: boolean }, data: Exclude<BodyInit, ReadableStream>): Promise<{ etag: string }>;
  /** Download an object */
  getObject(bucket: string, args: { key: string; version?: string }): Promise<Response>;
  /** Delete keys or a whole prefix, up to 500 objects per call */
  deleteObjects(bucket: string, args?: { keys?: Array<string>; prefix?: string }): Promise<any>;
  /** Unfinished multipart uploads */
  listUploads(bucket: string): Promise<any>;
  /** Begin to upload a large object in parts */
  beginUpload(bucket: string, args: { key: string; content_type?: string; overwrite?: boolean }): Promise<{ id: string }>;
  /** Abort a multipart upload */
  abortUpload(bucket: string, args: { key: string; id: string }): Promise<any>;
  /** Upload one part (the body is its content): 5 MiB to 5 GiB, the last may be smaller */
  uploadPart(bucket: string, args: { key: string; id: string; part: number }, data: Exclude<BodyInit, ReadableStream>): Promise<{ etag: string }>;
  /** Make an object of the parts */
  completeUpload(bucket: string, args: { key: string; id: string; parts: Array<{ part: number; etag: string }>; overwrite?: boolean }): Promise<{ etag: string }>;
  /** List users */
  listUsers(): Promise<{ users: Array<User> }>;
  /** Create a user */
  createUser(args: { name: string; password?: string; policies?: Array<string>; groups?: Array<string> }): Promise<any>;
  /** Details of a user */
  getUser(user: string): Promise<UserDetail>;
  /** Delete a user */
  deleteUser(user: string): Promise<any>;
  /** Enable or disable a user */
  setUserStatus(user: string, args: { status: "active" | "disabled" }): Promise<any>;
  /** Set a user's password */
  setUserPassword(user: string, args: { password: string }): Promise<any>;
  /** Remove a user's second factor */
  resetUserMfa(user: string): Promise<any>;
  /** Attach a policy */
  attachUserPolicy(user: string, args: { policy: string }): Promise<any>;
  /** Detach a policy */
  detachUserPolicy(user: string, policy: string): Promise<any>;
  /** Open sessions of a user */
  listUserSessions(user: string): Promise<any>;
  /** End a session */
  endSession(session_id: string): Promise<any>;
  /** List a user's access keys */
  listUserKeys(user: string): Promise<{ access_keys: Array<AccessKey> }>;
  /** Create an access key or service account */
  createKey(user: string, args?: { description?: string; expires_in_days?: number; policy?: string }): Promise<NewAccessKey>;
  /** Enable or disable a key */
  setKeyStatus(key_id: string, args: { status: "active" | "inactive" }): Promise<any>;
  /** Delete a key */
  deleteKey(key_id: string): Promise<any>;
  /** List groups */
  listGroups(): Promise<{ groups: Array<Group> }>;
  /** Create a group */
  createGroup(args: { name: string }): Promise<any>;
  /** Details of a group */
  getGroup(group: string): Promise<Group>;
  /** Delete a group */
  deleteGroup(group: string): Promise<any>;
  /** Add a member */
  addGroupMember(group: string, args: { user: string }): Promise<any>;
  /** Remove a member */
  removeGroupMember(group: string, user: string): Promise<any>;
  /** Attach a policy */
  attachGroupPolicy(group: string, args: { policy: string }): Promise<any>;
  /** Detach a policy */
  detachGroupPolicy(group: string, policy: string): Promise<any>;
  /** List policies */
  listPolicies(): Promise<any>;
  /** Create or change a policy */
  putPolicy(args: { name: string; document: string }): Promise<any>;
  /** A policy with its versions */
  getPolicy(policy: string): Promise<any>;
  /** Delete a policy */
  deletePolicy(policy: string): Promise<any>;
  /** Check a document without saving */
  checkPolicy(args: { document: string }): Promise<{ valid: boolean; path?: string; message?: string }>;
  /** Known actions, conditions and operators */
  getPolicyCatalogue(): Promise<any>;
  /** Would this request be allowed? */
  simulate(args: { user: string; action: string; resource: string; context?: Record<string, Array<string>> }): Promise<{ allowed: boolean; reason: string; matched: Array<Record<string, unknown>> }>;
  /** List providers */
  listIdentityProviders(): Promise<any>;
  /** Add a provider */
  createIdentityProvider(args: { display_name: string; enabled: boolean; issuer: string; client_id: string; scopes: Array<string>; username_claim: string; create_users: boolean; id?: string; client_secret?: string; groups_claim?: string | null; group_mappings?: Record<string, Array<string>>; default_groups?: Array<string>; remove_client_secret?: boolean }): Promise<any>;
  /** A provider */
  getIdentityProvider(provider: string): Promise<Provider>;
  /** Change a provider */
  putIdentityProvider(provider: string, args: { display_name: string; enabled: boolean; issuer: string; client_id: string; scopes: Array<string>; username_claim: string; create_users: boolean; id?: string; client_secret?: string; groups_claim?: string | null; group_mappings?: Record<string, Array<string>>; default_groups?: Array<string>; remove_client_secret?: boolean }): Promise<any>;
  /** Remove a provider */
  deleteIdentityProvider(provider: string): Promise<any>;
  /** Read a provider's configuration */
  testIdentityProvider(args: { issuer: string }): Promise<any>;
  /** Findings for the security center */
  getSecurityOverview(): Promise<any>;
  /** Every access key */
  listAllKeys(): Promise<{ keys: Array<AccessKey> }>;
  /** Every open session */
  listAllSessions(): Promise<any>;
  /** Version and disks of this node */
  getSystemInfo(): Promise<any>;
  /** Nodes, disks and repairs */
  getCluster(): Promise<Cluster>;
  /** Declare a missing disk lost */
  declareDiskLost(args: { disk_id: string }): Promise<any>;
  /** Remove a stopped node */
  removeNode(node: string): Promise<any>;
  /** Check all stored data now */
  checkDisks(): Promise<any>;
  /** Start or stop moving data to disks and nodes that were added */
  rebalance(args: { running: boolean }): Promise<any>;
}
