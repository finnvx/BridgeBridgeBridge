const { resolvePlayerAlias } = require("./playerAliases.js");
const { splitMessage, delay, generateID } = require("./helperFunctions.js");
const config = require("../../config.json");

// 256 is the chat limit, and "/gc " or "/oc " in front counts too; longer commands make Hypixel drop the connection.
const MAX_MESSAGE_LENGTH = 256 - "/oc ".length;

class minecraftCommand {
  /** @param {import("minecraft-protocol").Client} minecraft */
  constructor(minecraft) {
    this.minecraft = minecraft;
    this.officer = false;
  }

  /**
   * Returns the arguments of a message.
   * @param {string} message
   * @returns {string[]}
   * */
  getArgs(message) {
    const args = message.split(" ");

    args.shift();

    // Nicknames like "noob5" stand for the real player name (src/contracts/playerAliases.js).
    return args.map(resolvePlayerAlias);
  }

  /**
   * Sends a message in the Minecraft chat.
   * @param {string} message
   * @param {number} maxRetries - Maximum number of retries (default: 5)
   * @param {boolean} isErrorMessage - Flag to prevent recursive error messages
   */
  async send(message, maxRetries = 5, isErrorMessage = false) {
    if (!bot?._client?.chat) {
      return;
    }

    const startTime = Date.now();
    const maxExecutionTime = 10000;
    let retriedOriginal = null;

    if (message.length > MAX_MESSAGE_LENGTH) {
      const messages = splitMessage(message, MAX_MESSAGE_LENGTH);
      for (const msg of messages) {
        await delay(1000);
        await this.send(msg, maxRetries, isErrorMessage);

        if (Date.now() - startTime > maxExecutionTime) {
          console.error("Message sending timed out after 10 seconds");
          return;
        }
      }
      return;
    }

    try {
      const sendMessage = async () => {
        return /** @type {Promise<void>} */ (
          new Promise((resolve, reject) => {
            const listener = async (/** @type {{ toString: () => any; }} */ msg) => {
              const msgStr = msg.toString();

              if (msgStr.includes("You are sending commands too fast!") && !msgStr.includes(":")) {
                bot.removeListener("message", listener);
                reject(new Error("rate-limited"));
              }

              if (msgStr.includes("You cannot say the same message twice!") && !msgStr.includes(":")) {
                bot.removeListener("message", listener);
                reject(new Error("duplicate-message"));
              }
            };

            bot.once("message", listener);

            bot.chat(`/${this.officer ? "oc" : "gc"} ${message}`);

            setTimeout(() => {
              bot.removeListener("message", listener);
              resolve();
            }, 500);
          })
        );
      };

      for (let i = 0; i < maxRetries; i++) {
        try {
          await sendMessage();
          return;
        } catch (error) {
          if (Date.now() - startTime > maxExecutionTime) {
            console.error("Message sending timed out after 10 seconds");
            return;
          }

          // @ts-ignore
          if (error.message === "rate-limited") {
            if (i === maxRetries - 1) {
              this.send(`Command failed to send message after ${maxRetries} attempts. Please try again later.`, 1);
              if (!isErrorMessage) {
                console.error(`Command failed to send message after ${maxRetries} attempts due to rate limiting.`);
              }
              return;
            }
            await delay(2000);
            continue;
          }

          // @ts-ignore
          if (error.message === "duplicate-message") {
            // Resending right away (it was 100 ms) got the bot disconnected by Hypixel once
            await delay(1500);
            const randomId = generateID(config.minecraft.bot.messageRepeatBypassLength);
            const maxLength = MAX_MESSAGE_LENGTH - randomId.length - 3; // -3 for " - "
            // a second retry replaces the first one's id instead of adding another
            const base = retriedOriginal ?? message;
            retriedOriginal = base;
            message = `${base.substring(0, maxLength)} - ${randomId}`;
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      console.error("Error sending message:", error);
    }
  }

  /**
   * Executes the command.
   * @param {string} player
   * @param {string} message
   */
  onCommand(player, message) {
    throw new Error("Command onCommand method is not implemented yet!");
  }
}

module.exports = minecraftCommand;
