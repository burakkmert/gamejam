import { describe, expect, it } from "vitest";
import { cameraFor, coversView, OBJECTS, ROOM_H, ROOM_W, TV_H, TV_QUAD, TV_W, tvTransform, WALK_ORDER, type CameraTarget } from "@/components/room/geometry";

/** matrix3d dizisini (sütun sırası) bir noktaya uygular. */
function project(matrix: string, x: number, y: number): [number, number] {
  const m = matrix.slice("matrix3d(".length, -1).split(",").map(Number);
  const X = m[0] * x + m[4] * y + m[12];
  const Y = m[1] * x + m[5] * y + m[13];
  const W = m[3] * x + m[7] * y + m[15];
  return [X / W, Y / W];
}

describe("oyun odası geometrisi", () => {
  it("TV ekranının dört köşesi görseldeki TV köşelerine oturur", () => {
    const m = tvTransform();
    const corners: [number, number][] = [
      [0, 0],
      [TV_W, 0],
      [TV_W, TV_H],
      [0, TV_H],
    ];
    corners.forEach(([x, y], i) => {
      const [px, py] = project(m, x, y);
      expect(px).toBeCloseTo(TV_QUAD[i][0], 1);
      expect(py).toBeCloseTo(TV_QUAD[i][1], 1);
    });
  });

  it("eşyalar oda görselinin içinde durur ve kamera alanı eşyayı kapsar", () => {
    for (const o of Object.values(OBJECTS)) {
      const [l, t, r, b] = o.box;
      expect(l).toBeGreaterThanOrEqual(0);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(ROOM_W);
      expect(b).toBeLessThanOrEqual(ROOM_H);
      expect(o.view[0]).toBeLessThanOrEqual(l);
      expect(o.view[2]).toBeGreaterThanOrEqual(r);
    }
  });

  it("kamera her ekran boyunda görüntüyü boşluk bırakmadan doldurur", () => {
    const targets: CameraTarget[] = [{ kind: "home" }, { kind: "tv" }, ...Object.keys(OBJECTS).map((id) => ({ kind: "object", id }) as CameraTarget)];
    const sizes = [
      [1366, 800, false],
      [1920, 1000, false],
      [900, 500, false],
      [375, 300, true],
      [768, 470, true],
    ] as const;
    for (const t of targets) {
      for (const [w, h, tall] of sizes) {
        const cam = cameraFor(t, w, h, tall);
        expect(cam.scale).toBeGreaterThan(0);
        expect(coversView(cam, w, h)).toBe(true);
      }
    }
  });

  it("geniş ekranda eşya açılınca eşya panelin karşı tarafında görünür", () => {
    const w = 1366;
    const h = 800;
    const left = cameraFor({ kind: "object", id: "arcade" }, w, h, false);
    const [l, , r] = OBJECTS.arcade.box;
    expect(((l + r) / 2) * left.scale + left.x).toBeLessThan(w / 2);
    const right = cameraFor({ kind: "object", id: "jury" }, w, h, false);
    const [l2, , r2] = OBJECTS.jury.box;
    expect(((l2 + r2) / 2) * right.scale + right.x).toBeGreaterThan(w / 2);
  });

  it("ok tuşlarıyla gezinme bütün eşyalardan ve odanın tamamından geçer", () => {
    expect(new Set(WALK_ORDER)).toEqual(new Set([...Object.keys(OBJECTS), "home"]));
  });
});
