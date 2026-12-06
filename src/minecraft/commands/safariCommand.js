const { getLatestProfile } = require("../../../API/functions/getLatestProfile.js");
const minecraftCommand = require("../../contracts/minecraftCommand.js");
const { CRITTERS } = require("./sparklingCommand.js");

// Biome order and names as in game; the API keys come from member.safari.biome_captures.
const BIOMES = [
  ["cavern", "Cavern"],
  ["forest", "Forest"],
  ["haunted", "Haunted"],
  ["icy", "Icy"]
];

const TICKETS = ["basic", "economy", "premium", "first_class"];

const number = (value) => Number(value ?? 0).toLocaleString("en-US");

// 26919 -> 26.9k
function short(value) {
  const n = Number(value ?? 0);
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

class SafariCommand extends minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    super(minecraft);

    this.name = "safari";
    this.aliases = ["critters"];
    this.description = "Safari summary of specified user (captures, sparklings, critters, tickets).";
    this.options = [
      {
        name: "username",
        description: "Minecraft username",
        required: false
      }
    ];
  }

  /**
   * @param {string} player
   * @param {string} message
   */
  async onCommand(player, message) {
    try {
      const [, target] = message.trim().split(/ +/);
      const { username, profile } = await getLatestProfile(target || player);

      const safari = profile?.safari;
      if (!safari) {
        return this.send(`${username} hasn't been to the Safari yet.`);
      }

      const captures = safari.biome_captures ?? {};
      const totalCaptures = BIOMES.reduce((sum, [key]) => sum + Number(captures[key] ?? 0), 0);
      const perBiome = BIOMES.map(([key, label]) => `${label} ${short(captures[key])}`).join(", ");

      const discovered = safari.discovered_critters ?? [];
      const sparkling = new Set(safari.discovered_sparkling_critters ?? []);
      const all = new Set([...Object.keys(CRITTERS), ...discovered, ...sparkling]).size;

      const tickets = TICKETS.reduce((sum, key) => sum + Number(safari.tickets?.[key] ?? 0), 0);

      return this.send(
        `${username}'s Safari: Tickets: ${number(tickets)} | ` +
          `total critters: ${number(totalCaptures)} (${perBiome}) ` +
          `Sparkling: ${sparkling.size}/${all} uniques, ${number(safari.total_captured_sparkling_critters)} total sparklings`
      );
    } catch (error) {
      return this.send(`[ERROR] ${error}`);
    }
  }
}

module.exports = SafariCommand;
