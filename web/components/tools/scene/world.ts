import type { PerspectiveCamera, Scene } from "three";

export type Pose = {
  /** Since the start, and since the last picture. */
  time: number;
  seconds: number;
  /** The object under the mouse or the keyboard, or -1. */
  looked: number;
  /** Where the mouse is across the window, from -1 to 1. */
  lean: number;
};

/** What `mountToolScene` can draw. */
export type World = {
  scene: Scene;
  pose(pose: Pose): void;
  aim(camera: PerspectiveCamera, width: number, height: number): void;
  setRatio(ratio: number): void;
  dispose(): void;
};
