// Control de versión de index.html (11/12/2026, pedido de Adrian).
// Adri y el Pela suben cambios desde cuentas distintas. Este control frena una versión que:
//   1. tiene un error de sintaxis (la app no cargaría);
//   2. borra funciones o constantes de primer nivel que existían (como el bloque del Plan que se perdió el 11/12);
//   3. vuelve atrás lo que cambió la versión anterior (señal de que se trabajó sobre una copia vieja);
//   4. toca el módulo 🔮 Plan sin que el mensaje del commit lo autorice;
//   5. trae un número de versión (APP_VERSION) menor o igual al de la versión anterior;
//   6. usa un nombre que no está definido en ningún lado (28/12/2026: "catalogo" por "catalogoStock" dejó la app en blanco).
//
// Excepciones a propósito, escritas en el mensaje del commit:
//   [quitar: nombre1, nombre2]  borrar esas funciones o constantes a propósito
//   [volver-atras]              deshacer a propósito lo que hizo la versión anterior
//   [toca-plan]                 cambio en el Plan pedido por Adri
//   [global: nombre]            ese nombre lo trae el navegador o una librería (mejor: sumarlo a GLOBALES en sin-definir.js)
//
// Uso:
//   node scripts/control-version.js                compara contra origin/main (antes de subir)
//   node scripts/control-version.js <ref>          compara contra esa versión (ej. HEAD^)
//   node scripts/control-version.js --vercel       en Vercel: si encuentra problemas, cancela el deploy
"use strict";
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const vm = require("vm");
const acorn = require("./acorn.js");
const { sinDefinir, scriptsDe } = require("./sin-definir.js");

const RAIZ = path.join(__dirname, "..");
const ARCHIVO = "index.html";
const args = process.argv.slice(2);
const enVercel = args.includes("--vercel");
const refArg = args.find((a) => !a.startsWith("--"));

const PLAN = /^(proy|PROY_|Proy|TabProyeccion|AlertaProyeccion|plan[A-Z]|PLAN_|Plan[A-Z]|TabPlan$)/;

function git(cmd) {
  try {
    return execSync("git " + cmd, { cwd: RAIZ, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}
function archivoEn(ref) {
  return ref ? git(`show ${ref}:${ARCHIVO}`) : null;
}
function scriptPrincipal(html) {
  let mayor = "";
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (m[1].length > mayor.length) mayor = m[1];
  return mayor;
}
function version(html) {
  const m = /APP_VERSION="(\d+)"/.exec(html);
  return m ? m[1] : null;
}
// Funciones y constantes de primer nivel → su texto.
function declaraciones(html) {
  const src = scriptPrincipal(html);
  const ast = acorn.parse(src, { ecmaVersion: "latest" });
  const d = new Map();
  for (const n of ast.body) {
    if (n.type === "FunctionDeclaration" && n.id) d.set(n.id.name, src.slice(n.start, n.end));
    else if (n.type === "VariableDeclaration")
      for (const x of n.declarations) if (x.id.type === "Identifier") d.set(x.id.name, src.slice(x.start, x.end));
  }
  return d;
}

function terminar(problemas, avisos) {
  for (const a of avisos) console.log("ℹ️  " + a);
  if (!problemas.length) {
    console.log("✅ Control de versión OK: no se borró nada, no se pisó la versión anterior y no hay nombres sin definir.");
    process.exit(enVercel ? 1 : 0); // en Vercel, 1 = seguir con el deploy
  }
  console.log("\n⛔ ESTA VERSIÓN NO SE PUBLICA. Problemas encontrados:\n");
  problemas.forEach((p, i) => console.log(`${i + 1}. ${p}\n`));
  if (soloSinDefinir) {
    console.log("Qué hacer: corregir esos nombres, subir el número de versión y volver a subir.");
    process.exit(enVercel ? 0 : 1);
  }
  console.log("Qué hacer: bajar la última versión de GitHub (main), volver a aplicar el cambio sobre esa y subirla de nuevo.");
  console.log("Si algo de esto es a propósito, escribilo en el mensaje del commit: [quitar: nombre], [volver-atras] o [toca-plan].");
  process.exit(enVercel ? 0 : 1); // en Vercel, 0 = cancelar el deploy
}

let soloSinDefinir = false;
const problemas = [];
const avisos = [];

// Versión nueva (la del commit que se está por publicar, o el archivo local si se corre a mano).
const nuevo = fs.readFileSync(path.join(RAIZ, ARCHIVO), "utf8");

// 1. Sintaxis
let N;
try {
  new vm.Script(scriptPrincipal(nuevo));
  N = declaraciones(nuevo);
} catch (e) {
  problemas.push(`El código de ${ARCHIVO} tiene un error de sintaxis y la app no cargaría: ${e.message}`);
  terminar(problemas, avisos);
}

const mensaje =
  process.env.VERCEL_GIT_COMMIT_MESSAGE ||
  (refArg || enVercel ? git("log -1 --format=%B") : "") ||
  process.env.MENSAJE_COMMIT ||
  "";

// 6. Nombres sin definir, en la app y en las páginas sueltas
const globalOk = new Set([...mensaje.matchAll(/\[global:([^\]]*)\]/gi)].flatMap((m) => m[1].split(/[ ,]+/).filter(Boolean)));
for (const f of fs.readdirSync(RAIZ).filter((x) => x.endsWith(".html"))) {
  let h;
  try {
    h = sinDefinir(scriptsDe(f === ARCHIVO ? nuevo : fs.readFileSync(path.join(RAIZ, f), "utf8")), globalOk);
  } catch (e) {
    problemas.push(`El código de ${f} tiene un error de sintaxis: ${e.message}`);
    continue;
  }
  if (h.length)
    problemas.push(
      `${f} usa nombres que no están definidos y puede quedar en blanco:\n` + h.slice(0, 15).map((x) => `   · ${x.nombre} → …${x.cerca}…`).join("\n"),
    );
}
soloSinDefinir = problemas.length > 0;
const antes = problemas.length;

// Versión de referencia: en Vercel, la última publicada; si no, la indicada o origin/main.
let ref = refArg || null;
if (enVercel) {
  const prev = process.env.VERCEL_GIT_PREVIOUS_SHA;
  if (prev && archivoEn(prev) === null) git(`fetch --depth=3 origin ${prev}`);
  ref = prev && archivoEn(prev) !== null ? prev : "HEAD^";
} else if (!ref) {
  git("fetch -q origin");
  ref = "origin/main";
}
const base = archivoEn(ref);
if (base === null) {
  avisos.push(`No encontré la versión anterior (${ref}) para comparar: solo se controló la sintaxis.`);
  terminar(problemas, avisos);
}
if (base === nuevo) {
  avisos.push(`${ARCHIVO} es igual a la versión anterior (${ref}).`);
  terminar(problemas, avisos);
}
const B = declaraciones(base);
const antBase = archivoEn(ref + "^");
const P = antBase ? declaraciones(antBase) : null;

const quitarOk = new Set(
  [...mensaje.matchAll(/\[quitar:([^\]]*)\]/gi)].flatMap((m) => m[1].split(/[ ,]+/).filter(Boolean)),
);
const volverOk = /\[volver-atras\]/i.test(mensaje);
const planOk = /\[toca-plan\]/i.test(mensaje);
if (planOk) avisos.push("Cambio en el Plan autorizado con [toca-plan].");

// 2. Nada borrado
const faltan = [...B.keys()].filter((n) => !N.has(n) && !quitarOk.has(n));
if (faltan.length) {
  const deLaAnterior = P ? faltan.filter((n) => !P.has(n)) : [];
  problemas.push(
    `Se borraron ${faltan.length} funciones o constantes que estaban en la versión anterior: ${faltan.slice(0, 25).join(", ")}${faltan.length > 25 ? "…" : ""}.` +
      (deLaAnterior.length
        ? ` Algunas (${deLaAnterior.slice(0, 10).join(", ")}) las había agregado justo la versión anterior: casi seguro se trabajó sobre una copia vieja.`
        : ""),
  );
}

// 3. No volver atrás lo que hizo la versión anterior
if (P && !volverOk) {
  const vuelven = [...B.keys()].filter((n) => P.has(n) && B.get(n) !== P.get(n) && N.get(n) === P.get(n));
  if (vuelven.length)
    problemas.push(
      `Esta versión deshace lo que la anterior había cambiado en: ${vuelven.slice(0, 20).join(", ")}. Pasa cuando se trabaja sobre una copia vieja del archivo.`,
    );
}

// 4. Plan protegido
if (!planOk) {
  const nombres = new Set([...B.keys(), ...N.keys()]);
  // Volver a poner algo del Plan que la versión anterior borró (igual a como estaba antes) no cuenta como tocarlo.
  // Se busca en las últimas 5 versiones.
  const previas = [];
  for (let k = 1; k <= 5; k++) {
    const h = archivoEn(ref + "~" + k);
    if (h === null) break;
    try {
      previas.push(declaraciones(h));
    } catch {}
  }
  const restaura = (n) => !B.has(n) && previas.some((V) => V.has(n) && V.get(n) === N.get(n));
  const tocados = [...nombres].filter((n) => PLAN.test(n) && B.get(n) !== N.get(n) && !restaura(n));
  if (tocados.length)
    problemas.push(
      `Se modificó el módulo 🔮 Plan (${tocados.slice(0, 15).join(", ")}). El Plan no se toca salvo pedido de Adri; si lo pidió, agregá [toca-plan] al mensaje del commit.`,
    );
}

// 5. Número de versión
const vB = version(base),
  vN = version(nuevo);
if (vB && vN && !(vN > vB))
  problemas.push(`El número de versión (APP_VERSION ${vN}) no es mayor que el de la versión anterior (${vB}). O es una copia vieja o falta subir el número.`);

if (problemas.length > antes) soloSinDefinir = false;
terminar(problemas, avisos);
