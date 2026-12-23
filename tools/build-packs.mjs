/*!
 * I Wish (Daggerheart Adventure)
 * 2025 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { compilePack, extractPack } from "@foundryvtt/foundryvtt-cli";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2];
if (!["pack", "unpack"].includes(mode)) {
  console.error("Usage: node tools/build-packs.mjs <pack|unpack>");
  process.exit(1);
}

const { id: MODULE_ID, description, packs } = JSON.parse(readFileSync(join(ROOT, "module.json"), "utf8"));

// The one-click import is a single Adventure document holding every document of the other packs.
// It is always generated, so there is no second copy of the content to keep in step by hand.
// The _id must never change: Foundry records what was imported by the document's UUID.
const ADVENTURE_PACK = "i-wish-adventure";
const ADVENTURE_ID = "iWishAdventure01";

/** Read every source document of a pack. */
function readSource(pack) {
  const folder = join(ROOT, "packs", "_source", pack);
  return readdirSync(folder).map(file => JSON.parse(readFileSync(join(folder, file), "utf8")));
}

/** Copy a document without the `_key`s, which only the CLI understands. */
function stripKeys(value) {
  if (Array.isArray(value)) return value.map(stripKeys);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "_key").map(([key, entry]) => [key, stripKeys(entry)])
  );
}

function buildAdventure() {
  const adventure = {
    _id: ADVENTURE_ID,
    _key: `!adventures!${ADVENTURE_ID}`,
    name: "I Wish",
    img: `modules/${MODULE_ID}/docs/preview.webp`,
    caption: "",
    description: `<p>${description}</p>`,
    actors: [],
    journal: [],
    scenes: [],
    folders: []
  };
  for (const { name } of packs) {
    if (name === ADVENTURE_PACK) continue;
    for (const source of readSource(name)) {
      const collection = source._key.split("!")[1];
      const document = stripKeys(source);
      // The system's summon action reuses a world actor only when it came from the summoned
      // compendium actor. Without this, each summon would add one more copy to the world.
      if (collection === "actors") {
        document._stats.compendiumSource = `Compendium.${MODULE_ID}.${name}.Actor.${document._id}`;
      }
      adventure[collection].push(document);
    }
  }
  return adventure;
}

for (const { name, path } of packs) {
  const source = join(ROOT, "packs", "_source", name);
  const compiled = join(ROOT, path);
  if (mode === "pack") {
    // compilePack only adds and overwrites keys; a document deleted from the source would
    // survive in an existing LevelDB, so start from an empty one.
    rmSync(compiled, { recursive: true, force: true });
    if (name === ADVENTURE_PACK) {
      const folder = mkdtempSync(join(tmpdir(), "i-wish-adventure-"));
      writeFileSync(join(folder, "adventure.json"), JSON.stringify(buildAdventure()));
      await compilePack(folder, compiled, { log: true });
      rmSync(folder, { recursive: true });
    } else {
      await compilePack(source, compiled, { recursive: true, log: true });
    }
  } else if (name !== ADVENTURE_PACK) {
    await extractPack(compiled, source, { clean: true, omitVolatile: true, log: true });
  }
}
