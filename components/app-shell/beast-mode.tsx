"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Easter egg: three quick taps on the Gatherer logo flip the app into Beast
 * Mode — a dark palette with the Gatherer blue swapped for #FF5F1F, an orange
 * logo and favicon, a short muted video pop-up, and the audio track playing
 * from the same instant. Three more taps revert to normal mode and stop it.
 *
 * The media is pre-trimmed in `public/beast/`: the video is 18s–38s of the
 * source with a fade to black baked in at the end, and the audio is 22.5s to
 * the end of the track at full volume from the first frame, with a fade out
 * over its final 3 seconds. The music outlasts the video pop-up, which removes
 * itself when the video ends; a second triple tap stops the music. No seeking
 * or runtime gain ramps are needed.
 */

const VIDEO_SRC = "/beast/beast-video.mp4";
const AUDIO_SRC = "/beast/beast-audio.mp3";
const BEAST_ICON_SRC = "/beast/icon-beast.png";

/** All three taps must land inside this window to count as an easter egg tap. */
const TAP_WINDOW_MS = 700;

const BeastModeActiveContext = createContext(false);

/** Whether Beast Mode's dark palette is on. False outside the app shell. */
export function useBeastModeActive(): boolean {
  return useContext(BeastModeActiveContext);
}

export function BeastModeProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  return (
    <BeastModeActiveContext.Provider value={active}>
      {children}
    </BeastModeActiveContext.Provider>
  );
}

export interface BeastMode {
  /** Dark palette is applied until the next triple tap or the next reload. */
  active: boolean;
  /** The video pop-up is on screen. */
  videoVisible: boolean;
  /** Call from every click on the logo. */
  onLogoTap: () => void;
  /** Hide the video pop-up when it ends; the music keeps playing. */
  endVideo: () => void;
}

export function useBeastMode(): BeastMode {
  const [active, setActive] = useState(false);
  const [videoVisible, setVideoVisible] = useState(false);
  const tapsRef = useRef<number[]>([]);
  const activatedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
  }, []);

  const activate = useCallback(() => {
    if (activatedRef.current) return;
    activatedRef.current = true;
    setActive(true);
    setVideoVisible(true);

    // Start the audio inside the click gesture: a play() from an effect would
    // be treated as autoplay and could be blocked. The video is muted, so its
    // autoplay needs no gesture. The clip already carries its own fade in/out.
    const audio = new Audio(AUDIO_SRC);
    audio.preload = "auto";
    audioRef.current = audio;
    void audio.play().catch(() => {
      // A blocked or failed audio track must not break the rest of the egg.
    });
  }, []);

  const deactivate = useCallback(() => {
    activatedRef.current = false;
    setActive(false);
    setVideoVisible(false);
    stopAudio();
  }, [stopAudio]);

  const onLogoTap = useCallback(() => {
    const now = performance.now();
    tapsRef.current = tapsRef.current.filter((at) => now - at < TAP_WINDOW_MS);
    tapsRef.current.push(now);
    if (tapsRef.current.length < 3) return;
    tapsRef.current = [];

    if (activatedRef.current) {
      deactivate();
    } else {
      activate();
    }
  }, [activate, deactivate]);

  const endVideo = useCallback(() => setVideoVisible(false), []);

  useEffect(() => {
    const root = document.documentElement;
    if (!active) {
      root.classList.remove("beast");
      return;
    }

    root.classList.add("beast");

    // Recolor the browser-tab icon for as long as Beast Mode is on.
    const iconLinks = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'),
    );
    const originalHrefs = iconLinks.map((link) => link.href);
    iconLinks.forEach((link) => {
      link.href = BEAST_ICON_SRC;
    });

    return () => {
      root.classList.remove("beast");
      iconLinks.forEach((link, index) => {
        link.href = originalHrefs[index] ?? link.href;
      });
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, [active]);

  return { active, videoVisible, onLogoTap, endVideo };
}

interface BeastModeVideoProps {
  /** The video ended (or failed): hide it and keep the music going. */
  onEnded: () => void;
}

/** The floating, silent video window. Sized well under a full screen. */
export function BeastModeVideo({ onEnded }: BeastModeVideoProps) {
  return (
    <div
      role="dialog"
      aria-label="Beast Mode"
      className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center p-4"
    >
      <div className="animate-in fade-in zoom-in-95 pointer-events-auto w-[min(94vw,56rem)] overflow-hidden rounded-xl border border-[#ff5f1f]/40 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.75),0_0_48px_rgba(255,95,31,0.22)] duration-300">
        <div className="relative aspect-video">
          <video
            src={VIDEO_SRC}
            autoPlay
            muted
            playsInline
            onEnded={onEnded}
            onError={onEnded}
            className="h-full w-full object-cover"
          />
        </div>
      </div>
    </div>
  );
}
