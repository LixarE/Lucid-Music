export interface PlayerDownloadState {
  isDownloaded: boolean;
  isDownloading: boolean;
  isQueued: boolean;
  progress: number;
  onDownload: () => void;
}

export interface PlayerTimerState {
  isActive: boolean;
  remainingSeconds: number;
  stopAtEndOfTrack: boolean;
  onOpenModal: () => void;
}
