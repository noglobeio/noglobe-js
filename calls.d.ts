// Written by clients/generate.mjs from docs/api/openapi.json.
export type Error = { error: string; message: string };
export type Session = { status: "ok" | "mfa_required" | "mfa_enrollment_required"; user: string; csrf_token: string };
export type AccessKey = { access_key_id: string; owner: string; status: "active" | "inactive"; created_at: number; expires_at: number | null; service_account: boolean; description: string };
export type NewAccessKey = AccessKey & { secret_key: string };
export type User = { name: string; is_root: boolean; status: "active" | "disabled"; created_at: number; mfa_enabled: boolean; groups: Array<string>; policies: Array<string>; locked: boolean; password_set: boolean };
export type Group = { name: string; created_at: number; members: Array<string>; policies: Array<string> };
export type Bucket = { name: string; created_at: number; objects: number; bytes: number; has_policy: boolean };
export type LifecycleRule = { id: string; enabled: boolean; prefix: string; larger_than?: number | null; smaller_than?: number | null; expire_days?: number | null; expire_date?: number | null; expire_markers?: boolean; noncurrent_days?: number | null; noncurrent_keep?: number | null; abort_days?: number | null };
export type ObjectVersion = { id: string; latest: boolean; marker: boolean; size: number | null; etag: string | null; modified: number; legal_hold: boolean; retention: unknown };
export type Provider = { id?: string; display_name: string; enabled: boolean; issuer: string; client_id: string; client_secret?: string; scopes: Array<string>; username_claim: string; groups_claim?: string | null; group_mappings?: Record<string, Array<string>>; default_groups?: Array<string>; create_users: boolean; remove_client_secret?: boolean };
export type Cluster = { mode: "standalone" | "distributed"; node: number; leader: number | null; voters: { total: number; online: number; needed: number }; nodes: Array<{ id: number; address: string | null; role: "leader" | "follower" | "joining" | "not a member"; online: boolean; this: boolean }>; disks: Array<{ id: string; node: number | null; status: "online" | "missing" | "lost"; in_use: boolean }>; repair: { queued: number; more: boolean } };

export interface Calls {
  /** Begin two-factor enrollment */
  startMfaEnrollment(args?: { current_password?: string }): Promise<{ secret: string; otpauth_uri: string; enrollment_token: string }>;
  /** Confirm two-factor enrollment */
  finishMfaEnrollment(args: { enrollment_token: string; code: string }): Promise<{ status: string; recovery_codes: Array<string> }>;
  /** Who is signed in */
  getSession(): Promise<any>;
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
  /** Abort a multipart upload */
  abortUpload(bucket: string, args: { key: string; id: string }): Promise<any>;
  /** List users */
  listUsers(): Promise<{ users: Array<User> }>;
  /** Create a user */
  createUser(args: { name: string; password?: string; policies?: Array<string>; groups?: Array<string> }): Promise<any>;
  /** Details of a user */
  getUser(user: string): Promise<User>;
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
}
