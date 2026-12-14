import { describe, expect, it } from "vitest";
import { calculateReadingProgress } from "../src/composables/useReadingProgress";

describe("reading progress boundaries", () => {
  it("uses the article footprint, floors percentages and clamps short pages", () => {
    expect(calculateReadingProgress(0, 400, 2000, 800)).toBe(0);
    expect(calculateReadingProgress(800, 400, 2000, 800)).toBe(50);
    expect(calculateReadingProgress(801, 400, 2000, 800)).toBe(50);
    expect(calculateReadingProgress(1600, 400, 2000, 800)).toBe(100);
    expect(calculateReadingProgress(9999, 400, 2000, 800)).toBe(100);
    expect(calculateReadingProgress(0, 400, 100, 800)).toBe(0);
    expect(calculateReadingProgress(10, 400, 100, 800)).toBe(100);
  });
});
