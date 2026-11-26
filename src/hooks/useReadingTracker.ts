import { useEffect, useRef } from 'react';
import { recordReadingTime } from '../db/repository';

const FLUSH_INTERVAL_MS = 30_000;
const IDLE_TIMEOUT_MS = 120_000;

export function useReadingTracker(bookId: string, isTtsPlaying: boolean): void {
  const isTtsPlayingRef = useRef(isTtsPlaying);
  isTtsPlayingRef.current = isTtsPlaying;

  useEffect(() => {
    if (!bookId) return;

    let activeSeconds = 0;
    let lastInteraction = Date.now();

    const markActivity = () => {
      lastInteraction = Date.now();
    };

    const tickInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const idleMs = Date.now() - lastInteraction;
      if (idleMs < IDLE_TIMEOUT_MS || isTtsPlayingRef.current) {
        activeSeconds += 1;
      }
    }, 1000);

    const flush = () => {
      if (activeSeconds <= 0) return;
      const delta = activeSeconds;
      activeSeconds = 0;
      void recordReadingTime(bookId, delta);
    };

    const flushInterval = window.setInterval(flush, FLUSH_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      } else {
        markActivity();
      }
    };

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('wheel', markActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(tickInterval);
      window.clearInterval(flushInterval);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('wheel', markActivity);
      document.removeEventListener('visibilitychange', handleVisibility);
      flush();
    };
  }, [bookId]);
}
