// usage: node test/stale-oracle.js [--verbose] [--wide]
//   --wide  also treats EVERY function expression in a few hundred real files from node_modules as a candidate effect (a stress
//           test of the text analysis on code that was never written for kyvo)
//
// Checks the dev warning for destructured `state` (core.js: reads, binds, stateNames) against ground truth. The warning reads
// source text, so its soundness question is: can it ever treat a name as "the outer copy" when it is not? TypeScript's binder
// answers that exactly, so this runs the text analysis over every `effect(...)` and `listen(...)` handler in the repo's
// own components and compares:
//   A. reads(effect, N) says N is used  =>  some N inside the effect really refers to a binding outside the effect.
//   B. for each `const N = ...` in the component (a stand-in for `const { N } = s`): reads(effect, N) and no second binding of N
//      in the component  =>  the effect's N really is that declaration.
// Either direction of mistake is counted. Only "says used but is not" is a false positive and fails the run; "says nothing
// but is" is a missed warning and is reported.
const ts = require('typescript'), fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '../../../..'), verbose = process.argv.includes('--verbose'), wide = process.argv.includes('--wide');

const files = cp.execSync("git ls-files 'client/**/*.js' 'client/**/*.jsx' 'client/**/*.tsx'", { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f &&
  !/(^|\/)(dist|node_modules|\.build|\.real-app)\//.test(f) && !/\.spec\.js$/.test(f) && !/packages\/kyvo\/(core|helpers|testing)\.js$/.test(f) && !/bundle|karma|build\.js|serve\.js/.test(f)
).map(f => path.join(root, f));
const wideFiles = [];
if (wide) {
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name != 'node_modules' && e.name != 'test' && e.name != 'tests') walk(p); } else if (/\.js$/.test(e.name) && !/\.min\.|\.bundle\./.test(e.name) && fs.statSync(p).size < 120000 && fs.statSync(p).size > 2000) wideFiles.push(p); } };
  for (const pkg of ['chai', 'mocha', 'karma', 'karma-chai', 'chai-dom', 'acorn', 'debug', 'ms', 'glob', 'minimatch', 'yargs', 'chokidar', 'express', 'body-parser', 'mysql2', 'cookie', 'semver', 'lodash', 'commander', 'rimraf', 'fs-extra', 'uglify-js', 'terser', 'preact', 'gulp', 'vinyl', 'readable-stream', 'async', 'bluebird', 'moment', 'qs', 'socket.io', 'ws', 'sinon'])
    if (fs.existsSync(path.join(root, 'node_modules', pkg))) walk(path.join(root, 'node_modules', pkg));
  wideFiles.splice(900);
}

(async () => {
  const { _reads: reads, _binds: binds, _bare: bare } = await import(path.join(root, 'client/packages/kyvo/core.js'));
  const program = ts.createProgram([...files, ...wideFiles], { allowJs: true, jsx: ts.JsxEmit.Preserve, noResolve: true, noLib: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, noEmit: true });
  const checker = program.getTypeChecker();
  const stat = { files: 0, effects: 0, namesA: 0, trueA: 0, falsePosA: 0, missedA: 0, declsB: 0, trueB: 0, falsePosB: 0, missedB: 0 };
  const bad = [], missed = [];

  const isRef = id => {
    const p = id.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === id) return false;
    if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) || ts.isJsxAttribute(p)) && p.name === id) return false;
    if (ts.isBindingElement(p) && p.propertyName === id) return false;
    if (ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p)) return false;
    if (ts.isQualifiedName(p) || ts.isJsxClosingElement(p) || ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p)) return false;
    return true;
  };
  const symOf = id => ts.isShorthandPropertyAssignment(id.parent) && id.parent.name === id ? checker.getShorthandAssignmentValueSymbol(id.parent) : checker.getSymbolAtLocation(id);
  // The declarations that really bind `N`. TypeScript's JS support also lists CommonJS property assignments (`exports.x = `) and
// `var d = require()` as "declarations" of exports/module/require/process: those bind nothing here.
const BINDING = new Set([ts.SyntaxKind.VariableDeclaration, ts.SyntaxKind.Parameter, ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.ClassDeclaration, ts.SyntaxKind.ClassExpression, ts.SyntaxKind.BindingElement]);
// (TypeScript even invents a `var require` at the first `require(...)` call of a CommonJS file, so those names are ambient here.)
const AMBIENT = new Set(['require', 'module', 'exports']);
const bindingDecls = (sym, N) => AMBIENT.has(N) ? [] : (sym?.declarations || []).filter(d => BINDING.has(d.kind) && d.name && d.name.text === N);
const idents = (node, out = []) => { if (ts.isIdentifier(node)) out.push(node); ts.forEachChild(node, c => { idents(c, out); });   // a truthy return would stop forEachChild
  return out; };
  const enclosingFn = n => { for (n = n.parent; n; n = n.parent) if (ts.isFunctionLike(n) && !ts.isClassStaticBlockDeclaration?.(n)) return n; };
  const inside = (pos, node) => pos >= node.getStart() && pos < node.end;

  for (const sf of program.getSourceFiles()) {
    const isWide = wideFiles.includes(sf.fileName);
    if (!files.includes(sf.fileName) && !isWide) continue;
    stat.files++;
    const visit = node => {
      ts.forEachChild(node, visit);
      let arg;
      if (isWide) { if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node)) || node.end - node.getStart() < 20 || node.end - node.getStart() > 3000) return; arg = node; }
      else {
        if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !/^(effect|listen)$/.test(node.expression.text)) return;
        arg = node.expression.text == 'effect' ? node.arguments[0] : node.arguments[2];
        if (!arg || !(ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) return;
      }
      const F = enclosingFn(isWide ? node : node);
      if (!F) return;
      stat.effects++; if (isWide) stat.wide = (stat.wide || 0) + 1;
      if (verbose && !isWide) console.log('EFFECT', path.relative(root, sf.fileName), JSON.stringify(arg.getText().slice(0, 80)), idents(arg).length);
      const effText = arg.getText(), refs = idents(arg).filter(isRef);
      const names = [...new Set(refs.map(r => r.text))];
      // A
      for (const N of names) {
        stat.namesA++;
        const truth = refs.some(r => r.text == N && bindingDecls(symOf(r), N).every(d => !inside(d.getStart(), arg)));
        const says = !!reads(effText, N);
        if (truth) stat.trueA++;
        if (says && !truth) { stat.falsePosA++; if (verbose) console.log('DETAIL', N, refs.filter(r => r.text == N).map(r => { const y = symOf(r); return (y ? ts.SymbolFlags[y.flags] || y.flags : 'nosym') + ' decls=' + (y?.declarations || []).map(d => ts.SyntaxKind[d.kind] + '@' + (d.getStart() - arg.getStart())).join(','); }).join(' | ')); bad.push(`A ${path.relative(root, sf.fileName)}: "${N}" in ${effText.slice(0, 60).replace(/\s+/g, ' ')}`); }
        if (!says && truth) { stat.missedA++; if (verbose) missed.push(`A ${path.relative(root, sf.fileName)}: "${N}"`); }
      }
      // B
      const Ftext = F.getText(), Fstart = F.getStart();
      for (const N of names) {
        const decl = checker.getSymbolAtLocation(refs.find(r => r.text == N))?.declarations?.find(d => ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && inside(d.getStart(), F) && enclosingFn(d) === F);
        if (!decl) continue;
        const stmt = decl.parent.parent;
        if (!ts.isVariableStatement(stmt) || stmt.declarationList.declarations.length != 1) continue;
        stat.declsB++;
        const t = bare(Ftext), a = stmt.getStart() - Fstart, b = stmt.end - Fstart;
        const blank = t.slice(0, a) + ' '.repeat(b - a) + t.slice(b);
        const says = !!reads(effText, N) && new RegExp('(?<![\\w$.])' + N.replace(/\$/g, '\\$') + '(?![\\w$])').test(blank) && !binds(blank, N);
        const truth = refs.some(r => r.text == N && symOf(r)?.declarations?.includes(decl));
        if (truth) stat.trueB++;
        if (says && !truth) { stat.falsePosB++; bad.push(`B ${path.relative(root, sf.fileName)}: "${N}" in ${effText.slice(0, 60).replace(/\s+/g, ' ')}`); }
        if (!says && truth) { stat.missedB++; if (verbose) missed.push(`B ${path.relative(root, sf.fileName)}: "${N}"`); }
      }
    };
    visit(sf);
  }
  console.log(JSON.stringify(stat));
  if (verbose) console.log(missed.join('\n'));
  if (bad.length) { console.log('FALSE POSITIVES:\n' + bad.join('\n')); process.exit(1); }
  console.log(`ok: ${stat.effects} effects/listen handlers, ${stat.namesA} names (A), ${stat.declsB} component bindings (B): no false positives`);
})();
