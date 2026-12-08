"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { sceneRef } from "./bus";
import { useLabsStore } from "./store";
import { LandingTokenStrip } from "./HomeFooter";
import { TaojiaWordmark, XLogoIcon } from "./TaojiaWordmark";

gsap.registerPlugin(ScrollTrigger);

const SWATCHES = [
  "#000000", "#0433ff", "#1a0a53", "#942192", "#791a3e", "#5c0000",
  "#ee4d31", "#febb25", "#005819", "#444444", "#53d5fd", "#8231fe",
  "#a048fe", "#d357fe", "#e4001d", "#fb7d56", "#fecc5a", "#459d34",
  "#929292", "#00fdff", "#74a7fe", "#b18cfe", "#ff40ff", "#e63b7a",
  "#f6a680", "#fff76b", "#79ed61", "#ffffff", "#baf6fc", "#d4e3fe",
  "#d9cafe", "#f1c9fe", "#f4a4c0", "#ffc4ab", "#ffe4a8", "#cce8b5",
];

/** Everything that floats above the WebGL stage: chrome, cursor, footer nav. */
export function OverlayChrome() {
  const progressRef = useRef<HTMLParagraphElement | null>(null);
  const bottomRefs = useRef<Array<HTMLElement | null>>([]);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const cursorTextRef = useRef<HTMLParagraphElement | null>(null);
  const holdRef = useRef<HTMLDivElement | null>(null);
  const holdWrapRef = useRef<HTMLDivElement | null>(null);
  const holdBarRef = useRef<HTMLDivElement | null>(null);
  const leftTextRef = useRef<HTMLDivElement | null>(null);
  const rightTextRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const particleAudioRef = useRef<HTMLAudioElement | null>(null);
  const holdTimelineRef = useRef<gsap.core.Timeline | null>(null);

  const soundOn = useLabsStore((state) => state.soundOn);
  const sceneStartingPosition = useLabsStore((state) => state.sceneStartingPosition);
  const progressFinished = useLabsStore((state) => state.progressFinished);
  const setSoundOn = useLabsStore((state) => state.setSoundOn);
  const setMobileMenuOpen = useLabsStore((state) => state.setMobileMenuOpen);
  const mobileMenuOpen = useLabsStore((state) => state.mobileMenuOpen);

  // Scroll progress text (right bar) without re-rendering React at 60fps.
  useEffect(() => {
    const unsubscribe = useLabsStore.subscribe((state, previous) => {
      if (state.scrollProgress === previous.scrollProgress) return;
      if (progressRef.current) progressRef.current.textContent = `${Math.round(state.scrollProgress * 100)}%`;
    });
    return unsubscribe;
  }, []);

  // Custom cursor: position + label + blend mode.
  useEffect(() => {
    let xTo: ((value: number) => void) | null = null;
    let yTo: ((value: number) => void) | null = null;
    if (cursorRef.current) {
      // Match Three.js initial NDC (0, 0) center until the pointer actually moves,
      // instead of leaving #cursor clipped at (0, 0) top-left.
      gsap.set(cursorRef.current, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
      xTo = gsap.quickTo(cursorRef.current, "x", { duration: 0.1, ease: "power1.out" });
      yTo = gsap.quickTo(cursorRef.current, "y", { duration: 0.1, ease: "power1.out" });
    }
    const onMove = (event: PointerEvent) => {
      xTo?.(event.clientX);
      yTo?.(event.clientY);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const unsubscribe = useLabsStore.subscribe((state, previous) => {
      if (!cursorRef.current) return;
      if (state.cursorText !== previous.cursorText && cursorTextRef.current) {
        cursorTextRef.current.innerHTML = state.cursorText;
        if (state.cursorText) {
          gsap.to(cursorRef.current, { width: 114, height: 114, duration: 0.3, ease: "power1.inOut" });
          gsap.to(cursorTextRef.current, { opacity: 1, duration: 0.3, ease: "power1.inOut" });
        } else {
          gsap.to(cursorRef.current, { width: 25, height: 25, duration: 0.3, ease: "power1.inOut" });
          gsap.to(cursorTextRef.current, { opacity: 0, duration: 0.1, ease: "power1.inOut", overwrite: true });
        }
      }
      if (state.cursorBlend !== previous.cursorBlend) {
        cursorRef.current.classList.toggle("dif", state.cursorBlend === "difference");
      }
    });

    return () => {
      window.removeEventListener("pointermove", onMove);
      unsubscribe();
    };
  }, []);

  // Bottom scene texts: same scroll windows as the original.
  useEffect(() => {
    const [first, second, third] = bottomRefs.current;
    const triggers: ScrollTrigger[] = [];
    // Match the original's immediateRender state before the first scroll update.
    if (first) first.style.opacity = "1";
    if (second) second.style.opacity = "0";
    if (third) third.style.opacity = "0";
    if (leftTextRef.current) leftTextRef.current.style.opacity = "0";
    if (rightTextRef.current) rightTextRef.current.style.opacity = "0";
    if (first) {
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: "top top",
          end: "top+=500 top",
          scrub: true,
          onUpdate: (self) => {
            first.style.opacity = String(1 - self.progress);
          },
        }),
      );
    }
    if (second) {
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=500 top",
          end: "top+=1000 top",
          scrub: true,
          onUpdate: (self) => {
            second.style.opacity = String(self.progress);
          },
        }),
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=3700 top",
          end: "top+=4100 top",
          scrub: true,
          onUpdate: (self) => {
            second.style.opacity = String(1 - self.progress);
          },
        }),
      );
    }
    if (third) {
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=8550 top",
          end: "top+=8900 top",
          scrub: true,
          onUpdate: (self) => {
            third.style.opacity = String(self.progress);
          },
        }),
        // Fade the risk statement out before the footer's own legal text arrives.
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=9050 top",
          end: "top+=9450 top",
          scrub: true,
          onUpdate: (self) => {
            third.style.opacity = String(1 - self.progress);
          },
        }),
      );
    }
    if (leftTextRef.current) {
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=4500 top",
          end: "top+=4900 top",
          scrub: true,
          onUpdate: (self) => {
            leftTextRef.current!.style.opacity = String(self.progress);
          },
        }),
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=4900 top",
          end: "top+=5400 top",
          scrub: true,
          onUpdate: (self) => {
            leftTextRef.current!.style.opacity = String(1 - self.progress);
          },
        }),
      );
    }
    if (rightTextRef.current) {
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=5300 top",
          end: "top+=5700 top",
          scrub: true,
          onUpdate: (self) => {
            rightTextRef.current!.style.opacity = String(self.progress);
          },
        }),
        ScrollTrigger.create({
          trigger: document.body,
          start: "top+=5700 top",
          end: "top+=6100 top",
          scrub: true,
          onUpdate: (self) => {
            rightTextRef.current!.style.opacity = String(1 - self.progress);
          },
        }),
      );
    }
    return () => triggers.forEach((trigger) => trigger.kill());
  }, []);

  // After the camera arrives: header + customizer appear and the hold bar opens.
  useEffect(() => {
    if (!sceneStartingPosition) return;
    gsap.to(headerRef.current, { opacity: 1, duration: 0.5, ease: "power2.inOut" });
    gsap.to(".social-links-global-parent", { opacity: 1, duration: 0.5, ease: "power2.inOut" });

    const wrap = holdWrapRef.current;
    const bar = holdBarRef.current;
    if (!wrap || !bar) return;

    gsap.to(wrap, { opacity: 1, duration: 0.5, ease: "power2.inOut" });

    const tl = gsap.timeline({ paused: true });
    tl.fromTo(
      bar,
      { width: "0%" },
      {
        width: "100%",
        duration: 2,
        ease: "none",
        onUpdate: () => {
          sceneRef.current?.setHoldProgress(tl.progress());
        },
        onComplete: () => {
          if (useLabsStore.getState().soundOn) {
            void particleAudioRef.current?.play().catch(() => undefined);
          }
          sceneRef.current?.finishProgress();
          gsap.to(".click-and-hold", {
            duration: 0.5,
            opacity: 0,
            onComplete: () => {
              gsap.set(".click-and-hold", { display: "none" });
            },
          });
        },
      },
    );
    holdTimelineRef.current = tl;

    const page = document.querySelector(".home-page");
    const onDown = () => {
      if (useLabsStore.getState().progressFinished) return;
      sceneRef.current?.startProgress();
      tl.play();
    };
    const onUp = () => {
      if (useLabsStore.getState().progressFinished) return;
      sceneRef.current?.stopProgress();
      tl.pause();
      tl.reverse();
    };
    page?.addEventListener("mousedown", onDown);
    page?.addEventListener("mouseup", onUp);
    page?.addEventListener("touchstart", onDown, { passive: true });
    page?.addEventListener("touchend", onUp);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchend", onUp);

    return () => {
      tl.kill();
      holdTimelineRef.current = null;
      page?.removeEventListener("mousedown", onDown);
      page?.removeEventListener("mouseup", onUp);
      page?.removeEventListener("touchstart", onDown);
      page?.removeEventListener("touchend", onUp);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchend", onUp);
    };
  }, [sceneStartingPosition]);

  // Once the hold completes: reveal scene copy and expand the customizer.
  useEffect(() => {
    if (!progressFinished) return;
    gsap.to(".scene-texts", { opacity: 1, duration: 0.5, delay: 0.3 });
  }, [progressFinished]);

  // Tuck the showcase controls and side scroll bars away once the footer takes over,
  // so they never crowd the footer CTA, legal copy, or floating 3D spheres.
  useEffect(() => {
    if (!progressFinished) return;
    const parent = document.querySelector(".social-links-global-parent");
    const hud = document.querySelector(".scene-texts");
    const footer = document.querySelector(".tj-footer");
    if (!footer) return;

    const setHidden = (hidden: boolean) => {
      if (parent) {
        gsap.to(parent, {
          opacity: hidden ? 0 : 1,
          duration: 0.3,
          pointerEvents: hidden ? "none" : "auto",
        });
      }
      if (hud) {
        gsap.to(hud, {
          opacity: hidden ? 0 : 1,
          duration: 0.3,
          pointerEvents: "none",
        });
      }
    };

    const rect = footer.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.9) setHidden(true);

    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), {
      threshold: 0.12,
    });
    observer.observe(footer);

    return () => observer.disconnect();
  }, [progressFinished]);

  return (
    <>
      <div className="scene-texts">
        <span className="tj-hud-glyph" aria-hidden="true">
          討価
        </span>
        <span className="tj-hud-vertical" aria-hidden="true">
          株式相対
        </span>
        <div className="wrapper">
          <div className="bottom-texts">
            <div
              className="bottom-text-1 bottom-text tj-hero-intro"
              ref={(node) => {
                bottomRefs.current[0] = node;
              }}
            >
              <img alt="icon" src="/landing/images/icons/textLightning.svg" />
              <span className="tj-beat-jp" lang="ja">
                株式トークン ・ 自律AI相対取引
              </span>
              <span className="tj-hero-headline">AI Agent OTC for Stock Tokens</span>
              <span className="tj-hero-sub">
                Set your target price and private limit. Autonomous AI agents haggle off-book and
                settle atomically on Robinhood Chain.
              </span>
              <span className="tj-hero-cue">
                Scroll to explore <span aria-hidden="true">↓</span>
              </span>
            </div>
            <div
              className="bottom-text-2 bottom-text tj-beat-stack"
              ref={(node) => {
                bottomRefs.current[1] = node;
              }}
            >
              <img alt="icon" src="/landing/images/icons/textFace.svg" />
              <span className="tj-beat-jp" lang="ja">
                自律AIによる非公開ネゴシエーション
              </span>
              <p>
                AI agents match your sealed bid off-book and settle atomically on Robinhood Chain
                using fresh reference prices
              </p>
            </div>
            <div
              className="bottom-text-3 bottom-text tj-beat-stack"
              ref={(node) => {
                bottomRefs.current[2] = node;
              }}
            >
              <img alt="icon" src="/landing/images/icons/textPlus.svg" />
              <span className="tj-beat-jp" lang="ja">
                金融商品に関する重要開示
              </span>
              <p>
                Taojia is not affiliated with Robinhood. Stock Tokens are debt securities issued by
                Robinhood Assets (Jersey) Limited, not shares, and nothing here is financial or
                legal advice
              </p>
            </div>
          </div>
          <div className="left-text" ref={leftTextRef}>
            <div className="left-text-inner">
              <span className="tj-beat-jp" lang="ja">
                秘密指値の完全保護
              </span>
              <p>
                Your AI negotiates Stock Tokens without leaking your private limit. Taojia never
                custodies assets and never trades against you
              </p>
            </div>
          </div>
          <div className="right-text" ref={rightTextRef}>
            <div className="right-text-inner">
              <span className="tj-beat-jp" lang="ja">
                実勢価格とリアルタイム連動
              </span>
              <p>
                Each AI agent reads live reference prices, data age, and market state before matching
                any Stock Token mandate below
              </p>
              <LandingTokenStrip size={24} />
            </div>
          </div>
        </div>
        <div className="left-bar">
          <div className="parent">
            {["OTC", "AI", "DVP", "RH"].map((value) => (
              <span key={value}>
                <div className="cross" />
                <div className="cross" />
                <div className="cross" />
                <div className="cross" />
                <div className="value">{value}</div>
              </span>
            ))}
          </div>
        </div>
        <div className="right-bar">
          <div className="parent">
            <img alt="icon" src="/landing/images/icons/rightBar.svg" />
            <p className="progress" ref={progressRef}>
              0%
            </p>
            <img alt="icon" src="/landing/images/icons/rightBar.svg" />
          </div>
        </div>
      </div>

      <div className="social-links-global-parent">
        <div className="social-links-global">
          <button
            type="button"
            className="volume"
            aria-pressed={soundOn}
            aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
            onClick={() => setSoundOn(!soundOn)}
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
          </button>
          <Customizer />
        </div>
      </div>

      <div className="parent-click-hold" ref={holdWrapRef}>
        {sceneStartingPosition && !progressFinished && (
          <span className="tj-stage-seal" aria-hidden="true">
            討価 ・ 株式相対市場
          </span>
        )}
        <div className="click-and-hold" ref={holdRef}>
          <div className="wrapper">
            <p className="tj-hold-jp" lang="ja" aria-hidden="true">
              市場を開く · 長押しで解放
            </p>
            <p className="text">
              <span>Ready to see the market?</span>
              <span>Click and hold</span>
              <span>Tap and hold</span>
            </p>
            <div className="progress">
              <div className="progress-bar" ref={holdBarRef} />
            </div>
          </div>
        </div>
      </div>
      <audio ref={particleAudioRef} src="/landing/audio/ParticleScattering.mp3" preload="auto" />

      <div id="cursor" ref={cursorRef}>
        <div className="wrapper">
          <div className="text">
            <p ref={cursorTextRef} />
          </div>
        </div>
      </div>

      <div className="transition-component">
        <div className="wrapper">
          <TaojiaWordmark className="logo tj-logo tj-logo--xl" />
        </div>
        <div className="dots" />
      </div>

      <header ref={headerRef}>
        <div className="header">
          <div className="header-logo">
            <span>
              <a href="/" aria-current="page" aria-label="Taojia home">
                <TaojiaWordmark className="tj-logo" />
              </a>
            </span>
            <span className="tj-header-seal" aria-hidden="true" title="討価 — Taojia">
              討価
            </span>
          </div>
          <div className="right-menu">
            <a href="/mandates">[<span>Mandates</span>]</a>
            <a href="/history">[<span>History</span>]</a>
            <a href="/house">[<span>Agent</span>]</a>
            <a
              href="https://x.com/taojia_ai"
              target="_blank"
              rel="noopener noreferrer"
              className="nav-x"
              aria-label="Taojia on X (@taojia_ai)"
              title="Taojia on X (@taojia_ai)"
            >
              <XLogoIcon />
            </a>
            <a href="/mandates" className="nav-app">Launch app</a>
            <button
              type="button"
              className={`menu-switch${mobileMenuOpen ? " active" : ""}`}
              aria-label="Toggle menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              <div className="line" />
              <div className="line" />
              <span className="el el-1">[</span>
              <span className="el el-2">]</span>
              <span className="el el-3">[</span>
              <span className="el el-4">]</span>
            </button>
            <div className="mobile-menu" style={{ opacity: mobileMenuOpen ? 1 : 0, pointerEvents: mobileMenuOpen ? "auto" : "none" }}>
              <div className="top">
                <span>
                  <a href="/">[<span>Showcase</span>]</a>
                </span>
                <span>
                  <a href="/mandates">[<span>Mandates</span>]</a>
                </span>
                <span>
                  <a href="/history">[<span>History</span>]</a>
                </span>
                <span>
                  <a href="/house">[<span>Agent</span>]</a>
                </span>
                <span>
                  <a href="/mandates" className="nav-app">[<span>Launch app</span>]</a>
                </span>
              </div>
              <div className="bottom">
                <a href="/mandates/new">Open a mandate</a>
                <a href="/history">Past deals</a>
                <a
                  href="https://x.com/taojia_ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mobile-x"
                  aria-label="Taojia on X (@taojia_ai)"
                >
                  <XLogoIcon />
                  <span>@taojia_ai</span>
                </a>
                <span className="fineprint">Not affiliated with Robinhood</span>
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}

function Customizer() {
  const [activeMenu, setActiveMenu] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const progressFinished = useLabsStore((state) => state.progressFinished);
  const customizeOpen = useLabsStore((state) => state.customizeOpen);
  const setCustomizeOpen = useLabsStore((state) => state.setCustomizeOpen);
  const jelColor = useLabsStore((state) => state.jelColor);
  const jelColor2 = useLabsStore((state) => state.jelColor2);
  const jelOpacity = useLabsStore((state) => state.jelOpacity);
  const jelReflectivity = useLabsStore((state) => state.jelReflectivity);
  const setJelColor = useLabsStore((state) => state.setJelColor);
  const setJelColor2 = useLabsStore((state) => state.setJelColor2);
  const setJelOpacity = useLabsStore((state) => state.setJelOpacity);
  const setJelReflectivity = useLabsStore((state) => state.setJelReflectivity);

  // Reveal the bar right after Click & Hold completes, then collapse it on scroll or outside click.
  useEffect(() => {
    if (!progressFinished) return;
    setCustomizeOpen(true);
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setActiveMenu(-1);
        setCustomizeOpen(false);
      }
    };
    const onScroll = () => {
      if (window.scrollY > 120) {
        setActiveMenu(-1);
        setCustomizeOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, [progressFinished, setCustomizeOpen]);

  const menuStyle = (index: number) => ({
    opacity: activeMenu === index ? 1 : 0,
    pointerEvents: (activeMenu === index ? "auto" : "none") as "auto" | "none",
  });

  const optionsHeight = activeMenu === -1 ? 0 : activeMenu < 2 ? 120 : 48;

  const toggleMenu = (index: number) => {
    setCustomizeOpen(true);
    setActiveMenu((current) => (current === index ? -1 : index));
  };

  const resetDefaults = () => {
    setJelColor("#e392fe");
    setJelColor2("#d357fe");
    setJelOpacity(1);
    setJelReflectivity(0.04);
  };

  return (
    <div
      ref={wrapRef}
      className={`ar-mode${customizeOpen || activeMenu !== -1 ? " active" : ""}`}
      onMouseLeave={() => setActiveMenu(-1)}
    >
      <img alt="icon" className="jel-icon" src="/landing/images/icons/JelIcon.svg" />
      <div
        className="options-menu"
        style={{
          height: `${optionsHeight}px`,
          paddingTop: activeMenu === -1 ? 0 : 9,
          paddingBottom: activeMenu === -1 ? 0 : 9,
          transition: "height 0.3s ease-in-out, padding 0.3s ease-in-out",
        }}
      >
        <div className="menu" style={menuStyle(0)}>
          <div className="colors">
            {SWATCHES.map((color, index) => (
              <button
                key={`a-${color}-${index}`}
                type="button"
                aria-label={`Inner colour ${color}`}
                className="color"
                style={{ backgroundColor: color }}
                onClick={() => setJelColor(color)}
              />
            ))}
          </div>
        </div>
        <div className="menu" style={menuStyle(1)}>
          <div className="colors">
            {SWATCHES.map((color, index) => (
              <button
                key={`b-${color}-${index}`}
                type="button"
                aria-label={`Outer colour ${color}`}
                className="color"
                style={{ backgroundColor: color }}
                onClick={() => setJelColor2(color)}
              />
            ))}
          </div>
        </div>
        <div className="menu" style={menuStyle(2)}>
          <div className="slider-block">
            <input
              value={Math.round(jelOpacity * 100)}
              type="range"
              min="0"
              max="100"
              className="slider"
              onChange={(event) => setJelOpacity(Number(event.target.value) / 100)}
              style={{ ["--ProgressPercent" as string]: `${Math.round(jelOpacity * 100)}%` }}
            />
            <div className="value-block">
              <span className="value">{Math.round(jelOpacity * 100)}</span>
            </div>
          </div>
        </div>
        <div className="menu" style={menuStyle(3)}>
          <div className="slider-block">
            <input
              value={Math.round(jelReflectivity * 100)}
              type="range"
              min="0"
              max="100"
              className="slider-2"
              onChange={(event) => setJelReflectivity(Number(event.target.value) / 100)}
              style={{ ["--ProgressPercent2" as string]: `${Math.round(jelReflectivity * 100)}%` }}
            />
            <div className="value-block">
              <span className="value">{jelReflectivity.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="selected-menu">
        <div className="top">
          <div className="options">
            <button type="button" className="item color-item" aria-label="Inner colour" onClick={() => toggleMenu(0)}>
              <div className="color" style={{ backgroundColor: jelColor }} />
            </button>
            <button type="button" className="item color-item" aria-label="Outer colour" onClick={() => toggleMenu(1)}>
              <div className="color" style={{ backgroundColor: jelColor2 }} />
            </button>
            <button type="button" className="item" aria-label="Opacity" onClick={() => toggleMenu(2)}>
              <img alt="pattern" className="pattern" src="/landing/images/icons/patternCus1.png" />
            </button>
            <button type="button" className="item" aria-label="Reflectivity" onClick={() => toggleMenu(3)}>
              <img alt="pattern" className="pattern" src="/landing/images/icons/patternCus2.png" />
            </button>
          </div>
        </div>
        <div className="bottom">
          <button type="button" aria-label="Reset jellyfish appearance" onClick={resetDefaults}>
            <img alt="icon" className="restart" src="/landing/images/icons/restartIcon.svg" />
          </button>
          <p className="title">customize me</p>
          <div className="place" />
        </div>
      </div>
    </div>
  );
}