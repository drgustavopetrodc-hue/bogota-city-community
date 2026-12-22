const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
try {
  require("dotenv").config();
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
}

const DEFAULT_CHANNEL_ID = "1571736056531783740";
const MAX_MESSAGE_LENGTH = 1900;

function readPushCommits() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath && fs.existsSync(eventPath)) {
    const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
    if (Array.isArray(event.commits) && event.commits.length) return event.commits;
  }

  const commit = process.env.GITHUB_SHA || "HEAD";
  const message = execFileSync("git", ["show", "-s", "--format=%B", commit], { encoding: "utf8" }).trim();
  const files = execFileSync("git", ["diff-tree", "--no-commit-id", "--name-status", "-r", commit], { encoding: "utf8" })
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [status, ...fileParts] = line.split("\t");
      return { status, filename: fileParts.join("\t") };
    });
  return [{ message, added: files.filter((file) => file.status === "A").map((file) => file.filename), modified: files.filter((file) => file.status === "M").map((file) => file.filename), removed: files.filter((file) => file.status === "D").map((file) => file.filename) }];
}

function categoryForFiles(files) {
  const paths = files.map((file) => file.toLocaleLowerCase("es-CO"));
  const categories = [];
  if (paths.some((file) => file.startsWith("bot/"))) categories.push("Bot de Discord");
  if (paths.some((file) => file.startsWith("src/") || file.startsWith("public/"))) categories.push("Portal web");
  if (paths.some((file) => file.startsWith("prisma/"))) categories.push("Datos y esquema");
  if (!categories.length) categories.push("Proyecto");
  return categories.join(" · ");
}

function changedFiles(commit) {
  return [
    ...(commit.added ?? []).map((file) => ({ status: "Añadido", file })),
    ...(commit.modified ?? []).map((file) => ({ status: "Modificado", file })),
    ...(commit.removed ?? []).map((file) => ({ status: "Eliminado", file })),
  ];
}

function buildMessage() {
  const manualTitle = process.env.ANNOUNCEMENT_TITLE?.trim();
  const manualDetails = process.env.ANNOUNCEMENT_DETAILS?.trim();
  if (manualTitle && manualDetails) {
    return `📢 **Actualización de Bogotá RP**\n**${manualTitle}**\n\n${manualDetails}`;
  }

  const commits = readPushCommits();
  const files = commits.flatMap(changedFiles);
  const messageParts = [
    "📢 **Actualización de Bogotá RP**",
    `**Área:** ${categoryForFiles(files.map((file) => file.file))}`,
  ];
  for (const [index, commit] of commits.entries()) {
    const details = String(commit.message ?? "Actualización del proyecto").trim();
    messageParts.push(`**${commits.length > 1 ? `Cambio ${index + 1}: ` : ""}${details.split(/\r?\n/)[0]}**`);
    const body = details.split(/\r?\n/).slice(1).join("\n").trim();
    if (body) messageParts.push(body);
    const changed = changedFiles(commit);
    if (changed.length) {
      messageParts.push(changed.map(({ status, file }) => `• ${status}: \`${file}\``).join("\n"));
    }
  }
  return messageParts.join("\n\n");
}

function splitMessage(message) {
  const chunks = [];
  let current = "";
  for (const paragraph of message.split("\n\n")) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (next.length <= MAX_MESSAGE_LENGTH) {
      current = next;
      continue;
    }
    if (current) chunks.push(current);
    if (paragraph.length <= MAX_MESSAGE_LENGTH) {
      current = paragraph;
      continue;
    }
    for (let offset = 0; offset < paragraph.length; offset += MAX_MESSAGE_LENGTH) {
      chunks.push(paragraph.slice(offset, offset + MAX_MESSAGE_LENGTH));
    }
    current = "";
  }
  if (current) chunks.push(current);
  return chunks;
}

async function main() {
  const messages = splitMessage(buildMessage());
  if (process.argv.includes("--dry-run")) {
    messages.forEach((message, index) => {
      if (index) console.log("\n--- mensaje siguiente ---\n");
      console.log(message);
    });
    return;
  }

  const token = process.env.DISCORD_BOT_TOKEN || process.env.TOKEN;
  const channelId = process.env.DISCORD_UPDATES_CHANNEL_ID || DEFAULT_CHANNEL_ID;
  if (!token) throw new Error("Falta DISCORD_BOT_TOKEN o TOKEN; no se publicó el anuncio.");

  for (const content of messages) {
    const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    if (!response.ok) {
      const responseBody = await response.text();
      throw new Error(`Discord rechazó el anuncio (HTTP ${response.status}): ${responseBody.slice(0, 500)}`);
    }
  }
  console.log(`Anuncio enviado al canal ${channelId}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "No se pudo enviar el anuncio.");
  process.exitCode = 1;
});
