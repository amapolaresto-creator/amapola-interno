# Amapola · Interno — reglas para trabajar en este repositorio

Este archivo lo leen las sesiones de Claude que trabajan en el repo, y sirve también para las personas.
Adri y el Pela suben cambios desde **cuentas distintas**, así que estas reglas valen para los dos.

## 1. Siempre arrancar de la última versión de GitHub

- Antes de cambiar nada: `git fetch origin && git reset --hard origin/main` (o bajar `index.html` de la rama `main` en GitHub).
- **Nunca** editar una copia guardada de antes, ni un archivo que te pasaron por chat o por mail horas atrás.
- Si pasó más de un rato desde que bajaste el archivo, volver a bajarlo antes de subir.
- Un cambio por versión: bajar → cambiar → controlar → subir. No juntar dos días de trabajo en una sola subida.

## 2. Módulo 🔮 Plan: no se toca

- El Plan (pestaña "🔮 Plan": `TabPlan`, `TabProyeccion`, `AlertaProyeccion`, y todo lo que empieza con `proy`, `PROY_`, `plan` o `PLAN_`) **no se modifica salvo que Adri lo pida explícitamente**.
- Si Adri lo pidió, el mensaje del commit lleva `[toca-plan]`.

## 3. Control automático antes de publicar

`scripts/control-version.js` compara `index.html` con la versión anterior y frena la publicación si:

1. el código tiene un error de sintaxis;
2. se borró alguna función o constante de primer nivel que existía;
3. se deshace lo que cambió la versión anterior (señal de copia vieja);
4. se tocó el Plan sin `[toca-plan]`;
5. el número de versión (`APP_VERSION`) no es mayor que el anterior;
6. se usa un nombre que no está definido en ningún lado (`scripts/sin-definir.js`; revisa también las páginas sueltas).

Corre en tres lugares:

- **Vercel** (`vercel.json` → `ignoreCommand`): si encuentra problemas, **no publica** esa versión. La app sigue con la última buena.
- **GitHub Actions** (`.github/workflows/control-version.yml`): marca el commit con ❌ y GitHub le manda un mail a quien subió el cambio.
- **A mano antes de subir** (recomendado): `node scripts/control-version.js` (compara contra `origin/main`).

Si algo es a propósito, se escribe en el mensaje del commit:

- `[quitar: nombre1, nombre2]` → borrar esas funciones o constantes a propósito
- `[volver-atras]` → deshacer a propósito lo que hizo la versión anterior
- `[toca-plan]` → cambio en el Plan pedido por Adri
- `[global: nombre]` → ese nombre lo trae el navegador o una librería

Si Vercel no publicó: abrir el deploy cancelado en Vercel (o el ❌ en GitHub) para ver el motivo, bajar la última versión de `main`, volver a hacer el cambio sobre esa y subirla de nuevo.

## 4. Al subir

- Subir los dos números de versión de `index.html`: `<meta name="app-version" content="…">` y `APP_VERSION="…"` (formato `AAAAMMDDHHMM`), así los celulares avisan que hay que recargar.
- Mensaje del commit: `index.html vAAAAMMDDHHMM: qué cambia` (más `[toca-plan]` u otra excepción si corresponde).
- Las sesiones de Claude no publican en `main` sin el OK explícito de quien pidió el cambio.

## 5. Para quien edita con scripts (sesiones de Claude)

- Al reemplazar una pantalla entera dentro de `index.html`, después de armar el archivo correr `node scripts/control-version.js`: si dice que falta algo que no se quiso borrar, el reemplazo se comió código vecino (así se perdieron el bloque del Plan y `notaPedidoHTML` en diciembre de 2026).
