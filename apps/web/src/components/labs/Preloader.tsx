"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useLabsStore } from "./store";

const HOLD_MS = 2000;

export function Preloader() {
  const percentage = useLabsStore((state) => state.preloaderPercentage);
  const preloaderDone = useLabsStore((state) => state.preloaderDone);
  const sceneStarted = useLabsStore((state) => state.sceneStarted);
  const soundOn = useLabsStore((state) => state.soundOn);
  const setSoundOn = useLabsStore((state) => state.setSoundOn);
  const setSceneStarted = useLabsStore((state) => state.setSceneStarted);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const holdTimer = useRef<number | null>(null);
  const holdStart = useRef(0);
  const [holding, setHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);

  // Fade the whole preloader in once mounted (CSS starts it at opacity 0).
  useEffect(() => {
    if (!rootRef.current) return;
    gsap.to(rootRef.current, { opacity: 1, duration: 0.6, ease: "power1.out" });
  }, []);

  // When assets are ready, swap LOADING for the IMMERSE / START composition.
  useEffect(() => {
    if (!preloaderDone || !doneRef.current) return;
    const done = doneRef.current;
    const text1 = done.querySelector(".text-1");
    const text2 = done.querySelector(".text-2");
    const send = done.querySelector(".send");
    const loading = rootRef.current?.querySelector(".loading");
    const progress = rootRef.current?.querySelector(".center > .progress");
    const value = rootRef.current?.querySelector(".center > .value");

    const tl = gsap.timeline();
    tl.to([loading, progress, value], { opacity: 0, duration: 0.3, ease: "none" })
      .to(done, { opacity: 1, duration: 0.01 })
      .to(text1, { clipPath: "inset(0 0 0 0)", duration: 0.7, ease: "power2.out" }, 0.1)
      .to(text2, { clipPath: "inset(0 0 0 0)", duration: 0.7, ease: "power2.out" }, 0.1)
      .to(send, { scale: 1, width: 149, duration: 0.7, ease: "back.out(1.6)" }, 0.2);
    return () => {
      tl.kill();
    };
  }, [preloaderDone]);

  const complete = () => {
    setSceneStarted(true);
  };

  // Hold-to-enter: pointer down for HOLD_MS to cross the threshold.
  const tick = () => {
    const elapsed = performance.now() - holdStart.current;
    const progress = Math.min(1, elapsed / HOLD_MS);
    setHoldProgress(progress);
    if (progress >= 1) {
      stopHold();
      complete();
      return;
    }
    holdTimer.current = requestAnimationFrame(tick);
  };

  const startHold = () => {
    if (sceneStarted || !preloaderDone) return;
    setHolding(true);
    holdStart.current = performance.now();
    holdTimer.current = requestAnimationFrame(tick);
  };

  const stopHold = () => {
    setHolding(false);
    if (holdTimer.current !== null) cancelAnimationFrame(holdTimer.current);
    holdTimer.current = null;
    setHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (holdTimer.current !== null) cancelAnimationFrame(holdTimer.current);
    };
  }, []);

  // Once started, fade the preloader away and reveal the WebGL stage.
  useEffect(() => {
    if (!sceneStarted) return;
    const tl = gsap.timeline();
    tl.to(rootRef.current, { opacity: 0, duration: 0.6, ease: "power2.inOut" })
      .set(rootRef.current, { display: "none" })
      .to("#home-scene", { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.2)
      .to(".scene-texts", { opacity: 1, duration: 0.5 }, 0.35)
      .to(".social-links-global-parent", { opacity: 1, duration: 0.5 }, 0.35);
    return () => {
      tl.kill();
    };
  }, [sceneStarted]);

  return (
    <div className="home-preloader" ref={rootRef} aria-label="Loading">
      <div className="top" />
      <div className="center">
        <div className="done" ref={doneRef}>
          <div className="text text-1">
            <p>Immerse</p>
          </div>
          <div className="send">
            <div className="child">
              <span className="elem-1 elem">[</span>
              <span className="elem-2 elem">]</span>
              <span className="elem-3 elem">[</span>
              <span className="elem-4 elem">]</span>
              <div
                className="circle"
                role="button"
                tabIndex={0}
                aria-label="Start the immersive experience"
                onPointerDown={(event) => {
                  event.preventDefault();
                  startHold();
                }}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    complete();
                  }
                }}
                style={{
                  pointerEvents: preloaderDone ? "auto" : "none",
                  cursor: "pointer",
                  transform: `scale(${1 + holdProgress * 0.06})`,
                  background: holding
                    ? `conic-gradient(#000 ${holdProgress * 360}deg, #fff ${holdProgress * 360}deg)`
                    : "#fff",
                  transition: holding ? "none" : "transform .3s ease, background .3s ease",
                }}
              >
                <div className="inner-circle">
                  <p>{holding ? "hold" : "start"}</p>
                </div>
              </div>
            </div>
          </div>
          <div className="text text-2">
            <p>
              me in <img alt="arrow" className="arrow" src="/labs/images/icons/arrowNext.svg" />
            </p>
          </div>
        </div>
        <div className="loading">
          <p>Loading</p>
        </div>
        <div className="progress">
          <div className="bar">
            <div className="space">
              <div className="fill" style={{ left: `${percentage}%` }} />
            </div>
          </div>
        </div>
        <div className="value">
          <p>
            {Math.round(percentage)}
            <span>%</span>
          </p>
        </div>
      </div>
      <div className="bottom">
        <div>
          <button
            type="button"
            className="volume"
            aria-pressed={soundOn}
            aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
            onClick={() => setSoundOn(!soundOn)}
          >
            <div className="lines">
              <img className={`active off${soundOn ? "" : " active"}`} alt="lines" src="/labs/images/icons/WavesOff.png" />
              <img className={`on${soundOn ? " active" : ""}`} alt="lines" src="/labs/images/icons/Waves.png" />
            </div>
            <div className={`status${soundOn ? " active" : ""}`}>
              <p>{soundOn ? "on" : "off"}</p>
            </div>
            <div className="back-left" />
            <div className="back-right" />
          </button>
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