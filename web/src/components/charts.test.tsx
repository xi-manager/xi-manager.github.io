// Chart kit: accessible figure (title + description), "Show table" fallback with the real numbers, no dependency.
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { I18nProvider } from "../i18n";
import {
  BarChart,
  LineChart,
  Sparkline,
  StackedBar,
  tickTextWidth,
} from "./charts";

afterEach(cleanup);
const wrap = (ui: ReactElement, lang: "en" | "pt" = "en") =>
  render(<I18nProvider initial={lang}>{ui}</I18nProvider>);

/** The value labels (text-anchor end) and the x labels (text-anchor middle) of the first chart, with their x position. */
function axisTexts(container: HTMLElement) {
  const texts = Array.from(container.querySelectorAll("svg text.chart-tick"));
  const pick = (anchor: string) =>
    texts
      .filter((e) => e.getAttribute("text-anchor") === anchor)
      .map((e) => ({ x: Number(e.getAttribute("x")), s: e.textContent ?? "" }));
  return { y: pick("end"), x: pick("middle") };
}

describe("LineChart", () => {
  const props = {
    title: "Form over the last games",
    desc: "Form over 6 games, from 18 to 15; average 14.",
    labels: ["-5", "-4", "-3", "-2", "-1", "now"],
    series: [{ name: "Form", values: [18, 18, 18, 16, 14, 15] }],
    reference: { label: "average 14", value: 14 },
  };

  it("is one image with title and description for screen readers; the drawing itself is hidden from them", () => {
    const { container } = wrap(<LineChart {...props} />);
    const img = screen.getByRole("img", {
      name: "Form over the last games. Form over 6 games, from 18 to 15; average 14.",
    });
    expect(img).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(container.querySelectorAll("circle")).toHaveLength(6); // one point per value
    expect(
      container.querySelector("path.chart-path")?.getAttribute("pathLength"),
    ).toBe("1"); // animated draw
  });

  it('"Show table" reveals the same numbers as a real table (with the average line)', () => {
    wrap(<LineChart {...props} />);
    expect(screen.queryByRole("table")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show table" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    const table = screen.getByRole("table", {
      name: "Form over the last games",
    });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(1 + 6 + 1); // head + 6 points + the average line
    expect(within(rows[1]).getByRole("rowheader").textContent).toBe("-5");
    expect(within(rows[6]).getAllByRole("cell")[0].textContent).toBe("15");
    expect(within(rows[7]).getAllByRole("cell")[0].textContent).toBe("14");
    expect(
      screen
        .getByRole("button", { name: "Hide table" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Hide table" }));
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("renders nothing without data", () => {
    const { container } = wrap(
      <LineChart
        title="t"
        desc="d"
        labels={[]}
        series={[{ name: "x", values: [] }]}
      />,
    );
    expect(container.querySelector("figure")).toBeNull();
  });

  describe("wide value labels (funds)", () => {
    const days = [
      "17/12",
      "19/12",
      "21/12",
      "23/12",
      "25/12",
      "27/12",
      "29/12",
    ];
    const cases: [string, "en" | "pt", number[]][] = [
      [
        "8 digits, pt-PT",
        "pt",
        [86555750, 86800000, 87063276, 87300000, 87400000, 87500000, 87570802],
      ],
      [
        "9 digits, en",
        "en",
        [
          187570801, 187100000, 187063276, 187300000, 187400000, 187500000,
          187570802,
        ],
      ],
      [
        "negative 9 digits, pt-PT",
        "pt",
        [
          -187570802, -150000000, -100000000, -50000000, -30000000, -20000000,
          -12345678,
        ],
      ],
      [
        "negative 9 digits, en",
        "en",
        [
          -187570802, -150000000, -100000000, -50000000, -30000000, -20000000,
          -12345678,
        ],
      ],
    ];
    it.each(cases)(
      "%s: every value label ends inside the drawing (left edge >= 0), in full, and the x labels do not overlap",
      (_name, lang, values) => {
        const { container } = wrap(
          <LineChart
            title="Funds"
            desc="d"
            labels={days}
            series={[{ name: "Funds", values }]}
          />,
          lang,
        );
        const { y, x } = axisTexts(container);
        expect(y).toHaveLength(3);
        for (const t of y) {
          expect(t.x - tickTextWidth(t.s)).toBeGreaterThanOrEqual(0); // text-anchor end: the left edge is x - width
          expect(t.s.replace(/\D/g, "").length).toBeGreaterThanOrEqual(8); // exact number, not compacted
        }
        expect(x.length).toBeGreaterThanOrEqual(2);
        expect(x[x.length - 1].s).toBe("29/12"); // the last day is always shown
        for (let i = 1; i < x.length; i++)
          expect(x[i].x - x[i - 1].x).toBeGreaterThanOrEqual(
            (tickTextWidth(x[i].s) + tickTextWidth(x[i - 1].s)) / 2,
          );
        expect(x[0].x - tickTextWidth(x[0].s) / 2).toBeGreaterThanOrEqual(0);
      },
    );

    it("numbers too wide even for the widest padding become compact on all ticks, and the table keeps the exact value", () => {
      const values = [12000000000000, 12500000000000, 13000000000000];
      const { container } = wrap(
        <LineChart
          title="Funds"
          desc="d"
          labels={["a", "b", "c"]}
          series={[{ name: "Funds", values }]}
        />,
        "pt",
      );
      const { y } = axisTexts(container);
      expect(y).toHaveLength(3);
      expect(new Set(y.map((t) => t.s)).size).toBe(3);
      for (const t of y) {
        expect(t.s.replace(/\D/g, "").length).toBeLessThanOrEqual(4);
        expect(t.x - tickTextWidth(t.s)).toBeGreaterThanOrEqual(0);
      }
      fireEvent.click(screen.getByRole("button", { name: "Ver tabela" }));
      expect(
        within(screen.getByRole("table")).getAllByRole("row")[3].textContent,
      ).toContain("13");
      expect(
        within(screen.getByRole("table"))
          .getAllByRole("row")[3]
          .textContent?.replace(/\D/g, ""),
      ).toContain("13000000000000");
    });

    it("small numbers keep the compact layout (form, skill, league position)", () => {
      const { container } = wrap(
        <LineChart
          title="Form"
          desc="d"
          labels={["-2", "-1", "now"]}
          series={[{ name: "Form", values: [18, 16, 15] }]}
        />,
      );
      const { y } = axisTexts(container);
      for (const t of y) {
        expect(t.x).toBeGreaterThanOrEqual(24); // about the old 30 - 6
        expect(t.x).toBeLessThanOrEqual(28); // never the wide layout
      }
      expect(new Set(y.map((t) => t.x)).size).toBe(1); // all three share one anchor
    });
  });
});

describe("BarChart", () => {
  it("horizontal, two series: legend, one bar pair per item, table with both columns", () => {
    const { container } = wrap(
      <BarChart
        title="Goal kinds"
        desc="Goals scored and conceded by kind."
        series={["Scored", "Conceded"]}
        items={[
          { label: "Penalty", values: [70, 92] },
          { label: "Breakaway", values: [202, 314] },
        ]}
      />,
    );
    expect(container.querySelectorAll("rect.chart-bar")).toHaveLength(4);
    expect(container.querySelectorAll(".chart-legend li")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Show table" }));
    const table = screen.getByRole("table", { name: "Goal kinds" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["", "Scored", "Conceded"]);
    expect(within(table).getAllByRole("row")[2].textContent).toBe(
      "Breakaway202314",
    );
  });

  it("vertical with decimals and a suffix", () => {
    const { container } = wrap(
      <BarChart
        title="Skill by position"
        desc="d"
        orientation="vertical"
        series={["Skill"]}
        decimals={1}
        items={[
          { label: "GK", values: [4] },
          { label: "D", values: [6.25] },
        ]}
      />,
    );
    expect(container.querySelectorAll("rect.chart-bar")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Show table" }));
    expect(
      within(screen.getByRole("table")).getAllByRole("row")[2].textContent,
    ).toBe("D6.3");
  });

  describe("vertical, many buckets (market history: 40-100+ months on a 300-unit-wide phone chart)", () => {
    const months = (n: number, f: (i: number) => [number, number]) =>
      Array.from({ length: n }, (_, i) => ({
        label: `${String(20 + Math.floor(i / 12)).padStart(2, "0")}-${String((i % 12) + 1).padStart(2, "0")}`,
        values: f(i),
      }));
    const texts = (c: HTMLElement, axis: "x" | "value") =>
      Array.from(c.querySelectorAll(`svg text[data-axis="${axis}"]`)).map(
        (e) => ({
          x: Number(e.getAttribute("x")),
          y: Number(e.getAttribute("y")),
          s: e.textContent ?? "",
        }),
      );

    it.each([1, 3, 5, 12, 60, 120])(
      "%i buckets: month labels never touch, the last month is named, every label stays inside the drawing",
      (n) => {
        const items = months(n, (i) => [1 + (i % 14), (i * 7) % 5]);
        const { container } = wrap(
          <BarChart
            title="Moves"
            desc="d"
            orientation="vertical"
            series={["In", "Out"]}
            items={items}
          />,
        );
        const x = texts(container, "x");
        expect(x.length).toBeGreaterThanOrEqual(1);
        expect(x[x.length - 1].s).toBe(items[n - 1].label);
        for (const t of x) {
          expect(t.x - tickTextWidth(t.s) / 2).toBeGreaterThanOrEqual(-0.5);
          expect(t.x + tickTextWidth(t.s) / 2).toBeLessThanOrEqual(300.5);
        }
        for (let i = 1; i < x.length; i++)
          expect(x[i].x - x[i - 1].x).toBeGreaterThanOrEqual(
            (tickTextWidth(x[i].s) + tickTextWidth(x[i - 1].s)) / 2,
          );
        for (const r of container.querySelectorAll("rect.chart-bar"))
          expect(Number(r.getAttribute("width"))).toBeGreaterThan(0);
      },
    );

    it.each([
      ["pt", 12],
      ["en", 12],
      ["pt", 60],
      ["en", 120],
    ] as const)(
      "%s, %i buckets: value labels either fit or are omitted, and the highest bar is always printed",
      (lang, n) => {
        const items = months(n, (i) => [1 + ((i * 5) % 14), (i * 3) % 6]);
        const { container } = wrap(
          <BarChart
            title="Moves"
            desc="d"
            orientation="vertical"
            series={["In", "Out"]}
            items={items}
          />,
          lang,
        );
        const v = texts(container, "value");
        expect(v.length).toBeGreaterThanOrEqual(1);
        expect(v.length).toBeLessThan(2 * n + 1);
        expect(v.some((t) => t.s === "14")).toBe(true); // the maximum
        expect(v.some((t) => t.s === "0")).toBe(false); // no zero smear in a crowded chart
        for (const t of v) {
          expect(t.x - tickTextWidth(t.s) / 2).toBeGreaterThanOrEqual(-0.5);
          expect(t.x + tickTextWidth(t.s) / 2).toBeLessThanOrEqual(300.5);
        }
        for (let i = 0; i < v.length; i++)
          for (let j = i + 1; j < v.length; j++) {
            const sameLine = Math.abs(v[i].y - v[j].y) < 10.5;
            const apart =
              Math.abs(v[i].x - v[j].x) >=
              ((tickTextWidth(v[i].s) + tickTextWidth(v[j].s)) / 2) * 0.88;
            expect(!sameLine || apart).toBe(true);
          }
      },
    );

    it("money: huge numbers become compact on the bars; the table keeps every exact value", () => {
      const items = months(8, (i) => [
        i === 5 ? 47205452 : 120000 * (i + 1),
        0,
      ]);
      const { container } = wrap(
        <BarChart
          title="Money"
          desc="d"
          orientation="vertical"
          series={["Spent", "Earned"]}
          items={items}
        />,
        "pt",
      );
      const v = texts(container, "value");
      const big = v.find((t) => /^47/.test(t.s));
      expect(big).toBeTruthy();
      expect(big?.s.replace(/\D/g, "").length).toBeLessThanOrEqual(3); // "47,2 M", not "47 205 452"
      fireEvent.click(screen.getByRole("button", { name: "Ver tabela" }));
      const row = within(screen.getByRole("table")).getAllByRole("row")[6];
      expect(row.textContent?.replace(/\D/g, "")).toContain("47205452");
    });

    it("maxBars: draws only the newest buckets, says so, and keeps all of them in the table", () => {
      const items = months(40, (i) => [i + 1, i]);
      const { container } = wrap(
        <BarChart
          title="Moves"
          desc="d"
          orientation="vertical"
          series={["In", "Out"]}
          items={items}
          maxBars={12}
          note="Last 12 months; the table has all"
        />,
      );
      expect(container.querySelectorAll("rect.chart-bar")).toHaveLength(24);
      expect(
        screen.getByText("Last 12 months; the table has all"),
      ).toBeTruthy();
      expect(
        screen
          .getByRole("img")
          .getAttribute("aria-label")
          ?.endsWith("Last 12 months; the table has all"),
      ).toBe(true);
      const x = texts(container, "x");
      expect(x[x.length - 1].s).toBe(items[39].label); // newest on the right
      expect(x.some((t) => t.s === items[0].label)).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Show table" }));
      expect(
        within(screen.getByRole("table")).getAllByRole("row"),
      ).toHaveLength(41); // head + all 40
    });

    it("maxBars: no note and nothing cut when there are fewer buckets than the limit", () => {
      const { container } = wrap(
        <BarChart
          title="Moves"
          desc="d"
          orientation="vertical"
          series={["In", "Out"]}
          items={months(5, (i) => [i + 1, i])}
          maxBars={12}
          note="Last 12 months; the table has all"
        />,
      );
      expect(container.querySelectorAll("rect.chart-bar")).toHaveLength(10);
      expect(
        screen.queryByText("Last 12 months; the table has all"),
      ).toBeNull();
    });

    it("a calm chart (4 bars, 2 series, decimals) still prints every value, as before", () => {
      const { container } = wrap(
        <BarChart
          title="Lines"
          desc="d"
          orientation="vertical"
          series={["Me", "Them"]}
          decimals={1}
          items={[
            { label: "GK", values: [6.5, 7.0] },
            { label: "D", values: [12.3, 11.9] },
            { label: "MF", values: [8.1, 8.2] },
            { label: "F", values: [9.9, 10.4] },
          ]}
        />,
      );
      expect(texts(container, "value")).toHaveLength(8);
      expect(texts(container, "x").map((t) => t.s)).toEqual([
        "GK",
        "D",
        "MF",
        "F",
      ]);
    });
  });

  it("a zero value still has a (zero-height) bar and does not break the scale", () => {
    const { container } = wrap(
      <BarChart
        title="t"
        desc="d"
        series={["v"]}
        items={[
          { label: "a", values: [0] },
          { label: "b", values: [0] },
        ]}
      />,
    );
    expect(container.querySelectorAll("rect.chart-bar")).toHaveLength(2);
  });
});

describe("StackedBar", () => {
  it("shows the parts in a legend with numbers (never colour only) and in a table", () => {
    wrap(
      <StackedBar
        title="Wins, draws and defeats"
        desc="38% wins."
        suffix="%"
        segments={[
          { label: "Win", value: 38, tone: "win" },
          { label: "Draw", value: 17, tone: "draw" },
          { label: "Defeat", value: 45, tone: "loss" },
        ]}
      />,
    );
    expect(screen.getByText("38%")).toBeTruthy();
    expect(screen.getByText("45%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show table" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Wins, draws and defeats",
      "Win38%",
      "Draw17%",
      "Defeat45%",
    ]);
  });
});

describe("Sparkline", () => {
  it("is one image whose label carries the numbers", () => {
    wrap(<Sparkline values={[18, 16, 14, 15]} label="Form" />);
    expect(
      screen.getByRole("img", { name: "Form: 18, 16, 14, 15" }),
    ).toBeTruthy();
  });
  it("renders nothing for an empty list", () => {
    const { container } = wrap(<Sparkline values={[]} label="x" />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
