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
  const soundOn = useLabsStore((state) => state.soundOn);
  const sceneStarted = useLabsStore((state) => state.sceneStarted);
  const bgAudio = useRef<HTMLAudioElement | null>(null);

  // The original stylesheet targets body.index-page-body for several rules.
  useEffect(() => {
    document.body.classList.add("index-page-body");
    return () => document.body.classList.remove("index-page-body");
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

  // Background music: only after the visitor has pressed START (user gesture).
  useEffect(() => {
    const audio = bgAudio.current;
    if (!audio) return;
    if (!sceneStarted) return;
    audio.volume = soundOn ? 1 : 0;
    if (soundOn) void audio.play().catch(() => undefined);
    else audio.pause();
  }, [soundOn, sceneStarted]);

  useEffect(() => {
    const audio = bgAudio.current;
    if (!audio) return;
    const loop = () => {
      audio.currentTime = 0;
      if (useLabsStore.getState().soundOn) void audio.play().catch(() => undefined);
    };
    audio.addEventListener("ended", loop);
    return () => audio.removeEventListener("ended", loop);
  }, []);

  return (
    <div className="labs-root">
      <SceneStage />
      <OverlayChrome />
      <div style={{ position: "relative", zIndex: 11 }}>
        <div className="home-page" />
        <HomeFooter />
      </div>
      <Preloader />
      <audio ref={bgAudio} src="/labs/audio/BG5.mp3" preload="auto" loop />
    </div>
  );
}