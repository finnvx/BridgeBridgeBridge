const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const sharp = require("sharp");
const config = require("../../config.json");

/**
 * Keeps Discord pictures on this server for a day and serves them to the valleyPreview mod.
 * In guild chat a picture becomes "[Image Ab3dEf9h]" / "[GIF Ab3dEf9h]" (a link would be blocked by Hypixel).
 *
 * Optional config (config.json -> discord.imageHost): { "enabled": true, "port": 8080 }
 */
const settings = { enabled: true, port: 8080, ...(config.discord?.imageHost ?? {}) };
const DIR = path.join(__dirname, "../../data/images");
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_TOTAL_BYTES = 150 * 1024 * 1024;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const ID_LENGTH = 8; // Imgur ids are 5 or 7 long, so the mod can tell them apart
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const CONVERTED_MAX_SIZE = 320; // longest side of converted animations, keeps GIFs small
const FILE_PATTERN = /^\/([A-Za-z0-9]{8})\.(png|gif)$/;

let server = null;

function isEnabled() {
  return settings.enabled !== false;
}

function start() {
  if (!isEnabled() || server) {
    return;
  }

  fs.mkdirSync(DIR, { recursive: true });
  cleanUp();
  setInterval(cleanUp, 10 * 60 * 1000).unref();

  server = http.createServer((request, response) => {
    const match = request.method === "GET" ? FILE_PATTERN.exec(request.url.split("?")[0]) : null;
    const file = match ? path.join(DIR, `${match[1]}.${match[2]}`) : null;
    if (!file || !fs.existsSync(file)) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not found");
      return;
    }

    const stat = fs.statSync(file);
    response.writeHead(200, {
      "Content-Type": match[2] === "gif" ? "image/gif" : "image/png",
      "Content-Length": stat.size,
      "Cache-Control": "public, max-age=86400"
    });
    fs.createReadStream(file).pipe(response);
  });
  server.on("error", (error) => console.warn(`[imageHost] ${error.message}`));
  server.listen(settings.port, () => console.log(`[imageHost] serving images on port ${settings.port}`));
}

/** Deletes pictures older than a day, then the oldest ones while the folder is over its size limit. */
function cleanUp() {
  try {
    const now = Date.now();
    const files = fs
      .readdirSync(DIR)
      .map((name) => {
        const file = path.join(DIR, name);
        const stat = fs.statSync(file);
        return { file, size: stat.size, time: stat.mtimeMs };
      })
      .sort((a, b) => a.time - b.time);

    let total = files.reduce((sum, f) => sum + f.size, 0);
    for (const f of files) {
      if (now - f.time > MAX_AGE_MS || total > MAX_TOTAL_BYTES) {
        fs.rmSync(f.file, { force: true });
        total -= f.size;
      }
    }
  } catch (error) {
    console.warn(`[imageHost] clean up failed: ${error.message}`);
  }
}

function newId() {
  const bytes = crypto.randomBytes(ID_LENGTH);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

function isGif(buffer) {
  return buffer.subarray(0, 6).toString("ascii").startsWith("GIF8");
}

function isPng(buffer) {
  return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

function isWebp(buffer) {
  return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
}

/**
 * WebP (Klipy GIFs, some Discord uploads) can't be read by the mod: animated ones become a GIF, still ones a PNG.
 * Returns { buffer, gif } or null.
 */
async function convertWebp(buffer) {
  sharp.cache(false);
  sharp.concurrency(1);
  const meta = await sharp(buffer).metadata();
  const animated = (meta.pages ?? 1) > 1;
  const image = sharp(buffer, { animated, limitInputPixels: 50_000_000 }).resize({
    width: CONVERTED_MAX_SIZE,
    height: CONVERTED_MAX_SIZE,
    fit: "inside",
    withoutEnlargement: true
  });
  return animated ? { buffer: await image.gif({ effort: 3, colours: 128 }).toBuffer(), gif: true } : { buffer: await image.png().toBuffer(), gif: false };
}

function isJpeg(buffer) {
  return buffer[0] === 0xff && buffer[1] === 0xd8;
}

/**
 * Downloads a picture and keeps it. Returns the chat code ("[Image id]" / "[GIF id]") or null.
 * PNG and JPEG are both stored as ".png": the mod reads the actual format from the file itself.
 */
async function store(url) {
  if (!isEnabled() || !server || !url) {
    return null;
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    console.warn(`[imageHost] download failed: HTTP ${response.status}`);
    return null;
  }

  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_FILE_BYTES) {
    console.warn(`[imageHost] too large: ${Math.round(length / 1024 / 1024)} MB`);
    return null;
  }

  return storeBuffer(Buffer.from(await response.arrayBuffer()), response.headers.get("content-type"));
}

/** Keeps a picture the bot made itself (item renders etc.). Returns the chat code or null. */
async function storeBuffer(buffer, contentType = "") {
  if (!isEnabled() || !server || !buffer) {
    return null;
  }

  if (buffer.length > MAX_FILE_BYTES) {
    console.warn(`[imageHost] too large: ${Math.round(buffer.length / 1024 / 1024)} MB`);
    return null;
  }

  if (isWebp(buffer)) {
    const converted = await convertWebp(buffer).catch((error) => {
      console.warn(`[imageHost] WebP conversion failed: ${error.message}`);
      return null;
    });
    if (!converted) {
      return null;
    }
    buffer = converted.buffer;
  }

  const gif = isGif(buffer);
  if (!gif && !isPng(buffer) && !isJpeg(buffer)) {
    console.warn(`[imageHost] not a PNG/JPEG/GIF: ${contentType}`);
    return null;
  }

  const id = newId();
  await fs.promises.writeFile(path.join(DIR, `${id}.${gif ? "gif" : "png"}`), buffer);
  return `[${gif ? "GIF" : "Image"} ${id}]`;
}

/**
 * Where to fetch an attachment from: PNG, JPEG, GIF and WebP (converted here) as they are,
 * anything else (AVIF, ...) converted to PNG by Discord's media proxy.
 */
function attachmentSource(attachment) {
  const type = String(attachment.contentType || "").toLowerCase();
  if (!type.startsWith("image/")) {
    return null;
  }

  if (["image/png", "image/jpeg", "image/gif", "image/webp"].includes(type)) {
    return attachment.url;
  }

  const proxied = new URL(attachment.proxyURL || attachment.url);
  proxied.searchParams.set("format", "png");
  return proxied.toString();
}

/** The animated GIF for a Giphy page or media link ("giphy_s.gif" is only a still frame), or null. */
function giphyGif(url) {
  const match = /^https?:\/\/(?:[\w-]+\.)?giphy\.com\/(?:gifs\/(?:[\w-]+-)?|media\/(?:v1\.[^/]+\/)?|embed\/)([A-Za-z0-9]{8,})/i.exec(url);
  return match ? `https://i.giphy.com/media/${match[1]}/giphy.gif` : null;
}

/** A link that is itself a picture we can use right away (direct .gif/.png/.jpg links, Giphy), or null. */
function directImage(url) {
  const giphy = giphyGif(url);
  if (giphy) {
    return giphy;
  }

  // Discord's own links only work with the signature from the embed, so those wait for it.
  if (/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//i.test(url)) {
    return null;
  }

  return /^https:\/\/[^\s]+\.(gif|png|jpe?g)(\?\S*)?$/i.test(url) ? url : null;
}

/** GIF file behind a GIF link (Tenor, Giphy, or any embed that points at a .gif), or null. */
function gifFromEmbed(embed) {
  const data = embed.data ?? embed;
  const candidates = [data.image?.url, data.thumbnail?.url, data.video?.url, data.url].filter(Boolean);

  for (const url of candidates) {
    const giphy = giphyGif(url);
    if (giphy) {
      return giphy;
    }
  }

  const gif = candidates.find((url) => /\.gif(\?|$)/i.test(url));
  if (gif) {
    return gif;
  }

  // Klipy (Discord's GIF picker) only offers an MP4 and an animated WebP; the WebP gets converted.
  const webp = [data.thumbnail?.url, data.image?.url].find((url) => url && /^https:\/\/static\.klipy\.com\/.+\.webp(\?|$)/i.test(url));
  if (webp) {
    return webp;
  }

  // Tenor: media.tenor.com/<id>AAAPo/name.mp4 -> the same GIF is <id>AAAAC/name.gif
  const tenor = candidates.find((url) => /^https:\/\/media\d*\.tenor\.com\/[A-Za-z0-9_-]+AAAP[a-z]\/[^/?]+\.mp4/i.test(url));
  if (tenor) {
    return tenor.replace(/AAAP[a-z]\/([^/?]+)\.mp4.*$/i, "AAAAC/$1.gif");
  }

  return null;
}

module.exports = { start, store, storeBuffer, attachmentSource, gifFromEmbed, directImage, isEnabled: () => isEnabled() && server !== null };
