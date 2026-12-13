const { getLatestProfile } = require("../../../API/functions/getLatestProfile.js");
const minecraftCommand = require("../../contracts/minecraftCommand.js");

// Century Cakes as stat buffs (member.player_data.temp_stat_buffs, key "cake_<stat>", expire_at in ms).
// Order and names of all 20 cakes; a cake the API reports that is missing here still counts.
const CAKES = {
  health: "Health",
  defense: "Defense",
  true_defense: "True Defense",
  strength: "Strength",
  ferocity: "Ferocity",
  intelligence: "Intelligence",
  walk_speed: "Speed",
  magic_find: "Magic Find",
  pet_luck: "Pet Luck",
  sweep: "Sweep",
  vitality: "Vitality",
  farming_fortune: "Farming Fortune",
  mining_fortune: "Mining Fortune",
  foraging_fortune: "Foraging Fortune",
  hunter_fortune: "Hunter Fortune",
  sea_creature_chance: "Sea Creature Chance",
  treasure_chance: "Treasure Chance",
  tracking: "Tracking",
  cold_resistance: "Cold Resistance",
  rift_time: "Rift Time"
};

function cakeName(stat) {
  return CAKES[stat] ?? stat.replace(/(^|_)(\w)/g, (_, space, letter) => (space ? " " : "") + letter.toUpperCase());
}

/** "1d 20h", "3h 5m", "12m" */
function formatIn(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

class CakesCommand extends minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    super(minecraft);

    this.name = "cakes";
    this.aliases = ["cake", "centurycakes"];
    this.description = "Active Century Cakes of specified user (how many, when they run out, which are missing).";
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
      const [target] = this.getArgs(message);
      const { username, profile } = await getLatestProfile(target || player);

      const now = Date.now();
      const active = new Map(); // stat -> expire_at
      for (const buff of profile?.player_data?.temp_stat_buffs ?? []) {
        const stat = buff?.key?.startsWith("cake_") ? buff.key.slice("cake_".length) : null;
        if (stat && Number(buff.expire_at) > now) {
          active.set(stat, Number(buff.expire_at));
        }
      }

      const all = new Set([...Object.keys(CAKES), ...active.keys()]);
      if (active.size === 0) {
        return this.send(`${username} has no active Century Cakes (0/${all.size}).`);
      }

      const firstEnd = Math.min(...active.values());
      const summary = `${username}'s Century Cakes: ${active.size}/${all.size} active, first runs out in ${formatIn(firstEnd - now)}`;

      const missing = [...all].filter((stat) => !active.has(stat)).map(cakeName);
      if (missing.length === 0) {
        return this.send(`${summary} | All active!`);
      }

      return this.send(`${summary} | Missing: ${missing.join(", ")}`);
    } catch (error) {
      return this.send(`[ERROR] ${error}`);
    }
  }
}

module.exports = CakesCommand;
