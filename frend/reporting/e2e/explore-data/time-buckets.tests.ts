// The step a date is grouped by (`lib/explore-data/smart-defaults/buckets.ts`).

import { guessTimeBucket, isTemporalExtraction } from "@/lib/explore-data/smart-defaults";

describe("Bucket auto-selection", () => {
  it("7-day range suggests DAY — short ranges need day-level resolution", () => {
    const bucket = guessTimeBucket("2024-06-01", "2024-06-08");
    expect(bucket).toBe("day");
  });

  it("12-month range suggests MONTH", () => {
    const bucket = guessTimeBucket("2023-06-01", "2024-06-01");
    expect(bucket).toBe("month");
  });

  it("5-year range suggests month/quarter/year — stays readable", () => {
    const bucket = guessTimeBucket("2020-06-01", "2025-06-01");
    expect(["month", "quarter", "year"]).toContain(bucket);
  });
});

describe("A part of a date is a name, not a time line", () => {
  it("the day of the week is a part of a date", () => expect(isTemporalExtraction("day-of-week")).toBe(true));
  it("a month of a year is a step along the time line", () => expect(isTemporalExtraction("month")).toBe(false));
});
