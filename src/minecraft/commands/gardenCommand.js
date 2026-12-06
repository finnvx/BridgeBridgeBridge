const { getLatestProfile } = require("../../../API/functions/getLatestProfile.js");
const minecraftCommand = require("../../contracts/minecraftCommand.js");
const { getGarden } = require("../../../API/stats/garden.js");

class GardenCommand extends minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    super(minecraft);

    this.name = "garden";
    this.aliases = [];
    this.description = "Skyblock Garden Stats of specified user.";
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
   * */
  async onCommand(player, message) {
    try {
      // CREDITS: by @Kathund (https://github.com/Kathund)
      const args = this.getArgs(message);
      player = args[0] || player;

      const { username, profile, garden } = await getLatestProfile(player, { garden: true });
      if (!garden) {
        return this.send(`[ERROR] ${username} does not have a garden.`);
      }

      const gardenData = getGarden(garden);
      if (!gardenData) {
        return this.send(`[ERROR] ${username} does not have a garden.`);
      }

      const crops = gardenData.cropMilesstone;
      // one average instead of all 13 crops: with every crop maxed the replies of two players were
      // nearly the same, and Hypixel refused them as "the same message twice"
      const levels = [
        crops.wheat,
        crops.carrot,
        crops.potato,
        crops.pumpkin,
        crops.melon,
        crops.sugarCane,
        crops.cocoaBeans,
        crops.cactus,
        crops.mushroom,
        crops.netherWart,
        crops.sunflower,
        crops.moonflower,
        crops.wildRose
      ].map((crop) => Number(crop?.level ?? 0));
      const average = Math.floor((levels.reduce((sum, level) => sum + level, 0) / levels.length) * 100) / 100;

      const copper = Number(profile?.garden_player_data?.copper ?? 0).toLocaleString("en-US");

      this.send(`${username}'s Garden ${gardenData.level.level} | Copper: ${copper} | Crop Milestone Average: ${average}`);
    } catch (error) {
      console.log(error);
      this.send(`[ERROR] ${error}`);
    }
  }
}

module.exports = GardenCommand;
