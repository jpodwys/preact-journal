# Reading list: the tutorial's finished app

The app built step by step in the [tutorial](../../docs/tutorial.md): add, mark as read, rename, filter and remove books,
with an undo toast, saved in `localStorage`, and rows that animate out. It uses every part of kyvo's API in about 130
lines.

    node build.js app && open index.html                                             # try it
    node build.js test && ../../../../node_modules/.bin/karma start karma.conf.js   # 6 specs (PROD=1 for the minified build)

The source imports `./kyvo/core.js` and `./kyvo/helpers.js` exactly as the tutorial does; `build.js` points those at
this package's own files, so the example always runs the current kyvo.
