import assert from "node:assert/strict";
import test from "node:test";
import { tabletPhotoRows } from "../src/tabletPhotoLayout.ts";

const photo = (id, ratio) => ({
  id,
  title: id,
  href: "/api/fotos/" + id,
  image: "/api/fotos/" + id + "?w=480",
  imageAspectRatio: ratio,
});

test("el álbum conserva el orden y la proporción de una página completa al cambiar el ancho", () => {
  const page = Array.from({ length: 48 }, (_, i) => photo(String(i), [2 / 3, 1, 1.5, 2][i % 4]));
  for (const width of [624, 830, 1104]) {
    const groups = tabletPhotoRows(page, width);
    assert.ok(groups.length > 1);
    assert.deepEqual(
      groups.flatMap((row) => row.tiles.map((tile) => tile.photo)),
      page,
    );
    let offset = 0;
    for (const group of groups) {
      assert.equal(group.offset, offset);
      const occupied =
        group.tiles.reduce((total, tile) => total + tile.width, 0) + (group.tiles.length - 1) * 8;
      assert.ok(occupied <= width + 0.001 && occupied > 0);
      for (const tile of group.tiles)
        assert.ok(Math.abs(tile.width / tile.height - tile.photo.imageAspectRatio) < 0.000001);
      offset += group.tiles.length;
    }
  }
});

test("las fotos antiguas conservan su visor y el estado vacío no crea miniaturas", () => {
  const old = photo("old", undefined);
  const empty = { id: "empty", title: "Aún no hay fotos" };
  assert.deepEqual(tabletPhotoRows([empty], 1104), []);
  assert.deepEqual(tabletPhotoRows([old], 0), []);
  const [group] = tabletPhotoRows([empty, old], 1104);
  assert.equal(group.tiles[0].photo.href, old.href);
  assert.equal(group.tiles[0].width / group.tiles[0].height, 1.5);
});
