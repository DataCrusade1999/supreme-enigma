/** Frames to leave empty when timing the screen itself. */
const EMPTY = 8;
/** This much over the screen's own pace is slow. */
const SLACK = 1.15;

/**
 * Tells a slow device from a slow screen. Both make frames late, so when they
 * have been late for a second or two, a few frames go undrawn: if those are
 * late as well, it is the screen (50 Hz, or a battery saver's 30), and drawing
 * less would gain nothing.
 */
export function createPace() {
  let screen = 1 / 60;
  let usual = screen;
  let empty: number[] | null = null;

  return {
    /** Takes the seconds since the last frame, and says what to do with this one. */
    tick(step: number): "draw" | "wait" | "slow" {
      if (!empty) {
        usual += (step - usual) * 0.015;
        if (usual <= screen * SLACK) return "draw";
        empty = [];
        return "wait";
      }
      empty.push(step);
      if (empty.length < EMPTY) return "wait";
      const middle = empty.sort((a, b) => a - b)[EMPTY / 2];
      empty = null;
      const slowScreen = middle > screen * SLACK;
      if (slowScreen) screen = middle;
      usual = screen;
      return slowScreen ? "draw" : "slow";
    },
  };
}
