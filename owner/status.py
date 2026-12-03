from core import *

def build_status_text():
    payload = health_payload()
    lines = [
        f"Xephon {payload['version']}",
        f"Discord  {payload['discord']}",
        f"Latency  {payload['latency_ms']}ms",
        f"Uptime   {payload['uptime_s']}s",
        f"WhatsApp {payload['whatsapp']}",
        "",
        "Last errors",
    ]
    errors = payload["last_errors"] or ["none"]
    lines.extend(errors)
    return cool_box("STATUS", *lines)

@bot.tree.command(name="status", description="[Owner only] Show bot health and last errors")
async def status(interaction: discord.Interaction):
    if not await interaction.client.is_owner(interaction.user):
        await interaction.response.send_message("Only the bot owner can use this command.", ephemeral=True)
        return
    await interaction.response.send_message(build_status_text())

@bot.command(name="status")
@commands.is_owner()
async def status_prefix(ctx: commands.Context):
    await ctx.reply(build_status_text(), mention_author=False)
