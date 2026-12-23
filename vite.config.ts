import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

/**
 * Replaces Emscripten embind's two `new Function(...)` helpers inside @mlightcad/libredwg-web
 * with semantically equivalent pure-JS closures so DWG/DXF WebAssembly runs under strict CSP
 * (`script-src 'self' 'wasm-unsafe-eval' blob:`) without ever needing `'unsafe-eval'`.
 */
function libredwgCspSafePlugin(): Plugin {
  const CREATE_JS_INVOKER_RE =
    /function createJsInvoker\(argTypes,isClassMethodFunc,returns,isAsync\)\{[\s\S]*?return new Function\(args1,invokerFnBody\)\}/;
  const EMVAL_CREATE_INVOKER_RE =
    /var __emval_create_invoker=function\(argCount,argTypesPtr,kind\)\{[\s\S]*?return emval_addMethodCaller\(createNamedFunction\(functionName,invokerFunction\)\)\};/;

  const SAFE_CREATE_JS_INVOKER = `function createJsInvoker(argTypes,isClassMethodFunc,returns,isAsync){var needsDestructorStack=usesDestructorStack(argTypes);var argCount=argTypes.length-2;return function(humanName,throwBindingError,invoker,fn,runDestructors,fromRetWire,toClassParamWire,...rest){var toArgWires=rest.slice(0,argCount);var dtors=rest.slice(argCount);return function(...jsArgs){var destructors=needsDestructorStack?[]:null;var wired=[fn];var dtorVals=[];if(isClassMethodFunc){var thisWired=toClassParamWire(destructors,this);wired.push(thisWired);if(!needsDestructorStack&&argTypes[1].destructorFunction!==null)dtorVals.push(thisWired)}for(var i=0;i<argCount;++i){var aw=toArgWires[i](destructors,jsArgs[i]);wired.push(aw);if(!needsDestructorStack&&argTypes[i+2].destructorFunction!==null)dtorVals.push(aw)}var rv=invoker(...wired);if(needsDestructorStack){runDestructors(destructors)}else{for(var j=0;j<dtors.length;++j)dtors[j](dtorVals[j])}if(returns)return fromRetWire(rv)}}}`;

  const SAFE_EMVAL_CREATE_INVOKER = `var __emval_create_invoker=function(argCount,argTypesPtr,kind){argTypesPtr>>>=0;var GenericWireTypeSize=8;var[retType,...argTypes]=emval_lookupTypes(argCount,argTypesPtr);var toReturnWire=retType.toWireType.bind(retType);var argFromPtr=argTypes.map(type=>type.readValueFromPointer.bind(type));var invokerFunction=function(handle,methodName,destructorsRef,args){var readArgs=argFromPtr.map((fn,i)=>fn(args+i*GenericWireTypeSize));var res;if(kind===0){res=Emval.toValue(handle)(...readArgs)}else if(kind===1){res=Emval.toValue(handle)[getStringOrSymbol(methodName)](...readArgs)}else if(kind===2){var Ctor=Emval.toValue(handle);res=new Ctor(...readArgs)}else if(kind===3){res=readArgs[readArgs.length-1]}if(!retType.isVoid){return emval_returnValue(toReturnWire,destructorsRef,res)}};var functionName=\`methodCaller<(\${argTypes.map(t=>t.name)}) => \${retType.name}>\`;return emval_addMethodCaller(createNamedFunction(functionName,invokerFunction))};`;

  return {
    name: 'kcrm-libredwg-csp-safe',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/');
      if (!normalized.endsWith('@mlightcad/libredwg-web/wasm/libredwg-web.js')) {
        return null;
      }
      if (!CREATE_JS_INVOKER_RE.test(code) || !EMVAL_CREATE_INVOKER_RE.test(code)) {
        throw new Error(
          'kcrm-libredwg-csp-safe: expected Emscripten embind patterns not found in libredwg-web.js',
        );
      }
      const patched = code
        .replace(CREATE_JS_INVOKER_RE, SAFE_CREATE_JS_INVOKER)
        .replace(EMVAL_CREATE_INVOKER_RE, SAFE_EMVAL_CREATE_INVOKER);
      return { code: patched, map: null };
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [libredwgCspSafePlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'zustand'],
          'icons-vendor': ['lucide-react'],
        },
      },
    },
  },
});
