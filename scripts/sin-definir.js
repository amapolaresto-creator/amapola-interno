// Busca nombres que el código usa y no están definidos en ningún lado (28/12/2026, pedido de Adri).
// Ese día la v202612281345 dejó la app en blanco a los administradores por escribir "catalogo" en vez de "catalogoStock":
// la sintaxis era correcta, así que el control de versión no lo veía.
"use strict";
const acorn = require("./acorn.js");

// Lo que ya trae el navegador o las librerías que se cargan con <script src>.
// Si se usa algo nuevo del navegador, se agrega acá (o [global: nombre] en el mensaje del commit).
const GLOBALES = new Set(
  (
    "undefined NaN Infinity globalThis window self document navigator location history screen localStorage sessionStorage indexedDB caches crypto performance console " +
    "Object Function Array String Number Boolean Symbol BigInt Math Date JSON RegExp Promise Proxy Reflect Intl Atomics WebAssembly " +
    "Map Set WeakMap WeakSet WeakRef Error TypeError RangeError SyntaxError ReferenceError EvalError URIError AggregateError " +
    "ArrayBuffer SharedArrayBuffer DataView Uint8Array Uint8ClampedArray Int8Array Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array BigInt64Array BigUint64Array " +
    "parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI escape unescape eval atob btoa structuredClone " +
    "setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback " +
    "fetch Headers Request Response AbortController AbortSignal URL URLSearchParams FormData Blob File FileReader FileList XMLHttpRequest WebSocket EventSource " +
    "TextEncoder TextDecoder ReadableStream WritableStream TransformStream CompressionStream DecompressionStream BroadcastChannel MessageChannel Worker Notification " +
    "Event CustomEvent KeyboardEvent MouseEvent PointerEvent TouchEvent InputEvent DragEvent ClipboardEvent EventTarget DOMException " +
    "Node NodeList Element HTMLElement HTMLInputElement HTMLCanvasElement HTMLImageElement SVGElement DocumentFragment DOMParser XMLSerializer DOMRect Range Selection CSS " +
    "Image Audio AudioContext Option Path2D ImageData OffscreenCanvas createImageBitmap FontFace ClipboardItem MediaRecorder MediaStream SpeechSynthesisUtterance speechSynthesis " +
    "ResizeObserver IntersectionObserver MutationObserver PerformanceObserver getComputedStyle matchMedia getSelection " +
    "alert confirm prompt open close print scrollTo scrollBy scroll addEventListener removeEventListener dispatchEvent postMessage " +
    "innerWidth innerHeight outerWidth outerHeight devicePixelRatio scrollX scrollY pageXOffset pageYOffset parent top origin isSecureContext " +
    "React ReactDOM emailjs"
  ).split(" "),
);

function nombresDe(p, out) {
  if (!p) return out;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") p.properties.forEach((x) => nombresDe(x.type === "RestElement" ? x.argument : x.value, out));
  else if (p.type === "ArrayPattern") p.elements.forEach((x) => nombresDe(x, out));
  else if (p.type === "AssignmentPattern") nombresDe(p.left, out);
  else if (p.type === "RestElement") nombresDe(p.argument, out);
  return out;
}
const esFuncion = (n) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
function hijos(n, f) {
  for (const k in n) {
    if (k === "type" || k === "start" || k === "end") continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && f(x));
    else if (v && typeof v.type === "string") f(v);
  }
}
// "var" de una función (o del script), sin entrar en funciones de adentro.
function vars(n, set) {
  if (n.type === "VariableDeclaration" && n.kind === "var") n.declarations.forEach((d) => nombresDe(d.id, []).forEach((x) => set.add(x)));
  hijos(n, (h) => {
    if (h.type === "FunctionDeclaration" && h.id) set.add(h.id.name);
    if (!esFuncion(h)) vars(h, set);
  });
}
// let / const / class / function declarados directamente en una lista de instrucciones.
function lexicos(lista, set) {
  for (const s of lista) {
    if (!s) continue;
    if (s.type === "VariableDeclaration") s.declarations.forEach((d) => nombresDe(d.id, []).forEach((x) => set.add(x)));
    else if ((s.type === "FunctionDeclaration" || s.type === "ClassDeclaration") && s.id) set.add(s.id.name);
  }
  return set;
}

// scripts: textos de los <script> de UNA página (comparten las variables de primer nivel).
// Devuelve [{nombre, cerca, veces}]
function sinDefinir(scripts, permitidos) {
  const raiz = new Set();
  const arboles = scripts.map((src) => ({ src, ast: acorn.parse(src, { ecmaVersion: "latest" }) }));
  arboles.forEach(({ ast }) => {
    vars(ast, raiz);
    lexicos(ast.body, raiz);
  });
  const halladas = new Map();
  let src = "";
  const usar = (id, amb) => {
    for (let a = amb; a; a = a.p) if (a.s.has(id.name)) return;
    if (GLOBALES.has(id.name) || (permitidos && permitidos.has(id.name))) return;
    const h = halladas.get(id.name);
    if (h) h.veces++;
    else halladas.set(id.name, { nombre: id.name, veces: 1, cerca: src.slice(Math.max(0, id.start - 45), id.end + 25).replace(/\s+/g, " ") });
  };
  const nuevo = (p, s) => ({ p, s: s || new Set() });
  // Valores por defecto y claves calculadas dentro de un patrón.
  const patron = (p, amb) => {
    if (!p) return;
    if (p.type === "ObjectPattern")
      p.properties.forEach((x) => {
        if (x.type === "RestElement") return patron(x.argument, amb);
        if (x.computed) ver(x.key, amb);
        patron(x.value, amb);
      });
    else if (p.type === "ArrayPattern") p.elements.forEach((x) => patron(x, amb));
    else if (p.type === "AssignmentPattern") {
      patron(p.left, amb);
      ver(p.right, amb);
    } else if (p.type === "RestElement") patron(p.argument, amb);
    else ver(p, amb); // en declaraciones ya está definido; en asignaciones se controla
  };
  const funcion = (n, amb) => {
    const s = new Set();
    if (n.type !== "ArrowFunctionExpression") s.add("arguments");
    if (n.type === "FunctionExpression" && n.id) s.add(n.id.name);
    n.params.forEach((p) => nombresDe(p, []).forEach((x) => s.add(x)));
    const aP = nuevo(amb, s);
    n.params.forEach((p) => patron(p, aP));
    if (n.body.type !== "BlockStatement") return ver(n.body, aP);
    const c = new Set();
    vars(n.body, c);
    lexicos(n.body.body, c);
    const aC = nuevo(aP, c);
    n.body.body.forEach((x) => ver(x, aC));
  };
  const ver = (n, amb) => {
    if (!n) return;
    if (esFuncion(n)) return funcion(n, amb);
    switch (n.type) {
      case "Identifier":
        return usar(n, amb);
      case "UnaryExpression":
        if (n.operator === "typeof" && n.argument.type === "Identifier") return; // typeof x no falla
        return ver(n.argument, amb);
      case "MemberExpression":
        ver(n.object, amb);
        if (n.computed) ver(n.property, amb);
        return;
      case "Property":
      case "PropertyDefinition":
      case "MethodDefinition":
        if (n.computed) ver(n.key, amb);
        return ver(n.value, amb);
      case "ObjectPattern":
      case "ArrayPattern":
      case "AssignmentPattern":
      case "RestElement":
        return patron(n, amb);
      case "VariableDeclarator":
        patron(n.id, amb);
        return ver(n.init, amb);
      case "ClassDeclaration":
      case "ClassExpression": {
        const a = nuevo(amb, new Set(n.id ? [n.id.name] : []));
        ver(n.superClass, a);
        return n.body.body.forEach((x) => ver(x, a));
      }
      case "BlockStatement":
      case "StaticBlock": {
        const a = nuevo(amb, lexicos(n.body, new Set()));
        return n.body.forEach((x) => ver(x, a));
      }
      case "SwitchStatement": {
        ver(n.discriminant, amb);
        const a = nuevo(amb);
        n.cases.forEach((c) => lexicos(c.consequent, a.s));
        return n.cases.forEach((c) => {
          ver(c.test, a);
          c.consequent.forEach((x) => ver(x, a));
        });
      }
      case "ForStatement":
      case "ForInStatement":
      case "ForOfStatement": {
        const a = nuevo(amb, lexicos([n.init, n.left].filter((x) => x && x.type === "VariableDeclaration"), new Set()));
        return hijos(n, (h) => ver(h, a));
      }
      case "CatchClause": {
        const a = nuevo(amb, new Set(nombresDe(n.param, [])));
        patron(n.param, a);
        return ver(n.body, a);
      }
      case "LabeledStatement":
        return ver(n.body, amb);
      case "BreakStatement":
      case "ContinueStatement":
      case "MetaProperty":
        return;
      default:
        return hijos(n, (h) => ver(h, amb));
    }
  };
  arboles.forEach((x) => {
    src = x.src;
    x.ast.body.forEach((n) => ver(n, nuevo(null, raiz)));
  });
  return [...halladas.values()];
}
const scriptsDe = (html) =>
  [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="(?!text\/javascript|module))[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

module.exports = { sinDefinir, scriptsDe };
