import { describe, expect, it } from "vitest";

import { barPercent, formatCost, formatTokens, microsToUsd } from "./cost-format";

describe("formatCost", () => {
  it("keeps 4 decimals at or above one cent", () => {
    expect(formatCost(12_000)).toBe("$0.0120");
    expect(formatCost(1_500_000)).toBe("$1.5000");
  });

  it("keeps 6 decimals below one cent", () => {
    expect(formatCost(1_234)).toBe("$0.001234");
    expect(formatCost(500)).toBe("$0.000500");
  });

  it("renders zero without meaningless decimals", () => {
    expect(formatCost(0)).toBe("$0.00");
  });

  it("treats non-finite input as zero", () => {
    expect(formatCost(Number.NaN)).toBe("$0.00");
  });
});

describe("formatTokens", () => {
  it("groups thousands", () => {
    expect(formatTokens(1234)).toBe("1,234");
    expect(formatTokens(999_999)).toBe("999,999");
  });

  it("collapses millions", () => {
    expect(formatTokens(1_234_567)).toBe("1.2M");
    expect(formatTokens(2_000_000)).toBe("2M");
  });

  it("clamps junk to zero", () => {
    expect(formatTokens(-5)).toBe("0");
    expect(formatTokens(Number.NaN)).toBe("0");
  });
});

describe("barPercent", () => {
  it("scales against the max bucket", () => {
    expect(barPercent(50, 100)).toBe(50);
    expect(barPercent(100, 100)).toBe(100);
  });

  it("gives non-zero buckets a visible sliver", () => {
    expect(barPercent(1, 10_000)).toBe(1);
  });

  it("returns 0 when there is nothing to scale against", () => {
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(5, 0)).toBe(0);
  });
});

describe("microsToUsd", () => {
  it("divides by one million", () => {
    expect(microsToUsd(2_500_000)).toBe(2.5);
  });
});
