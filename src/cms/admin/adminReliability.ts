import type { MediaAssetRecord } from '../schema.ts';

export interface AuditInsertResult {
  ok: boolean;
  skippedByDbTrigger?: boolean;
  error?: string;
}

export interface MediaDeleteResult {
  deletedFromDb: boolean;
  storageCleanupFailed: boolean;
  storageAlreadyMissing: boolean;
  warning?: string;
}

type LogFn = (
  level: 'info' | 'warn' | 'error',
  scope: string,
  event: string,
  meta?: Record<string, unknown>
) => void;

let dbTriggersOwnAudit = false;

export function resetAuditTriggerDetection(): void {
  dbTriggersOwnAudit = false;
}

/**
 * Checks Supabase's returned `{ error }` object instead of assuming insert errors throw.
 * Gracefully handles SQLSTATE 42501 when migration 0006 DB triggers own audit inserts,
 * and remembers that state for the current session so redundant INSERTs are skipped.
 */
export async function executeAuditInsert(params: {
  collection: string;
  action: string;
  insertFn: () => PromiseLike<{ error: { code?: string; message?: string } | null }>;
  onLog?: LogFn;
}): Promise<AuditInsertResult> {
  if (dbTriggersOwnAudit) {
    return { ok: false, skippedByDbTrigger: true };
  }
  try {
    const { error } = await params.insertFn();
    if (error) {
      if (error.code === '42501') {
        dbTriggersOwnAudit = true;
        params.onLog?.('info', 'admin-audit', 'client_audit_insert_disabled_by_db_triggers', {
          collection: params.collection,
          action: params.action,
        });
        return { ok: false, skippedByDbTrigger: true, error: error.message };
      }
      params.onLog?.('warn', 'admin-audit', 'audit_log_insert_failed', {
        collection: params.collection,
        action: params.action,
        code: error.code ?? 'unknown',
        error: error.message ?? 'Audit log insert rejected.',
      });
      return { ok: false, error: error.message ?? 'Audit log insert rejected.' };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    params.onLog?.('warn', 'admin-audit', 'audit_log_insert_failed', {
      collection: params.collection,
      action: params.action,
      error: message,
    });
    return { ok: false, error: message };
  }
}

function isMissingStorageError(message?: string): boolean {
  if (!message) return false;
  return /(not found|does not exist|no such|404|object not found)/i.test(message);
}

/**
 * Enforces safe media deletion ordering:
 *   1. Re-verify live references so stale client snapshots cannot orphan or break links.
 *   2. Delete DB metadata FIRST so DB errors never leave broken rows pointing to missing files.
 *   3. Remove the storage object and explicitly surface failures (never report silent success).
 */
export async function executeMediaDeletion(params: {
  asset: Pick<MediaAssetRecord, 'id' | 'title' | 'storageBucket' | 'storagePath'>;
  checkReferences: () => Promise<{ inUse: boolean; references: string[] }>;
  deleteDbRow: (assetId: string) => Promise<{ error: { message?: string } | null }>;
  removeStorageObject: (
    bucket: string,
    path: string
  ) => Promise<{ removedCount: number; error: { message?: string } | null }>;
  onLog?: LogFn;
}): Promise<MediaDeleteResult> {
  const { asset } = params;
  const refs = await params.checkReferences();
  if (refs.inUse) {
    throw new Error(
      `Safe delete blocked: asset is referenced by ${refs.references.join(', ')}. Unlink references first.`
    );
  }

  const { error: dbError } = await params.deleteDbRow(asset.id);
  if (dbError) {
    throw new Error(dbError.message ?? 'Unable to delete media metadata row.');
  }

  if (!asset.storageBucket || !asset.storagePath) {
    return {
      deletedFromDb: true,
      storageCleanupFailed: false,
      storageAlreadyMissing: false,
    };
  }

  let storageRes: { removedCount: number; error: { message?: string } | null };
  try {
    storageRes = await params.removeStorageObject(asset.storageBucket, asset.storagePath);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isMissingStorageError(message)) {
      return {
        deletedFromDb: true,
        storageCleanupFailed: false,
        storageAlreadyMissing: true,
      };
    }
    params.onLog?.('warn', 'admin-media', 'storage_cleanup_failed_after_db_delete', {
      assetId: asset.id,
      bucket: asset.storageBucket,
      path: asset.storagePath,
      error: message,
    });
    return {
      deletedFromDb: true,
      storageCleanupFailed: true,
      storageAlreadyMissing: false,
      warning: `Metadata for "${asset.title}" was deleted, but storage cleanup failed for ${asset.storageBucket}/${asset.storagePath}. Remove the orphaned object manually in Supabase Storage.`,
    };
  }

  if (storageRes.error) {
    if (isMissingStorageError(storageRes.error.message)) {
      return {
        deletedFromDb: true,
        storageCleanupFailed: false,
        storageAlreadyMissing: true,
      };
    }
    params.onLog?.('warn', 'admin-media', 'storage_cleanup_failed_after_db_delete', {
      assetId: asset.id,
      bucket: asset.storageBucket,
      path: asset.storagePath,
      error: storageRes.error.message ?? 'Storage remove failed.',
    });
    return {
      deletedFromDb: true,
      storageCleanupFailed: true,
      storageAlreadyMissing: false,
      warning: `Metadata for "${asset.title}" was deleted, but storage cleanup failed for ${asset.storageBucket}/${asset.storagePath}. Remove the orphaned object manually in Supabase Storage.`,
    };
  }

  if (storageRes.removedCount === 0) {
    return {
      deletedFromDb: true,
      storageCleanupFailed: false,
      storageAlreadyMissing: true,
    };
  }

  return {
    deletedFromDb: true,
    storageCleanupFailed: false,
    storageAlreadyMissing: false,
  };
}
