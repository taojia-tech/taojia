"use client";

import { useEffect, useRef } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SceneStage } from "./SceneStage";
import { Preloader } from "./Preloader";
import { OverlayChrome } from "./Overlay";
import { HomeFooter } from "./HomeFooter";
import { useLabsStore } from "./store";

gsap.registerPlugin(ScrollTrigger);

export function Landing() {
  const sceneStarted = useLabsStore((state) => state.sceneStarted);
  const bgAudio = useRef<HTMLAudioElement | null>(null);
  const glassAudio = useRef<HTMLAudioElement | null>(null);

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
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(raf);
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

  // START starts the music (if sound is on) and, 2s later, the glass sphere collision
  // sound — the same schedule as the original `showScene` action.
  useEffect(() => {
    if (!sceneStarted) return;
    if (useLabsStore.getState().soundOn) {
      const audio = bgAudio.current;
      if (audio) {
        audio.volume = 0;
        gsap.to(audio, { volume: 1, duration: 0.5, ease: "none" });
        void audio.play().catch(() => undefined);
      }
    }
    const timer = setTimeout(() => {
      if (useLabsStore.getState().soundOn) void glassAudio.current?.play().catch(() => undefined);
    }, 2000);
    return () => clearTimeout(timer);
  }, [sceneStarted]);

  return (
    <div className="labs-root">
      <SceneStage />
      <OverlayChrome />
      <div style={{ position: "relative", zIndex: 11 }}>
        <div className="home-page" />
        <HomeFooter />
      </div>
      <Preloader />
      <audio ref={bgAudio} src="/labs/audio/BG5.mp3" preload="auto" />
      <audio ref={glassAudio} src="/labs/audio/Sphere-collision.mp3" preload="auto" />
    </div>
  );
}