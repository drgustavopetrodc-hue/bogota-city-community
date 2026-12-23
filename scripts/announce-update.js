const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
try {
  require("dotenv").config();
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
}

const DEFAULT_CHANNEL_ID = "1571736056531783740";
const MAX_MESSAGE_LENGTH = 1900;
const MAX_CONTAINER_COMPONENTS = 10;
const COMPONENTS_V2_FLAG = 1 << 15;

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
  if (paths.some((file) => file.startsWith("scripts/") || file.startsWith(".github/workflows/"))) categories.push("Automatización");
  if (!categories.length) categories.push("Bot y portal web");
  return categories.join(" · ");
}

function isGenericTitle(title) {
  const normalized = title.trim().toLocaleLowerCase("es-CO");
  return !normalized ||
    /^[.\-_\s…]+$/u.test(normalized) ||
    ["update", "updates", "actualizacion", "actualización", "cambio", "changes", "fix"].includes(normalized);
}

function automaticTitle(files) {
  const paths = files.map((file) => file.toLocaleLowerCase("es-CO"));
  if (paths.some((file) => file.endsWith("bot/lib/status-announcements.js"))) {
    return "Avisos de mantenimiento y reinicio del bot";
  }
  if (paths.some((file) => file.endsWith("scripts/announce-update.js") || file === ".github/workflows/discord-updates.yml")) {
    return "Mejoras en los anuncios automáticos de actualizaciones";
  }
  if (paths.some((file) => file.startsWith("bot/"))) return "Mejoras en el bot de Discord";
  if (paths.some((file) => file.startsWith("src/") || file.startsWith("public/"))) return "Mejoras en el portal web";
  if (paths.some((file) => file.startsWith("prisma/"))) return "Cambios en el esquema de datos";
  if (paths.some((file) => file.startsWith("scripts/") || file.startsWith(".github/workflows/"))) return "Mejoras en la automatización del proyecto";
  return "Actualizaciones del bot y del portal web";
}

function changedFiles(commit) {
  return [
    ...(commit.added ?? []).map((file) => ({ status: "Añadido", file })),
    ...(commit.modified ?? []).map((file) => ({ status: "Modificado", file })),
    ...(commit.removed ?? []).map((file) => ({ status: "Eliminado", file })),
  ];
}

function normalizeManualDetails(details) {
  const normalized = details.replace(/\r\n/g, "\n").trim();
  if (normalized.includes("\n") || !normalized.includes("•")) return normalized;
  return normalized
    .replace(/(\*\*[^*\r\n]+\*\*)/g, "\n\n$1")
    .replace(/[ \t]*•[ \t]*/g, "\n• ")
    .trim();
}

function buildMessage() {
  const manualTitle = process.env.ANNOUNCEMENT_TITLE?.trim();
  const manualDetails = process.env.ANNOUNCEMENT_DETAILS?.trim();
  if (manualTitle && manualDetails) {
    return `📢 **Actualización de Bogotá RP**\n**${manualTitle}**\n\n${normalizeManualDetails(manualDetails)}`;
  }

  const commits = readPushCommits();
  const files = commits.flatMap(changedFiles);
  const messageParts = [
    "📢 **Actualización de Bogotá RP**",
    `**Área:** ${categoryForFiles(files.map((file) => file.file))}`,
  ];
  for (const [index, commit] of commits.entries()) {
    const details = String(commit.message ?? "Actualización del proyecto").trim();
    const changed = changedFiles(commit);
    const commitTitle = details.split(/\r?\n/)[0].trim();
    const title = isGenericTitle(commitTitle)
      ? automaticTitle(changed.map((file) => file.file))
      : commitTitle;
    messageParts.push(`**${commits.length > 1 ? `Cambio ${index + 1}: ` : ""}${title}**`);
    const body = details.split(/\r?\n/).slice(1).join("\n").trim();
    if (body) messageParts.push(body);
    if (changed.length) {
      messageParts.push(changed.map(({ status, file }) => `• ${status}: \`${file}\``).join("\n"));
    }
  }
  return messageParts.join("\n\n");
}

function splitMessage(message) {
  const chunks = [];
  let current = [];
  for (const paragraph of message.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const next = [...current, paragraph];
    const componentCount = next.length * 2 - 1;
    if (next.join("\n\n").length <= MAX_MESSAGE_LENGTH && componentCount <= MAX_CONTAINER_COMPONENTS) {
      current = next;
      continue;
    }
    if (current.length) chunks.push(current.join("\n\n"));
    if (paragraph.length <= MAX_MESSAGE_LENGTH) {
      current = [paragraph];
      continue;
    }
    for (let offset = 0; offset < paragraph.length; offset += MAX_MESSAGE_LENGTH) {
      chunks.push(paragraph.slice(offset, offset + MAX_MESSAGE_LENGTH));
    }
    current = [];
  }
  if (current.length) chunks.push(current.join("\n\n"));
  return chunks;
}

function buildMessagePayload(content) {
  const textBlocks = content.split(/\n{2,}/).filter(Boolean);
  const containerComponents = textBlocks.flatMap((text, index) => [
    ...(index ? [{ type: 14, divider: true, spacing: 2 }] : []),
    { type: 10, content: text.replace(/\r\n/g, "\n").replace(/\n/g, "  \n") },
  ]);
  return {
    flags: COMPONENTS_V2_FLAG,
    components: [{
      type: 17,
      components: containerComponents,
    }],
    allowed_mentions: { parse: [] },
  };
}

async function main() {
  const messages = splitMessage(buildMessage());
  if (process.argv.includes("--dry-run-json")) {
    console.log(JSON.stringify(messages.map(buildMessagePayload), null, 2));
    return;
  }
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
      body: JSON.stringify(buildMessagePayload(content)),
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
