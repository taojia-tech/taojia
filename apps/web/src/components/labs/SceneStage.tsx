"use client";

import { useEffect, useRef } from "react";
import { LabsScene } from "./scene";
import { useLabsStore } from "./store";

/** Hides the WebGL stage behind #home-scene and wires it to the UI store. */
export function SceneStage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LabsScene | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const store = useLabsStore.getState();
    const scene = new LabsScene(host, {
      onProgress: (percentage) => useLabsStore.getState().setPreloaderPercentage(percentage),
      onReady: () => useLabsStore.getState().setPreloaderDone(true),
      onScroll: (progress) => useLabsStore.getState().setScrollProgress(progress),
      onCursor: (text, blend) => {
        if (text) useLabsStore.getState().showCursor(text, blend);
        else useLabsStore.getState().hideCursor(blend);
      },
    });
    sceneRef.current = scene;
    scene.mount().catch((error) => {
      console.error("[labs] scene failed to mount", error);
      // Never trap the visitor behind the preloader if WebGL fails.
      useLabsStore.getState().setPreloaderDone(true);
    });
    void store;

    const unsubscribe = useLabsStore.subscribe((state, previous) => {
      const current = sceneRef.current;
      if (!current) return;
      if (state.jelColor !== previous.jelColor) current.setJelColor(state.jelColor);
      if (state.jelColor2 !== previous.jelColor2) current.setJelColor2(state.jelColor2);
      if (state.jelOpacity !== previous.jelOpacity) current.setJelOpacity(state.jelOpacity);
      if (state.jelReflectivity !== previous.jelReflectivity) current.setJelReflectivity(state.jelReflectivity);
      if (state.sceneStarted && !previous.sceneStarted) current.enter();
    });

    return () => {
      unsubscribe();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  return <div id="home-scene" ref={hostRef} />;
}