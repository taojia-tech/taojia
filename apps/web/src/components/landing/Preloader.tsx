"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { sceneRef } from "./bus";
import { useLabsStore } from "./store";

export function Preloader() {
  const percentage = useLabsStore((state) => state.preloaderPercentage);
  const preloaderDone = useLabsStore((state) => state.preloaderDone);
  const sceneStartingPosition = useLabsStore((state) => state.sceneStartingPosition);
  const soundOn = useLabsStore((state) => state.soundOn);
  const setSoundOn = useLabsStore((state) => state.setSoundOn);
  const setSceneStarted = useLabsStore((state) => state.setSceneStarted);
  const setCursor = useLabsStore((state) => state.showCursor);
  const hideCursor = useLabsStore((state) => state.hideCursor);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const sendRef = useRef<HTMLDivElement | null>(null);
  const text1Ref = useRef<HTMLDivElement | null>(null);
  const text2Ref = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef<HTMLDivElement | null>(null);

  // Fade the preloader in (CSS starts at opacity 0).
  useEffect(() => {
    if (!rootRef.current) return;
    gsap.to(rootRef.current, {
      opacity: 1,
      pointerEvents: "auto",
      duration: 0.5,
      ease: "power2.inOut",
    });
  }, []);

  // Assets ready -> collapse the loading row and reveal IMMERSE / START / ME IN.
  useEffect(() => {
    if (!preloaderDone) return;
    const tl = gsap.timeline();
    const isMobile = window.innerWidth < 768;
    if (!isMobile) {
      tl.to(progressRef.current, { width: 0, ease: "power2.inOut", duration: 1.2, delay: 0.4 });
      tl.to([loadingRef.current, valueRef.current], {
        width: 0,
        ease: "power2.out",
        duration: 0.6,
        delay: 1.1,
      });
      tl.to(
        [text1Ref.current, text2Ref.current],
        { clipPath: "inset(0% 0% 0% 0%)", ease: "power2.out", duration: 0.6, delay: 1.8 },
      );
      tl.to(doneRef.current, { pointerEvents: "auto", duration: 0.1, delay: 2.5 });
      tl.to(sendRef.current, {
        transform: "scale(1)",
        width: 184,
        ease: "power2.inOut",
        duration: 0.5,
        delay: 2.4,
      });
    } else {
      tl.to(progressRef.current, { width: "100%", ease: "power2.inOut", duration: 1.2, delay: 0.4 });
      tl.to([loadingRef.current, valueRef.current, progressRef.current], {
        opacity: 0,
        ease: "power2.inOut",
        duration: 0.5,
        delay: 0.8,
      });
      tl.to(doneRef.current, {
        opacity: 1,
        pointerEvents: "auto",
        ease: "power2.inOut",
        duration: 0.5,
        delay: 1.2,
      });
      tl.to(sendRef.current, {
        transform: "scale(1)",
        width: 110,
        ease: "power2.inOut",
        duration: 0.5,
        delay: 1.8,
      });
    }
    return () => {
      tl.kill();
    };
  }, [preloaderDone]);

  // Clicking START enters the scene.
  const start = () => {
    if (!preloaderDone) return;
    setSceneStarted(true);
    setCursor("", "none");
    sceneRef.current?.showScene();
    gsap.to(rootRef.current, {
      opacity: 0,
      pointerEvents: "none",
      duration: 0.7,
      ease: "power2.inOut",
    });
  };

  // Once the camera has arrived the preloader can be removed from the layout.
  useEffect(() => {
    if (!sceneStartingPosition || !rootRef.current) return;
    gsap.to(rootRef.current, { display: "none", pointerEvents: "none" });
  }, [sceneStartingPosition]);

  return (
    <div className="home-preloader" ref={rootRef} aria-label="Loading">
      <div className="top" />
      <div className="center">
        <div className="done" ref={doneRef}>
          <div className="text text-1" ref={text1Ref}>
            <p>Immerse</p>
          </div>
          <div
            className="send"
            ref={sendRef}
            onClick={start}
            onMouseEnter={() => setCursor("", "difference")}
            onMouseLeave={() => hideCursor("none")}
          >
            <div className="child">
              <span className="elem-1 elem">[</span>
              <span className="elem-2 elem">]</span>
              <span className="elem-3 elem">[</span>
              <span className="elem-4 elem">]</span>
              <div className="circle">
                <div className="inner-circle">
                  <p>start</p>
                </div>
              </div>
            </div>
          </div>
          <div className="text text-2" ref={text2Ref}>
            <p>
              me in <img alt="arrow" className="arrow" src="/landing/images/icons/arrowNext.svg" />
            </p>
          </div>
        </div>
        <div className="loading" ref={loadingRef}>
          <p>Loading</p>
        </div>
        <div className="progress" ref={progressRef}>
          <div className="bar">
            <div className="space">
              <div className="fill" style={{ left: `${percentage}%` }} />
            </div>
          </div>
        </div>
        <div className="value" ref={valueRef}>
          <p>
            {Math.round(percentage)}
            <span>%</span>
          </p>
        </div>
      </div>
      <div className="bottom">
        <div>
          <div
            className="volume"
            onClick={() => setSoundOn(!soundOn)}
            onMouseEnter={() => setCursor("", "difference")}
            onMouseLeave={() => hideCursor("none")}
          >
            <div className="lines">
              <img className={`active off${soundOn ? "" : " active"}`} alt="lines" src="/landing/images/icons/WavesOff.png" />
              <img className={`on${soundOn ? " active" : ""}`} alt="lines" src="/landing/images/icons/Waves.png" />
            </div>
            <div className={`status${soundOn ? " active" : ""}`}>
              <p>{soundOn ? "on" : "off"}</p>
            </div>
            <div className="back-left" />
            <div className="back-right" />
          </div>
        </div>
        <p>
          Tо make this experience more
          <br />
          immersive we use sound effects
        </p>
      </div>
    </div>
  );
}