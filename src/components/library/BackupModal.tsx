import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Archive,
  Download,
  FileJson,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  exportFullLibraryZip,
  exportLightweightBackup,
  importBackupFile,
} from '../../lib/backup';
import { useI18n } from '../../lib/i18n';
import type { BackupImportSummary } from '../../types/epub';

interface BackupModalProps {
  open: boolean;
  onRestored: () => Promise<void>;
  onClose: () => void;
}

export function BackupModal({ open, onRestored, onClose }: BackupModalProps) {
  const { t } = useI18n();
  const [busyAction, setBusyAction] = useState<'json' | 'zip' | 'import' | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<BackupImportSummary | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSummary(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busyAction, onClose]);

  if (!open) return null;

  const handleExportJson = async () => {
    setBusyAction('json');
    setError(null);
    try {
      await exportLightweightBackup();
    } catch {
      setError('No se pudo exportar el respaldo JSON.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportZip = async () => {
    setBusyAction('zip');
    setError(null);
    try {
      await exportFullLibraryZip();
    } catch {
      setError('No se pudo generar el archivo ZIP de la biblioteca.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusyAction('import');
    setError(null);
    setSummary(null);
    try {
      const result = await importBackupFile(file);
      setSummary(result);
      await onRestored();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo importar el archivo de respaldo.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={() => !busyAction && onClose()}
    >
      <div
        className="folio-pop-in w-full max-w-md rounded-2xl border p-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 id="backup-modal-title" className="text-base font-semibold">
              {t('backup.title')}
            </h2>
            <p
              className="text-xs"
              style={{ color: 'var(--reader-text-muted)' }}
            >
              {t('backup.subtitle')}
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleExportJson()}
            className="flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition-colors hover:opacity-85 disabled:opacity-55"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-3">
              <FileJson className="h-5 w-5 text-amber-500" />
              <div>
                <p className="text-xs font-semibold">
                  {t('backup.jsonTitle')}
                </p>
                <p
                  className="text-[11px]"
                  style={{ color: 'var(--reader-text-muted)' }}
                >
                  {t('backup.jsonDesc')}
                </p>
              </div>
            </div>
            {busyAction === 'json' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 opacity-70" />
            )}
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleExportZip()}
            className="flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition-colors hover:opacity-85 disabled:opacity-55"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex items-center gap-3">
              <Archive className="h-5 w-5 text-amber-500" />
              <div>
                <p className="text-xs font-semibold">
                  {t('backup.zipTitle')}
                </p>
                <p
                  className="text-[11px]"
                  style={{ color: 'var(--reader-text-muted)' }}
                >
                  {t('backup.zipDesc')}
                </p>
              </div>
            </div>
            {busyAction === 'zip' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 opacity-70" />
            )}
          </button>

          <input
            ref={inputRef}
            type="file"
            accept=".json,.zip"
            onChange={(e) => void handleImportChange(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-92 disabled:opacity-55"
            style={{ backgroundColor: 'var(--reader-accent)' }}
          >
            {busyAction === 'import' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            <span>
              {busyAction === 'import'
                ? t('backup.restoring')
                : t('backup.restoreBtn')}
            </span>
          </button>
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}

        {summary && (
          <div
            className="mt-3 rounded-xl border p-3 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <p className="font-semibold text-emerald-600 dark:text-emerald-400">
              {t('backup.restoredOk')}
            </p>
            <ul className="mt-1 space-y-0.5 text-[11px] opacity-85">
              <li>{t('backup.added', { count: summary.booksAdded })}</li>
              <li>{t('backup.updated', { count: summary.booksUpdated })}</li>
              <li>{t('backup.bookmarks', { count: summary.bookmarksImported })}</li>
              <li>{t('backup.highlights', { count: summary.highlightsImported })}</li>
              <li>{t('backup.collections', { count: summary.collectionsImported })}</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
