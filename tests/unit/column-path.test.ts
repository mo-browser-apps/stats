import { describe, expect, it } from "vitest";
import { columnPath } from "@/domain/column-path";

const identity = (sample: number) => sample;

describe("columnPath", () => {
  it("returns an empty path for empty, all-null, or all-zero history", () => {
    expect(columnPath([], 60, identity, 100, -1)).toBe("");
    expect(columnPath([null, null], 58, identity, 100, -1)).toBe("");
    expect(columnPath([0, 0], 58, identity, 100, -1)).toBe("");
  });

  it("draws one inset column per sample and skips null slots", () => {
    expect(columnPath([10, null, 20], 57, identity, 100, -1)).toBe(
      "M 57.15,100 h 0.7 v -10 h -0.7 Z M 59.15,100 h 0.7 v -20 h -0.7 Z",
    );
  });

  it("extends from the baseline downward for direction 1", () => {
    expect(columnPath([46], 0, identity, 50, 1)).toBe("M 0.15,50 h 0.7 v 46 h -0.7 Z");
  });
});
