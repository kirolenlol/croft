import { mkdirSync, writeFileSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
export function workspace(home: string) {
  function directory(id: string) {
    if (!/^[a-f0-9-]{36}$|^sample$/.test(id)) throw Error("Invalid task");
    const root = join(home, "workspace"),
      dir = join(root, id);
    for (const path of [root, dir]) {
      mkdirSync(path, { recursive: true, mode: 0o700 });
      if (!lstatSync(path).isDirectory()) throw Error("Unsafe workspace");
    }
    return dir;
  }
  function path(id: string, name: string) {
    if (
      !/^[a-z0-9][a-z0-9_-]{0,74}\.(py|ts|tsx|js|jsx|html|css|json|md|txt|rs|go|java|c|cpp|rb|sql|sh|csv|yaml)$/i.test(
        name,
      ) ||
      /^(con|nul|prn|aux|com\d|lpt\d)\./i.test(name)
    )
      throw Error("Unsafe filename");
    return join(directory(id), name);
  }
  return {
    write(id: string, name: string, contents: string | Uint8Array) {
      writeFileSync(path(id, name), contents, { flag: "wx", mode: 0o600 });
    },
    read(id: string, name: string) {
      const file = path(id, name),
        info = lstatSync(file);
      // A delivery has up to 100,000 characters, and one can take three bytes.
      if (!info.isFile() || info.nlink !== 1 || info.size > 300000)
        throw Error("Unsafe file");
      return readFileSync(file);
    },
  };
}
