// The rows a chart draws when there are more than it can show (`lib/explore-data/smart-defaults/rendering.ts`).

import { clipTopN, sortBarsDesc } from "@/lib/explore-data/smart-defaults";

describe("The rows a chart draws", () => {
  it("clipTopN keeps the highest-value N rows and discards the rest", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ category: `cat${i}`, value: i * 10 }));
    const clipped = clipTopN(rows, "value", 5);
    expect(clipped.rows.length).toBe(5);
    expect(clipped.rows[0]["value"]).toBe(190);
  });

  it("sortBarsDesc reorders rows so the tallest bar comes first", () => {
    const rows = [
      { label: "small",  value: 10  },
      { label: "big",    value: 100 },
      { label: "medium", value: 50  },
    ];
    const sorted = sortBarsDesc(rows, "value");
    expect(sorted[0].label).toBe("big");
    expect(sorted[sorted.length - 1].label).toBe("small");
  });
});
