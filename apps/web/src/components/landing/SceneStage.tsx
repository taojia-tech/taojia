"use client";

import { useEffect, useRef } from "react";
import { LabsScene } from "./scene";
import { sceneRef } from "./bus";
import { useLabsStore } from "./store";

/** Hides the WebGL stage behind #home-scene and wires it to the UI store. */
export function SceneStage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRefLocal = useRef<LabsScene | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new LabsScene(host, {
      onProgress: (percentage) => useLabsStore.getState().setPreloaderPercentage(percentage),
      onReady: () => {
        const store = useLabsStore.getState();
        store.setPreloaderDone(true);
        store.setSceneStarted(true);
        scene.showScene();
      },
      onScrollProgress: (progress) => useLabsStore.getState().setScrollProgress(progress),
      onSceneStartingPosition: () => useLabsStore.getState().setSceneStartingPosition(true),
      onFinishProgress: () => useLabsStore.getState().setProgressFinished(true),
      onCursor: (text, blend) => {
        if (text) useLabsStore.getState().showCursor(text, blend);
        else useLabsStore.getState().hideCursor(blend);
      },
    });
    sceneRefLocal.current = scene;
    sceneRef.current = scene;
    scene.mount().catch((error) => {
      console.error("[labs] scene failed to mount", error);
      // Never trap the visitor if WebGL fails: release directly into the fallback page.
      const store = useLabsStore.getState();
      store.setPreloaderDone(true);
      store.setSceneStarted(true);
      store.setSceneStartingPosition(true);
      store.setProgressFinished(true);
    });

    const unsubscribe = useLabsStore.subscribe((state, previous) => {
      const current = sceneRefLocal.current;
      if (!current) return;
      if (state.jelColor !== previous.jelColor) current.setJelColor(state.jelColor);
      if (state.jelColor2 !== previous.jelColor2) current.setJelColor2(state.jelColor2);
      if (state.jelOpacity !== previous.jelOpacity) current.setJelOpacity(state.jelOpacity);
      if (state.jelReflectivity !== previous.jelReflectivity) current.setJelReflectivity(state.jelReflectivity);
      if (state.tickers !== previous.tickers) current.setTickers(state.tickers);
    });

    return () => {
      unsubscribe();
      scene.dispose();
      sceneRefLocal.current = null;
      if (sceneRef.current === scene) sceneRef.current = null;
    };
  }, []);

  return <div id="home-scene" ref={hostRef} />;
}