import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryNotice } from './useLibrary';
import {
  ensureFolderPath,
  importBookFile,
  migrateCloudStateToLocalBook,
} from '../db/repository';
import {
  openCloudFileInMemory,
  type CloudBookSession,
} from '../lib/cloudReader';
import {
  fetchServerDriveStatus,
  getStoredAccessToken,
  listDriveFolderContents,
  listServerDriveFolderContents,
  listServerDriveFolders,
  loadGoogleDriveConfig,
  saveGoogleDriveConfig,
  downloadDriveFileBuffer,
  downloadServerDriveFileBuffer,
  type DriveFolderSummary,
  type ServerDriveStatus,
} from '../lib/googleDrive';
import type {
  BookRecord,
  DriveFileItem,
  DriveFolderItem,
} from '../types/epub';

interface UseCloudLibraryOptions {
  onRefreshLibrary: () => Promise<void>;
  onNotice?: (notice: LibraryNotice) => void;
}

export function useCloudLibrary({
  onRefreshLibrary,
  onNotice,
}: UseCloudLibraryOptions) {
  const [mode, setMode] = useState<'server' | 'oauth' | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerDriveStatus | null>(
    null,
  );
  const [folderId, setFolderId] = useState<string | null>(
    () => loadGoogleDriveConfig().folderId,
  );
  const [folderName, setFolderName] = useState<string | null>(
    () => loadGoogleDriveConfig().folderName,
  );
  const [availableRootFolders, setAvailableRootFolders] = useState<
    DriveFolderSummary[]
  >([]);
  const [cloudFiles, setCloudFiles] = useState<DriveFileItem[]>([]);
  const [cloudFolders, setCloudFolders] = useState<DriveFolderItem[]>([]);
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [openingIds, setOpeningIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const mountedRef = useRef(true);
  const bulkAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      bulkAbortRef.current?.abort();
    };
  }, []);

  const refreshCloud = useCallback(async () => {
    const cfg = loadGoogleDriveConfig();
    const oauthToken = getStoredAccessToken();

    setIsLoadingCloud(true);
    setCloudError(null);

    try {
      const status = await fetchServerDriveStatus();
      if (!mountedRef.current) return;
      setServerStatus(status);

      const effectiveMode: 'server' | 'oauth' | null = status.configured
        ? 'server'
        : oauthToken
          ? 'oauth'
          : null;
      setMode(effectiveMode);

      let targetId = cfg.folderId;
      let targetName = cfg.folderName;

      if (effectiveMode === 'server') {
        try {
          const shared = await listServerDriveFolders('shared');
          if (!mountedRef.current) return;
          setAvailableRootFolders(shared);

          // Si no hay carpeta elegida aún y existe exactamente 1 carpeta compartida, vincularla automáticamente
          if (!targetId && shared.length === 1) {
            targetId = shared[0].id;
            targetName = shared[0].name;
            saveGoogleDriveConfig({
              ...cfg,
              folderId: targetId,
              folderName: targetName,
            });
          }
        } catch {
          // Seguir si targetId ya está fijado por enlace/ID
        }
      } else {
        setAvailableRootFolders([]);
      }

      setFolderId(targetId);
      setFolderName(targetName);

      if (!effectiveMode || !targetId) {
        setCloudFiles([]);
        setCloudFolders([]);
        return;
      }

      const scan =
        effectiveMode === 'server'
          ? await listServerDriveFolderContents(targetId)
          : await listDriveFolderContents(oauthToken!, targetId);

      if (!mountedRef.current) return;
      setCloudFiles(scan.files);
      setCloudFolders(scan.folders);
    } catch (err) {
      if (!mountedRef.current) return;
      setCloudError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el contenido de Google Drive.',
      );
    } finally {
      if (mountedRef.current) {
        setIsLoadingCloud(false);
      }
    }
  }, []);

  useEffect(() => {
    void refreshCloud();
  }, [refreshCloud]);

  const selectCloudFolder = useCallback(
    async (folder: DriveFolderSummary) => {
      const cfg = loadGoogleDriveConfig();
      saveGoogleDriveConfig({
        ...cfg,
        folderId: folder.id,
        folderName: folder.name,
      });
      setFolderId(folder.id);
      setFolderName(folder.name);
      await refreshCloud();
    },
    [refreshCloud],
  );

  const openCloudFile = useCallback(
    async (
      file: DriveFileItem,
      signal?: AbortSignal,
    ): Promise<CloudBookSession | null> => {
      const oauthToken = getStoredAccessToken();
      const effectiveMode =
        mode ??
        (serverStatus?.configured ? 'server' : oauthToken ? 'oauth' : null);

      if (!effectiveMode) {
        throw new Error('Google Drive no está conectado.');
      }

      setOpeningIds((prev) => {
        const next = new Set(prev);
        next.add(file.id);
        return next;
      });

      try {
        return await openCloudFileInMemory(file, {
          mode: effectiveMode,
          oauthToken,
          signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : `No se pudo abrir "${file.name}" desde la nube.`;
        onNotice?.({ type: 'error', text: message });
        return null;
      } finally {
        if (mountedRef.current) {
          setOpeningIds((prev) => {
            const next = new Set(prev);
            next.delete(file.id);
            return next;
          });
        }
      }
    },
    [mode, serverStatus, onNotice],
  );

  const downloadCloudFile = useCallback(
    async (
      file: DriveFileItem,
      signal?: AbortSignal,
      options?: { skipRefresh?: boolean; silent?: boolean },
    ): Promise<BookRecord | null> => {
      const oauthToken = getStoredAccessToken();
      const effectiveMode =
        mode ??
        (serverStatus?.configured ? 'server' : oauthToken ? 'oauth' : null);

      if (!effectiveMode) {
        throw new Error('Google Drive no está conectado.');
      }

      setDownloadingIds((prev) => {
        const next = new Set(prev);
        next.add(file.id);
        return next;
      });

      try {
        const buffer =
          effectiveMode === 'server'
            ? await downloadServerDriveFileBuffer(file.id, signal)
            : await downloadDriveFileBuffer(oauthToken!, file.id, signal);

        let collectionIds: string[] | undefined;
        if (file.relativePath && file.relativePath.length > 0) {
          const targetFolder = await ensureFolderPath(file.relativePath);
          if (targetFolder) {
            collectionIds = [targetFolder.id];
          }
        }

        const { book } = await importBookFile({
          name: file.name,
          buffer,
          driveFileId: file.id,
          collectionIds,
        });

        const migratedBook = await migrateCloudStateToLocalBook(file.id, book);

        if (!options?.skipRefresh) {
          await onRefreshLibrary();
        }
        if (!options?.silent) {
          onNotice?.({
            type: 'info',
            text: `"${migratedBook.title}" importado a tu biblioteca local.`,
          });
        }
        return migratedBook;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : `No se pudo descargar "${file.name}".`;
        onNotice?.({ type: 'error', text: message });
        throw err;
      } finally {
        if (mountedRef.current) {
          setDownloadingIds((prev) => {
            const next = new Set(prev);
            next.delete(file.id);
            return next;
          });
        }
      }
    },
    [mode, serverStatus, onRefreshLibrary, onNotice],
  );

  const downloadCloudFilesBatch = useCallback(
    async (files: DriveFileItem[]): Promise<number> => {
      if (files.length === 0) return 0;

      bulkAbortRef.current?.abort();
      const controller = new AbortController();
      bulkAbortRef.current = controller;

      let downloaded = 0;
      try {
        for (const file of files) {
          if (controller.signal.aborted) break;
          setBulkProgress({
            done: downloaded,
            total: files.length,
            label: file.name,
          });
          await downloadCloudFile(file, controller.signal, {
            skipRefresh: true,
            silent: true,
          });
          downloaded += 1;
        }
        await onRefreshLibrary();
        if (!controller.signal.aborted && downloaded > 0) {
          onNotice?.({
            type: 'info',
            text: `${downloaded} libro(s) descargado(s) desde la nube.`,
          });
        }
        return downloaded;
      } finally {
        if (mountedRef.current) {
          setBulkProgress(null);
        }
      }
    },
    [downloadCloudFile, onRefreshLibrary, onNotice],
  );

  const cancelBulkDownload = useCallback(() => {
    bulkAbortRef.current?.abort();
  }, []);

  return {
    mode,
    serverStatus,
    folderId,
    folderName,
    availableRootFolders,
    cloudFiles,
    cloudFolders,
    isLoadingCloud,
    cloudError,
    downloadingIds,
    openingIds,
    bulkProgress,
    refreshCloud,
    selectCloudFolder,
    openCloudFile,
    downloadCloudFile,
    downloadCloudFilesBatch,
    cancelBulkDownload,
  };
}
