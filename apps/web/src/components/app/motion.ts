"use client";

/**
 * App-surface motion, kept deliberately restrained:
 *  - a staggered line reveal on every route change (clip + fade, no bounce)
 *  - a magnetic pull on the floor rail links
 *  - count-up on stat values
 *
 * All of it is skipped under prefers-reduced-motion.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import gsap from "gsap";

function prefersReduced() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Staggered entrance for the page's own children on each route. */
export function useSheetReveal() {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReduced()) return;

    const targets = root.querySelectorAll<HTMLElement>(
      "[data-reveal], .tj-head, .tj-stats, .tj-blotter, .tj-panel, .tj-turn, .tj-foot",
    );
    if (targets.length === 0) return;

    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.fromTo(
      targets,
      { opacity: 0, y: 14 },
      { opacity: 1, y: 0, duration: 0.5, stagger: 0.045, clearProps: "opacity,transform" },
    );

    return () => {
      tl.kill();
    };
  }, [pathname]);

  return ref;
}

/** Magnetic pull: the element leans toward the cursor, then springs back. */
export function useMagnetic<T extends HTMLElement>(strength = 0.28) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReduced()) return;
    if (window.matchMedia("(hover: none)").matches) return;

    const xTo = gsap.quickTo(el, "x", { duration: 0.4, ease: "power3.out" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.4, ease: "power3.out" });

    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      xTo(dx * strength);
      yTo(dy * strength);
    };
    const onLeave = () => {
      xTo(0);
      yTo(0);
    };

    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    return () => {
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
      gsap.killTweensOf(el);
    };
  }, [strength]);

  return ref;
}

/** Counts a numeric stat from zero the first time it scrolls into view. */
export function useCountUp(value: number, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReduced() || !Number.isFinite(value)) return;

    const obj = { n: 0 };
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        io.disconnect();
        gsap.to(obj, {
          n: value,
          duration: 0.9,
          ease: "power2.out",
          onUpdate: () => {
            el.textContent = Math.round(obj.n).toString().padStart(2, "0");
          },
        });
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [value, ref]);
}
