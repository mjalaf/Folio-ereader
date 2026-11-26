import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Copy,
  Folder,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  ensureFolderPath,
  getBookFileBuffer,
  importBookFile,
  updateBookMetadata,
} from '../../db/repository';
import { getFolderPath } from '../../lib/folderTree';
import { formatFileSize } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import {
  clearStoredAccessToken,
  computeDriveSyncDiff,
  createDriveFolder,
  downloadDriveFileBuffer,
  downloadServerDriveFileBuffer,
  DriveAuthError,
  ensureDriveFolderPath,
  extractDriveFolderId,
  fetchServerDriveStatus,
  getDriveFolderInfo,
  getServerDriveFolderInfo,
  getStoredAccessToken,
  getUploadMetaForBook,
  isOriginSupportedByGoogleOAuth,
  listDriveFolderBooks,
  listDriveSubfolders,
  listServerDriveFolderBooks,
  listServerDriveFolders,
  loadGoogleDriveConfig,
  requestGoogleAccessToken,
  saveGoogleDriveConfig,
  uploadBookToDrive,
  uploadBookToServerDrive,
  type DriveFolderSummary,
  type ServerDriveStatus,
} from '../../lib/googleDrive';
import type {
  BookRecord,
  CollectionRecord,
  DriveFileItem,
  GoogleDriveConfig,
} from '../../types/epub';

interface GoogleDriveModalProps {
  open: boolean;
  books: BookRecord[];
  collections: CollectionRecord[];
  onRefreshLibrary: () => Promise<void>;
  onConfigChanged?: (hasFolder: boolean) => void;
  onClose: () => void;
}

export function GoogleDriveModal({
  open,
  books,
  collections,
  onRefreshLibrary,
  onConfigChanged,
  onClose,
}: GoogleDriveModalProps) {
  const { t } = useI18n();
  const [config, setConfig] = useState<GoogleDriveConfig>(loadGoogleDriveConfig);
  const [clientIdDraft, setClientIdDraft] = useState(
    () => loadGoogleDriveConfig().clientId,
  );
  const [serverStatus, setServerStatus] = useState<ServerDriveStatus | null>(null);
  const [authMode, setAuthMode] = useState<'server' | 'oauth'>('oauth');
  const [isCheckingServer, setIsCheckingServer] = useState(false);

  const [token, setToken] = useState<string | null>(getStoredAccessToken);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'origin' | 'email' | null>(null);

  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderStack, setFolderStack] = useState<DriveFolderSummary[]>([
    { id: 'root', name: 'Mi unidad' },
  ]);
  const [subfolders, setSubfolders] = useState<DriveFolderSummary[]>([]);
  const [folderSearch, setFolderSearch] = useState('');
  const [folderUrlInput, setFolderUrlInput] = useState('');
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [activeItemKey, setActiveItemKey] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const originSupported = isOriginSupportedByGoogleOAuth(currentOrigin);

  const persistConfig = useCallback(
    (next: GoogleDriveConfig) => {
      setConfig(next);
      saveGoogleDriveConfig(next);
      onConfigChanged?.(Boolean(next.folderId));
    },
    [onConfigChanged],
  );

  const handleDriveError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (err instanceof DriveAuthError) {
      setToken(null);
      setError(err.message);
      return;
    }
    setError(err instanceof Error ? err.message : fallback);
  }, []);

  const refreshDriveFiles = useCallback(
    async (
      activeToken: string | null,
      folderId: string,
      modeOverride?: 'server' | 'oauth',
    ) => {
      const effectiveMode = modeOverride ?? authMode;
      setIsLoadingFiles(true);
      setError(null);
      try {
        const files =
          effectiveMode === 'server'
            ? await listServerDriveFolderBooks(folderId)
            : activeToken
              ? await listDriveFolderBooks(activeToken, folderId)
              : [];
        setDriveFiles(files);
      } catch (err) {
        handleDriveError(err, 'No se pudo listar la carpeta de Google Drive.');
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [authMode, handleDriveError],
  );

  const loadSubfolders = useCallback(
    async (
      activeToken: string | null,
      parentId: string,
      query?: string,
      modeOverride?: 'server' | 'oauth',
    ) => {
      const effectiveMode = modeOverride ?? authMode;
      setIsLoadingFolders(true);
      setError(null);
      try {
        const list =
          effectiveMode === 'server'
            ? await listServerDriveFolders(parentId, query)
            : activeToken
              ? await listDriveSubfolders(activeToken, parentId, query)
              : [];
        setSubfolders(list);
      } catch (err) {
        handleDriveError(err, 'No se pudieron cargar las carpetas de Drive.');
      } finally {
        setIsLoadingFolders(false);
      }
    },
    [authMode, handleDriveError],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const loaded = loadGoogleDriveConfig();
    setConfig(loaded);
    setClientIdDraft(loaded.clientId);
    const activeToken = getStoredAccessToken();
    setToken(activeToken);
    setError(null);
    setInfo(null);
    setIsCheckingServer(true);

    void (async () => {
      try {
        const status = await fetchServerDriveStatus();
        if (cancelled) return;
        setServerStatus(status);

        if (status.configured) {
          setAuthMode('server');
          if (loaded.folderId) {
            setPickingFolder(false);
            await refreshDriveFiles(null, loaded.folderId, 'server');
          } else {
            setPickingFolder(true);
            setFolderStack([{ id: 'shared', name: 'Carpetas compartidas' }]);
            await loadSubfolders(null, 'shared', undefined, 'server');
          }
          return;
        }

        setAuthMode('oauth');
        if (activeToken && loaded.folderId) {
          setPickingFolder(false);
          await refreshDriveFiles(activeToken, loaded.folderId, 'oauth');
        } else if (activeToken) {
          setPickingFolder(true);
          setFolderStack([{ id: 'root', name: 'Mi unidad' }]);
          await loadSubfolders(activeToken, 'root', undefined, 'oauth');
        }
      } finally {
        if (!cancelled) {
          setIsCheckingServer(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, loadSubfolders, refreshDriveFiles]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !bulkProgress && !activeItemKey) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, bulkProgress, activeItemKey, onClose]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const syncDiff = useMemo(
    () => computeDriveSyncDiff(driveFiles, books),
    [driveFiles, books],
  );

  if (!open) return null;

  const isAuthenticated =
    authMode === 'server'
      ? Boolean(serverStatus?.configured)
      : Boolean(token);

  const handleCopyText = async (text: string, key: 'origin' | 'email') => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const handleSwitchMode = async (nextMode: 'server' | 'oauth') => {
    setError(null);
    setInfo(null);
    setAuthMode(nextMode);
    if (nextMode === 'server') {
      if (config.folderId) {
        setPickingFolder(false);
        await refreshDriveFiles(null, config.folderId, 'server');
      } else {
        setPickingFolder(true);
        setFolderStack([{ id: 'shared', name: 'Carpetas compartidas' }]);
        await loadSubfolders(null, 'shared', undefined, 'server');
      }
    } else {
      setDriveFiles([]);
      setSubfolders([]);
      if (token && config.folderId) {
        setPickingFolder(false);
        await refreshDriveFiles(token, config.folderId, 'oauth');
      } else if (token) {
        setPickingFolder(true);
        setFolderStack([{ id: 'root', name: 'Mi unidad' }]);
        await loadSubfolders(token, 'root', undefined, 'oauth');
      }
    }
  };

  const handleConnect = async () => {
    const trimmed = clientIdDraft.trim();
    if (!trimmed) {
      setError('Ingresa tu OAuth Client ID de Google Cloud primero.');
      return;
    }
    const nextCfg = { ...config, clientId: trimmed };
    persistConfig(nextCfg);
    setIsConnecting(true);
    setError(null);
    setInfo(null);
    try {
      const accessToken = await requestGoogleAccessToken(trimmed, 'select_account');
      setToken(accessToken);
      if (nextCfg.folderId) {
        setPickingFolder(false);
        await refreshDriveFiles(accessToken, nextCfg.folderId, 'oauth');
      } else {
        setPickingFolder(true);
        setFolderStack([{ id: 'root', name: 'Mi unidad' }]);
        await loadSubfolders(accessToken, 'root', undefined, 'oauth');
      }
    } catch (err) {
      handleDriveError(err, 'No se pudo conectar con Google Drive.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    abortRef.current?.abort();
    clearStoredAccessToken();
    setToken(null);
    setDriveFiles([]);
    setSubfolders([]);
    setInfo('Sesión desconectada.');
  };

  const handleSelectFolder = async (folder: DriveFolderSummary) => {
    persistConfig({
      ...config,
      clientId: clientIdDraft.trim() || config.clientId,
      folderId: folder.id,
      folderName: folder.name,
    });
    setPickingFolder(false);
    setInfo(`Carpeta "${folder.name}" vinculada.`);
    if (isAuthenticated) {
      await refreshDriveFiles(token, folder.id);
    }
  };

  const handleApplyFolderUrlOrId = async () => {
    if (!isAuthenticated) return;
    const id = extractDriveFolderId(folderUrlInput);
    if (!id) {
      setError('Pega una URL de carpeta de Google Drive o un ID válido.');
      return;
    }
    setIsLoadingFolders(true);
    setError(null);
    try {
      const folder =
        authMode === 'server'
          ? await getServerDriveFolderInfo(id)
          : await getDriveFolderInfo(token!, id);
      setFolderUrlInput('');
      await handleSelectFolder(folder);
    } catch (err) {
      handleDriveError(err, 'No se pudo acceder a esa carpeta.');
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const handleCreateFolioFolder = async () => {
    if (authMode !== 'oauth' || !token) return;
    const parent = folderStack[folderStack.length - 1]?.id ?? 'root';
    setIsCreatingFolder(true);
    setError(null);
    try {
      const created = await createDriveFolder(token, 'Folio Libros', parent);
      await handleSelectFolder(created);
    } catch (err) {
      handleDriveError(err, 'No se pudo crear la carpeta en Google Drive.');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const downloadSingleFile = async (
    file: DriveFileItem,
    signal?: AbortSignal,
  ) => {
    if (!isAuthenticated) return;
    const buffer =
      authMode === 'server'
        ? await downloadServerDriveFileBuffer(file.id, signal)
        : await downloadDriveFileBuffer(token!, file.id, signal);

    let targetFolderIds: string[] | undefined;
    if (file.relativePath && file.relativePath.length > 0) {
      const targetFolder = await ensureFolderPath(file.relativePath);
      if (targetFolder) {
        targetFolderIds = [targetFolder.id];
      }
    }
    await importBookFile({
      name: file.name,
      buffer,
      driveFileId: file.id,
      collectionIds: targetFolderIds,
    });
  };

  const getBookFolderSegments = (book: BookRecord): string[] => {
    const firstFolderId = book.collectionIds?.[0];
    if (!firstFolderId) return [];
    return getFolderPath(collections, firstFolderId).map((c) => c.name);
  };

  const uploadSingleBook = async (
    book: BookRecord,
    signal?: AbortSignal,
    driveFolderCache?: Map<string, string>,
  ): Promise<DriveFileItem | null> => {
    if (!isAuthenticated || !config.folderId) return null;
    const buffer = await getBookFileBuffer(book.id);
    if (!buffer) {
      throw new Error(`No se encontró el archivo local de "${book.title}".`);
    }
    const { uploadName, mimeType } = getUploadMetaForBook(book);
    const pathSegments = getBookFolderSegments(book);

    if (authMode === 'server') {
      const created = await uploadBookToServerDrive(
        config.folderId,
        uploadName,
        mimeType,
        buffer,
        pathSegments,
        signal,
      );
      await updateBookMetadata(book.id, { driveFileId: created.id });
      return created;
    }

    const activeToken = token!;
    const targetFolderId =
      pathSegments.length > 0
        ? await ensureDriveFolderPath(
            activeToken,
            config.folderId,
            pathSegments,
            driveFolderCache,
            signal,
          )
        : config.folderId;

    const created = await uploadBookToDrive(
      activeToken,
      targetFolderId,
      uploadName,
      mimeType,
      buffer,
      signal,
    );
    await updateBookMetadata(book.id, { driveFileId: created.id });
    return {
      ...created,
      relativePath: pathSegments,
    };
  };

  const handleDownloadOne = async (file: DriveFileItem) => {
    setActiveItemKey(file.id);
    setError(null);
    setInfo(null);
    try {
      await downloadSingleFile(file);
      await onRefreshLibrary();
      setInfo(`"${file.name}" importado a tu biblioteca.`);
    } catch (err) {
      handleDriveError(err, `No se pudo importar "${file.name}".`);
    } finally {
      setActiveItemKey(null);
    }
  };

  const handleUploadOne = async (book: BookRecord) => {
    if (!isAuthenticated || !config.folderId) return;
    setActiveItemKey(book.id);
    setError(null);
    setInfo(null);
    try {
      const uploaded = await uploadSingleBook(book);
      if (uploaded) {
        setDriveFiles((prev) => [...prev, uploaded]);
      }
      await onRefreshLibrary();
      setInfo(`"${book.title}" subido a Google Drive.`);
    } catch (err) {
      handleDriveError(err, `No se pudo subir "${book.title}".`);
    } finally {
      setActiveItemKey(null);
    }
  };

  const handleSyncAll = async () => {
    if (!isAuthenticated || !config.folderId) return;
    const includeUploads = authMode === 'oauth';
    const total =
      syncDiff.toDownload.length +
      (includeUploads ? syncDiff.toUpload.length : 0);
    if (total === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setInfo(null);
    let done = 0;
    let downloadedCount = 0;
    let uploadedCount = 0;
    const newlyUploaded: DriveFileItem[] = [];

    try {
      for (const file of syncDiff.toDownload) {
        if (controller.signal.aborted) break;
        setBulkProgress({
          done,
          total,
          label: `Descargando ${file.name}...`,
        });
        await downloadSingleFile(file, controller.signal);
        downloadedCount += 1;
        done += 1;
      }

      if (includeUploads) {
        const driveFolderCache = new Map<string, string>();
        for (const book of syncDiff.toUpload) {
          if (controller.signal.aborted) break;
          setBulkProgress({
            done,
            total,
            label: `Subiendo ${book.title}...`,
          });
          const uploaded = await uploadSingleBook(
            book,
            controller.signal,
            driveFolderCache,
          );
          if (uploaded) newlyUploaded.push(uploaded);
          uploadedCount += 1;
          done += 1;
        }
      }

      if (newlyUploaded.length > 0) {
        setDriveFiles((prev) => [...prev, ...newlyUploaded]);
      }
      await onRefreshLibrary();

      if (!controller.signal.aborted) {
        setInfo(
          includeUploads
            ? `Sincronización completa: ${downloadedCount} descargado(s), ${uploadedCount} subido(s).`
            : `${downloadedCount} libro(s) descargado(s) desde Google Drive.`,
        );
      }
    } catch (err) {
      await onRefreshLibrary();
      handleDriveError(err, 'Ocurrió un error durante la sincronización.');
    } finally {
      setBulkProgress(null);
    }
  };

  const pendingSyncTotal =
    authMode === 'server'
      ? syncDiff.toDownload.length
      : syncDiff.toDownload.length + syncDiff.toUpload.length;

  const rootFolderItem: DriveFolderSummary =
    authMode === 'server'
      ? { id: 'shared', name: 'Carpetas compartidas' }
      : { id: 'root', name: 'Mi unidad' };
  const currentParent = folderStack[folderStack.length - 1] ?? rootFolderItem;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={() => !bulkProgress && !activeItemKey && onClose()}
    >
      <div
        className="folio-pop-in folio-scroll max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--reader-surface-elevated)',
          borderColor: 'var(--reader-border)',
          color: 'var(--reader-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'var(--reader-pill)',
                color: 'var(--reader-accent)',
              }}
            >
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 id="gdrive-modal-title" className="text-base font-semibold">
                Google Drive
              </h2>
              <p
                className="text-xs"
                style={{ color: 'var(--reader-text-muted)' }}
              >
                {t('drive.subtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(bulkProgress || activeItemKey)}
            onClick={onClose}
            aria-label="Cerrar Google Drive"
            className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Estado de conexión: Cuenta de servicio del servidor o OAuth de navegador */}
        {isCheckingServer && !serverStatus ? (
          <div
            className="mb-4 flex items-center gap-2 rounded-xl border p-3.5 text-xs"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
            <span>{t('drive.checkingServer')}</span>
          </div>
        ) : authMode === 'server' && serverStatus?.configured ? (
          <section
            className="mb-4 rounded-xl border p-3.5"
            style={{
              backgroundColor: 'var(--reader-pill)',
              borderColor: 'var(--reader-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-semibold">
                  {t('drive.saConnected')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleSwitchMode('oauth')}
                className="text-[11px] font-medium hover:underline"
                style={{ color: 'var(--reader-accent)' }}
              >
                {t('drive.useBrowserOauth')}
              </button>
            </div>

            {serverStatus.clientEmail && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span style={{ color: 'var(--reader-text-muted)' }}>
                  {t('drive.shareWith')}
                </span>
                <code className="rounded bg-black/10 px-2 py-0.5 font-mono text-[11px] select-all dark:bg-white/10">
                  {serverStatus.clientEmail}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(serverStatus.clientEmail!, 'email')
                  }
                  className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium hover:opacity-85"
                  style={{
                    backgroundColor: 'var(--reader-surface-elevated)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  {copiedKey === 'email' ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === 'email'
                    ? t('common.copied')
                    : t('drive.copyEmail')}
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Aviso si se accede desde IP HTTP local */}
            {!originSupported && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <div>
                  <p className="font-semibold">
                    {t('drive.oauthWarningTitle')}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {t('drive.oauthWarningBody', { origin: currentOrigin })}
                  </p>
                </div>
              </div>
            )}

            {/* Configuración Client ID y Conexión */}
            <section
              className="mb-4 rounded-xl border p-3.5"
              style={{
                backgroundColor: 'var(--reader-pill)',
                borderColor: 'var(--reader-border)',
              }}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {token
                    ? t('drive.connectedLabel')
                    : t('drive.connectLabel')}
                </span>
                <div className="flex items-center gap-3">
                  {serverStatus?.configured && (
                    <button
                      type="button"
                      onClick={() => void handleSwitchMode('server')}
                      className="text-[11px] font-medium hover:underline"
                      style={{ color: 'var(--reader-accent)' }}
                    >
                      {t('drive.useServerSa')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowGuide((g) => !g)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--reader-accent)' }}
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    {showGuide ? t('drive.hideGuide') : t('drive.showGuide')}
                  </button>
                </div>
              </div>

              {showGuide && (
                <div
                  className="mb-3 rounded-xl border p-3 text-[11px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--reader-surface-elevated)',
                    borderColor: 'var(--reader-border)',
                  }}
                >
                  <ol className="list-decimal space-y-1 pl-4">
                    <li>
                      Entra a <strong>Google Cloud Console</strong> → crea o
                      elige un proyecto y habilita{' '}
                      <strong>Google Drive API</strong>.
                    </li>
                    <li>
                      En <strong>Pantalla de consentimiento de OAuth</strong>{' '}
                      (tipo Externo, modo Prueba) añádete como usuario de
                      prueba.
                    </li>
                    <li>
                      En{' '}
                      <strong>
                        Credenciales → ID de cliente OAuth → Aplicación web
                      </strong>
                      , añade este origen autorizado en JavaScript:
                      <div className="mt-1 flex items-center gap-1.5">
                        <code className="rounded bg-black/10 px-2 py-0.5 dark:bg-white/10">
                          {currentOrigin}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(currentOrigin, 'origin')
                          }
                          className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px]"
                          style={{ borderColor: 'var(--reader-border)' }}
                        >
                          {copiedKey === 'origin' ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === 'origin' ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    </li>
                    <li>
                      Copia el <strong>Client ID</strong> (termina en{' '}
                      <code>.apps.googleusercontent.com</code>) y pégalo abajo.
                    </li>
                  </ol>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={clientIdDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClientIdDraft(val);
                    persistConfig({ ...config, clientId: val.trim() });
                  }}
                  placeholder="xxxx-yyyy.apps.googleusercontent.com"
                  aria-label="Google OAuth Client ID"
                  className="flex-1 rounded-xl border px-3 py-1.5 text-xs focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                  style={{
                    backgroundColor: 'var(--reader-surface-elevated)',
                    borderColor: 'var(--reader-border)',
                    color: 'var(--reader-text)',
                  }}
                />

                {token ? (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--reader-surface-elevated)',
                      borderColor: 'var(--reader-border)',
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t('drive.disconnectBtn')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isConnecting || !clientIdDraft.trim()}
                    onClick={() => void handleConnect()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-92 disabled:opacity-55"
                    style={{ backgroundColor: 'var(--reader-accent)' }}
                  >
                    {isConnecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Cloud className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isConnecting
                        ? t('drive.connecting')
                        : t('drive.connectBtn')}
                    </span>
                  </button>
                )}
              </div>
            </section>
          </>
        )}

        {error && (
          <p className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}

        {info && (
          <p className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            {info}
          </p>
        )}

        {/* Selector de carpeta o vista de sincronización */}
        {isAuthenticated && (
          <>
            {pickingFolder || !config.folderId ? (
              <section
                className="rounded-xl border p-3.5"
                style={{ borderColor: 'var(--reader-border)' }}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 text-xs">
                    {folderStack.map((item, idx) => (
                      <span key={item.id} className="inline-flex items-center gap-1">
                        {idx > 0 && <ChevronRight className="h-3 w-3 opacity-50" />}
                        <button
                          type="button"
                          onClick={() => {
                            const nextStack = folderStack.slice(0, idx + 1);
                            setFolderStack(nextStack);
                            setFolderSearch('');
                            void loadSubfolders(token, item.id);
                          }}
                          className={`rounded px-1.5 py-0.5 hover:bg-black/5 dark:hover:bg-white/10 ${
                            idx === folderStack.length - 1 ? 'font-semibold' : 'opacity-75'
                          }`}
                        >
                          {item.name}
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {authMode === 'oauth' && (
                      <button
                        type="button"
                        disabled={isCreatingFolder}
                        onClick={() => void handleCreateFolioFolder()}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
                        style={{
                          backgroundColor: 'var(--reader-pill)',
                          borderColor: 'var(--reader-border)',
                        }}
                      >
                        {isCreatingFolder ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <FolderPlus className="h-3 w-3" />
                        )}
                        {t('drive.createFolioFolder')}
                      </button>
                    )}

                    {currentParent.id !== 'root' &&
                      currentParent.id !== 'shared' && (
                        <button
                          type="button"
                          onClick={() => void handleSelectFolder(currentParent)}
                          className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                          style={{ backgroundColor: 'var(--reader-accent)' }}
                        >
                          {t('drive.useThisFolder')}
                        </button>
                      )}
                  </div>
                </div>

                {/* Buscar carpeta o pegar enlace */}
                <div className="mb-3 grid gap-2 sm:grid-cols-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadSubfolders(token, currentParent.id, folderSearch);
                    }}
                    className="relative"
                  >
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                      style={{ color: 'var(--reader-text-muted)' }}
                    />
                    <input
                      type="search"
                      value={folderSearch}
                      onChange={(e) => setFolderSearch(e.target.value)}
                      placeholder={t('drive.searchFolderPlaceholder')}
                      className="w-full rounded-xl border py-1.5 pr-3 pl-8 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--reader-pill)',
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text)',
                      }}
                    />
                  </form>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={folderUrlInput}
                      onChange={(e) => setFolderUrlInput(e.target.value)}
                      placeholder={t('drive.pasteLinkPlaceholder')}
                      className="min-w-0 flex-1 rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--reader-pill)',
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text)',
                      }}
                    />
                    <button
                      type="button"
                      disabled={!folderUrlInput.trim() || isLoadingFolders}
                      onClick={() => void handleApplyFolderUrlOrId()}
                      className="rounded-xl border px-2.5 py-1.5 text-xs font-medium hover:opacity-85 disabled:opacity-45"
                      style={{ borderColor: 'var(--reader-border)' }}
                    >
                      {t('common.open')}
                    </button>
                  </div>
                </div>

                {/* Lista de subcarpetas */}
                <div className="folio-scroll max-h-56 space-y-1 overflow-y-auto">
                  {isLoadingFolders ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs opacity-75">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t('drive.loadingFolders')}</span>
                    </div>
                  ) : subfolders.length === 0 ? (
                    <p
                      className="py-6 text-center text-xs"
                      style={{ color: 'var(--reader-text-muted)' }}
                    >
                      {authMode === 'server' && currentParent.id === 'shared'
                        ? t('drive.noSharedFolders')
                        : t('drive.noSubfolders')}
                    </p>
                  ) : (
                    subfolders.map((folder) => (
                      <div
                        key={folder.id}
                        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFolderStack((prev) => [...prev, folder]);
                            setFolderSearch('');
                            void loadSubfolders(token, folder.id);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <Folder className="h-4 w-4 shrink-0 text-amber-500" />
                          <span className="truncate font-medium">
                            {folder.name}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSelectFolder(folder)}
                          className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:opacity-85"
                          style={{
                            backgroundColor: 'var(--reader-pill)',
                            borderColor: 'var(--reader-border)',
                          }}
                        >
                          {t('drive.selectBtn')}
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {config.folderId && (
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setPickingFolder(false)}
                      className="text-xs font-medium opacity-75 hover:opacity-100"
                    >
                      {t('drive.backToFolder', {
                        name: config.folderName ?? t('drive.linkedFolderFallback'),
                      })}
                    </button>
                  </div>
                )}
              </section>
            ) : (
              <div className="space-y-4">
                {/* Carpeta vinculada y botón Sincronizar todo */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                  style={{ borderColor: 'var(--reader-border)' }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FolderOpen className="h-5 w-5 shrink-0 text-amber-500" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">
                        {config.folderName || t('drive.linkedFolderFallback')}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setPickingFolder(true);
                          const initialStack =
                            authMode === 'server'
                              ? [{ id: 'shared', name: t('drive.sharedFoldersRoot') }]
                              : [{ id: 'root', name: t('drive.myDriveRoot') }];
                          setFolderStack(initialStack);
                          void loadSubfolders(token, initialStack[0].id);
                        }}
                        className="text-[11px] font-medium hover:underline"
                        style={{ color: 'var(--reader-accent)' }}
                      >
                        {t('drive.changeFolder')}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isLoadingFiles || Boolean(bulkProgress)}
                      onClick={() =>
                        config.folderId &&
                        void refreshDriveFiles(token, config.folderId)
                      }
                      title={t('common.refresh')}
                      className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium hover:opacity-85 disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--reader-pill)',
                        borderColor: 'var(--reader-border)',
                      }}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          isLoadingFiles ? 'animate-spin' : ''
                        }`}
                      />
                      {t('common.refresh')}
                    </button>

                    {bulkProgress ? (
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {t('common.cancel')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          pendingSyncTotal === 0 ||
                          isLoadingFiles ||
                          Boolean(activeItemKey)
                        }
                        onClick={() => void handleSyncAll()}
                        className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-92 disabled:opacity-45"
                        style={{ backgroundColor: 'var(--reader-accent)' }}
                      >
                        {authMode === 'server' ? (
                          <ArrowDownToLine className="h-3.5 w-3.5" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {authMode === 'server'
                            ? t('cloud.downloadPendingBtn', {
                                count: pendingSyncTotal,
                              })
                            : t('drive.syncAllBtn', {
                                count: pendingSyncTotal,
                              })}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {bulkProgress && (
                  <div
                    className="rounded-xl border p-3"
                    style={{ borderColor: 'var(--reader-border)' }}
                  >
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="truncate font-medium">
                        {bulkProgress.label}
                      </span>
                      <span className="tabular-nums opacity-75">
                        {bulkProgress.done}/{bulkProgress.total}
                      </span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--reader-pill)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round(
                            (bulkProgress.done / Math.max(1, bulkProgress.total)) *
                              100,
                          )}%`,
                          backgroundColor: 'var(--reader-accent)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* 1. En Google Drive por descargar */}
                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                    <ArrowDownToLine className="h-3.5 w-3.5 text-amber-500" />
                    <span>
                      {t('drive.availableInDrive', {
                        count: syncDiff.toDownload.length,
                      })}
                    </span>
                  </h3>
                  {syncDiff.toDownload.length === 0 ? (
                    <p
                      className="rounded-xl border px-3 py-2.5 text-[11px]"
                      style={{
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text-muted)',
                      }}
                    >
                      {t('drive.noneToDownload')}
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {syncDiff.toDownload.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs"
                          style={{ borderColor: 'var(--reader-border)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{file.name}</p>
                            <p
                              className="truncate text-[10px]"
                              style={{ color: 'var(--reader-text-muted)' }}
                            >
                              {file.relativePath && file.relativePath.length > 0
                                ? `📁 ${file.relativePath.join(' / ')} · `
                                : ''}
                              {formatFileSize(file.size)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(activeItemKey || bulkProgress)}
                            onClick={() => void handleDownloadOne(file)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                            style={{ backgroundColor: 'var(--reader-accent)' }}
                          >
                            {activeItemKey === file.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ArrowDownToLine className="h-3 w-3" />
                            )}
                            {t('drive.importBtn')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* 2. Locales pendientes de subir */}
                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                    <ArrowUpFromLine className="h-3.5 w-3.5 text-sky-500" />
                    <span>
                      {t('drive.onlyInFolio', {
                        count: syncDiff.toUpload.length,
                      })}
                    </span>
                  </h3>
                  {authMode === 'server' && syncDiff.toUpload.length > 0 && (
                    <p
                      className="mb-2 text-[11px]"
                      style={{ color: 'var(--reader-text-muted)' }}
                    >
                      {t('drive.saUploadHint')}
                    </p>
                  )}
                  {syncDiff.toUpload.length === 0 ? (
                    <p
                      className="rounded-xl border px-3 py-2.5 text-[11px]"
                      style={{
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text-muted)',
                      }}
                    >
                      {t('drive.allUploaded')}
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {syncDiff.toUpload.map((book) => (
                        <li
                          key={book.id}
                          className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs"
                          style={{ borderColor: 'var(--reader-border)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{book.title}</p>
                            <p
                              className="truncate text-[10px]"
                              style={{ color: 'var(--reader-text-muted)' }}
                            >
                              {getBookFolderSegments(book).length > 0
                                ? `📁 ${getBookFolderSegments(book).join(' / ')} · `
                                : ''}
                              {book.fileName} · {formatFileSize(book.fileSize)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(activeItemKey || bulkProgress)}
                            onClick={() => void handleUploadOne(book)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold hover:opacity-85 disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--reader-pill)',
                              borderColor: 'var(--reader-border)',
                            }}
                          >
                            {activeItemKey === book.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <ArrowUpFromLine className="h-3 w-3" />
                            )}
                            {t('drive.uploadBtn')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* 3. Sincronizados */}
                {syncDiff.synced.length > 0 && (
                  <div>
                    <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      <span>
                        {t('drive.syncedHeader', {
                          count: syncDiff.synced.length,
                        })}
                      </span>
                    </h3>
                    <div
                      className="rounded-xl border px-3 py-2 text-[11px]"
                      style={{
                        borderColor: 'var(--reader-border)',
                        color: 'var(--reader-text-muted)',
                      }}
                    >
                      {syncDiff.synced.map((s) => s.local.title).join(' · ')}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
