# 字龍蛋

A Traditional Chinese character game for young learners. Children hatch dragon eggs and evolve ten 3D dragons, one for each common component (包, 青, 巴, 也, 工, 方, 交, 主, 皮, 古).

| Stage | Game |
|---|---|
| 龍蛋 to 龍寶寶 | 找相同的字: find the matching characters |
| 龍寶寶 to 小龍 | 找相同的部件: find characters that share a component |
| 小龍 to 大龍 | 找不相同的字: spot the odd one out |
| 大龍 to 閃閃大龍 | Five rounds in a row right first time |

## Run it

There is no build step. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8765
```

Then go to http://localhost:8765.

## Files

- `index.html`: the game, its styles, and the word lists (the `F` and `W` tables at the top of the script)
- `dragon3d.js`: the 3D scene. Without WebGL the game uses its built-in drawings instead.
- `models/`: dragon models
- `fonts/`: 楷書 lettering
- `images/`: the background, the icon, and `share.jpg`, the preview shown when the link is shared
- `vendor/`: three.js r147 and its GLTF loader

After every page the player earns one fruit to toss to the moving dragon. The page only counts once the dragon eats the fruit. A badly aimed throw misses, and the player does another page to earn a new fruit. After each miss in a row the dragon reaches a little further.

## Saving progress

- Children tap or type their name when the game opens. Progress is saved automatically under that name, in that browser on that device only.
- Clearing the browser's data, or using another browser or device, starts from the beginning.

## After changing dragon3d.js

Change the `?v=` number on its `<script>` line at the end of `index.html`, so browsers fetch the new file instead of a saved copy.

## Changing the text

The lettering file only contains characters the game uses. After adding new ones, run `python3 tools/make_font.py path/to/TW-Kai.ttf`.
 Characters are read aloud only if the device has a Cantonese or Mandarin voice.

See [CREDITS.md](CREDITS.md) for model, library and font licences.
