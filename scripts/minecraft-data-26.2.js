// Adds Minecraft 26.2 to the installed minecraft-data package.
// SkyBlock needs 26.2+, but no minecraft-data release has 26.2 yet: the data only exists on PrismarineJS's
// pc_26_2 branch (the one mineflayer's and minecraft-protocol's pc26_2 branches are tested against).
// Runs after every `npm install` (postinstall); does nothing once 26.2 is there.
// Remove this script (and the postinstall entry) once a minecraft-data release lists 26.2.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const VERSION = "26.2";
// Pinned commit of the pc_26_2 branch, so an install always gets the same files.
const COMMIT = "282f19b06c7cc98f055c39787acf93904b9587fa";
const BASE = `https://raw.githubusercontent.com/PrismarineJS/minecraft-data/${COMMIT}/data/`;
// Shared lists that must know 26.2 (protocol number, feature flags); the branch's copies are supersets.
const COMMON = ["pc/common/protocolVersions.json", "pc/common/versions.json", "pc/common/features.json"];

async function download(file, dataDir) {
  const response = await fetch(BASE + file, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) {
    throw new Error(`${file}: HTTP ${response.status}`);
  }
  const target = path.join(dataDir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.from(await response.arrayBuffer()));
}

async function main() {
  const root = path.dirname(require.resolve("minecraft-data/package.json"));
  const dataDir = path.join(root, "minecraft-data", "data");
  const pathsFile = path.join(dataDir, "dataPaths.json");
  const dataPaths = JSON.parse(fs.readFileSync(pathsFile, "utf8"));
  if (dataPaths.pc[VERSION]) {
    return;
  }

  const branchPaths = await (await fetch(BASE + "dataPaths.json", { signal: AbortSignal.timeout(60000) })).json();
  const entry = branchPaths.pc[VERSION];
  for (const [key, folder] of Object.entries(entry)) {
    const file = `${folder}/${key === "proto" ? "proto.yml" : `${key}.json`}`;
    if (!fs.existsSync(path.join(dataDir, file))) {
      await download(file, dataDir);
    }
  }
  for (const file of COMMON) {
    await download(file, dataDir);
  }

  dataPaths.pc[VERSION] = entry;
  fs.writeFileSync(pathsFile, JSON.stringify(dataPaths, null, 2));
  // minecraft-data loads versions through its generated data.js.
  execFileSync(process.execPath, [path.join(root, "bin", "generate_data.js")], { stdio: "inherit" });
  console.log(`minecraft-data: added ${VERSION}`);
}

main().catch((error) => {
  console.error(`minecraft-data: could not add ${VERSION}: ${error.message}`);
  process.exitCode = 1;
});
