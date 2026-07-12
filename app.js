/**
 * app.js — Slash command /2fast
 * Affiche le classement de rapidité de réponse au dernier appel "mk?"
 *
 * npm install @slack/bolt
 *
 * Variables d'env nécessaires :
 *   SLACK_BOT_TOKEN=xoxb-...
 *   SLACK_SIGNING_SECRET=...
 *   PORT=3000 (ou fourni par Render)
 *
 * Config Slack App :
 *   - Slash Command : /2fast -> https://<ton-app>.onrender.com/slack/events
 *   - Bot Token Scopes : channels:history, commands, users:read, chat:write
 *   - (si channels privés) groups:history
 */

const { App } = require("@slack/bolt");

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  port: process.env.PORT || 3000,
});

// --- Config ---
const TRIGGER_REGEX = /mk\s*\?|mariokart time/i;
const OUI_REGEX = /^oui+!*$/i; // "oui", "ouii", "ouiii", etc.
const WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const HISTORY_LIMIT = 200;

function tsToMs(ts) {
  return parseFloat(ts) * 1000;
}

async function getUserName(client, cache, userId) {
  if (cache[userId]) return cache[userId];
  try {
    const info = await client.users.info({ user: userId });
    const name = info.user.profile.display_name || info.user.real_name || userId;
    cache[userId] = name;
    return name;
  } catch {
    return userId;
  }
}

app.command("/2fast", async ({ ack, respond, command, client }) => {
  await ack();

  try {
    const history = await client.conversations.history({
      channel: command.channel_id,
      limit: HISTORY_LIMIT,
    });

    const chrono = [...(history.messages || [])].reverse();

    let triggerIndex = -1;
    for (let i = chrono.length - 1; i >= 0; i--) {
      if (TRIGGER_REGEX.test(chrono[i].text || "")) {
        triggerIndex = i;
        break;
      }
    }

    if (triggerIndex === -1) {
      await respond({
        response_type: "ephemeral",
        text: "Aucun appel 'mk ?' trouvé récemment dans ce channel.",
      });
      return;
    }

    const trigger = chrono[triggerIndex];
    const triggerMs = tsToMs(trigger.ts);

    const responses = [];
    for (let i = triggerIndex + 1; i < chrono.length; i++) {
      const msg = chrono[i];
      const delta = tsToMs(msg.ts) - triggerMs;
      if (delta > WINDOW_MS) break;

      const text = (msg.text || "").trim();
      if (OUI_REGEX.test(text)) {
        responses.push({ user: msg.user, deltaMs: Math.round(delta) });
      }
    }

    if (responses.length === 0) {
      await respond({
        response_type: "in_channel",
        text: "Aucun 'oui' trouvé dans les 5 minutes suivant le dernier appel 🎮",
      });
      return;
    }

    responses.sort((a, b) => a.deltaMs - b.deltaMs);

    const userCache = {};
    const lines = [];
    for (let i = 0; i < responses.length; i++) {
      const r = responses[i];
      const name = await getUserName(client, userCache, r.user);
      const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`;
      lines.push(`${medal} *${name}* — +${r.deltaMs} ms`);
    }

    await respond({
      response_type: "in_channel",
      text: `🏁 *Classement du dernier appel Mario Kart* 🏁\n${lines.join("\n")}`,
    });
  } catch (err) {
    console.error(err);
    await respond({
      response_type: "ephemeral",
      text: `Erreur lors du calcul du classement : ${err.message}`,
    });
  }
});

(async () => {
  await app.start();
  console.log("⚡️ /2fast app is running");
})();
