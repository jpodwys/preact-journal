// Local preview of the docs site: renders each page on request, so edits show on reload.
// usage: node serve.js [port, default 4300]   then open http://127.0.0.1:4300/kyvo/
const http = require('http'), fs = require('fs'), path = require('path');
const { pages, page, urlOf } = require('./render.js');
const PORT = +process.argv[2] || 4300, TYPES = { '.css': 'text/css', '.js': 'text/javascript' };

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (!url.startsWith('/kyvo/')) { res.writeHead(302, { Location: '/kyvo/' }); return res.end(); }
  let rest = url.slice('/kyvo/'.length);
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
