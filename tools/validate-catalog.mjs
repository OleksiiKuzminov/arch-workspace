#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import { parse } from "yaml";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogDir = path.join(root, "catalog");
const schemaPath = path.join(catalogDir, "schema.json");

const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
const ajv = new Ajv({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

const files = fs
  .readdirSync(catalogDir)
  .filter((name) => name.endsWith(".yaml") && name !== "catalog.yaml")
  .sort();

if (files.length === 0) {
  console.log("catalog: no capability entries to validate");
  process.exit(0);
}

let failed = false;
for (const name of files) {
  const filePath = path.join(catalogDir, name);
  let data;
  try {
    data = parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    failed = true;
    console.error(`${name}: YAML parse error: ${error.message}`);
    continue;
  }
  const ok = validate(data);
  if (!ok) {
    failed = true;
    console.error(`${name}: schema validation failed`);
    for (const err of validate.errors ?? []) {
      console.error(`  ${err.instancePath || "/"} ${err.message}`);
    }
    continue;
  }
  const expected = name.replace(/\.yaml$/, "");
  if (data.id !== expected) {
    failed = true;
    console.error(`${name}: id "${data.id}" does not match filename "${expected}"`);
    continue;
  }
  console.log(`${name}: ok`);
}

process.exit(failed ? 1 : 0);
