from core import *

LIMIT = 100

async def can_manage(user):
    return isinstance(user, discord.Member) and user.guild_permissions.manage_messages

@bot.tree.command(name="purge", description="Delete recent messages, including bot replies")
async def purge_slash(interaction: discord.Interaction):
    if not await can_manage(interaction.user):
        await interaction.response.send_message("You need Manage Messages.", ephemeral=True)
        return
    await interaction.response.defer(ephemeral=True)
    async for message in interaction.channel.history(limit=LIMIT):
        try:
            await message.delete()
        except Exception:
            pass
    await interaction.followup.send("Done.", ephemeral=True, delete_after=1)

@bot.command(name="purge")
async def purge_prefix(ctx: commands.Context):
    if not await can_manage(ctx.author):
        await ctx.reply("You need Manage Messages.", mention_author=False)
        return
    async for message in ctx.channel.history(limit=LIMIT):
        try:
            await message.delete()
        except Exception:
            pass

@bot.tree.command(name="clear", description="Delete recent messages, but keep bot replies")
async def clear_slash(interaction: discord.Interaction):
    if not await can_manage(interaction.user):
        await interaction.response.send_message("You need Manage Messages.", ephemeral=True)
        return
    await interaction.response.defer(ephemeral=True)
    async for message in interaction.channel.history(limit=LIMIT):
        if message.author.id == interaction.client.user.id:
            continue
        try:
            await message.delete()
        except Exception:
            pass
    await interaction.followup.send("Done.", ephemeral=True, delete_after=1)

@bot.command(name="clear")
async def clear_prefix(ctx: commands.Context):
    if not await can_manage(ctx.author):
        await ctx.reply("You need Manage Messages.", mention_author=False)
        return
    async for message in ctx.channel.history(limit=LIMIT):
        if message.author.id == ctx.bot.user.id:
            continue
        try:
            await message.delete()
        except Exception:
            pass
