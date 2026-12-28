// usage: node test/specialize-attacks.js [--record] [part of a name]
//        node test/specialize-attacks.js --random [count] [seed]
// needs Node >= 22 and Chrome (CHROME_BIN to point at one)
// --record: cut down with record.js instead, which gets to see each app run in development first. --random: that, with random apps.
//
// Apps written to break specialize.js. Each one runs on the full production core.js and on the one the plugin cut down, and after
// every step both must show the same page, have kept the same nodes, and have logged the same. In a case: `s` is a store with
// n: 0, `L` the log, `App` is rendered into `root` unless the case calls render(), and `act` holds the steps (default: s.n = 1, 2, 3, 0).
// A group whose name starts with "limit" holds what is known to differ, and accepted (docs/guides/setup.md).
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const { record, leaveOut } = require('../record');
const specialize = require('../specialize'), { launchChrome } = require('../../../../test/artifact/cdp');
const kyvo = path.resolve(__dirname, '..'), CORE = path.join(kyvo, 'core.js'), random = process.argv[2] == '--random', recorded = random || process.argv[2] == '--record', only = random ? '' : process.argv[recorded ? 3 : 2] || '';

let CASES = [
  ["1 list between", "list then footer", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { const l=[1,2,3].slice(s.n);return <div><b key={'k'+s.n}><P/></b>{l.map(x=><i>{x}</i>)}<Box/></div> };"],
  ["1 list between", "list then footer with ref", "const P=()=>{L.push('p');return <u/>};const App = () => { const l=[1,2,3].slice(s.n);return <div><b key={'k'+s.n}><P/></b>{l.map(x=><i>{x}</i>)}<em ref={e=>L.push('r'+!!e)}/></div> };"],
  ["1 list between", "chat room", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const rooms=[['a','b','c'],['d'],['e','f']];const Header=({id})=>{L.push('head '+id);return <h1>{id}</h1>};const Composer=()=>{effect(()=>{L.push('sub');return()=>L.push('unsub')});return <input type=\"text\"/>};const App = () => { const m=rooms[s.n%3];return <main><Header key={'r'+s.n} id={s.n}/>{m.map(x=><p>{x}</p>)}<Composer/></main> };"],
  ["1 list between", "global state cleanup visible", "let cur='';const Head=()=><h1>{cur}</h1>;const Foot=({n})=>{effect(()=>{cur='set'+n;return()=>{cur='none'}});return <i/>};const App = () => { return <main><Head key={'h'+s.n}/>{[1,2,3].slice(s.n).map(x=><p>{x}</p>)}<Foot n={s.n}/></main> };"],
  ["1 list between", "array footer then", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <main><P key={'h'+s.n}/>{s.n%2?[<i/>,<b/>]:null}<Box/></main> };"],
  ["1 list between", "children then footer", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const Lay=({id,children})=><main><P key={'h'+id}/>{children}<Box/></main>;const App = () => { return s.n%2?<Lay id={s.n}><p>1</p></Lay>:<Lay id={s.n}><p>1</p><p>2</p></Lay> };"],
  ["1 list between", "carousel dots", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <figure><P key={'i'+s.n}/>{['a','b','c'].slice(s.n).map((x,i)=><span class={i==s.n?'on':''}>{x}</span>)}<figcaption><Box/></figcaption></figure> };"],
  ["2 array literal", "array literal hides a cleanup", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <div><b key={'a'+s.n}><P/></b><section key={'b'+s.n}>{[<Box/>,<i/>]}</section></div> };"],
  ["2 array literal", "array literal hides a ref", "const P=()=>{L.push('p');return <u/>};const App = () => { return <div><b key={'a'+s.n}><P/></b><section key={'b'+s.n}>{[<em ref={e=>L.push('r'+!!e)}/>]}</section></div> };"],
  ["2 array literal", "array literal var", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { const e=<Box/>;return <div><b key={'a'+s.n}><P/></b><section key={'b'+s.n}>{[e]}</section></div> };"],
  ["2 array literal", "array literal in component", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const Card=()=><section>{[<Box/>,<hr/>]}</section>;const App = () => { return <div><P key={'a'+s.n}/><Card key={'b'+s.n}/></div> };"],
  ["2 array literal", "nested array literal", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <div><b key={'a'+s.n}><P/></b><section key={'b'+s.n}>{[[<Box/>]]}</section></div> };"],
  ["2 array literal", "array literal children", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <main><P key={'h'+s.n}/><ul key={'l'+s.n}>{[<li><Box/></li>,s.n>1&&<li>2</li>]}</ul></main> };"],
  ["2 array literal", "h with array arg", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return h('main',null,h(P,{key:'h'+s.n}),h('ul',{key:'l'+s.n},[h('li',null,h(Box))])) };"],
  ["3 inner function name", "nfe map", "const tree=n=>JSON.parse(n%2?'{\"k\":[{\"id\":1},{\"id\":2},{\"id\":3}]}':'{\"k\":[{\"id\":3},{\"id\":1}]}');const walk=function go(t){return t.k?<ul>{t.k.map(go)}</ul>:<li key={'k'+t.id}>{t.id}</li>};const App = () => { return <div>{walk(tree(s.n))}</div> };"],
  ["3 inner function name", "nfe self call props", "const W=function I(p){return p.t?I({innerHTML:'<b>q</b>'}):<p {...p}/>};const App = () => { return <W class=\"a\" t={s.n%2}/> };"],
  ["3 inner function name", "nfe component self call", "const W=function I({t}){return t.k?<ul>{t.k.map(x=>I({t:x}))}</ul>:<li key={'k'+t.id}>{t.id}</li>};const App = () => { return <W t={s.n%2?{k:[{id:1},{id:2}]}:{k:[{id:2},{id:1}]}}/> };"],
  ["3 inner function name", "nfe hook leaks", "const P=()=>{L.push('p');return <u/>};const reg={};const use=function u(){reg.u=u;effect(()=>()=>L.push('off'))};const Q=()=>{reg.u();return <i/>};const App = () => { use();return <div><b key={'a'+s.n}><P/></b><b key={'b'+s.n}><Q/></b></div> };"],
  ["3 inner function name", "nfe tag", "const T=function I(props){const{as='p'}=props;return props.d?I({as:'svg'}):h(as,{class:'q'})};const App = () => { return <T d={s.n%2}/> };"],
  ["3 inner function name", "nfe style value", "const T=function I(p){return p.d?I({style:{top:'1px'}}):<p {...p}/>};const App = () => { return <T class=\"q\" d={s.n%2}/> };"],
  ["3 inner function name", "nfe ref", "const T=function I(p){return p.d?I({ref:e=>L.push('r'+!!e)}):<p {...p}/>};const App = () => { return <T class=\"q\" d={s.n%2}/> };"],
  ["3 inner function name", "nfe render tree fn", "const node=function node(c){return c.r?<ul>{c.r.map(node)}</ul>:<li key={'k'+c.id}><input type=\"text\"/>{c.t}</li>};const mk=n=>({r:n%2?[{id:1,t:'b'},{id:2,t:'c'}]:[{id:2,t:'c'},{id:1,t:'b'}]});const App = () => { return <main>{node(mk(s.n))}</main> };"],
  ["3 inner function name", "nfe text tree list", "const node=function node(c){return c.r?c.r.map(node):<li key={'k'+c.id}>{c.t}</li>};const mk=n=>({r:n%2?[{id:1,t:'b'},{id:2,t:'c'}]:[{id:2,t:'c'},{id:1,t:'b'}]});const App = () => { return <main>{node(mk(s.n))}</main> };"],
  ["3 inner function name", "nfe same name", "const T=function T(p){return p.d?T({style:'color:red'}):<p {...p}/>};const App = () => { return <T class=\"q\" d={s.n%2}/> };"],
  ["4 styles set by others", "style wiped: effect wrote", "const C=()=>{const m=ref(()=>({}));effect(()=>{m.e.style.left='3px'});return s.n%2?<p ref={e=>{m.e=e}} style={{top:'1px'}}/>:<p ref={e=>{m.e=e}}/>};const App = () => { return <C/> };"],
  ["4 styles set by others", "style wiped: click", "const App = () => { return s.n%2?<p id=\"q\" style={{top:'1px'}}/>:<p id=\"q\"/> };act=[()=>{s.n=1},()=>{root.querySelector('p').style.left='4px'},()=>{s.n=2},()=>{root.querySelector('p').style.left='5px'},()=>{s.n=3}]"],
  ["4 styles set by others", "drag then style none", "const Card=({sel})=>sel?<div class=\"card\" style={{outline:'1px solid'}}>c</div>:<div class=\"card\">c</div>;const App = () => { return <main><Card sel={s.n%2}/></main> };act=[()=>{root.querySelector('.card').style.transform='scale(2)'},()=>s.n++,()=>{root.querySelector('.card').style.opacity='0.5'},()=>s.n++]"],
  ["4 styles set by others", "autosize", "const T=({err})=>{const grow=e=>{e.target.style.height='50px'};return err?<div contentEditable=\"true\" oninput={grow} style={{color:'red'}}/>:<div contentEditable=\"true\" oninput={grow}/>};const App = () => { return <T err={s.n%2}/> };act=[()=>root.firstChild.dispatchEvent(new Event('input')),()=>s.n++]"],
  ["5 focus", "focusout parent", "const P=()=>{L.push('p');return <u/>};const App = () => { effect(()=>{document.querySelector('#q').focus()});return <div onfocusout={()=>L.push('fo')}><b key={'a'+s.n}><P/></b><i key={'b'+s.n}><input id=\"q\"/></i></div> };"],
  ["5 focus", "focusout by listen", "import{listen}from'KYVO/helpers.js';const P=()=>{L.push('p');return <u/>};const App = () => { listen(document,'focusout',()=>L.push('fo'));effect(()=>{document.querySelector('#q').focus()});return <div><b key={'a'+s.n}><P/></b><i key={'b'+s.n}><input id=\"q\"/></i></div> };"],
  ["5 focus", "two resets, focusout on the document", "const P=()=>{L.push('p');return <u/>};const App = () => { effect(()=>{const f=()=>L.push('fo'),d=document;d.addEventListener('focusout',f);d.querySelector('#q').focus()});return <div><b key={'a'+s.n}><P/></b><i key={'b'+s.n}><input id=\"q\"/></i></div> };"],
  ["5 focus", "two resets, blur by capture", "const P=()=>{L.push('p');return <u/>};const App = () => { effect(()=>{const e=document.querySelector('#q');e.addEventListener('blur',()=>L.push('bl'));e.focus()});return <div><b key={'a'+s.n}><P/></b><i key={'b'+s.n}><input id=\"q\"/></i></div> };"],
  ["6 type called", "element.type called", "const In=({a,...r})=><p {...r}/>;const W=({children})=>children[0].type({a:1,style:'color:red'});const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["6 type called", "element type called, destructured", "const In=({a,...r})=><p {...r}/>;const W=({children:[{type}]})=>type({a:1,innerHTML:'<b>1</b>'});const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["6 type called", "type var called", "const In=({a,...r})=><p {...r}/>;const W=({children})=>{const f=children[0].type;return f({a:1,style:'color:red'})};const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["6 type called", "type.call", "const In=({a,...r})=><p {...r}/>;const W=({children})=>children[0].type.call(null,{a:1,innerHTML:'<b>q</b>'});const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["6 type called", "type computed", "const In=({a,...r})=><p {...r}/>;const W=({children})=>children[0]['type']({a:1,style:'color:red'});const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["6 type called", "type let destructured assign", "const In=({a,...r})=><p {...r}/>;const W=({children})=>{let f;({type:f}=children[0]);return f({a:1,style:'color:red'})};const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["7 key through an unknown tag", "nfe recursion spread key", "const T=function N(p){return p.d?<section><N key=\"q\"/></section>:<div>{s.n%2?<b {...p}>1</b>:'x'}{s.n%2?'x':<b {...p}>1</b>}</div>};const App = () => { return <T d={1}/> };"],
  ["7 key through an unknown tag", "type tag with key", "const In=p=><div>{s.n%2?<b {...p}>1</b>:'x'}{s.n%2?'x':<b {...p}>1</b>}</div>;const W=({children})=>{const{type:T}=children[0];return <T key=\"a\"/>};const App = () => { return <W><In title=\"t\"/></W> };"],
  ["7 key through an unknown tag", "this.type with key", "function In(p){return p.d?h(this.type,{key:'a'}):<div>{s.n%2?<b {...p}>1</b>:'x'}{s.n%2?'x':<b {...p}>1</b>}</div>}const App = () => { return <In d={1}/> };"],
  ["8 inputs", "types take turns, no type", "const App = () => { return s.n%2?<input value=\"hello\"/>:<input type=\"range\" max=\"5\"/> };"],
  ["8 inputs", "types take turns, reversed order", "const App = () => { return s.n%2?<input type=\"range\" max=\"500\"/>:<input type=\"text\" value=\"hello\"/> };"],
  ["8 inputs", "email multiple", "const App = () => { return <input type=\"email\" value={' a@b.c , d@e.f '+s.n} multiple={s.n%2}/> };"],
  ["8 inputs", "button value with defaultValue", "const App = () => { return <input type=\"submit\" value={'v'+s.n} defaultValue={'d'+s.n}/> };"],
  ["8 inputs", "hidden value then defaultValue", "const App = () => { return <input type=\"hidden\" value={'v'+s.n} defaultValue={'d'+s.n}/> };"],
  ["8 inputs", "TYPE upper", "const App = () => { return <input value=\"300\" TYPE=\"range\" max=\"500\" title={s.n}/> };"],
  ["8 inputs", "Type upper before", "const App = () => { return <input Type=\"range\" value=\"300\" max=\"500\" title={s.n}/> };"],
  ["8 inputs", "type and TYPE", "const App = () => { return <input type=\"submit\" value=\"300\" TYPE=\"range\" title={s.n}/> };"],
  ["8 inputs", "selectionStart", "const App = () => { return <input value=\"hello\" selectionStart={2} title={s.n}/> };act=[()=>L.push(root.querySelector('input').selectionStart)]"],
  ["9 select", "exclusive details that swap which is open", "const App = () => { return <div><details name=\"d\" key={'a'+s.n} open={s.n%2==0}><summary>a</summary></details><details name=\"d\" key={'b'+s.n} open={s.n%2==1}><summary>b</summary></details></div> };"],
  ["9 select", "select options", "const App = () => { return <select><option key={'a'+s.n}>a{s.n}</option><option key={'b'+s.n}>b{s.n}</option><option>c</option></select> };"],
  ["10 keys and __proto__", "key # like a position", "const App = () => { return <div>{s.n%2?<b key=\"#1\">x</b>:'t'}{s.n%2?'u':<b>y</b>}</div> };"],
  ["10 keys and __proto__", "key # built", "const App = () => { return <div><b key={'#'+(s.n%2)}>x</b>{s.n>1&&<b>y</b>}</div> };"],
  ["10 keys and __proto__", "hash key", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const App = () => { return <div>{s.n%2?<Box key=\"#1\"/>:<P/>}{s.n%2?<i key=\"z\"/>:<b/>}</div> };"],
  ["10 keys and __proto__", "proto key", "const ka={key:'a'};const App = () => { return <div>{s.n%2?h('b',{__proto__:ka},'1'):'x'}{s.n%2?'x':h('b',{__proto__:ka},'1')}</div> };"],
  ["10 keys and __proto__", "proto style", "const v={'--x':'1px'};const App = () => { return <p style={{__proto__:v}}>{s.n}</p> };"],
  ["11 calls not tracked", "direct eval", "let kid=()=>'x';const App = () => { return <div>{kid()}<b key=\"k\">{s.n}</b></div> };act=[()=>{eval(\"kid=()=>[h('i'),h('i')]\");s.n++},()=>s.n++]"],
  ["11 calls not tracked", "class field effect 2", "const P=()=>{L.push('p');return <u/>};const Box=()=>{effect(()=>()=>L.push('off'));return <i/>};const mk=()=>class{x=effect(()=>()=>L.push('off2'))};const Q=({K})=>{new K;return <i/>};const App = () => { const K=mk();return <div><b key={'a'+s.n}><P/></b><b key={'b'+s.n}><Q K={K}/></b></div> };"],
  ["12 crash", "decorator", "const dec=(v,c)=>v;class Z{@dec m(){return 1}};const App = () => { return <p>{new Z().m()}{s.n}</p> };"],
  ["12 crash", "empty h child", "const App = () => { return s.n>99?<div>{h()}</div>:<div><b style={{top:'1px'}}/></div> };"],
  ["13 arguments", "arguments[0] write", "function In(p){arguments[0].innerHTML='<b>'+p.n+'</b>';return <p {...p}/>}const App = () => { return <In class=\"z\" n={s.n}/> };"],
  ["13 arguments", "arguments[0] style", "function In(p){arguments[0].style='color:red';return <p {...p}/>}const App = () => { return <In class=\"z\" n={s.n}/> };"],
  ["13 arguments", "arguments handed on", "const put=a=>{a[0].style='color:red'};function In(p){put(arguments);return <p {...p}/>}const App = () => { return <In class=\"z\" n={s.n}/> };"],
  ["14 reassigned by a pattern", "ref reassigned by pattern", "let f=e=>L.push('f'+!!e);const App=()=><p ref={f}>{s.n}</p>;act=[()=>{[f]=[null];s.n++},()=>{[f]=[e=>L.push('g'+!!e)];s.n++}]"],
  ["14 reassigned by a pattern", "ref function declaration reassigned by pattern", "function f(e){L.push('f'+!!e)}const App=()=><p ref={f}>{s.n}</p>;act=[()=>{({f}={f:null});s.n++},()=>s.n++]"],
  ["15 getters", "getter in props: ref", "const App = () => { return <p>{h('b',{get ref(){return s.n%2?undefined:el=>L.push('r'+!!el)}},'x')}</p> };"],
  ["15 getters", "getter in a table", "const t={a:<b key=\"a\">1</b>,c:<b key=\"b\">2</b>,get all(){return s.n%2?[this.a,this.c]:[this.c,this.a]}};const App = () => { return <p>{t.all}</p> };"],
  ["16 Reflect", "Reflect.set key", "const App = () => { const x=<b>1</b>,y=<b>2</b>;Reflect.set(x,'key',s.n%2?'a':'b');Reflect.set(y,'key',s.n%2?'b':'a');return <div>{x}{y}</div> };"],
  ["16 Reflect", "Reflect.set type", "const App = () => { const x=<b>1</b>;Reflect.set(x,'type','svg');return <div>{x}</div> };"],
  ["limit: after an uncaught DOM error", "bad tag in a reset list", "const App = () => { return <div><b key={'a'+s.n}>{h(s.n==1?'a b':'i',null)}</b><i key={'b'+s.n}>{s.n}</i></div> };"],
  ["limit: after an uncaught DOM error", "bad property value in a reset list", "const App = () => { return <div><b key={'a'+s.n}><meter low={s.n==1?NaN:1}/></b><i key={'b'+s.n}>{s.n}</i></div> };"],
  ["limit: after an uncaught DOM error", "bad value in a reset component", "const Box=()=>{effect(()=>{L.push('on');return()=>L.push('off')});return <i/>};const App = () => { return <div><b key={'a'+s.n}><Box/><meter low={s.n==1?NaN:1}/></b></div> };"],
  ["limit: development throws", "Object.assign from parsed", "const App = () => { return Object.assign(<p class=\"q\">{s.n}</p>,JSON.parse('{\"type\":\"svg\"}')) };"],
  ["limit: development throws", "Object.assign key", "const App = () => { const k=(x,o)=>Object.assign(x,o);return <div>{k(<b>1</b>,{['ke'+'y']:s.n%2?'a':'b'})}{k(<b>2</b>,{['ke'+'y']:s.n%2?'b':'a'})}</div> };"],
  ["limit: development throws", "Object.assign unknown patch", "const patch=n=>JSON.parse(n%2?'[{\"key\":\"a\"},{\"key\":\"b\"}]':'[{\"key\":\"b\"},{\"key\":\"a\"}]');const App = () => { const[x,y]=patch(s.n);return <div>{Object.assign(<b>1</b>,x)}{Object.assign(<b>2</b>,y)}</div> };"],
  ["limit: development throws", "computed write of key", "const App = () => { const x=<b>1</b>,y=<b>2</b>;for(const k of ['key']){x[k]=s.n%2?'a':'b';y[k]=s.n%2?'b':'a'}return <div>{x}{y}</div> };"],
  ["limit: development throws", "computed write of type", "const App = () => { const x=<b>1</b>;x['ty'+'pe']='svg';return <div>{x}</div> };"],
  ["limit: development throws", "destructuring write of key", "const App = () => { const x=<b>1</b>,y=<b>2</b>;[x.key,y.key]=s.n%2?['a','b']:['b','a'];return <div>{x}{y}</div> };"],
  ["limit: development throws", "destructuring write of type", "const App = () => { const x=<b>1</b>;({t:x.type}={t:'svg'});return <div>{x}</div> };"],
  ["limit: development throws", "for-of write of key", "const App = () => { const x=<b>1</b>,y=<b>2</b>;for(x.key of [s.n%2?'a':'b']);for(y.key of [s.n%2?'b':'a']);return <div>{x}{y}</div> };"],
  ["limit: development throws", "aliased assign", "const{assign}=Object;const App = () => { return assign(<p>{s.n}</p>,JSON.parse('{\"type\":\"svg\"}')) };"],
  ["limit: development throws", "defineProperty type", "const App = () => { return Object.defineProperty(<p>{s.n}</p>,'type',{value:'svg'}) };"],
  ["limit: silent", "spread copy, unknown patch", "const over=JSON.parse('{\"type\":\"svg\"}');const App = () => { const e=<p>{s.n}</p>;return {...e,...over} };"],
  ["limit: silent", "spread copy, unknown key", "const ks=n=>JSON.parse(n%2?'[{\"key\":\"a\"},{\"key\":\"b\"}]':'[{\"key\":\"b\"},{\"key\":\"a\"}]');const App = () => { const[x,y]=ks(s.n),e=<b>1</b>,f=<b>2</b>;return <div>{{...e,...x}}{{...f,...y}}</div> };"],
  ["limit: silent", "Object.create of element", "const App = () => { const e=<b>1</b>,f=<b>2</b>;const o=(x,k)=>Object.create(x,Object.fromEntries([['key',{value:k}]]));return <div>{o(e,s.n%2?'a':'b')}{o(f,s.n%2?'b':'a')}</div> };"],
  ["limit: silent", "element type found by values", "const In=({a,...r})=><p {...r}/>;const W=({children})=>Object.values(children[0]).find(x=>typeof x=='function')({a:1,style:'color:red'});const App = () => { return <W><In a={s.n} title=\"t\"/></W> };"],
  ["limit: silent", "two resets, isConnected seen in render", "const P=()=>{L.push(document.querySelectorAll('.w').length);return <u/>};const App = () => { return <div><b key={'a'+s.n}><P/></b><i class=\"w\" key={'b'+s.n}/></div> };"],
];

if (random) CASES = require('./record-apps')(+process.argv[3] || 160, +process.argv[4] || 1);

const bundle = async (code, plugin, dev = false) => (await esbuild.build({
  stdin: { loader: 'jsx', resolveDir: kyvo, contents: `import { h, render, store, watch, state, effect, ref } from ${JSON.stringify(CORE)};
const L = window.L, root = window.root; let act; const s = store({ n: 0 });
${code.replaceAll('KYVO', kyvo)}
${/\brender\(/.test(code) ? '' : 'render(<App/>, root);'}
window.act = act || [1, 2, 3, 0].map(v => () => { s.n = v; });` },
  bundle: true, write: false, format: 'iife', jsxFactory: 'h', define: { __DEV__: String(dev) }, logLevel: 'silent', plugins: plugin ? [plugin] : [], ...(dev && { banner: { js: '"use strict";' } })
})).outputFiles[0].text;

// Runs in the page, each bundle in a frame of its own. Returns what there was to see after each step.
const inPage = jobs => Promise.all(jobs.map(async js => {
  const frame = document.body.appendChild(document.createElement('iframe')), w = frame.contentWindow, seen = [], ids = new Map();
  w.L = [];
  w.console.log = x => { w.L.push(String(x)); };   // what record() says
  w.addEventListener('error', e => { w.L.push('error: ' + e.message); e.preventDefault(); });
  w.root = w.document.body.appendChild(w.document.createElement('div'));
  const look = async () => {
    for (let i = 0; i < 2; i++) await new Promise(r => w.requestAnimationFrame(() => setTimeout(r)));
    const nodes = [];
    const show = n => [...n.childNodes].map(c => {
      if (!ids.has(c)) ids.set(c, ids.size);
      nodes.push([ids.get(c), c.value, c.checked].join(':'));
      if (c.nodeType != 1) return c.nodeValue + '|';
      // An empty style attribute is a difference that is allowed (see docs/guides/setup.md).
      const attrs = [...c.attributes].filter(a => a.name != 'style' || a.value).map(a => ` ${a.name}=${a.value}`).sort().join('');
      return `<${c.namespaceURI.endsWith('svg') ? 'svg:' : ''}${c.localName}${attrs}>${show(c)}</>`;
    }).join('');
    const page = show(w.document.body);
    seen.push([page, nodes.join(' '), w.L.splice(0).join(', ')].join('\n      '));
  };
  try { w.eval(js); } catch (e) { w.L.push('threw: ' + e.message); }
  await look();
  for (const step of w.act || []) { try { step(); } catch (e) { w.L.push('threw: ' + e.message); } await look(); }
  frame.remove();
  return seen;
}));

(async () => {
  const chrome = await launchChrome();
  await chrome.page.send('Emulation.setFocusEmulationEnabled', { enabled: true });   // else nothing ever gets a blur event
  const run = async jobs => {
    const r = await chrome.page.send('Runtime.evaluate', { expression: `(${inPage})(${JSON.stringify(jobs)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const cases = CASES.filter(c => c[1].includes(only)), groups = {};
  const check = async ([group, name, code], focus) => {
    // Development freezes elements and Reflect does not say so: such code already does nothing in the run that is recorded.
    if (recorded && group == '16 Reflect') group = 'limit: Reflect on a frozen element';
    const g = groups[group] ||= { ran: 0, wrong: 0 }, limit = group.startsWith('limit');
    g.ran++;
    let need, full, cut, dev;
    try {
      let cutDown = specialize({ log: n => { need = n; } });
      if (recorded) {
        const [seen] = await run([await bundle(code, record(), true)]), said = seen.join();
        // What throws in development is in nobody's passing tests, so there is nothing it could have been recorded from.
        if (/error: |threw: /.test(said)) { g.ran--; g.threw = (g.threw || 0) + 1; return; }
        need = Object.fromEntries(specialize.SWITCHES.map(k => [k, said.includes('KYVO_USED ' + k)]));
        cutDown = leaveOut(specialize.SWITCHES.filter(k => !need[k]));
      }
      const js = [await bundle(code), await bundle(code, cutDown), await bundle(code, 0, true)];
      if (focus) for (const j of js) [full, cut, dev] = [cut, dev, (await run([j]))[0]];   // one at a time: only one frame can have it
      else [full, cut, dev] = await run(js);
    } catch (e) { g.wrong++; if (!limit) console.log(`BUILD FAILED: ${group}: ${name}\n    ${e.message.split('\n')[1] || e.message}`); return; }
    const at = full.findIndex((v, i) => v !== cut[i]);
    if (at < 0) return;
    if (limit && (!group.includes('development throws') || /error: |threw: /.test(dev.join()))) return void g.wrong++;
    g.wrong++;
    g.failed = true;
    console.log(`DIFFERENT: ${group}: ${name}, ${at ? 'after step ' + at : 'at the first render'}${limit ? ' (and development did not throw)' : ''}\n  left out: ${specialize.SWITCHES.filter(k => !need[k]).join(', ')}\n  full: ${full[at]}\n  cut:  ${cut[at]}`);
  };
  try {
    const focus = c => c[0].includes('focus');
    for (const c of cases.filter(focus)) await check(c, true);
    const rest = cases.filter(c => !focus(c));
    for (let i = 0; i < rest.length; i += 16) await Promise.all(rest.slice(i, i + 16).map(c => check(c)));
  } finally { await chrome.close(); }
  for (const [name, g] of Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))) console.log(`${name}: ${g.wrong} of ${g.ran} ${name.startsWith('limit') && !g.failed ? 'differ, as is known' : 'wrong'}${g.threw ? ` (and ${g.threw} that throw in development)` : ''}`);
  const wrong = Object.entries(groups).filter(([n, g]) => n.startsWith('limit') ? g.failed : g.wrong);
  console.log(wrong.length ? 'FAILED' : 'ok');
  process.exitCode = wrong.length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
