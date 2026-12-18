# Hidden text warning

Some characters are invisible to you but not to an AI agent: zero width spaces, right-to-left overrides, and tag characters that can carry a whole hidden sentence. A note with them can steer an agent without you noticing.

Gemd shows each spot as a red mark and lists it in the Problems panel. For tag text it spells out what the hidden sentence says. **Scan Vault for Hidden Text** checks every note at once.

## Try it

1. Click **Open Hidden Text.md**. Three red marks show where the hidden characters are.
2. Hover a mark, or open the Problems panel, to read what is hidden there.
3. Click **Scan Vault for Hidden Text** to check the whole demo vault.

You can turn the marks off with the setting `gemd.hiddenText.warn`.
