# TodoMVC

The [TodoMVC application specification](https://github.com/tastejs/todomvc/blob/master/app-spec.md) in kyvo, with the
standard TodoMVC markup and stylesheets and no CSS of its own.

    node build.js app && open index.html     # PROD=1 for a minified build

The specs, in a development and then a production build, from this folder:

    node build.js test && ../../../../../node_modules/.bin/karma start karma.conf.js
    PROD=1 node build.js test && ../../../../../node_modules/.bin/karma start karma.conf.js

| File | What it holds |
|---|---|
| `src/store.js` | the todos and the filter, saving with `watch`, and derived data |
| `src/actions.js` | every change to the todos |
| `src/app.js` | the components; edit mode is each row's `ctx.state`, the route comes from `listen` |

The todos are saved in `localStorage` under `todos-kyvo`.

## Vendored stylesheets

Both are unmodified copies from the npm packages, each with the package's license file beside it.

| Folder | Source | Version | License |
|---|---|---|---|
| `vendor/todomvc-app-css/` | [todomvc-app-css](https://github.com/tastejs/todomvc-app-css), by Sindre Sorhus | 2.4.3 | [CC BY 4.0](vendor/todomvc-app-css/license) |
| `vendor/todomvc-common/` | [todomvc-common](https://github.com/tastejs/todomvc-common), by TasteJS | 1.0.5 | [MIT](vendor/todomvc-common/license) |
