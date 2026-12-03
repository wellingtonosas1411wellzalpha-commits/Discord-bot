from core import *

def ping_text():
    raw = getattr(bot, "latency", None)
    try:
        latency_ms = round(float(raw) * 1000)
        if latency_ms < 0:
            latency_ms = 0
    except (TypeError, ValueError):
        latency_ms = 0
    return cool_box("🏓 ᴘɪɴɢ", f"Pong  {latency_ms}ms", "Xephon is online"), f"Pong {latency_ms}ms. Xephon is online."

@bot.tree.command(name="ping", description="Check the bot's latency")
async def ping(interaction: discord.Interaction):
    boxed, plain = ping_text()
    try:
        await interaction.response.send_message(boxed)
    except Exception:
        await interaction.response.send_message(plain)

@bot.command(name="ping")
async def ping_prefix(ctx: commands.Context):
    boxed, plain = ping_text()
    try:
        await ctx.reply(boxed, mention_author=False)
    except Exception:
        await ctx.reply(plain, mention_author=False)
