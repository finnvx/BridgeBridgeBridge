const { getLatestProfile } = require("../../../API/functions/getLatestProfile.js");
const minecraftCommand = require("../../contracts/minecraftCommand.js");
const { uploadImage } = require("../../contracts/API/imgurAPI.js");
const { renderLore } = require("../../contracts/renderItem.js");
const { decodeData } = require("../../../API/utils/nbt.js");

class ArmorCommand extends minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    super(minecraft);

    this.name = "armor";
    this.aliases = [];
    this.description = "Renders armor of specified user.";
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
    // CREDITS: by @Altpapier (https://github.com/Altpapier/hypixel-discord-guild-bridge/blob/master/ingameCommands/render.js)
    try {
      const args = this.getArgs(message);
      player = args[0] || player;

      const { username, profile } = await getLatestProfile(player);

      if (profile.inventory?.inv_armor?.data === undefined) {
        return this.send("This player has an Inventory API off.");
      }

      const inventoryData = (await decodeData(Buffer.from(profile.inventory.inv_armor.data, "base64"))).i;

      // @ts-ignore
      if (inventoryData === undefined || inventoryData.filter((x) => JSON.stringify(x) === JSON.stringify({})).length === 4) {
        return this.send(`${username} has no armor equipped.`);
      }

      const codes = [];
      for (const piece of Object.values(inventoryData)) {
        if (piece?.tag?.display?.Name === undefined || piece?.tag?.display?.Lore === undefined) {
          continue;
        }

        const Name = piece?.tag?.display?.Name;
        const Lore = piece?.tag?.display?.Lore;

        const renderedItem = await renderLore(Name, Lore);
        if (renderedItem === null) {
          this.send("An error occured while rendering the item.");
          continue;
        }

        const code = await uploadImage(renderedItem);
        if (code) codes.push(code);
      }

      this.send(codes.length > 0 ? `${username}'s armor: ${codes.join(" ")}` : `${username}'s armor has been rendered, check Discord for the images.`);
    } catch (error) {
      this.send(`[ERROR] ${error}`);
    }
  }
}

module.exports = ArmorCommand;
