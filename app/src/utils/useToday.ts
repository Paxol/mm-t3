import { useSyncExternalStore } from "react";
import dayjs from "dayjs";

// The day can end while the app is in the background
function onReturnToApp(callback: () => void) {
  window.addEventListener("focus", callback);
  document.addEventListener("visibilitychange", callback);
  return () => {
    window.removeEventListener("focus", callback);
    document.removeEventListener("visibilitychange", callback);
  };
}

const today = () => dayjs().format("YYYY-MM-DD");

/** Today as YYYY-MM-DD, kept up to date while the app stays open. */
export const useToday = () => useSyncExternalStore(onReturnToApp, today, today);
