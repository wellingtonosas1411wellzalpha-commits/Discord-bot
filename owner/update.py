from core import *
import asyncio

@bot.tree.command(name="update", description="[Owner] Deploy the latest commit. Xephon stays online.")
async def update_slash(interaction: discord.Interaction):
    if not is_kira_creator(interaction.user):
        await interaction.response.send_message("❌ Owner only.", ephemeral=True)
        return
    set_meta("discord_update_pending", "1")
    set_meta("restart_announce_channel", str(interaction.channel_id))
    set_meta("restart_announce_pending", "1")
    ok, msg = await asyncio.to_thread(trigger_render_deploy)
    if not ok:
        set_meta("discord_update_pending", "0")
        set_meta("restart_announce_pending", "0")
        await interaction.response.send_message(f"❌ Could not start the update.\n{msg}", ephemeral=True)
        return
    await interaction.response.send_message(
        "✅ Update started.\n"
        "I'll reconnect in a moment. Xephon stays online after the new build is up.\n"
        "WhatsApp door is preserved."
    )

@bot.command(name="update")
async def update_prefix(ctx: commands.Context):
    if not is_kira_creator(ctx.author):
        await ctx.reply("❌ Owner only.", mention_author=False)
        return
    set_meta("discord_update_pending", "1")
    set_meta("restart_announce_channel", str(ctx.channel.id))
    set_meta("restart_announce_pending", "1")
    ok, msg = await asyncio.to_thread(trigger_render_deploy)
    if not ok:
        set_meta("discord_update_pending", "0")
        set_meta("restart_announce_pending", "0")
        await ctx.reply(f"❌ Could not start the update.\n{msg}")
        return
    await ctx.reply(
        "✅ Update started.\n"
        "I'll reconnect in a moment. Xephon stays online after the new build is up.\n"
        "WhatsApp door is preserved."
    )
