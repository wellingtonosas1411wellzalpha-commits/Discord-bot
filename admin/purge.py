from core import *

async def can_manage(user):
    return isinstance(user, discord.Member) and user.guild_permissions.manage_messages

async def delete_latest(channel, amount: int):
    count = max(1, min(50, int(amount)))
    deleted = 0
    async for message in channel.history(limit=count):
        try:
            await message.delete()
            deleted += 1
        except Exception:
            pass
    return deleted

@bot.tree.command(name="purge", description="Delete latest messages, including bot replies")
@app_commands.describe(amount="How many messages to delete, max 50")
async def purge_slash(interaction: discord.Interaction, amount: int):
    if not await can_manage(interaction.user):
        await interaction.response.send_message("You need Manage Messages.", ephemeral=True)
        return
    if amount < 1:
        await interaction.response.send_message("Use an amount from 1 to 50.", ephemeral=True)
        return
    await interaction.response.defer(ephemeral=True)
    deleted = await delete_latest(interaction.channel, amount)
    await interaction.followup.send(f"Deleted {deleted} message(s).", ephemeral=True, delete_after=3)

@bot.command(name="purge")
async def purge_prefix(ctx: commands.Context, amount: int = 0):
    if not await can_manage(ctx.author):
        await ctx.reply("You need Manage Messages.", mention_author=False)
        return
    if not amount:
        await ctx.reply("Use .purge <amount>. Maximum is 50.", mention_author=False)
        return
    await delete_latest(ctx.channel, amount)
