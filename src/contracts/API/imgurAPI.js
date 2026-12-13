const config = require("../../../config.json");
const imageHost = require("../imageHost.js");
// const { ImgurClient } = require("imgur");

// const imgurClient = new ImgurClient({
//   clientId: config.minecraft.API.imgurAPIkey
// });

/**
 * Uploads image to Discord channel and keeps it on the image server for the valleyPreview mod.
 * @param {Buffer<ArrayBufferLike>} image
 * @returns {Promise<string|null>} the chat code ("[Image Ab3dEf9h]") for in-game, or null
 */
async function uploadImage(image) {
  // const response = await imgurClient.upload({
  //  image: image
  // });
  // if (response.success === false) {
  //    throw "An error occured while uploading the image. Please try again later.";
  // }
  // return response;

  const code = await imageHost.storeBuffer(Buffer.from(image)).catch(() => null);

  try {
    /** @type {import('discord.js').Client} */
    // @ts-ignore
    await client.channels.cache.get(config.discord.channels.guildChatChannel).send({
      files: [image]
    });

    console.log("Image uploaded to Discord channel.");
  } catch (error) {
    console.log(error);
  }

  return code;
}

module.exports = { uploadImage };
