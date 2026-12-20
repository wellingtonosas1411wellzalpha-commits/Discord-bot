const { default: makeWASocket, useMultiFileAuthState, Browsers, DisconnectReason, fetchLatestBaileysVersion, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys")
const pino = require("pino")
const readline = require("readline")
const fs = require("fs")

function out(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n")
}

let sock = null
let pairing = false
const sentIds = new Set()
const sentByChat = new Map()
const recent = new Map()
const recentByChat = new Map()
const groupCache = new Map()
const phoneCache = new Map()
const gameKeys = new Map()

function rememberSent(sent) {
  const id = sent?.key?.id
  const chat = sent?.key?.remoteJid
  if (!id) return
  sentIds.add(id)
  if (sentIds.size > 800) sentIds.delete(sentIds.values().next().value)
  if (!chat) return
  const list = sentByChat.get(chat) || []
  list.push(sent.key)
  sentByChat.set(chat, list.slice(-30))
}

function rememberIncoming(msg, text) {
  const id = msg?.key?.id
  if (!id) return
  recent.set(id, {
    text,
    name: msg.pushName || "Someone",
    from: (msg.key.participant || msg.key.remoteJid || "").split("@")[0],
    chat: msg.key.remoteJid,
    key: msg.key,
  })
  const chat = msg.key.remoteJid
  if (chat) {
    const list = recentByChat.get(chat) || []
    list.push(msg.key)
    recentByChat.set(chat, list.slice(-40))
  }
  if (recent.size > 800) recent.delete(recent.keys().next().value)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

let waVersion = null
async function latestVersion() {
  if (waVersion) return waVersion
  try {
    const live = await fetchLatestWaWebVersion()
    waVersion = live.version
  } catch (e) {
    try {
      const fetched = await fetchLatestBaileysVersion()
      waVersion = fetched.version
    } catch (err) {
      waVersion = null
    }
  }
  return waVersion
}

async function openSocket() {
  fs.mkdirSync("./wa_auth", { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState("./wa_auth")
  const version = await latestVersion()
  sock = makeWASocket({
    version: version || undefined,
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: "silent" }),
    browser: ["Ubuntu", "Chrome", "20.0.04"],
    markOnlineOnConnect: true,
    syncFullHistory: false,
    connectTimeoutMs: 60000,
  })
  sock.ev.on("creds.update", saveCreds)
  sock.ev.on("messages.upsert", async ({ messages }) => {
    for (const msg of messages) {
      try {
      if (!msg.message || msg.key.fromMe) continue
      const content = msg.message.ephemeralMessage?.message || msg.message.viewOnceMessage?.message || msg.message
      const text = content.conversation
        || content.extendedTextMessage?.text
        || content.imageMessage?.caption
        || content.videoMessage?.caption
        || content.documentMessage?.caption
        || ""
      const linkUrl = content.extendedTextMessage?.canonicalUrl
        || content.extendedTextMessage?.matchedText
        || ""
      const quoted = content.extendedTextMessage?.contextInfo
        || content.imageMessage?.contextInfo
        || content.videoMessage?.contextInfo
        || {}
      rememberIncoming(msg, text || linkUrl)
      const idOf = (jid) => String(jid || "").split("@")[0].split(":")[0]
      const pingChat = msg.key.remoteJid || ""
      const rawPing = (text || "").trim().toLowerCase()
      if ((rawPing === ".ping" || rawPing === "/ping") && pingChat) {
        const stamp = Number(msg.messageTimestamp || 0) * 1000
        const ms = stamp ? Math.max(0, Date.now() - stamp) : 0
        const body = `╭━━━〔 🏓 ᴘɪɴɢ 〕━━━╮\n┃  Pong  ${ms}ms\n┃  Xephon is online\n╰━━━━━━━━━━━━━━━╯`
        try {
          await sock.sendMessage(pingChat, { text: body }, {
            quoted: {
              key: msg.key,
              message: { conversation: text || ".ping" },
            },
          })
        } catch (e) {
          try { await sock.sendMessage(pingChat, { text: body }) } catch (err) {}
        }
        continue
      }
      const participant = msg.key.participant || ""
      const participantAlt = msg.key.participantAlt || msg.key.participantPn || ""
      const chat = msg.key.remoteJid || ""
      async function groupMeta(chatId) {
        if (!chatId || !String(chatId).endsWith("@g.us")) return null
        const hit = groupCache.get(chatId)
        if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.meta
        try {
          const meta = await sock.groupMetadata(chatId)
          groupCache.set(chatId, { at: Date.now(), meta })
          return meta
        } catch (e) {
          return hit?.meta || null
        }
      }
      async function phoneFor(jid) {
        if (!jid) return ""
        if (String(jid).endsWith("@s.whatsapp.net")) return idOf(jid)
        if (phoneCache.has(jid)) return phoneCache.get(jid)
        try {
          const meta = await groupMeta(chat)
          const found = (meta?.participants || []).find(p => p.id === jid || idOf(p.id) === idOf(jid))
          if (found?.phoneNumber) {
            const phone = idOf(found.phoneNumber)
            if (phone) phoneCache.set(jid, phone)
            return phone || ""
          }
        } catch (e) {}
        try {
          const mapped = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid)
          const phone = idOf(mapped)
          if (phone) phoneCache.set(jid, phone)
          return phone || ""
        } catch (e) {}
        phoneCache.set(jid, "")
        return ""
      }
      const rawText = [text, linkUrl].filter(Boolean).join("\n").trim()
      const needsPhone = /^[.\/](link|mute|unmute|kick|ban)\b/i.test(rawText)
      let phone = idOf(participantAlt || msg.key.remoteJidAlt || "")
      if (!phone && needsPhone) phone = await phoneFor(participant)
      const rawMentions = quoted.mentionedJid || content.extendedTextMessage?.contextInfo?.mentionedJid || []
      const mentions = []
      for (const jid of rawMentions) {
        const id = idOf(jid)
        const mentionPhone = needsPhone
          ? (String(jid).endsWith("@s.whatsapp.net") ? id : await phoneFor(jid))
          : (String(jid).endsWith("@s.whatsapp.net") ? id : (phoneCache.get(jid) || ""))
        mentions.push({ id, phone: mentionPhone, jid, name: "" })
      }
      out({
        type: "message",
        imageFile: "",
        from: idOf(participant || msg.key.remoteJid),
        phone,
        lid: String(participant).endsWith("@lid") ? idOf(participant) : "",
        chat: msg.key.remoteJid,
        name: msg.pushName || "You",
        text: [text, linkUrl && linkUrl !== text ? linkUrl : ""].filter(Boolean).join("\n"),
        hasImage: Boolean(content.imageMessage),
        quoted: quoted.stanzaId || "",
        quotedParticipant: quoted.participant || "",
        quotedPhone: await phoneFor(quoted.participant || ""),
        quotedText: quoted.quotedMessage?.conversation
          || quoted.quotedMessage?.extendedTextMessage?.text
          || quoted.quotedMessage?.imageMessage?.caption
          || quoted.quotedMessage?.videoMessage?.caption
          || "",
        participant: participant || msg.key.remoteJid || "",
        isGroup: String(msg.key.remoteJid || "").endsWith("@g.us"),
        replyToBot: Boolean(quoted.stanzaId && sentIds.has(quoted.stanzaId)),
        mentions,
        msgId: msg.key.id || "",
      })
      } catch (e) {
        out({ type: "error", error: "message parse failed: " + String(e.message || e) })
      }
    }
  })
  sock.ev.on("messages.delete", async (item) => {
    const keys = item.keys || item || []
    for (const key of keys) {
      const saved = recent.get(key.id)
      if (!saved) continue
      out({ type: "deleted", chat: key.remoteJid, from: saved.from, name: saved.name, text: saved.text })
    }
  })
  sock.ev.on("connection.update", async (update) => {
    if (update.connection === "open") {
      pairing = false
      out({ type: "ready" })
      try { await sock.sendPresenceUpdate("available") } catch (e) {}
    }
    if (update.connection === "close") {
      const code = update.lastDisconnect?.error?.output?.statusCode
      out({ type: "closed", code })
      if (code === DisconnectReason.loggedOut) {
        pairing = false
        return
      }
      if (pairing && code !== DisconnectReason.restartRequired) return
      if (code === DisconnectReason.restartRequired) pairing = false
      await sleep(code === DisconnectReason.restartRequired ? 400 : 2000)
      try { await openSocket() } catch (e) { out({ type: "error", error: String(e) }) }
    }
  })
  return sock
}

async function freshPairSocket() {
  pairing = true
  try { sock?.end?.() } catch (e) {}
  await sleep(200)
  fs.rmSync("./wa_auth", { recursive: true, force: true })
  fs.mkdirSync("./wa_auth", { recursive: true })
  return await openSocket()
}

async function makeCode(phone) {
  const number = String(phone || "").replace(/\D/g, "")
  if (!number || number.length < 10) throw new Error("Use the bot number with country code, like 234...")
  const current = await freshPairSocket()
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WhatsApp was not ready for a code")), 18000)
    const onUpdate = (update) => {
      if (!update.qr || current.authState?.creds?.registered) return
      clearTimeout(timer)
      current.ev.off("connection.update", onUpdate)
      resolve()
    }
    current.ev.on("connection.update", onUpdate)
  })
  const raw = await Promise.race([
    current.requestPairingCode(number),
    sleep(20000).then(() => { throw new Error("Pairing code took too long") }),
  ])
  if (!raw) throw new Error("WhatsApp did not return a code")
  setTimeout(() => { pairing = false }, 20000)
  return String(raw).replace(/[^A-Za-z0-9]/g, "").toUpperCase()
}

async function start() {
  await openSocket()
  const rl = readline.createInterface({ input: process.stdin })
  rl.on("line", async (line) => {
    let data = {}
    try {
      data = JSON.parse(line)
      if (data.type === "send" && data.chat && data.text && sock) {
        const payload = { text: String(data.text).slice(0, 4000), mentions: data.mentions || [] }
        let sent = null
        if (data.msgId && !data.game) {
          try {
            sent = await sock.sendMessage(data.chat, payload, {
              quoted: {
                key: { remoteJid: data.chat, id: data.msgId, fromMe: false, participant: data.participant || undefined },
                message: { conversation: data.quote || "✦ Xephon" },
              },
            })
          } catch (e) {
            sent = null
          }
        }
        if (!sent) sent = await sock.sendMessage(data.chat, payload)
        rememberSent(sent)
        if (data.game && sent?.key) gameKeys.set(data.chat + ":" + (data.from || ""), sent.key)
      }
      if (data.type === "edit" && data.chat && data.text && sock) {
        const key = gameKeys.get(data.chat + ":" + (data.from || ""))
        try {
          if (key) {
            await sock.sendMessage(data.chat, { text: String(data.text).slice(0, 4000), edit: key })
          } else {
            const sent = await sock.sendMessage(data.chat, { text: String(data.text).slice(0, 4000) })
            rememberSent(sent)
            if (data.game && sent?.key) gameKeys.set(data.chat + ":" + (data.from || ""), sent.key)
          }
        } catch (e) {
          try {
            const sent = await sock.sendMessage(data.chat, { text: String(data.text).slice(0, 4000) })
            rememberSent(sent)
          } catch (err) {}
        }
      }
      if (data.type === "delete" && data.chat && data.msgId && sock) {
        const key = { remoteJid: data.chat, fromMe: false, id: data.msgId, participant: data.participant || undefined }
        try {
          await sock.sendMessage(data.chat, { delete: key })
        } catch (e) {
          out({ type: "error", error: "delete failed: " + String(e.message || e) })
        }
      }
      if (data.type === "react" && data.chat && data.msgId && sock) {
        try {
          await sock.sendMessage(data.chat, { react: { text: data.emoji || "👍", key: { remoteJid: data.chat, id: data.msgId, participant: data.participant || undefined } } })
        } catch (e) {}
      }
      if (data.type === "replysticker" && data.chat && data.emoji && sock) {
        try {
          const https = require("https")
          const cp = require("child_process")
          const code = [...data.emoji][0].codePointAt(0).toString(16)
          const url = `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/${code}.png`
          const png = `./react_${Date.now()}.png`
          const webp = png.replace(".png", ".webp")
          await new Promise((resolve, reject) => {
            https.get(url, (res) => {
              const chunks = []
              res.on("data", (c) => chunks.push(c))
              res.on("end", () => { fs.writeFileSync(png, Buffer.concat(chunks)); resolve() })
            }).on("error", reject)
          })
          cp.execFileSync("ffmpeg", ["-y", "-i", png, "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000", "-vcodec", "libwebp", webp])
          const sent = await sock.sendMessage(data.chat, { sticker: fs.readFileSync(webp) }, data.msgId ? {
            quoted: { key: { remoteJid: data.chat, id: data.msgId, fromMe: false, participant: data.participant || undefined }, message: { conversation: "" } },
          } : undefined)
          rememberSent(sent)
        } catch (e) {
          out({ type: "error", error: "reply sticker failed: " + String(e.message || e) })
        }
      }
      if (data.type === "poll" && data.chat && sock) {
        await sock.sendMessage(data.chat, { poll: { name: data.question || "Poll", values: data.options || [], selectableCount: 1 } })
      }
      if (data.type === "getpp" && data.chat && data.target && sock) {
        try {
          const url = await sock.profilePictureUrl(data.target, "image")
          const sent = await sock.sendMessage(data.chat, { image: { url }, caption: "Profile picture" }, data.msgId ? {
            quoted: { key: { remoteJid: data.chat, id: data.msgId, fromMe: false, participant: data.participant || undefined }, message: { conversation: "" } },
          } : undefined)
          rememberSent(sent)
        } catch (e) {
          try { await sock.sendMessage(data.chat, { text: "No profile picture." }, data.msgId ? {
            quoted: { key: { remoteJid: data.chat, id: data.msgId, fromMe: false, participant: data.participant || undefined }, message: { conversation: "" } },
          } : undefined) } catch (err) {}
        }
      }
      if (data.type === "image" && data.chat && sock) {
        const buf = fs.readFileSync(data.file)
        const sent = await sock.sendMessage(data.chat, { image: buf, caption: data.text || "" })
        rememberSent(sent)
      }
      if (data.type === "sticker" && data.chat && sock) {
        const buf = fs.readFileSync(data.file)
        const sent = await sock.sendMessage(data.chat, { sticker: buf })
        rememberSent(sent)
      }
      if ((data.type === "imagegen" || data.type === "stickgen") && data.chat && data.prompt && sock) {
        try {
        const https = require("https")
        const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(data.prompt) + "?width=768&height=768&nologo=true"
        const file = `./gen_${Date.now()}.jpg`
        await new Promise((resolve, reject) => {
          const req = https.get(url, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              https.get(res.headers.location, (res2) => {
                const chunks = []
                res2.on("data", (c) => chunks.push(c))
                res2.on("end", () => { fs.writeFileSync(file, Buffer.concat(chunks)); resolve() })
              }).on("error", reject)
              return
            }
            const chunks = []
            res.on("data", (c) => chunks.push(c))
            res.on("end", () => { fs.writeFileSync(file, Buffer.concat(chunks)); resolve() })
          })
          req.on("error", reject)
        })
        if (data.type === "stickgen") {
          const webp = file.replace(".jpg", ".webp")
          require("child_process").execFileSync("ffmpeg", ["-y", "-i", file, "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000", "-vcodec", "libwebp", "-lossless", "0", webp])
          const sent = await sock.sendMessage(data.chat, { sticker: fs.readFileSync(webp) })
          rememberSent(sent)
        } else {
          const sent = await sock.sendMessage(data.chat, { image: fs.readFileSync(file), caption: data.prompt })
          rememberSent(sent)
        }
        } catch (e) {
          out({ type: "error", error: "image failed: " + String(e.message || e) })
          try { await sock.sendMessage(data.chat, { text: "Couldn't make that image." }) } catch (err) {}
        }
      }
      if (data.type === "stickerfile" && data.chat && data.file && sock) {
        try {
          const webp = data.file.replace(/\.[^.]+$/, "") + ".webp"
          require("child_process").execFileSync("ffmpeg", ["-y", "-i", data.file, "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000", "-vcodec", "libwebp", webp])
          const sent = await sock.sendMessage(data.chat, { sticker: fs.readFileSync(webp) })
          rememberSent(sent)
        } catch (e) {
          try { await sock.sendMessage(data.chat, { text: "Couldn't turn that into a sticker." }) } catch (err) {}
        }
      }
      if (data.type === "purge" && data.chat && sock) {
        const count = Math.min(50, Math.max(1, Number(data.count) || 0))
        if (!count) {
          out({ type: "error", error: "Use .purge <amount>. Maximum is 50", id: data.id || "" })
        } else {
          const seen = new Set()
          const list = []
          for (const key of [...(sentByChat.get(data.chat) || []), ...(recentByChat.get(data.chat) || [])]) {
            if (!key?.id || seen.has(key.id)) continue
            seen.add(key.id)
            list.push(key)
          }
          const picked = list.slice(-count)
          for (const key of picked) {
            try { await sock.sendMessage(data.chat, { delete: key }) } catch (e) {}
          }
          const drop = new Set(picked.map(key => key.id))
          sentByChat.set(data.chat, (sentByChat.get(data.chat) || []).filter(key => !drop.has(key.id)))
          recentByChat.set(data.chat, (recentByChat.get(data.chat) || []).filter(key => !drop.has(key.id)))
          out({ type: "send", chat: data.chat, text: "Deleted " + picked.length + " message(s)." })
        }
      }
      if (data.type === "save_auth" && data.files && sock) {
        // auth files are written by Python before restart
      }
      if ((data.type === "group_remove" || data.type === "group_add") && data.chat && sock && data.phone) {
        const jid = String(data.phone).replace(/\D/g, "") + "@s.whatsapp.net"
        await sock.groupParticipantsUpdate(data.chat, [jid], data.type === "group_add" ? "add" : "remove")
      }
      if (data.type === "ptag" && data.chat && sock) {
        const meta = await sock.groupMetadata(data.chat)
        const people = meta.participants || []
        const mentions = people.map(p => p.id).filter(Boolean)
        const tags = people.map(p => {
          const phone = String(p.phoneNumber || p.id || "").split("@")[0].split(":")[0]
          return phone ? "@" + phone : ""
        }).filter(Boolean)
        const clean = String(data.text || "Hey")
        const tagged = tags.length ? clean + "\n" + tags.join(" ") : clean
        const sent = await sock.sendMessage(data.chat, { text: tagged.slice(0, 4000), mentions })
        if (sent?.key) {
          try {
            await sock.sendMessage(data.chat, { text: clean, edit: sent.key })
          } catch (e) {}
        }
      }
      if (data.type === "pair" && data.phone) {
        const phone = String(data.phone).replace(/\D/g, "")
        let clean = ""
        let lastError = null
        clean = await makeCode(phone)
        if (!clean) throw lastError || new Error("Connection Closed")
        const shown = clean.length === 8 ? clean.slice(0, 4) + "-" + clean.slice(4) : clean
        out({ type: "code", code: shown, id: data.id || "" })
      }
    } catch (e) {
      pairing = false
      out({ type: "error", error: String(e.message || e), id: data.id || "" })
    }
  })
}

async function keepAlive() {
  while (true) {
    try {
      await start()
      setInterval(async () => {
        if (pairing || !sock) return
        try { await sock.sendPresenceUpdate("available") } catch (e) {}
      }, 45000)
      await new Promise(() => {})
    } catch (e) {
      out({ type: "error", error: "door restart: " + String(e && e.message || e) })
      await sleep(3000)
    }
  }
}
keepAlive()

process.on("uncaughtException", (err) => {
  out({ type: "error", error: "uncaught: " + String(err && err.message || err) })
})
process.on("unhandledRejection", (err) => {
  out({ type: "error", error: "rejection: " + String(err && err.message || err) })
})
