# Deployment

## GitHub Pages

This project is configured for GitHub Pages at `https://mechsec90.github.io/cadbuddy/`.

1. Push the `main` branch to GitHub.
2. In the repository settings, open **Pages**.
3. Set **Source** to **GitHub Actions**.
4. The workflow `.github/workflows/deploy.yml` builds the app with Vite and deploys `dist/`.
5. Wait for the workflow to finish, then open the Pages URL.

The Vite `base` is set to `./` (relative) in `vite.config.js`. This lets the same build work at `/cadbuddy/` on GitHub Pages and at `/` on other hosts. Do not change it to an absolute path unless you only target one fixed path.

## Local build check

```bash
bun install
bun test
bun run build
bun run preview
```

Open `http://127.0.0.1:4173/cadbuddy/` after `bun run preview`.

## Independent hosting

The built `dist/` folder is static. You can host it on any static host. Keep the base path matching the URL path. For a root domain, set `base: '/'` in `vite.config.js` and rebuild.

## Freebuff hosting

The live Freebuff deployment remains available at `https://cadbuddy-wvgc48.freebuff.site`. It is optional and not required for the app to work.
