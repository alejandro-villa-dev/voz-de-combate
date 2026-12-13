// Descarga el reconocedor de voz Vosk (Apache-2.0) y su modelo pequeño en español a assets/voz/.
// No se guardan en git (pesan ~45 MB): se bajan una vez antes de probar o desplegar.
//   node tools/get-vosk.mjs
// Cada archivo se comprueba con su SHA-256: si alguien lo cambia en el origen, no se usa.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, 'assets', 'voz');
const SOURCES = {
  engine: {
    url: 'https://registry.npmjs.org/vosk-browser/-/vosk-browser-0.0.8.tgz',
    sha256: 'fd16fc7e64c935d7a79cf07c8f67d84232b6485376a59144af8a234979a9a4b4',
  },
  model: {
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip',
    sha256: '09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f',
  },
};
// En Windows, el tar del sistema (bsdtar) también abre .zip; el de Git Bash no.
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

/**
 * El motor (compilado con Emscripten/embind) arma funciones con `new Function(...)`, y la política
 * de seguridad del juego (CSP sin 'unsafe-eval') lo bloquea. En vez de abrir eval() para todo el
 * sitio, se cambian esas tres funciones por versiones equivalentes sin código generado.
 */
function withoutEval(engine) {
  const m = engine.match(/createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'/);
  if (!m) throw new Error('vosk.js: no se encontró el Worker incrustado');
  let w = Buffer.from(m[1], 'base64').toString('utf8');
  const swap = (start, end, code) => {
    const i = w.indexOf(start);
    const j = w.indexOf(end, i);
    if (i < 0 || j < 0 || w.indexOf(start, i + 1) >= 0) throw new Error(`vosk.js: no se pudo parchear ${start}`);
    w = w.slice(0, i) + code + w.slice(j);
  };
  swap('function createNamedFunction(', 'var emval_free_list=', `function createNamedFunction(name,body){name=makeLegalFunctionName(name);var f=function(){return body.apply(this,arguments)};try{Object.defineProperty(f,"name",{value:name})}catch(e){}return f}`);
  swap('function craftInvokerFunction(', 'function heap32VectorToArray(', `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){var argCount=argTypes.length;if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}var isClassMethodFunc=argTypes[1]!==null&&classType!==null;var needsDestructorStack=false;for(var i=1;i<argTypes.length;++i){if(argTypes[i]!==null&&argTypes[i].destructorFunction===undefined){needsDestructorStack=true;break}}var returns=argTypes[0].name!=="void";var expected=argCount-2;return function(){if(arguments.length!==expected){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+expected+" args!")}var destructors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];var thisWired;if(isClassMethodFunc){thisWired=argTypes[1].toWireType(destructors,this);wired.push(thisWired)}var argsWired=new Array(expected);for(var i=0;i<expected;++i){argsWired[i]=argTypes[i+2].toWireType(destructors,arguments[i]);wired.push(argsWired[i])}var rv=cppInvokerFunc.apply(null,wired);if(needsDestructorStack){runDestructors(destructors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null){argTypes[i].destructorFunction(i===1?thisWired:argsWired[i-2])}}}if(returns){return argTypes[0].fromWireType(rv)}}}`);
  swap('function __emval_get_method_caller(', 'function __emval_incref(', `function __emval_get_method_caller(argCount,argTypes){var types=__emval_lookupTypes(argCount,argTypes);var retType=types[0];var invoker=function(handle,name,destructors,args){var offset=0;var a=new Array(argCount-1);for(var i=0;i<argCount-1;++i){a[i]=types[1+i].readValueFromPointer(args+offset);offset+=types[i+1]["argPackAdvance"]}var rv=handle[name].apply(handle,a);for(var i=0;i<argCount-1;++i){if(types[i+1]["deleteObject"]){types[i+1].deleteObject(a[i])}}if(!retType.isVoid){return retType.toWireType(destructors,rv)}};return __emval_addMethodCaller(invoker)}`);
  // El WebAssembly viene incrustado (data:): se lee directo, sin fetch (connect-src no permite data:)
  const wasmFetch = 'if(!wasmBinary&&(ENVIRONMENT_IS_WORKER)){';
  if (w.split(wasmFetch).length !== 2) throw new Error('vosk.js: no se encontró la carga del WebAssembly');
  w = w.replace(wasmFetch, 'if(!wasmBinary&&(ENVIRONMENT_IS_WORKER)&&!isDataURI(wasmBinaryFile)){');
  if (/new Function\(|new_\(Function/.test(w)) throw new Error('vosk.js: aún quedan funciones con eval()');
  return engine.replace(m[1], Buffer.from(w, 'utf8').toString('base64'));
}

async function download(name) {
  const { url, sha256 } = SOURCES[name];
  console.log(`Descargando ${url}…`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(buf).digest('hex');
  if (got !== sha256) throw new Error(`${name}: la huella SHA-256 no coincide (${got}). No se usa.`);
  return buf;
}

const engineOut = join(OUT, 'vosk.js');
const modelOut = join(OUT, 'modelo-es.tar.gz');
if (existsSync(engineOut) && existsSync(modelOut) && !process.argv.includes('--force')) {
  console.log('Vosk ya está en assets/voz/ (usa --force para bajarlo otra vez).');
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'vosk-'));
try {
  writeFileSync(join(tmp, 'engine.tgz'), await download('engine'));
  execFileSync(TAR, ['-xzf', 'engine.tgz', 'package/dist/vosk.js', 'package/README.md'], { cwd: tmp });
  writeFileSync(engineOut, withoutEval(readFileSync(join(tmp, 'package', 'dist', 'vosk.js'), 'utf8')));

  writeFileSync(join(tmp, 'model.zip'), await download('model'));
  execFileSync(TAR, ['-xf', 'model.zip'], { cwd: tmp });
  // vosk-browser espera un .tar.gz con la carpeta del modelo dentro
  execFileSync(TAR, ['-czf', 'modelo-es.tar.gz', 'vosk-model-small-es-0.42'], { cwd: tmp });
  copyFileSync(join(tmp, 'modelo-es.tar.gz'), modelOut);
  const mb = (f) => (readFileSync(f).length / 1e6).toFixed(1);
  console.log(`Listo: assets/voz/vosk.js (${mb(engineOut)} MB) y assets/voz/modelo-es.tar.gz (${mb(modelOut)} MB).`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
