// Node 24 strips erasable TS syntax. Resolve the app's extensionless local imports only.
import { registerHooks } from "node:module";
const lib = new URL("../../src/lib/",import.meta.url).href;
registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.startsWith(lib) && /^\.\/[\w-]+$/.test(specifier)) specifier+=".ts";
  return next(specifier,context);
}});
