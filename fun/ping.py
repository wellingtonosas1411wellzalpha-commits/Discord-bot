from core import *

@bot.tree.command(name="ping", description="Check the bot's latency")
async def ping(interaction: discord.Interaction):
    latency_ms = round(bot.latency * 1000)
    await interaction.response.send_message(cool_box("🏓 ᴘɪɴɢ", f"Pong  {latency_ms}ms", "Xephon is online"))


@bot.command(name="ping")
async def ping_prefix(ctx: commands.Context):
    latency_ms = round(bot.latency * 1000)
    await ctx.reply(cool_box("🏓 ᴘɪɴɢ", f"Pong  {latency_ms}ms", "Xephon is online"), mention_author=False)
