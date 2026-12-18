// Local preview of the docs site: renders each page on request, so edits show on reload.
// usage: node serve.js [port, default 4300]   then open http://127.0.0.1:4300/kyvo/ (the built gallery is at /kyvo/gallery/)
const http = require('http'), fs = require('fs'), path = require('path');
const { pages, page, urlOf, demoPage } = require('./render.js');
const PORT = +process.argv[2] || 4300, TYPES = { '.css': 'text/css', '.js': 'text/javascript' };

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (!url.startsWith('/kyvo/')) { res.writeHead(302, { Location: '/kyvo/' }); return res.end(); }
  let rest = url.slice('/kyvo/'.length);
  // The built gallery (node examples/gallery/build.js app), so the header's Gallery link works here.
  if (rest.startsWith('gallery/')) {
    const GALLERY = path.join(__dirname, '../examples/gallery'), file = path.join(GALLERY, rest.slice(8) || 'index.html');
    if (!file.startsWith(GALLERY + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }[path.extname(file)] + '; charset=utf-8' });
    return fs.createReadStream(file).pipe(res);
  }
  // A live example (see render.js) and the core.js it runs on.
  const demo = rest.match(/^demo\/(\w+)\.html$/);
  if (demo || rest === 'core.js') {
    const body = demo ? demoPage(demo[1]) : fs.readFileSync(path.join(__dirname, '../core.js'));
    if (body == null) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': (demo ? 'text/html' : 'text/javascript') + '; charset=utf-8' });
    return res.end(body);
  }
  if (rest === 'site.css' || rest === 'site.js') {
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(rest)] + '; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, rest)).pipe(res);
  }
  if (rest === '' || rest.endsWith('/')) rest += 'index.html';
  const rel = pages().find(p => urlOf(p) === rest);
  if (!rel) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page(rel, { note: 'Local preview · docs/' + rel }));
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/kyvo/`));
