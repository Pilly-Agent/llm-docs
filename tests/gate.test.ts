import { describe, expect, it } from "vitest";
import { evaluateRules, passes } from "../src/gate/rules";
import { features } from "../src/market/book";
import { healthyCoin } from "./helpers";

const failed = (over = {}, now = 1_300) =>
  evaluateRules(features(healthyCoin(over), now))
    .filter((r) => !r.pass)
    .map((r) => r.id);

describe("gate", () => {
  it("passes a healthy coin", () => {
    expect(passes(evaluateRules(features(healthyCoin(), 1_300)))).toBe(true);
  });

  it("names the rule that refused", () => {
    expect(failed({ creatorSold: true })).toEqual(["creator_holding"]);
    expect(failed({ complete: true })).toEqual(["on_curve"]);
    expect(failed({ mayhemMode: true })).toEqual(["not_mayhem"]);
    expect(failed({}, 1_010)).toEqual(["age"]);
  });

  it("refuses a concentrated coin", () => {
    const holdings = healthyCoin().holdings.set("whale", 500_000_000_000n);
    expect(failed({ holdings })).toContain("concentration");
  });
});
