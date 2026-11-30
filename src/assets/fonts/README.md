# Shop page Chinese display font

`noto-serif-tc-shop-500.woff2` is a 500-weight subset of [Noto Serif TC](https://fonts.google.com/noto/specimen/Noto+Serif+TC) (SIL Open Font License 1.1). It is loaded only on the shop page, and only for Traditional Chinese titles (`桌布`, category names, and product names). Body copy stays on the UI sans-serif.

Keep the file small: it should contain just the glyphs those titles use. After you change a Chinese product name or a shop heading, rebuild the subset and commit the new woff2.

```bash
# from the repo root; needs Python 3, fonttools, brotli, and network access
python3 -m pip install fonttools brotli
python3 scripts/build-shop-font-subset
# or
npm run build-shop-font-subset
```

The script collects:

- every `name_zh` field in `src/shop-data.js`
- every `data-zh` value on `h1` and `h2` in `src/shop.html`
- fixed labels: `桌布`, `商店`, `把作品帶回家。`, `← 商店`, and `AE`

It then verifies the written file with a fontTools cmap check. Use `--check` to verify without downloading:

```bash
python3 scripts/build-shop-font-subset --check
```

This is **not** wired into the Vercel build. The site is served as static files from `src/`, and the build environment should not depend on Google Fonts or Python. Run the script when the copy changes.

See `NotoSerifTC-OFL.txt` for the licence notice.
