import { create } from 'zustand';

interface ServerStatusState {
  isWakingUp: boolean;
  setWakingUp: (waking: boolean) => void;
}

export const useServerStatusStore = create<ServerStatusState>((set) => ({
  isWakingUp: false,
  setWakingUp: (isWakingUp) => set({ isWakingUp }),
}));
