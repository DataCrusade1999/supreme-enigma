import { describe, expect, it } from "vitest";
import { createPace } from "./pace";

/** Runs ten seconds of frames; a frame is `drawn` long after a drawn one and `empty` after an empty one. */
function run(drawn: number, empty: number) {
  const pace = createPace();
  const said = { draw: 0, wait: 0, slow: 0 };
  let step = drawn;
  for (let time = 0; time < 10; time += step) {
    const verdict = pace.tick(step);
    said[verdict]++;
    step = verdict === "wait" ? empty : drawn;
  }
  return said;
}

describe("createPace", () => {
  it("draws every frame on a device that keeps up", () => {
    expect(run(1 / 60, 1 / 60)).toMatchObject({ wait: 0, slow: 0 });
    expect(run(1 / 120, 1 / 120)).toMatchObject({ wait: 0, slow: 0 });
  });

  it("calls a device slow when only drawn frames are late", () => {
    expect(run(1 / 30, 1 / 60).slow).toBeGreaterThan(0);
  });

  it.each([50, 30])("doesn't blame the device for a %i Hz screen, and asks once", (hz) => {
    expect(run(1 / hz, 1 / hz)).toMatchObject({ wait: 8, slow: 0 });
  });
});
