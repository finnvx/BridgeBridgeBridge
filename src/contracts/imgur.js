const config = require("../../config.json");

const UPLOAD_URL = "https://api.imgur.com/3/image";
const TIMEOUT_MS = 15_000;

function clientId() {
  return config.discord?.imgurClientId || null;
}

/**
 * Uploads a picture by URL to Imgur (anonymous upload, needs only the Client-ID).
 * Returns the chat code the valleyPreview mod shows as a preview, e.g. "[Image 7jBeLgA]" / "[GIF 7jBeLgA]",
 * or null if it failed.
 */
async function uploadToImgur(url) {
  const id = clientId();
  if (!id || !url) {
    return null;
  }

  const body = new URLSearchParams({ image: url, type: "url" });
  const response = await fetch(UPLOAD_URL, {
    method: "POST",
    headers: { Authorization: `Client-ID ${id}` },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });

  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || !json.data?.id) {
    console.warn(`[imgur] upload failed: HTTP ${response.status} ${json?.data?.error?.message ?? json?.data?.error ?? ""}`);
    return null;
  }

  const gif = json.data.animated === true || json.data.type === "image/gif";
  return `[${gif ? "GIF" : "Image"} ${json.data.id}]`;
}

/**
 * Where to fetch an attachment from so the mod can decode it: PNG, JPEG and GIF as they are,
 * anything else (WebP, AVIF, ...) converted to PNG by Discord's media proxy.
 */
function attachmentSource(attachment) {
  const type = String(attachment.contentType || "").toLowerCase();
  if (!type.startsWith("image/")) {
    return null;
  }

  if (["image/png", "image/jpeg", "image/gif"].includes(type)) {
    return attachment.url;
  }

  const proxied = new URL(attachment.proxyURL || attachment.url);
  proxied.searchParams.set("format", "png");
  return proxied.toString();
}

/**
 * GIF file behind a GIF link (Tenor, or any embed that points at a .gif), or null.
 */
function gifFromEmbed(embed) {
  const data = embed.data ?? embed;
  const candidates = [data.image?.url, data.thumbnail?.url, data.video?.url, data.url].filter(Boolean);

  const gif = candidates.find((url) => /\.gif(\?|$)/i.test(url));
  if (gif) {
    return gif;
  }

  // Tenor: media.tenor.com/<id>AAAPo/name.mp4 -> the same GIF is <id>AAAAC/name.gif
  const tenor = candidates.find((url) => /^https:\/\/media\d*\.tenor\.com\/[A-Za-z0-9_-]+AAAP[a-z]\/[^/?]+\.mp4/i.test(url));
  if (tenor) {
    return tenor.replace(/AAAP[a-z]\/([^/?]+)\.mp4.*$/i, "AAAAC/$1.gif");
  }

  return null;
}

module.exports = { uploadToImgur, attachmentSource, gifFromEmbed, isEnabled: () => clientId() !== null };
