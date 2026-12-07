"use client";

import { useEffect, useRef } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useQuery } from "@tanstack/react-query";
import { getTokens } from "@/lib/api";
import { STOCK_TOKENS } from "@/lib/chain";
import { formatPrice } from "@/lib/format";
import type { TokenStatus } from "@/lib/types";
import { SceneStage } from "./SceneStage";
import { Preloader } from "./Preloader";
import { OverlayChrome } from "./Overlay";
import { HomeFooter } from "./HomeFooter";
import { useLabsStore, type TickerCard } from "./store";

gsap.registerPlugin(ScrollTrigger);

const DEFAULT_BLURB = ["STOCK TOKEN.", "SET YOUR PRICE AND", "LET AGENTS HAGGLE."];

const BLURB: Record<string, string[]> = {
  AAPL: ["APPLE STOCK TOKEN.", "SET YOUR PRICE AND", "LET AGENTS HAGGLE."],
  NVDA: ["NVIDIA STOCK TOKEN.", "YOUR LIMIT STAYS", "SEALED."],
  TSLA: ["TESLA STOCK TOKEN.", "SIGN ONLY THE PRICE", "YOU LIKE."],
  SPY: ["S&P 500 STOCK TOKEN.", "SETTLED IN ONE", "TRANSACTION."],
  QQQ: ["NASDAQ 100 TOKEN.", "PRIVATE AGENTS MATCH", "FAIR DEPTH."],
  MSFT: ["MICROSOFT TOKEN.", "ZERO ORDER BOOK", "LEAKAGE."],
  GOOGL: ["ALPHABET TOKEN.", "SEALED RESERVE", "NEGOTIATION."],
  AMZN: ["AMAZON STOCK TOKEN.", "AUTOMATED BILATERAL", "CLEARING."],
  META: ["META STOCK TOKEN.", "NON-CUSTODIAL", "EIP-712 SETTLEMENT."],
  SPCX: ["SPACEX STOCK TOKEN.", "PRIVATE PRE-MARKET", "ALLOCATION."],
  ANT: ["ANTHROPIC TOKEN.", "SEALED-BID AI EQUITY", "ACCESS."],
};

/** English data-age label for the market cards. */
function ageLabelEn(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "no feed";
  if (seconds < 0) return "just now";
  if (seconds < 60) return `${Math.round(seconds)}s ago`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${minutes.toFixed(minutes < 10 ? 1 : 0)}m ago`;
  const hours = minutes / 60;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h ago`;
  return `${(hours / 24).toFixed(1)}d ago`;
}

function statusBadge(token: TokenStatus | undefined): string | null {
  if (!token) return null;
  if (token.halted) return "HALTED";
  if (token.tokenPaused) return "PAUSED";
  if (token.multiplierChanged) return "MULT CHANGE";
  return null;
}

export function Landing() {
  const sceneStarted = useLabsStore((state) => state.sceneStarted);
  const bgAudio = useRef<HTMLAudioElement | null>(null);
  const glassAudio = useRef<HTMLAudioElement | null>(null);

  // Reference prices for all Stock Token cards. A failed request leaves the cards
  // in their "no feed" state rather than showing a stale or invented number.
  const { data: tokens } = useQuery({
    queryKey: ["tokens"],
    queryFn: getTokens,
    refetchInterval: 60_000,
    retry: false,
  });

  useEffect(() => {
    const byTicker = new Map((tokens?.tokens ?? []).map((token) => [token.ticker, token]));
    const cards: TickerCard[] = STOCK_TOKENS.map(({ ticker }) => {
      const token = byTicker.get(ticker);
      return {
        ticker,
        blurb: BLURB[ticker] ?? DEFAULT_BLURB,
        price: token?.priceUsdg ? formatPrice(token.priceUsdg) : null,
        age: ageLabelEn(token?.priceAgeSeconds),
        status: statusBadge(token),
      };
    });
    useLabsStore.getState().setTickers(cards);
  }, [tokens]);

  // The original stylesheet targets body.index-page-body for several rules.
  useEffect(() => {
    document.body.classList.add("index-page-body");
    document.documentElement.classList.add("labs-html");
    return () => {
      document.body.classList.remove("index-page-body");
      document.documentElement.classList.remove("labs-html");
    };
  }, []);

  // Lenis replaces Nuxt's GSAP ScrollSmoother (same feel, free plugin).
  useEffect(() => {
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);

    // Hold scroll locked through the zoom-in and until the visitor completes
    // Click and hold (or until the WebGL error fallback marks progressFinished).
    const root = document.documentElement;
    const body = document.body;
    let released = false;
    const lock = () => {
      window.scrollTo(0, 0);
      root.style.overflow = "hidden";
      body.style.overflow = "hidden";
      lenis.stop();
    };
    const release = () => {
      if (released) return;
      released = true;
      root.style.overflow = "";
      body.style.overflow = "";
      gsap.ticker.lagSmoothing(0);
      lenis.start();
    };
    if (useLabsStore.getState().progressFinished) {
      released = true;
      gsap.ticker.lagSmoothing(0);
    } else lock();

    const unlock = useLabsStore.subscribe((state) => {
      if (state.progressFinished) release();
    });
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    return () => {
      gsap.ticker.remove(raf);
      gsap.ticker.lagSmoothing(500, 33);
      unlock();
      root.style.overflow = "";
      body.style.overflow = "";
      lenis.destroy();
    };
  }, []);

  // Background music. Mirrors the Nuxt store's `toggleSound` handler: jump to the
  // opposite volume, tween it, then play/pause. Subscribing (instead of using an
  // effect) skips the initial render, so music never starts before the visitor acts.
  useEffect(() => {
    const apply = (on: boolean) => {
      const audio = bgAudio.current;
      if (!audio) return;
      audio.volume = on ? 0 : 1;
      gsap.to(audio, { volume: on ? 1 : 0, duration: 0.5, ease: "none" });
      if (on) void audio.play().catch(() => undefined);
      else audio.pause();
    };
    return useLabsStore.subscribe((state, previous) => {
      if (state.soundOn !== previous.soundOn) apply(state.soundOn);
    });
  }, []);

  // Replay the loop by hand, exactly like the original's `ended` listener.
  useEffect(() => {
    const audio = bgAudio.current;
    if (!audio) return;
    const replay = () => {
      audio.currentTime = 0;
      void audio.play().catch(() => undefined);
    };
    audio.addEventListener("ended", replay);
    return () => audio.removeEventListener("ended", replay);
  }, []);

  // Scene zoom-in starts the music (if sound is on) and, 2s later, the glass sphere
  // collision sound; falls back to the first pointer gesture if autoplay is blocked.
  useEffect(() => {
    if (!sceneStarted) return;
    let resumeOnGesture: (() => void) | undefined;
    const playBg = () => {
      const audio = bgAudio.current;
      if (!audio || !useLabsStore.getState().soundOn) return;
      audio.volume = 0;
      gsap.to(audio, { volume: 1, duration: 0.5, ease: "none" });
      void audio.play().catch(() => {
        if (resumeOnGesture) return;
        resumeOnGesture = () => {
          window.removeEventListener("pointerdown", resumeOnGesture!);
          window.removeEventListener("keydown", resumeOnGesture!);
          resumeOnGesture = undefined;
          if (useLabsStore.getState().soundOn) {
            void bgAudio.current?.play().catch(() => undefined);
          }
        };
        window.addEventListener("pointerdown", resumeOnGesture, { once: true });
        window.addEventListener("keydown", resumeOnGesture, { once: true });
      });
    };
    playBg();
    const timer = setTimeout(() => {
      if (useLabsStore.getState().soundOn) void glassAudio.current?.play().catch(() => undefined);
    }, 2000);
    return () => {
      clearTimeout(timer);
      if (resumeOnGesture) {
        window.removeEventListener("pointerdown", resumeOnGesture);
        window.removeEventListener("keydown", resumeOnGesture);
      }
    };
  }, [sceneStarted]);

  return (
    <div className="labs-root" lang="en">
      <SceneStage />
      <OverlayChrome />
      <div style={{ position: "relative", zIndex: 11 }}>
        <div className="home-page" />
        <HomeFooter />
      </div>
      <Preloader />
      <audio ref={bgAudio} src="/landing/audio/BG5.mp3" preload="auto" />
      <audio ref={glassAudio} src="/landing/audio/Sphere-collision.mp3" preload="auto" />
    </div>
  );
}