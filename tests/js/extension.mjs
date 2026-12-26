import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Imports a compiled module of the extension; tests/js_test.py names the folder. */
export const extension = (name) => import(pathToFileURL(join(process.env.EXTENSION_DIRECTORY, name)).href);
