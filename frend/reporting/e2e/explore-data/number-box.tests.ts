// The number box of the panel (`lib/explore-data/number-box.ts`): what a person types is a number, nothing, not finished
// yet, or not allowed with a reason they can read. Nothing else ever reaches a widget.

import { readNumber, type NumberRules } from "@/lib/explore-data/number-box";

const value = (text: string, rules?: NumberRules) => {
  const typed = readNumber(text, rules);
  return typed.is === "number" ? typed.value : typed.is === "wrong" ? typed.why : typed.is;
};

describe("NUMBER BOX — only what is allowed reaches the widget", () => {
  it("empty stays empty, it is not zero", () => {
    expect(value("")).toBe("empty");
    expect(value("  ")).toBe("empty");
    expect(value("0")).toBe(0);
  });
  it("reads negatives, decimals and numbers pasted from a sheet", () => {
    expect(value("-5")).toBe(-5);
    expect(value("1.5")).toBe(1.5);
    expect(value(".5")).toBe(0.5);
    expect(value("-0.25")).toBe(-0.25);
    expect(value("1,234,567.8")).toBe(1234567.8);
  });
  it("lets a person type: a number on its way is not wrong", () => {
    for (const text of ["-", ".", "-."]) expect(value(text)).withContext(text).toBe("unfinished");
    expect(value("1.")).toBe(1);
  });
  it("says what is wrong in plain words", () => {
    expect(value("abc")).toBe("This is not a number.");
    expect(value("12px")).toBe("This is not a number.");
    expect(value("1e5")).toBe("This is not a number.");
    expect(value("1,5")).toBe("Write decimals with a point, as in 1.5.");
    expect(value("2.5", { whole: true })).toBe("A whole number, please.");
  });
  it("keeps a limit: below, equal, above", () => {
    const one = { atLeast: 1, atMost: 100 };
    expect(value("0", one)).toBe("1 is the least.");
    expect(value("1", one)).toBe(1);
    expect(value("100", one)).toBe(100);
    expect(value("101", one)).toBe("100 is the most.");
  });
  it("keeps the two ends of a range apart: equal is wrong too, and an end not set is no limit", () => {
    const min = { below: { value: 50, name: "the maximum" } };
    expect(value("49.9", min)).toBe(49.9);
    expect(value("50", min)).toBe("Must be less than the maximum, 50.");
    expect(value("60", min)).toBe("Must be less than the maximum, 50.");
    expect(value("60000000", { below: { value: 50_000_000, name: "the maximum" } })).toBe("Must be less than the maximum, 50,000,000.");
    const max = { above: { value: -10, name: "the minimum" } };
    expect(value("-10", max)).toBe("Must be more than the minimum, -10.");
    expect(value("-9", max)).toBe(-9);
    expect(value("5", { below: { value: undefined, name: "the maximum" } })).toBe(5);
  });
});
