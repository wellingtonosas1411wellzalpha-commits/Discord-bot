from core import *

@bot.tree.command(name="bal", description="Check your or someone else's balance")
@app_commands.describe(user="The user to check (leave blank for yourself)")
async def bal(interaction: discord.Interaction, user: discord.User = None):
    target = user or interaction.user
    await interaction.response.send_message(build_balance_text(did(target.id)))


@bot.command(name="bal")
async def bal_prefix(ctx: commands.Context, user: discord.User = None):
    target = user or ctx.author
    await ctx.reply(build_balance_text(did(target.id)), mention_author=False)
