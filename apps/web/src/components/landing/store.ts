"use client";

import { create } from "zustand";

export type CursorBlend = "none" | "difference";

/** One glass card in the 3D works carousel, rendered as a live market card. */
export interface TickerCard {
  ticker: string;
  /** Two or three short uppercase lines under the ticker. */
  blurb: string[];
  /** Preformatted USDG price, or null when the snapshot has no price. */
  price: string | null;
  /** Preformatted English data age, e.g. "12m ago". */
  age: string;
  /** Short state badge, e.g. "HALTED" / "PAUSED" / "MULT", or null. */
  status: string | null;
}

export interface LabsState {
  preloaderPercentage: number;
  preloaderDone: boolean;
  sceneStarted: boolean;
  sceneStartingPosition: boolean;
  progressFinished: boolean;
  transitionDone: boolean;
  soundOn: boolean;
  tickers: TickerCard[];
  jelColor: string;
  jelColor2: string;
  jelOpacity: number;
  jelReflectivity: number;
  scrollProgress: number;
  cursor: { x: number; y: number };
  cursorText: string;
  cursorBlend: CursorBlend;
  mobileMenuOpen: boolean;
  customizeOpen: boolean;

  setPreloaderPercentage: (value: number) => void;
  setPreloaderDone: (value: boolean) => void;
  setSceneStarted: (value: boolean) => void;
  setSceneStartingPosition: (value: boolean) => void;
  setProgressFinished: (value: boolean) => void;
  setTransitionDone: (value: boolean) => void;
  setSoundOn: (value: boolean) => void;
  setTickers: (cards: TickerCard[]) => void;
  setJelColor: (value: string) => void;
  setJelColor2: (value: string) => void;
  setJelOpacity: (value: number) => void;
  setJelReflectivity: (value: number) => void;
  setScrollProgress: (value: number) => void;
  setCursor: (x: number, y: number) => void;
  showCursor: (text: string, blend?: CursorBlend) => void;
  hideCursor: (blend?: CursorBlend) => void;
  setMobileMenuOpen: (value: boolean) => void;
  setCustomizeOpen: (value: boolean) => void;
}

/** Defaults mirror the Nuxt Pinia payload (index.html __NUXT_DATA__). */
export const useLabsStore = create<LabsState>((set) => ({
  preloaderPercentage: 0,
  preloaderDone: false,
  sceneStarted: false,
  sceneStartingPosition: false,
  progressFinished: false,
  transitionDone: false,
  soundOn: true,
  tickers: [],
  jelColor: "#e392fe",
  jelColor2: "#d357fe",
  jelOpacity: 1,
  jelReflectivity: 0.04,
  scrollProgress: 0,
  cursor: { x: -100, y: -100 },
  cursorText: "",
  cursorBlend: "none",
  mobileMenuOpen: false,
  customizeOpen: false,

  setPreloaderPercentage: (value) => set({ preloaderPercentage: Math.max(0, Math.min(100, value)) }),
  setPreloaderDone: (value) => set({ preloaderDone: value }),
  setSceneStarted: (value) => set({ sceneStarted: value }),
  setSceneStartingPosition: (value) => set({ sceneStartingPosition: value }),
  setProgressFinished: (value) => set({ progressFinished: value }),
  setTransitionDone: (value) => set({ transitionDone: value }),
  setSoundOn: (value) => set({ soundOn: value }),
  setTickers: (cards) => set({ tickers: cards }),
  setJelColor: (value) => set({ jelColor: value }),
  setJelColor2: (value) => set({ jelColor2: value }),
  setJelOpacity: (value) => set({ jelOpacity: value }),
  setJelReflectivity: (value) => set({ jelReflectivity: value }),
  setScrollProgress: (value) => set({ scrollProgress: value }),
  setCursor: (x, y) => set({ cursor: { x, y } }),
  showCursor: (text, blend = "none") => set({ cursorText: text, cursorBlend: blend }),
  hideCursor: (blend = "none") => set({ cursorText: "", cursorBlend: blend }),
  setMobileMenuOpen: (value) => set({ mobileMenuOpen: value }),
  setCustomizeOpen: (value) => set({ customizeOpen: value }),
}));