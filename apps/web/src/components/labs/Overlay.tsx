"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLabsStore } from "./store";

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
  const bottomRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const cursorTextRef = useRef<HTMLParagraphElement | null>(null);
  const holdRef = useRef<HTMLDivElement | null>(null);
  const holdBarRef = useRef<HTMLDivElement | null>(null);

  const soundOn = useLabsStore((state) => state.soundOn);
  const sceneStarted = useLabsStore((state) => state.sceneStarted);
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
      xTo = gsap.quickTo(cursorRef.current, "x", { duration: 0.35, ease: "power3.out" });
      yTo = gsap.quickTo(cursorRef.current, "y", { duration: 0.35, ease: "power3.out" });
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
        gsap.to(cursorTextRef.current, { opacity: state.cursorText ? 1 : 0, duration: 0.2 });
        gsap.to(cursorRef.current, {
          width: state.cursorText ? 74 : 25,
          height: state.cursorText ? 74 : 25,
          duration: 0.25,
          ease: "power2.out",
        });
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
          start: "top+=7100 top",
          end: "top+=7600 top",
          scrub: true,
          onUpdate: (self) => {
            third.style.opacity = String(self.progress);
          },
        }),
      );
    }
    return () => triggers.forEach((trigger) => trigger.kill());
  }, []);

  // The "ARE YOU READY..." bar appears after entering and fills once.
  useEffect(() => {
    if (!sceneStarted) return;
    const hold = holdRef.current;
    const bar = holdBarRef.current;
    if (!hold || !bar) return;
    const tl = gsap.timeline({ delay: 2.4 });
    tl.fromTo(hold, { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0)
      .fromTo(bar, { width: "0%" }, { width: "100%", duration: 3, ease: "none" }, 0.2)
      .to(hold, { opacity: 0, duration: 0.5 }, 3.4)
      .set(hold, { display: "none" });
    return () => {
      tl.kill();
    };
  }, [sceneStarted]);

  return (
    <>
      <div className="scene-texts">
        <div className="wrapper">
          <div className="bottom-texts">
            <p
              className="bottom-text-1 bottom-text"
              ref={(node) => {
                bottomRefs.current[0] = node;
              }}
            >
              <img alt="icon" src="/labs/images/icons/textLightning.svg" /> Welcome to a Creative space
              showcasing groundbreaking projects that blend creativity and technology
            </p>
            <p
              className="bottom-text-2 bottom-text"
              ref={(node) => {
                bottomRefs.current[1] = node;
              }}
            >
              <img alt="icon" src="/labs/images/icons/textFace.svg" /> Follow us into the future of
              interactive and immersive digital experiences
            </p>
            <p
              className="bottom-text-3 bottom-text"
              ref={(node) => {
                bottomRefs.current[2] = node;
              }}
            >
              <img alt="icon" src="/labs/images/icons/textPlus.svg" /> Engage with us at Noomo Labs,
              where technology meets creativity, and every interaction is an opportunity for innovation
            </p>
          </div>
          <div className="left-text">
            <p>
              Each project at Noomo Labs serves as a testament to our commitment to innovation and
              excellence
            </p>
          </div>
          <div className="right-text">
            <p>
              Browse our portfolio to see the magic we create with cutting-edge technologies including
              XR, AR, AI and 3D.
            </p>
          </div>
        </div>
        <div className="left-bar">
          <div className="parent">
            {["AR", "3D", "AI", "XR"].map((value) => (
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
            <img alt="icon" src="/labs/images/icons/rightBar.svg" />
            <p className="progress" ref={progressRef}>
              0%
            </p>
            <img alt="icon" src="/labs/images/icons/rightBar.svg" />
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
              <img className={`active off${soundOn ? "" : " active"}`} alt="lines" src="/labs/images/icons/WavesOff.png" />
              <img className={`on${soundOn ? " active" : ""}`} alt="lines" src="/labs/images/icons/Waves.png" />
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

      <div className="click-and-hold" ref={holdRef}>
        <div className="wrapper">
          <p className="text">
            <span>Are you ready to step into the future?</span>
            <span>Click and hold</span>
            <span>Tap and hold</span>
          </p>
          <div className="progress">
            <div className="progress-bar" ref={holdBarRef} />
          </div>
        </div>
      </div>

      <div id="cursor" ref={cursorRef}>
        <div className="wrapper">
          <div className="text">
            <p ref={cursorTextRef} />
          </div>
        </div>
      </div>

      <div className="transition-component">
        <div className="wrapper">
          <img alt="logo" className="logo" src="/labs/images/icons/Logo_labs.svg" />
        </div>
        <div className="dots" />
      </div>

      <header style={{ opacity: 1 }}>
        <div className="header">
          <div className="header-logo">
            <span>
              <a href="/labs" aria-current="page">
                <img src="/labs/images/icons/Logo.svg" alt="Logo" />
              </a>
            </span>
          </div>
          <div className="right-menu">
            <a href="/labs">[<span>Work</span>]</a>
            <a target="_blank" rel="noreferrer" href="https://noomoagency.com/?ref=labs">
              [<span>Noomo Agency</span>]
            </a>
            <a href="/labs">[<span>Contact</span>]</a>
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
                  <a href="/labs">[<span>Home</span>]</a>
                </span>
                <span>
                  <a href="/labs">[<span>Work</span>]</a>
                </span>
                <a target="_blank" rel="noreferrer" href="https://noomoagency.com">
                  [<span>Noomo Agency</span>]
                </a>
                <span>
                  <a href="/labs">[<span>Contact</span>]</a>
                </span>
              </div>
              <div className="bottom">
                <a target="_blank" rel="noreferrer" href="https://www.linkedin.com/company/noomoagency/mycompany/">
                  LinkedIn
                </a>
                <a target="_blank" rel="noreferrer" href="https://noomoagency.com">
                  Instagram
                </a>
                <a target="_blank" rel="noreferrer" href="https://twitter.com/NoomoAgency">
                  Twitter
                </a>
                <a target="_blank" rel="noreferrer" href="mailto:hello@noomoagency.com">
                  hello@noomoagency.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}

function Customizer() {
  const [activeMenu, setActiveMenu] = useState(0);
  const jelColor = useLabsStore((state) => state.jelColor);
  const jelColor2 = useLabsStore((state) => state.jelColor2);
  const jelOpacity = useLabsStore((state) => state.jelOpacity);
  const jelReflectivity = useLabsStore((state) => state.jelReflectivity);
  const setJelColor = useLabsStore((state) => state.setJelColor);
  const setJelColor2 = useLabsStore((state) => state.setJelColor2);
  const setJelOpacity = useLabsStore((state) => state.setJelOpacity);
  const setJelReflectivity = useLabsStore((state) => state.setJelReflectivity);

  const menuStyle = (index: number) => ({
    opacity: activeMenu === index ? 1 : 0,
    pointerEvents: (activeMenu === index ? "auto" : "none") as "auto" | "none",
  });

  return (
    <div className="ar-mode">
      <img alt="icon" className="jel-icon" src="/labs/images/icons/JelIcon.svg" />
      <div className="options-menu">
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
            <button type="button" className="item color-item" aria-label="Inner colour" onClick={() => setActiveMenu(0)}>
              <div className="color" style={{ backgroundColor: jelColor }} />
            </button>
            <button type="button" className="item color-item" aria-label="Outer colour" onClick={() => setActiveMenu(1)}>
              <div className="color" style={{ backgroundColor: jelColor2 }} />
            </button>
            <button type="button" className="item" aria-label="Opacity" onClick={() => setActiveMenu(2)}>
              <img alt="pattern" className="pattern" src="/labs/images/icons/patternCus1.png" />
            </button>
            <button type="button" className="item" aria-label="Reflectivity" onClick={() => setActiveMenu(3)}>
              <img alt="pattern" className="pattern" src="/labs/images/icons/patternCus2.png" />
            </button>
          </div>
        </div>
        <div className="bottom">
          <img alt="icon" className="restart" src="/labs/images/icons/restartIcon.svg" />
          <p className="title">customize me</p>
          <div className="place" />
        </div>
      </div>
    </div>
  );
}