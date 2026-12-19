import { describe, expect, it } from "vitest";
import { fitView, OSM_TILES, project, tileSrc, unproject } from "../src/osm-map";

describe("osm map maths", () => {
  it("projects and unprojects back to the same point", () => {
    const p = project(60.17, 24.94, 10);
    const back = unproject(p.x, p.y, 10);
    expect(back.lat).toBeCloseTo(60.17, 6);
    expect(back.lon).toBeCloseTo(24.94, 6);
  });

  it("builds OpenStreetMap tile addresses", () => {
    expect(tileSrc(OSM_TILES, 9, 291, 145)).toBe("https://tile.openstreetmap.org/9/291/145.png");
    expect(tileSrc("https://{s}.example.com/{z}/{x}/{y}.png", 1, 0, 1)).toBe(
      "https://b.example.com/1/0/1.png",
    );
  });

  it("fits a small area closer than the whole of Finland", () => {
    const small = fitView(
      [
        [60.0, 24.5],
        [60.3, 25.1],
      ],
      400,
      220,
    );
    const finland = fitView(
      [
        [59.7, 19.5],
        [70.1, 31.6],
      ],
      400,
      220,
    );
    expect(small.z).toBeGreaterThan(finland.z);
    expect(small.lat).toBeCloseTo(60.15);
    expect(finland.z).toBeGreaterThanOrEqual(3);
  });

  it("never zooms past street level for a single point", () => {
    expect(
      fitView(
        [
          [60.1, 24.9],
          [60.1, 24.9],
        ],
        400,
        220,
      ).z,
    ).toBe(13);
  });
});
