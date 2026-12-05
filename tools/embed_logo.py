"""Re-embeds logo.png into js/logo-data.js. Run from the project root after replacing logo.png."""
import base64
data = base64.b64encode(open("logo.png", "rb").read()).decode()
open("js/logo-data.js", "w").write(
    "/* Default tag logo, embedded so it works even when index.html is opened straight from disk.\n"
    " * Generated from logo.png (python tools/embed_logo.py). */\n"
    f'window.LT_DEFAULT_LOGO = "data:image/png;base64,{data}";\n')
print("js/logo-data.js updated")
