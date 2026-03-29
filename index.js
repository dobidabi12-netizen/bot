require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

// IDs
const EVENT_CHANNEL_ID = "1487207522011058297";
const PREP_CHANNEL_ID = "1487207526574588056";
const STATS_CHANNEL_ID = "1487207520400445493";

// DB
let logs = [];

// =========================
// صلاحيات
// =========================
function isAdmin(member) {
  return member.roles.cache.some(r =>
    ["مشرف", "مسؤول أول", "مسؤول ثاني"].includes(r.name)
  );
}

// =========================
// READY
// =========================
client.once("ready", () => {
  console.log(`🔥 ${client.user.tag}`);
});

// =========================
// 📊 فلترة حسب التاريخ
// =========================
function filterLogs(type) {
  const now = new Date();

  return logs.filter(l => {
    const d = new Date(l.date);

    if (type === "week")
      return now - d <= 7 * 24 * 60 * 60 * 1000;

    if (type === "month")
      return now - d <= 30 * 24 * 60 * 60 * 1000;

    return true;
  });
}

// =========================
// 📊 تحديث الإحصائيات
// =========================
async function updateStats(guild, type = "all") {
  const channel = guild.channels.cache.get(STATS_CHANNEL_ID);
  if (!channel) return;

  const data = filterLogs(type);

  let stats = {};

  data.forEach(l => {
    l.admins.forEach(id => {
      if (!stats[id]) stats[id] = { events: 0, preps: 0 };

      if (l.type === "event") stats[id].events++;
      if (l.type === "prep") stats[id].preps++;
    });
  });

  let desc = "";

  for (let id in stats) {
    desc += `👤 <@${id}>
🎉 فعاليات: ${stats[id].events}
📊 تحضيرات: ${stats[id].preps}

━━━━━━━━━━━━━━
`;
  }

  const embed = new EmbedBuilder()
    .setTitle(`📊 STATS (${type})`)
    .setColor("#a020f0")
    .setDescription(desc || "لا يوجد بيانات")
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("week").setLabel("📅 أسبوعي").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("month").setLabel("📆 شهري").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("all").setLabel("📊 الكل").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("delete_user").setLabel("🗑 حذف شخص").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("delete_all").setLabel("🔥 حذف الكل").setStyle(ButtonStyle.Danger)
  );

  channel.send({ embeds: [embed], components: [row] });
}

// =========================
// PANEL
// =========================
client.on("messageCreate", async (msg) => {
  if (msg.content !== "!panel") return;

  const embed = new EmbedBuilder()
    .setColor("#2b2d31")
    .setTitle("🎮 لوحة التحكم")
    .setDescription("اختر النظام");

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("event").setLabel("🎉 فعالية").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("prep").setLabel("📊 تحضير").setStyle(ButtonStyle.Success)
  );

  msg.channel.send({ embeds: [embed], components: [row] });
});

// =========================
// INTERACTIONS
// =========================
client.on("interactionCreate", async (i) => {

  // =========================
  // 🎉 إنشاء فعالية
  // =========================
  if (i.customId === "event") {

    const modal = new ModalBuilder()
      .setCustomId("event_modal")
      .setTitle("فعالية");

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("admins").setLabel("منشن المسؤولين").setStyle(TextInputStyle.Paragraph)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("count").setLabel("عدد").setStyle(TextInputStyle.Short)
      )
    );

    return i.showModal(modal);
  }

  // =========================
  // 📊 إنشاء تحضير
  // =========================
  if (i.customId === "prep") {

    const modal = new ModalBuilder()
      .setCustomId("prep_modal")
      .setTitle("تحضير");

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("admins").setLabel("المسؤولين").setStyle(TextInputStyle.Paragraph)
      )
    );

    return i.showModal(modal);
  }

  // =========================
  // 📥 حفظ البيانات
  // =========================
  if (i.isModalSubmit()) {

    const admins = i.fields.getTextInputValue("admins");
    const ids = admins.match(/\d+/g) || [];

    logs.push({
      type: i.customId.includes("event") ? "event" : "prep",
      admins: ids,
      date: new Date()
    });

    await i.reply({ content: "📸 ارسل صورة", ephemeral: true });

    const filter = m => m.author.id === i.user.id;

    const collector = i.channel.createMessageCollector({ filter, max: 1 });

    collector.on("collect", async (m) => {

      const img = m.attachments.first();
      if (!img) return m.reply("❌ صورة");

      const embed = new EmbedBuilder()
        .setTitle(i.customId.includes("event") ? "🎉 فعالية" : "📊 تحضير")
        .setImage(img.url)
        .setColor(i.customId.includes("event") ? "Red" : "Green");

      const channel = i.guild.channels.cache.get(
        i.customId.includes("event") ? EVENT_CHANNEL_ID : PREP_CHANNEL_ID
      );

      channel.send({ embeds: [embed] });

      updateStats(i.guild);
    });
  }

  // =========================
  // 📊 تغيير الفلتر
  // =========================
  if (["week", "month", "all"].includes(i.customId)) {
    return updateStats(i.guild, i.customId);
  }

  // =========================
  // 🗑 حذف شخص
  // =========================
  if (i.customId === "delete_user") {

    if (!isAdmin(i.member))
      return i.reply({ content: "❌ ما عندك صلاحية", ephemeral: true });

    const modal = new ModalBuilder()
      .setCustomId("delete_user_modal")
      .setTitle("حذف شخص");

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId("id").setLabel("ID").setStyle(TextInputStyle.Short)
      )
    );

    return i.showModal(modal);
  }

  if (i.customId === "delete_all") {

    if (!isAdmin(i.member))
      return i.reply({ content: "❌ ما عندك صلاحية", ephemeral: true });

    logs = [];
    return i.reply({ content: "🔥 تم حذف كل البيانات", ephemeral: true });
  }

  if (i.customId === "delete_user_modal") {

    const id = i.fields.getTextInputValue("id");

    logs = logs.map(l => ({
      ...l,
      admins: l.admins.filter(a => a !== id)
    }));

    return i.reply({ content: "🗑 تم الحذف", ephemeral: true });
  }

});

client.login(process.env.TOKEN);