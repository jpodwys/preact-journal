// Not recommended on its own: use record.js, which decides from a test run (docs/guides/setup.md) and uses this file only to
// switch parts off. Reviews kept finding programs where the analysis here left out something they needed.
//
// An esbuild plugin that leaves out the parts of core.js an app cannot reach, by analyzing its source. A development build
// gets the same core.js as production, with checks that throw if the app needs something that was left out.
//
//   plugins: [require('./src/kyvo/specialize')()]
//
// It first bundles the app with core.js left external, so that every use of kyvo in the app, its helpers and its
// dependencies is in one file with the imports named. `analyze` reads that file and decides, for each switch at the top of
// core.js, whether the app can need it. The real build then gets a core.js with the unneeded switches set to false.
//
// The rule is that a switch goes off only on proof. Anything that cannot be followed (an unknown spread, `h` passed around, a
// style that is not an object literal) keeps it on, so the cost of a construct this file does not understand is bytes.
const fs = require('fs'), path = require('path'), acorn = require('acorn');

const CORE = path.join(__dirname, 'core.js'), EXTERNAL = 'kyvo:core', NAME = 'kyvo-specialize', LOADED = '__KYVO_LOADED__';
const SWITCHES = ['EFFECT_DEPS', 'INITS', 'ANY_STYLE', 'LATE_VALUES', 'SPECIAL_ATTRS', 'LOOSE_STYLES', 'MOVES', 'SVG', 'WATCH', 'ROOTS', 'REF_CHANGES', 'ODD_KEYS', 'STRAYS', 'UNSET', 'WATCHERS'], ALL = Object.fromEntries(SWITCHES.map(s => [s, true]));
// Not looked for in the source, so this plugin always keeps them: only record.js leaves them out.
const RECORDED = ['STRAYS', 'UNSET', 'WATCHERS'];
// ATTRS: decided by the attributes an element can have. PLACES: by where it can end up. ELEMENTS: all that depends on seeing every h().
const PLACES = ['LOOSE_STYLES', 'MOVES', 'REF_CHANGES'], ATTRS = ['ANY_STYLE', 'LATE_VALUES', 'SPECIAL_ATTRS', ...PLACES, 'ODD_KEYS'], ELEMENTS = [...ATTRS, 'SVG', 'ROOTS'];
// Input types whose value does not depend on another attribute (a range clamps to min and max) and is not a checked state.
const PLAIN_INPUT = ['text', 'search', 'password', 'email', 'tel', 'url', 'submit', 'reset', 'button', 'hidden'];

const MUTATORS = /^(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)$/;
const isFn = n => /^(Arrow)?Function/.test(n.type);
const keyName = p => p.computed ? undefined : p.key.type == 'Identifier' ? p.key.name : String(p.key.value);
const strip = n => n && n.type == 'ChainExpression' ? n.expression : n;

// Reads a bundle whose only import of kyvo is EXTERNAL. Returns { SWITCH: reason it is needed, or false }.
function analyze(code) {
  const need = Object.fromEntries(SWITCHES.map(s => [s, false]));
  const keep = (names, why) => { for (const s of [].concat(names)) need[s] = need[s] || why; };
  keep(RECORDED, 'only a recording can tell (record.js)');
  let ast;
  try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); }
  catch (e) { keep(SWITCHES, `the app could not be read: ${e.message}`); return need; }   // syntax newer than acorn, decorators say

  // ---- one walk: parents, the names each function (or the module) declares, and every use of each name
  const declared = new Map([[ast, new Map()]]), uses = new Map(), calls = [], returns = new Map(), copies = [], parent = new Map(), types = new Set();
  const declare = (scope, name, node) => { const m = declared.get(scope); m.set(name, (m.get(name) || []).concat(node)); };
  const bind = (scope, p, node) => {
    if (!p) return;
    if (p.type == 'Identifier') declare(scope, p.name, node);
    else if (p.type == 'ObjectPattern') p.properties.forEach(q => bind(scope, q.type == 'RestElement' ? q : q.value, node));
    else if (p.type == 'ArrayPattern') p.elements.forEach(q => bind(scope, q, node));
    else if (p.type == 'RestElement') bind(scope, p.argument, node);
    else if (p.type == 'AssignmentPattern') bind(scope, p.left, node);
  };
  const isUse = (n, up) => !(up.type == 'MemberExpression' && up.property == n && !up.computed) &&
    !(/^(Property|MethodDefinition|PropertyDefinition)$/.test(up.type) && up.key == n && up.value != n && !up.computed) &&
    !/^(Import|Label|Break|Continue)/.test(up.type);
  (function walk(n, up, scope) {
    parent.set(n, up);
    if (isFn(n)) {
      if (n.id) declare(n.type == 'FunctionDeclaration' ? scope : (declared.set(n, new Map()), n), n.id.name, n);
      if (!declared.has(n)) declared.set(n, new Map());
      n.params.forEach(p => bind(n, p, n));
      scope = n;
    }
    if (n.type == 'VariableDeclarator') bind(scope, n.id, n);
    if (n.type == 'ClassDeclaration') declare(scope, n.id.name, n);
    if (n.type == 'CatchClause') bind(scope, n.param, n);
    if (n.type == 'ImportDeclaration') n.specifiers.forEach(s => declare(scope, s.local.name, s));
    if (n.type == 'Identifier' && isUse(n, up)) uses.has(n.name) ? uses.get(n.name).push(n) : uses.set(n.name, [n]);
    if (n.type == 'CallExpression') calls.push(n);
    if (n.type == 'ReturnStatement') returns.set(scope, (returns.get(scope) || []).concat(n.argument || []));
    if (n.type == 'ArrowFunctionExpression' && n.body.type != 'BlockStatement') returns.set(n, [n.body]);
    // A component taken out of its element and called gets props that no h() call shows.
    if (n.type == 'MemberExpression' && (n.computed ? n.property.value : n.property.name) == 'type') {
      let at = n, over = up;
      if (over.type == 'ChainExpression') { at = over; over = parent.get(at); }
      if (over.type == 'CallExpression' && over.callee == at || over.type == 'MemberExpression' && over.object == at && /^(call|apply|bind)$/.test(over.property.name)) keep(ATTRS, 'something calls a .type');
      if (over.type == 'VariableDeclarator') types.add(over.id.name);
      if (over.type == 'AssignmentExpression' && over.right == at) types.add(over.left.name);
    }
    if (n.type == 'Property' && up.type == 'ObjectPattern' && keyName(n) == 'type') types.add((n.value.left || n.value).name);
    // Code that looks inside an element could take its children out and put them somewhere else.
    if (n.type == 'MemberExpression' && !n.computed && n.property.name == 'props' || n.type == 'Literal' && n.value === 'props' || n.type == 'Property' && up.type == 'ObjectPattern' && keyName(n) == 'props') keep(PLACES, 'something reads the props of an element');
    // An element's props changed after h() made it, or an element copied with other props.
    const target = n.type == 'AssignmentExpression' ? n.left : n.type == 'UpdateExpression' || n.type == 'UnaryExpression' && n.operator == 'delete' ? n.argument
      : n.type == 'CallExpression' && n.callee.type == 'MemberExpression' && n.callee.object.name == 'Object' ? n.arguments[0] : 0;
    if (target && n.type != 'CallExpression' && strip(target).type == 'MemberExpression' && !strip(target).computed && /^(key|type)$/.test(strip(target).property.name)) keep([...PLACES, 'ODD_KEYS', 'SVG'], 'something writes to a .key or .type');
    if (target && n.type == 'CallExpression' && n.arguments.slice(1).some(a => a.type == 'ObjectExpression' && a.properties.some(p => p.key && /^(props|key|type)$/.test(keyName(p))))) keep(ELEMENTS, 'Object.assign writes props, key or type');
    for (let t = strip(target); t && t.type == 'MemberExpression'; t = strip(t.object)) if (!t.computed && t.property.name == 'props') keep(ATTRS, 'something writes to a .props object');
    if (n.type == 'ObjectExpression' && n.properties.some(p => p.type == 'SpreadElement') && n.properties.some(p => p.key && keyName(p) == 'props')) keep(ATTRS, 'an object is copied with new props');
    if (n.type == 'ObjectExpression' && n.properties.some(p => p.type == 'SpreadElement') && n.properties.some(p => p.key && /^(key|type)$/.test(keyName(p)))) copies.push(n);
    // `Reflect` says nothing when an element is frozen, as it is in development; other writes to it throw there.
    if (n.type == 'CallExpression' && n.callee.type == 'MemberExpression' && n.callee.object.name == 'Reflect' && /^(set|define|delete)/.test(n.callee.property.name)
      && !(n.arguments[1] && n.arguments[1].type == 'Literal' && !/^(key|type|props)$/.test(n.arguments[1].value))) keep(ELEMENTS, 'Reflect may change an element');
    if (n.type == 'Literal' && n.value === EXTERNAL && up.type != 'ImportDeclaration') keep(SWITCHES, 'kyvo is re-exported, or loaded with import() or require()');
    for (const k in n) {
      const v = n[k];
      if (v && typeof v == 'object') for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type == 'string') walk(c, n, scope);
    }
  })(ast, ast, ast);

  // Remembers each answer: these questions are asked over and over, and in a large app that would take most of the time.
  const once = f => { const m = new Map(); return x => { if (!m.has(x)) m.set(x, f(x)); return m.get(x); }; };
  // What `id` refers to: { node, scope }, or nothing if it is a global or declared more than once in its function.
  const resolve = once(id => {
    for (let s = parent.get(id); s; s = s == ast ? null : parent.get(s)) {
      const d = declared.has(s) && declared.get(s).get(id.name);
      if (d) return d.length == 1 ? { node: d[0], scope: s } : undefined;
    }
  });
  // The uses of a name by the scope it is declared in; those that could not be resolved (under `null`) may mean any of them.
  const byScope = once(name => {
    const m = new Map([[null, []]]);
    for (const u of uses.get(name) || []) { const r = resolve(u), k = r ? r.scope : null; m.has(k) ? m.get(k).push(u) : m.set(k, [u]); }
    return m;
  });
  const refs = (name, scope) => { const m = byScope(name), open = m.get(null), own = m.get(scope) || []; return open.length ? own.concat(open) : own; };
  // Does this use of a name (or this `a.b`) give it a new value? Patterns and loops do it too: `[X] = [Y]`, `for (X of all)`.
  const assigned = u => {
    const up = parent.get(u);
    switch (up.type) {
      case 'AssignmentExpression': case 'AssignmentPattern': case 'ForInStatement': case 'ForOfStatement': return up.left == u;
      case 'UpdateExpression': case 'ArrayPattern': case 'RestElement': return true;
      case 'Property': return parent.get(up).type == 'ObjectPattern' && up.value == u;
    }
    return false;
  };
  // The function a component name stands for: `function X() {}` or `const X = () => {}`, never reassigned.
  const fnOf = once(id => {
    const r = resolve(id), f = r && (r.node.type == 'VariableDeclarator' && r.node.id.type == 'Identifier' ? r.node.init : r.node);
    if (!f || !isFn(f) || r.scope == f) return;
    // `const f = function g() { g() }`: the uses of g are uses of f that `refs` does not find.
    if (f.type == 'FunctionExpression' && f.id && refs(f.id.name, f).some(u => u != f.id)) return;
    return refs(id.name, r.scope).some(assigned) ? undefined : { f, name: id.name, scope: r.scope };
  });

  if (calls.some(c => c.callee.name == 'eval')) keep(SWITCHES, 'eval is called');
  if (calls.some(c => c.callee.type == 'Identifier' && types.has(c.callee.name))) keep(ATTRS, 'something calls a type taken out of an object');

  // ---- the imports
  const local = { h: new Set(), effect: new Set(), state: new Set(), ref: new Set(), render: new Set(), watch: new Set() };
  for (const n of ast.body) if (n.type == 'ImportDeclaration' && n.source.value === EXTERNAL) for (const s of n.specifiers) {
    if (s.type != 'ImportSpecifier') keep(SWITCHES, 'kyvo is imported as a namespace');
    else if (local[s.imported.name]) local[s.imported.name].add(s.local.name);
  }
  if (!local.h.size) keep(ELEMENTS, 'no import of h was found');
  const refersTo = (id, names) => { if (id.type != 'Identifier' || !names.has(id.name)) return; const r = resolve(id); return !r || r.scope == ast; };
  for (const [what, names] of Object.entries(local)) for (const name of names) for (const u of uses.get(name) || []) {
    const up = parent.get(u);
    if (refersTo(u, names) && !(up.type == 'CallExpression' && up.callee == u)) keep({ h: ELEMENTS, render: 'ROOTS', watch: 'WATCH', effect: 'EFFECT_DEPS' }[what] || 'INITS', `${what} is used as a value, not called`);
  }

  // ---- props: every { key, value, spread } that can reach an element, or null when that cannot be known
  const list = (n, via, seen) => {
    n = strip(n);
    if (!n || n.type == 'Literal' && !n.value) return [];
    if (n.type == 'Identifier') return n.name == 'undefined' ? [] : fromParam(n, seen);
    if (n.type == 'ConditionalExpression') return join([list(n.consequent, true, seen), list(n.alternate, true, seen)]);
    if (n.type == 'LogicalExpression' && n.operator == '&&') return list(n.right, true, seen);
    if (n.type != 'ObjectExpression') return null;
    return join(n.properties.map(p => p.type == 'SpreadElement' ? list(p.argument, true, seen)
      : keyName(p) === undefined || keyName(p) == '__proto__' || p.kind != 'init' ? null : [{ key: keyName(p), value: p.value, via }]));
  };
  const join = parts => parts.includes(null) ? null : parts.flat();
  const propsOf = once(n => list(n, false, new Set()));
  // Is this object only read: a field, a spread, or taken apart? Handed to anything else, it could come back with more in it.
  const onlyRead = (name, scope) => refs(name, scope).every(u => {
    const up = parent.get(u);
    if (up == scope || up.type == 'RestElement' || up.type == 'SpreadElement' && parent.get(up).type == 'ObjectExpression') return true;
    if (up.type == 'VariableDeclarator' && up.init == u && up.id.type == 'ObjectPattern') return true;
    if (up.type == 'CallExpression' && refersTo(up.callee, local.h) && up.arguments[1] == u) return true;
    return up.type == 'MemberExpression' && up.object == u && !written(up);
  });
  // Is `field` (a `props.x`), or anything reached through it (`props.x.y`), changed here? Only what is done to the chain itself is
  // seen: not a change made through another name for part of it.
  const written = field => {
    let top = field, over = parent.get(top);
    for (; over.type == 'ChainExpression' || over.type == 'MemberExpression' && over.object == top; over = parent.get(top)) top = over;
    switch (over.type) {
      case 'UnaryExpression': return top == field || over.operator == 'delete';
      case 'CallExpression': {
        const c = over.callee;
        if (c == top) return top == field || MUTATORS.test(strip(top).property.name);
        return over.arguments[0] == top && c.type == 'MemberExpression' && /^(Object|Reflect)$/.test(c.object.name) && /^(assign|set|define|delete)/.test(c.property.name);
      }
    }
    return assigned(top);
  };
  // The functions that use `arguments`, through which props can be reached and changed too.
  const usesArguments = once(() => new Set((uses.get('arguments') || []).map(u => { while (u != ast && !(isFn(u) && u.type != 'ArrowFunctionExpression')) u = parent.get(u); return u; })));
  // A component's own props (`props`, or `rest` in `({ a, ...rest })`): whatever its call sites pass, if each of them is an h() call.
  const fromParam = (id, seen) => {
    const r = resolve(id), f = r && r.node;
    // `rest` in `const { a, ...rest } = props`: what `props` can hold, less the names taken out.
    if (f && f.type == 'VariableDeclarator') {
      const q = f.id.type == 'ObjectPattern' && f.init ? f.id.properties : [], last = q[q.length - 1];
      if (!last || last.type != 'RestElement' || last.argument.name != id.name || !onlyRead(id.name, r.scope)) return null;
      const all = list(f.init, true, seen), out = q.slice(0, -1).map(keyName);
      return all && all.filter(a => !out.includes(a.key));
    }
    if (!f || !isFn(f) || r.scope != f || f.params.length != 1) return null;
    const p = f.params[0], whole = p.type == 'Identifier' && p.name == id.name;
    if (!whole && !(p.type == 'ObjectPattern' && p.properties.some(q => q.type == 'RestElement' && q.argument.name == id.name))) return null;
    if (!onlyRead(id.name, f) || usesArguments().has(f)) return null;
    if (seen.has(f)) return [];
    seen = new Set(seen).add(f);
    const holder = f.type == 'FunctionDeclaration' ? f.id : parent.get(f).type == 'VariableDeclarator' && parent.get(f).id;
    if (!holder || holder.type != 'Identifier') return null;
    const c = fnOf(holder);
    if (!c || c.f != f) return null;
    return join(refs(c.name, c.scope).filter(u => u != holder).map(u => {
      const call = parent.get(u);
      return call.type == 'CallExpression' && call.arguments[0] == u && refersTo(call.callee, local.h) && !call.arguments.some(a => a.type == 'SpreadElement' && call.arguments.indexOf(a) < 2)
        ? list(call.arguments[1], true, seen) : null;
    }));
  };

  // ---- where elements end up
  const isH = n => n.type == 'CallExpression' && refersTo(n.callee, local.h);
  const literal = n => n && n.type == 'Literal' ? n.value : undefined;
  const isHost = c => typeof literal(c.arguments[0]) == 'string';
  const enclosing = n => { for (n = parent.get(n); n != ast; n = parent.get(n)) if (isFn(n)) return n; };
  // The name of a function that has just one, { name, scope, id }.
  const nameOf = f => {
    const id = f.type == 'FunctionDeclaration' ? f.id : parent.get(f).type == 'VariableDeclarator' && parent.get(f).id, c = id && id.type == 'Identifier' && fnOf(id);
    return c && c.f == f && !f.async && !f.generator ? { ...c, id } : undefined;
  };
  // Every use of a function, if each of them is `ok`.
  const usesOf = (f, ok) => { const c = nameOf(f), all = c && refs(c.name, c.scope).filter(u => u != c.id); return all && all.every(u => ok(u, parent.get(u))) ? all : undefined; };
  // Only ever used as h(F, ...): its result is the one thing its instance holds, and is compared with nothing else.
  const componentOnly = once(f => !!usesOf(f, (u, up) => isH(up) && up.arguments[0] == u));
  // Only ever called by name, f(...): what it returns is wherever it is called.
  const callsTo = once(f => usesOf(f, (u, up) => up.type == 'CallExpression' && up.callee == u));
  // What a variable is given, if that happens once, where it is declared.
  const initOf = id => {
    const r = resolve(id), v = r && r.node;
    if (!v || v.type != 'VariableDeclarator' || v.id.type != 'Identifier' || !v.init) return;
    return refs(id.name, r.scope).every(u => u == v.id || !assigned(u)) ? v.init : undefined;
  };
  // The h() calls an expression can evaluate to, or null if it can also be an element or an array from somewhere else.
  const outcomes = (n, seen = []) => {
    n = strip(n);
    if (isH(n)) return [n];
    if (n.type == 'ConditionalExpression') return join([outcomes(n.consequent, seen), outcomes(n.alternate, seen)]);
    if (n.type == 'LogicalExpression') return n.operator == '&&' ? outcomes(n.right, seen) : join([outcomes(n.left, seen), outcomes(n.right, seen)]);   // a falsy left side is no element
    if (n.type == 'Identifier' && n.name != 'undefined') { const v = initOf(n); return v && !seen.includes(v) ? outcomes(v, seen.concat(v)) : null; }
    if (n.type == 'CallExpression') {
      const f = n.callee.type == 'Identifier' && (fnOf(n.callee) || {}).f;
      return f && !seen.includes(f) && callsTo(f) ? join((returns.get(f) || []).map(r => outcomes(r, seen.concat(f)))) : null;
    }
    return /^(Literal|TemplateLiteral|BinaryExpression|UnaryExpression|UpdateExpression)$/.test(n.type) || n.type == 'Identifier' && n.name == 'undefined' ? [] : null;
  };
  // Every expression that the element (or the read of a stored one) `n` ends up in as a child or as a component's result, or null if
  // it can get anywhere else: into an array, a prop, a store, a component's children. A variable and a
  // function that is only called are followed.
  const isChild = n => { const up = parent.get(n); return isH(up) && isHost(up) && up.arguments.indexOf(n) > 1; };
  const endsIn = (n, seen = new Set()) => {
    if (seen.has(n)) return [];
    seen.add(n);
    let at = n, up = parent.get(n);
    for (; /^(Conditional|Logical|Chain)Expression$/.test(up.type); up = parent.get(at)) { if (up.test == at) return []; at = up; }
    if (up.type == 'ReturnStatement' || up.type == 'ArrowFunctionExpression' && up.body == at) {
      const f = enclosing(at), from = f && !componentOnly(f) && callsTo(f);
      return !f ? null : from ? join(from.map(u => endsIn(parent.get(u), seen))) : componentOnly(f) ? [n] : null;
    }
    let array = at;
    while (parent.get(array).type == 'ArrayExpression') array = parent.get(array);
    if (array != at && isChild(array)) return [n];
    if (up.type == 'CallExpression') { const i = up.arguments.indexOf(at); return i == 0 && refersTo(up.callee, local.render) || isChild(at) ? [n] : null; }
    // Kept in a variable, or in an object or array that is itself only read: `const pages = { a: <A/> }`, then `pages[x]`.
    const inside = up.type == 'Property' && up.value == at && parent.get(up).type == 'ObjectExpression' && parent.get(up).properties.every(p => p.kind != 'get') ? parent.get(up) : up.type == 'ArrayExpression' ? up : undefined;
    const v = inside ? parent.get(inside) : up, r = v.type == 'VariableDeclarator' && v.init == (inside || at) && v.id.type == 'Identifier' && resolve(v.id);
    if (!r || r.node != v) return null;
    return join(refs(v.id.name, r.scope).filter(u => u != v.id).map(u => {
      const m = parent.get(u);
      return !inside ? endsIn(u, seen) : m.type == 'MemberExpression' && m.object == u ? endsIn(m, seen) : null;
    }));
  };
  // The children written in an h() call, with the arrays among them taken apart as h() does. A child whose `outcomes` are not known
  // can be an array itself, and then nothing is known of the positions after it.
  const childrenOf = c => { const all = []; (function add(ns) { for (const n of ns) n && n.type == 'ArrayExpression' ? add(n.elements) : all.push(n || { type: 'Literal' }); })(c.arguments.slice(2)); return all; };
  const fixed = n => !!outcomes(n);
  // Where the element made by the call `c` goes, if that is one place: { root: f }, what the component f returns; { root: render }; or
  // { list: p, index }, always that child of the element made by p.
  const placeOf = c => {
    const all = (endsIn(c) || []).map(n => {
      let up = parent.get(n);
      for (; /^(Conditional|Logical|Chain)Expression$/.test(up.type); up = parent.get(n)) n = up;
      if (up.type == 'ReturnStatement' || up.type == 'ArrowFunctionExpression') return { root: enclosing(n) };
      if (up.type == 'CallExpression' && !isH(up)) return { root: local.render };
      while (up.type == 'ArrayExpression') up = parent.get(up);
      const kids = childrenOf(up), index = kids.indexOf(n);
      return kids.slice(0, index).every(fixed) ? { list: up, index } : {};
    });
    return all.length && (all[0].root || all[0].list) && all.every(p => p.root == all[0].root && p.list == all[0].list && p.index == all[0].index) ? all[0] : undefined;
  };
  // The calls whose elements can be compared with one made by `c`, itself included: those of the same tag that can be in its place, in
  // any parent that can be compared with its own. (Another type is replaced, not compared.) Null when that cannot be known.
  const known = new Map(), peers = c => {
    if (known.has(c)) return known.get(c);
    known.set(c, null);
    const p = isHost(c) && placeOf(c), parents = p && p.list && peers(p.list);
    const there = !p ? null : p.root == local.render ? join(renders.map(r => r.arguments[0] ? outcomes(r.arguments[0]) : null))
      : p.root ? join((returns.get(p.root) || []).map(r => outcomes(r)))
      : parents && join(parents.map(q => { const kids = childrenOf(q); return !kids.slice(0, p.index).every(fixed) ? null : kids[p.index] ? outcomes(kids[p.index]) : []; }));
    const all = there && there.every(r => isHost(r) || r.arguments[0] && r.arguments[0].type == 'Identifier' && !!fnOf(r.arguments[0])) ? [...new Set(there)].filter(r => isHost(r) && literal(r.arguments[0]) == literal(c.arguments[0])) : null;
    known.set(c, all);
    return all;
  };

  // ---- keys: what is known of a key's text. { is } for a literal, { start, end } for text around something else.
  const keyShape = n => {
    if (n.type == 'Literal') return { is: n.value };
    if (n.type == 'TemplateLiteral') return { start: n.quasis[0].value.cooked, end: n.quasis[n.quasis.length - 1].value.cooked };
    if (n.type != 'BinaryExpression' || n.operator != '+') return;
    let l = n;
    while (l.type == 'BinaryExpression' && l.operator == '+') l = l.left;
    const start = typeof literal(l) == 'string' ? l.value : '', end = typeof literal(n.right) == 'string' ? n.right.value : '';
    return start || end ? { start, end } : undefined;
  };
  const differ = (a, b) => {
    if (!a || !b) return false;
    if ('is' in a && 'is' in b) return a.is !== b.is;
    if ('is' in b) [a, b] = [b, a];
    if ('is' in a) return typeof a.is != 'string' || !a.is.startsWith(b.start) || !a.is.endsWith(b.end);
    return !(a.start.startsWith(b.start) || b.start.startsWith(a.start)) || !(a.end.endsWith(b.end) || b.end.endsWith(a.end));
  };
  const notNull = n => /^(TemplateLiteral|BinaryExpression)$/.test(n.type) || n.type == 'Literal' && n.value !== null || n.type == 'UnaryExpression' && n.operator != 'void'
    || n.type == 'ConditionalExpression' && notNull(n.consequent) && notNull(n.alternate) || n.type == 'LogicalExpression' && notNull(n.right) && (n.operator != '&&' || notNull(n.left));

  // A string or a number, or no key at all: two of these are equal when `===` says so, and are never null.
  const plainKey = n => n.type == 'Literal' ? typeof n.value == 'string' || typeof n.value == 'number' : n.type == 'Identifier' ? n.name == 'undefined' : n.type == 'UnaryExpression' ? n.operator == 'void'
    : n.type == 'ConditionalExpression' ? plainKey(n.consequent) && plainKey(n.alternate) : n.type == 'TemplateLiteral' || !!keyShape(n);
  const isFunction = n => /^(Arrow)?FunctionExpression$/.test(n.type) || n.type == 'Identifier' && !!fnOf(n);
  const hasRef = c => { const r = (propsOf(c.arguments[1]) || []).filter(a => a.key == 'ref'); return r.length == 1 && !r[0].via && isFunction(r[0].value); };

  // The tag in `const { tag = 'ul' } = props`, then h(tag, ...): every string it can be, or nothing when that cannot be known.
  const tagsOf = id => {
    const d = (resolve(id) || {}).node, p = d && d.type == 'VariableDeclarator' && parent.get(d).kind == 'const' && d.id.type == 'ObjectPattern' && d.init && d.init.type == 'Identifier'
      && d.id.properties.find(q => q.type == 'Property' && keyName(q) !== undefined && (q.value.type == 'AssignmentPattern' ? q.value.left : q.value).name == id.name);
    const all = p && list(d.init, true, new Set());
    if (!all) return;
    const tags = all.filter(a => a.key == keyName(p)).map(a => literal(a.value)).concat(p.value.type == 'AssignmentPattern' ? literal(p.value.right) : []);
    return tags.every(t => typeof t == 'string') ? tags : undefined;
  };

  // ---- render() and watch()
  if ([...local.watch].some(name => (uses.get(name) || []).some(u => refersTo(u, local.watch)))) keep('WATCH', 'watch is used');
  const renders = calls.filter(c => refersTo(c.callee, local.render));
  Object.defineProperty(need, 'renders', { value: renders.length });
  // The one h() call an expression always gives, also through a variable or a function that is nothing but that call.
  const always = (n, depth = 0) => {
    if (depth > 9 || isH(n)) return isH(n) ? n : undefined;
    const f = n.type == 'CallExpression' && n.callee.type == 'Identifier' && (fnOf(n.callee) || {}).f, next = n.type == 'Identifier' ? initOf(n) : f && f.body.type != 'BlockStatement' && callsTo(f) && f.body;
    return next ? always(next, depth + 1) : undefined;
  };
  if (renders.length > 1) keep('ROOTS', 'render is called in more than one place');
  for (const { arguments: [first, el] } of renders) {
    const v = first && el && el.type != 'SpreadElement' && always(first), type = v && v.arguments[0], props = type && propsOf(v.arguments[1]);
    // Called again, by a timer say, it has to bring the same type and key, so that it updates what is there.
    if (!props || props.some(p => p.key == 'key') || !(typeof literal(type) == 'string' || type.type == 'Identifier' && type.name != LOADED && fnOf(type))) keep('ROOTS', 'render gets something other than one known element');
  }

  const keyed = [], styled = [], refd = [];
  let valued, odd;   // an <input> with a value, and one that such a value cannot simply be put on or taken off
  for (const n of copies) if (!(isH(parent.get(n)) && parent.get(n).arguments[1] == n)) keep([...PLACES, 'ODD_KEYS', 'SVG'], 'an object is copied with a new key or type');
  for (const c of calls) {
    const [type, props] = c.arguments;
    for (const [names, ok] of [[local.state, t => t == 'ObjectExpression'], [local.ref, t => /^(Arrow)?FunctionExpression$/.test(t)]])
      if (refersTo(c.callee, names) && !(type && ok(type.type))) keep('INITS', 'state gets something other than an object literal, or ref something other than a function');
    if (refersTo(c.callee, local.effect) && (c.arguments.length > 1 || type && type.type == 'SpreadElement')) keep('EFFECT_DEPS', 'an effect has deps');
    if (!refersTo(c.callee, local.h) || !type) continue;
    const tags = type.type == 'Literal' ? [type.value] : type.type == 'Identifier' && (type.name == LOADED || fnOf(type) ? [] : tagsOf(type));
    if (!tags || tags.includes('svg')) keep('SVG', tags ? 'there is an <svg>' : 'the tag of an element is not known');
    const tag = type.type == 'Literal' ? type.value : undefined, name = `<${tag || 'an element whose tag is not known'}>`;
    const all = type.type == 'SpreadElement' || props && props.type == 'SpreadElement' ? null : propsOf(props);
    // A component's props matter only where it spreads them, and `list` follows them there. What lazy() loaded is a component too
    // (it throws in development if not). Which one is not known, but if that one spreads its props, `list` finds that it is not
    // only used as h(X, ...), and gives up there.
    const component = type.type == 'Identifier' && (type.name == LOADED ? { name: 'a lazy component' } : fnOf(type));
    if (!all) { keep(component ? ['MOVES', 'ODD_KEYS'] : ATTRS, `${component ? component.name : name} gets props that cannot be followed`); continue; }
    const keys = all.filter(a => a.key == 'key');
    // It may be a component, which can hand its key on.
    if (!tags && keys.length) keep(['MOVES', 'ODD_KEYS'], `${name} has a key`);
    if (!keys.every(a => plainKey(a.value))) keep('ODD_KEYS', `the key of ${component ? component.name : name} may not be a string or a number`);
    if (keys.length) {
      const place = placeOf(c);
      const shape = keys.length == 1 && keyShape(keys[0].value);
      if (shape && String(shape.is ?? shape.start)[0] == '#') keep('MOVES', `the key of ${component ? component.name : name} may be one that core.js gives to a child without a key`);
      if (!place) keep('MOVES', `an element with a key (${component ? component.name : name}) is not always in one place: it is in a list, is used twice, or comes after something that may be an array`);
      else if (place.list) keyed.push({ ...place, call: c, shape: keys.length == 1 ? keyShape(keys[0].value) : undefined });
    }
    if (component) continue;
    if (hasRef(c)) refd.push([c, name]);
    else if (all.some(a => a.key == 'ref')) keep('REF_CHANGES', `the ref of ${name} may not always be there`);
    if (tag === undefined || tag == 'input') {
      if (all.some(a => a.key == 'value')) valued = name;
      if (all.some(a => a.key == 'type' ? !PLAIN_INPUT.includes(a.value.value) : /^(type|multiple|defaultvalue|selection.*)$/i.test(a.key))) odd = true;
    }
    const styles = all.filter(a => a.key == 'style');
    if (styles.length && !(styles.length == 1 && !styles[0].via && styles[0].value.type == 'ObjectExpression' && styles[0].value.properties.every(p => p.value && notNull(p.value))))
      keep('LOOSE_STYLES', `${name} can lose its style or part of it`);
    else if (styles.length) styled.push([c, name]);
    all.forEach(({ key, value, via }, j) => {
      if (key == 'style' && !(value.type == 'ObjectExpression' && value.properties.every(p => p.type == 'Property' && keyName(p) !== undefined && keyName(p) != '__proto__' && keyName(p)[0] != '-')))
        keep('ANY_STYLE', `${name} has a style that is not an object literal of plain properties`);
      if (/^(list|form|innerHTML|outerHTML)$/.test(key) || tag != 'svg' && /^(width|height|spellcheck|draggable|translate)$/.test(key) && !(value.type == 'Literal' && typeof value.value != 'string')) keep('SPECIAL_ATTRS', `${name} has the attribute ${key}`);
      if (key == 'checked') keep('LATE_VALUES', `${name} has checked`);
      if (key == 'value') {
        const types = all.filter(a => a.key == 'type');
        if (tag != 'input' || via || !types.every(a => !a.via && all.indexOf(a) < j && PLAIN_INPUT.includes(a.value.value))) keep('LATE_VALUES', `${name} has a value that may depend on its children or other attributes`);
      }
    });
  }
  // One <input> can become another. A value then comes or goes together with a type or a default that changes what it does.
  if (valued && odd) keep('LATE_VALUES', `${valued} has a value, and an <input> has a type, multiple or defaultValue that it may depend on`);
  // ---- what can be removed without running any of the app's code: no refs, no effects, no custom elements, nothing listening for
  // the blur a removal can cause. Three questions: which functions can run an effect, where can an element made here end up, and
  // so what can be behind an expression that is not an h() call.
  // Every function that calls effect(), or calls one that does. Not known (undefined) if one of them is used in any other way than
  // called by name or given to h(): then a call through a variable could be a call to it.
  const effectful = (() => {
    const found = new Set(), todo = [];
    const inClass = u => { for (u = parent.get(u); u != ast && !isFn(u); u = parent.get(u)) if (/^(PropertyDefinition|StaticBlock)$/.test(u.type)) return true; };
    const add = u => { const f = !inClass(u) && enclosing(u); if (f && !found.has(f)) { found.add(f); todo.push(f); } return !!f; };
    for (const name of local.effect) for (const u of uses.get(name) || []) if (refersTo(u, local.effect) && !(parent.get(u).type == 'CallExpression' && parent.get(u).callee == u && add(u))) return;
    for (const f of todo) {
      const c = nameOf(f);
      if (!c) return;
      for (const u of refs(c.name, c.scope)) {
        const up = parent.get(u);
        if (u == c.id || isH(up) && up.arguments[0] == u) continue;
        if (!(up.type == 'CallExpression' && up.callee == u && add(u))) return;
      }
    }
    return found;
  })();
  const landed = new Map(), loose = [];
  for (const c of calls) if (isH(c)) {
    const ends = endsIn(c);
    if (!ends) loose.push(c);
    else for (const n of ends) if (n != c) landed.set(n, (landed.get(n) || []).concat(c));
  }
  // Taking out a focused element fires these, and an ancestor or the document may be listening.
  const hears = [...parent.keys()].some(n => n.type == 'Literal' && /^(blur|focusout|change)$/.test(n.value) || n.type == 'Property' && /^on(blur|focusout|change)$/i.test(keyName(n)));
  const FOCUS = /^(a|area|audio|button|details|embed|iframe|input|object|select|summary|textarea|video)$/, FOCUS_BY = /^(tabindex|contenteditable)$/i;
  // An expression that is not followed gives text, or one of the elements that got loose. (An element holds only what was put in it,
  // so while the loose ones are being checked, what is unknown inside them can be taken to be all right.)
  let looseSilent;
  const unknownSilent = () => {
    if (looseSilent === undefined) { looseSilent = true; const met = new Set(); looseSilent = loose.every(c => silentCall(c, met)); }
    return looseSilent;
  };
  // Everything met has to be silent for the answer to be yes, so within one question nothing needs a second look: `met` holds the
  // calls and components already being looked at. That also ends components that render themselves.
  const silent = (n, met = new Set()) => {
    n = strip(n);
    if (isH(n)) return silentCall(n, met);
    if (n.type == 'ConditionalExpression') return silent(n.consequent, met) && silent(n.alternate, met);
    if (n.type == 'LogicalExpression') return silent(n.left, met) && silent(n.right, met);
    if (n.type == 'SpreadElement') return silent(n.argument, met);
    if (n.type == 'ArrayExpression') return n.elements.every(e => !e || silent(e, met));
    return /^(Literal|TemplateLiteral)$/.test(n.type) || (landed.get(n) || []).every(c => silentCall(c, met)) && unknownSilent();
  };
  const silentCall = (c, met) => {
    if (met.has(c)) return true;
    met.add(c);
    const [type, props, ...children] = c.arguments;
    if (!type || type.type == 'SpreadElement' || props && props.type == 'SpreadElement') return false;
    if (isHost(c)) {
      // Taking an <option> out makes its <select> choose another, and putting in an open <details> while another of the same
      // name is still open closes it.
      const all = !literal(type).includes('-') && !/^opt(ion|group)$/.test(literal(type)) && propsOf(props);
      return !!all && !(literal(type) == 'details' && all.some(p => /^name$/i.test(p.key))) && !(hears && (FOCUS.test(literal(type)) || all.some(p => FOCUS_BY.test(p.key)))) && !all.some(p => p.key == 'ref' || /^on(blur|focusout|change)$/i.test(p.key)) && children.every(a => silent(a, met));
    }
    const f = type.type == 'Identifier' && (fnOf(type) || {}).f;
    if (!f || !effectful || effectful.has(f)) return false;
    if (met.has(f)) return true;
    met.add(f);
    return (returns.get(f) || []).every(r => silent(r, met));
  };

  // ---- styles: an element keeps its style if all it can be compared with have the same keys in theirs
  const styleKeys = c => {
    const s = (propsOf(c.arguments[1]) || []).filter(a => a.key == 'style');
    return s.length == 1 && s[0].value.type == 'ObjectExpression' ? s[0].value.properties.map(p => p.type == 'Property' ? keyName(p) : '...').sort().join() : undefined;
  };
  for (const [c, name] of styled) if (!(peers(c) || [undefined]).every(p => p && styleKeys(p) == styleKeys(c))) keep('LOOSE_STYLES', `${name} can take the place of one with another style`);

  // ---- Without MOVES children are compared place by place. That gives the same result when, for every parent with a keyed child and
  // all the parents it can be compared with:
  // - a key is always in the same place. It may be in two only on elements of different types, which never become one another, and
  //   if nothing in either place has anything to clean up;
  // - what comes later and can go in the same update is silent. Once a key has changed, the full core takes out everything that is
  //   going before it makes anything new; place by place, a later child goes after an earlier one's replacement was made.
  const kind = c => isHost(c) ? literal(c.arguments[0]) : c.arguments[0].type == 'Identifier' && (fnOf(c.arguments[0]) || {}).f;
  const unlike = (a, b) => !!kind(a) && !!kind(b) && kind(a) != kind(b);
  const keyedIn = new Map();
  for (const k of keyed) keyedIn.set(k.list, (keyedIn.get(k.list) || []).concat(k));
  for (const a of keyed) {
    const lists = peers(a.list);
    if (!lists) { keep('MOVES', 'it cannot be told what the parent of an element with a key is compared with'); break; }
    const kids = lists.map(childrenOf), near = lists.flatMap(l => keyedIn.get(l) || []), silentAt = j => kids.every(k => !k[j] || silent(k[j]));
    if (near.some(b => b.index != a.index && !differ(a.shape, b.shape) && !(unlike(a.call, b.call) && silentAt(a.index) && silentAt(b.index)))) keep('MOVES', 'a key can be in two positions');
    // From here on a child can come or go with the length of the list. (Before `a` too: what is an array there goes on past it.)
    const steady = Math.min(...kids.map(k => { const u = k.findIndex(n => !fixed(n)); return u < 0 ? k.length : u; }));
    for (let j = Math.min(a.index + 1, steady); j < Math.max(...kids.map(k => k.length)); j++)
      if ((j >= steady || near.some(b => b.index == j)) && !silentAt(j)) keep('MOVES', 'an element after one with a key may have a ref or an effect to clean up');
  }
  // ---- refs: an element with one is only compared with others that have one
  for (const [c, name] of refd) if (!(peers(c) || [undefined]).every(p => p && hasRef(p))) keep('REF_CHANGES', `${name} with a ref may take the place of one without, or it cannot be told what it is compared with`);

  // `peers` looks at one position. An element that can move could also meet one from another position.
  if (refd.length) keep('REF_CHANGES', need.MOVES);
  keep('LOOSE_STYLES', need.ANY_STYLE || need.MOVES);
  return need;
}

const exportsOf = code => acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }).body.filter(n => n.type == 'ExportNamedDeclaration').flatMap(n =>
  !n.declaration ? n.specifiers.map(s => s.exported.name) : n.declaration.id ? n.declaration.id.name : n.declaration.declarations.map(d => d.id.name));

// core.js with each switch that is not needed set to false, and MEMO set to true if `memo` asks for it.
function specialized(source, need, memo) {
  if (memo) {
    if (source.split('MEMO = false').length != 2) throw new Error(`${NAME}: core.js does not have the switch MEMO; use the core.js and specialize.js of one version`);
    source = source.replace('MEMO = false', 'MEMO = true');
  }
  for (const s of SWITCHES) {
    const on = `${s} = true`;
    if (source.split(on).length != 2) throw new Error(`${NAME}: core.js does not have the switch ${s}; use the core.js and specialize.js of one version`);
    if (!need[s]) source = source.replace(on, `${s} = false`);
  }
  return source;
}

// The scan is a second build with the app's plugins, so that it reads what the app builds. It is not the app's build: what a
// plugin does with a finished one (a size report, writing files) must not happen to it.
const quiet = p => ({ name: p.name, setup: b => p.setup({ ...b, onEnd() {}, onDispose() {} }) });

// `entryPoints`: analyze these instead of the build's own (a test bundle can then get the core.js the app ships with).
// `memo`: skip components whose props and reads have not changed, in development too (docs/design/render-ideas.md, section 7).
// `log`: called with the result, { SWITCH: false or the reason it was kept }, and the code it was read from.
module.exports = ({ entryPoints, log, memo } = {}) => ({
  name: NAME,
  setup(build) {
    const o = build.initialOptions;
    const core = fs.realpathSync(CORE), isCore = p => path.basename(p) == 'core.js' && fs.realpathSync(p) == core;
    if (!o.bundle || !o.define || !/^(true|false)$/.test(String(o.define.__DEV__))) {   // development keeps everything
      if (memo) build.onLoad({ filter: /[\\/]core\.js$/, namespace: 'file' }, a => isCore(a.path) ? { contents: specialized(fs.readFileSync(core, 'utf8'), ALL, true), loader: 'js' } : undefined);
      return;
    }
    const helpers = path.join(path.dirname(core), 'helpers.js');
    // Recognized by the file it is, not by how it is imported, so an alias cannot hide it. In its place goes a module that only
    // re-exports the same names from EXTERNAL.
    const external = { name: NAME + '-external', setup(b) {
      b.onResolve({ filter: /^kyvo:core$/ }, () => ({ path: EXTERNAL, external: true }));
      b.onLoad({ filter: /[\\/]core\.js$/, namespace: 'file' }, a => isCore(a.path) ? { contents: `export { ${exportsOf(fs.readFileSync(core, 'utf8')).join(', ')} } from '${EXTERNAL}';`, loader: 'js' } : undefined);
      // The one place in the helpers where only a comment could say what is rendered: the component lazy() loaded.
      b.onLoad({ filter: /[\\/]helpers\.js$/, namespace: 'file' }, a => fs.realpathSync(a.path) == helpers ? { contents: fs.readFileSync(helpers, 'utf8').replace('h(C, props,', `h(${LOADED}, props,`), loader: 'js' } : undefined);
    } };
    // A test bundle, usually: it mounts and unmounts as it likes.
    const files = e => JSON.stringify((Array.isArray(e) ? e.map(x => x.in || x) : Object.values(e || {})).map(f => path.resolve(o.absWorkingDir || '', f)).sort());
    const elsewhere = !!entryPoints && files(entryPoints) != files(o.entryPoints);
    let need;
    const scan = async () => {
      const { outputFiles } = await build.esbuild.build({
        ...o, define: { ...o.define, __DEV__: 'false' }, ...(entryPoints && { entryPoints, stdin: undefined }), plugins: [external, ...(o.plugins || []).filter(p => p.name != NAME).map(quiet)],
        write: false, outfile: undefined, outdir: 'out', outExtension: undefined, format: 'esm', splitting: false, target: 'esnext', logLevel: 'silent',
        minify: false, minifyWhitespace: false, minifySyntax: false, minifyIdentifiers: false, sourcemap: false, metafile: false,
        mangleProps: undefined, reserveProps: undefined, mangleCache: undefined, banner: undefined, footer: undefined
      });
      const code = outputFiles.filter(f => /\.m?js$/.test(f.path)).map(f => f.text), each = code.map(analyze);
      // With nothing read, nothing is proven: every switch would go off.
      if (!code.length) throw new Error(`${NAME}: the analysis build produced no JavaScript`);
      const all = Object.fromEntries(SWITCHES.map(s => [s, each.map(n => n[s]).find(Boolean) || false]));
      if (each.filter(n => n.renders).length > 1) all.ROOTS = all.ROOTS || 'more than one entry point calls render';
      if (elsewhere) all.ROOTS = all.ROOTS || 'the entry that is built, which calls render, is not the one that was read';
      if (log) log(all, code);
      return all;
    };
    build.onStart(() => { need = scan(); need.catch(() => {}); });   // again on every rebuild
    build.onLoad({ filter: /[\\/]core\.js$/, namespace: 'file' }, async a => {
      if (isCore(a.path)) return { contents: specialized(fs.readFileSync(core, 'utf8'), await need, memo), loader: 'js' };
    });
  }
});
Object.assign(module.exports, { analyze, specialized, SWITCHES, RECORDED, EXTERNAL });
