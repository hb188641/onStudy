# Vendored optical core: @avenra/liquid-glass

- Upstream: https://github.com/DevSam7t3/liquid-glass
- Version: 1.2.0
- Commit: 3092b5b57f2b8a4253e3bf15a2c7a39e75394d1b
- License: MIT, retained in LICENSE and bundle banner.
- `src/math.ts`, `src/filter.ts`, `src/types.ts`: unmodified upstream sources.
- `src/entry.ts`: local entry exporting only the optical APIs used by Onstudy.
- `optics.min.js`: self-contained browser bundle; no React, CDN or runtime dependencies.

Rebuild (esbuild 0.25.x or compatible):

```sh
esbuild static/assets/vendor/avenra-liquid-glass/src/entry.ts --bundle --format=iife --global-name=OnstudyGlassOptics --minify --legal-comments=inline --outfile=static/assets/vendor/avenra-liquid-glass/optics.min.js
```

The Onstudy adapter is ../../liquid-glass.js. It owns mounting, effective radius
clamping, resize batching, lifecycle cleanup and accessibility. No upstream
component wrappers, animation loops or 8px blur fallback are used. The upstream
Snell-law map generator and SVG optical pipeline are used directly.
