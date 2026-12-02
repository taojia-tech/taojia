"use client";

import type { LabsScene } from "./scene";

/**
 * Small bridge between the WebGL stage and the overlay UI. The original app used
 * a Pinia store as an event bus (`$onAction`); this module plays the same role
 * without pulling React state into the render loop.
 */
export const sceneRef: { current: LabsScene | null } = { current: null };