/** The dashboard's entrance plays once per browser tab session. */
const KEY = "levyr-intro-seen";

/** Longer than the last `intro-rise` to finish, delay included. */
const INTRO_MS = 1200;

/** Runs before first paint, so a reload does not start the entrance again. */
export const INTRO_SEEN_SCRIPT = `try{if(sessionStorage.getItem("${KEY}"))document.documentElement.dataset.introSeen=""}catch{}`;

/** Call once the dashboard is on screen. */
export function rememberIntro() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Storage is blocked: the attribute below still covers this page load.
  }
  // Marked late, as marking it now would cut the running entrance short.
  window.setTimeout(() => {
    document.documentElement.dataset.introSeen = "";
  }, INTRO_MS);
}
