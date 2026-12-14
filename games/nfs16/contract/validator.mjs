import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import Ajv2019 from "ajv/dist/2019.js";
import Ajv2020 from "ajv/dist/2020.js";

const schemas = fileURLToPath(new URL("../schemas/", import.meta.url));

// The number formats schemars writes for the server's Rust types. JSON
// numbers lose precision above 2^53, which is why the server prints IDs as
// strings; the 64-bit integers are checked for sign and integrality.
const NUMBER_FORMATS = {
  double: Number.isFinite,
  float: (n) => Number.isFinite(Math.fround(n)),
  uint8: (n) => Number.isInteger(n) && n >= 0 && n < 2 ** 8,
  int32: (n) => Number.isInteger(n) && n >= -(2 ** 31) && n < 2 ** 31,
  uint16: (n) => Number.isInteger(n) && n >= 0 && n < 2 ** 16,
  uint32: (n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32,
  int64: (n) => Number.isInteger(n),
  uint64: (n) => Number.isInteger(n) && n >= 0,
  uint: (n) => Number.isInteger(n) && n >= 0,
};

export function validator(name, directory = schemas) {
  const schema = JSON.parse(readFileSync(join(directory, name + ".schema.json"), "utf8"));
  const dialect = String(schema.$schema ?? "");
  const options = { allErrors: true, allowUnionTypes: true, strict: false };
  const Class = dialect.includes("2020-12") ? Ajv2020 : dialect.includes("2019-09") ? Ajv2019 : Ajv;
  const ajv = new Class(options);
  for (const [name, validate] of Object.entries(NUMBER_FORMATS)) {
    ajv.addFormat(name, { type: "number", validate });
  }
  return ajv.compile(schema);
}
