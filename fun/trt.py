from core import *

@bot.tree.command(name="trt", description="Translate text")
@app_commands.describe(language="Language to translate into", text="Text to translate")
async def trt_slash(interaction: discord.Interaction, language: str, text: str):
    await interaction.response.defer()
    translated = await translate_text(language, text)
    await interaction.followup.send(build_translate_response(language, translated))

@bot.command(name="trt")
async def translate_reply(ctx: commands.Context, *, args: str = ""):
    parts = args.split(maxsplit=1)
    language = parts[0].strip() if parts else ""
    text = parts[1].strip() if len(parts) > 1 else ""
    if not language:
        await ctx.reply("Usage: `.trt <language> <text>` or reply with `.trt <language>`")
        return
    if not text and ctx.message.reference:
        try:
            replied = ctx.message.reference.resolved
            if replied is None or isinstance(replied, discord.DeletedReferencedMessage):
                replied = await ctx.channel.fetch_message(ctx.message.reference.message_id)
        except (discord.NotFound, discord.HTTPException):
            await ctx.reply("Couldn't find the message you replied to.")
            return
        text = (replied.content or "").strip()
        if not text:
            await ctx.reply("That message has no text to translate.")
            return
    if not text:
        await ctx.reply("Usage: `.trt <language> <text>` or reply with `.trt <language>`")
        return
    async with ctx.typing():
        translated = await translate_text(language, text)
        await ctx.reply(build_translate_response(language, translated))
