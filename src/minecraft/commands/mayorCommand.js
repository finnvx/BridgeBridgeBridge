const minecraftCommand = require("../../contracts/minecraftCommand.js");
const { delay } = require("../../contracts/helperFunctions.js");
// @ts-ignore
const { get } = require("axios");

// Skyblock calendar: year 1 starts at the epoch, a day is 20 minutes, a year 12 months of 31 days.
const SKYBLOCK_EPOCH = 1560275700000;
const DAY = 20 * 60 * 1000;
const YEAR = 372 * DAY;

/** The election of year N closes on Late Spring 27 of year N + 1, when the new mayor starts. */
function electionEnd(year) {
  if (typeof year !== "number") {
    return 0;
  }
  return SKYBLOCK_EPOCH + year * YEAR + (2 * 31 + 26) * DAY;
}

/** The election booth opens on Late Summer 27 of every year: the next opening after `now`. */
function nextBoothOpening(now = Date.now()) {
  const yearStart = SKYBLOCK_EPOCH + Math.floor((now - SKYBLOCK_EPOCH) / YEAR) * YEAR;
  const opening = yearStart + (5 * 31 + 26) * DAY;
  return opening > now ? opening : opening + YEAR;
}

/** "13h 33m 2s" */
function duration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const parts = [
    [Math.floor(seconds / 86400), "d"],
    [Math.floor((seconds % 86400) / 3600), "h"],
    [Math.floor((seconds % 3600) / 60), "m"],
    [seconds % 60, "s"]
  ];
  const first = parts.findIndex(([value]) => value > 0);
  return parts
    .slice(first === -1 ? 3 : first)
    .map(([value, unit]) => `${value}${unit}`)
    .join(" ");
}

class MayorCommand extends minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    super(minecraft);

    this.name = "mayor";
    this.aliases = [];
    this.description = "Skyblock Mayor.";
    this.options = [];
  }

  /**
   * @param {string} player
   * @param {string} message
   * */
  async onCommand(player, message) {
    try {
      // CREDITS: by @Kathund (https://github.com/Kathund)
      const response = await get(`https://api.hypixel.net/v2/resources/skyblock/election`);
      if (response === undefined || response.data === undefined || response.data.success === false) {
        throw "Request to Hypixel API failed. Please try again!";
      }

      /** @type {import("../../../types/election.js").Mayor} */
      const data = response.data;

      const send = (text) => this.send(text.replaceAll("ez", "e-z").replaceAll("EZ", "E-Z"));
      const perkNames = (perks) => perks.map((perk) => perk.name).join(", ");

      const currentMinister = data.mayor.minister;
      send(
        `Current Mayor: ${data.mayor.name} with ${perkNames(data.mayor.perks)}` +
          (currentMinister ? ` | Current Minister: ${currentMinister.name}${currentMinister.perk ? ` with ${currentMinister.perk.name}` : ""}` : "")
      );

      // `current` is the running election; `mayor.election` is the one the current mayor already won.
      const candidates = [...(data.current?.candidates ?? [])].sort((a, b) => (b.votes || 0) - (a.votes || 0));
      const endsAt = electionEnd(data.current?.year);
      if (candidates.length === 0 || endsAt <= Date.now()) {
        await delay(1000);
        return send(`No election is running right now. Election booth opens in: ${duration(nextBoothOpening() - Date.now())}`);
      }

      const totalVotes = candidates.reduce((total, candidate) => total + (candidate.votes || 0), 0) || 1;
      const share = (candidate) => `${(((candidate.votes || 0) / totalVotes) * 100).toFixed(1)}%`;
      const [mayor, minister] = candidates;

      let next = `Next Mayor: ${mayor.name} (${share(mayor)}) with ${perkNames(mayor.perks)}`;
      if (minister) {
        // Special candidates (Scorpius, Derpy, Jerry) have no minister perk.
        const ministerPerk = minister.perks.find((perk) => perk.minister);
        next += ` | Minister: ${minister.name} (${share(minister)})${ministerPerk ? ` with ${ministerPerk.name}` : ""}`;
      }

      await delay(1000);
      send(next);
      await delay(1000);
      send(`Year ${data.current.year} election over in: ${duration(endsAt - Date.now())}`);
    } catch (error) {
      this.send(`[ERROR] ${error}`);
    }
  }
}

module.exports = MayorCommand;
