# Workshop development

Make shared Workshop UI, feature, and data-access changes in `src/`. The website renders this source directly, the local Tauri app loads the same Vite server, and Expo opens a build of the same source inside its native shell. Keep desktop window integration in `src-tauri/` and Expo navigation, safe areas, and native interactions in `mobile/`.

For changes that affect Workshop across platforms, check the website at desktop and phone widths and exercise the relevant desktop and mobile entry points. Use `npm run build` for the shared client. Run `npm run desktop:dev` for the local desktop app. From `mobile/`, run `npm run typecheck` and `npm run export` for mobile shell changes. Record any surfaces that still need a device check.

The API lives in the sibling `api/` checkout of `rZulan/DevHubAPI`. Keep breaking API changes and their client updates paired across the two repositories. Follow the [development setup](README.md#develop-workshop-across-platforms) when opening a new machine or session.
