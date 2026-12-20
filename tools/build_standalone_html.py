import base64
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONT = os.path.join(ROOT, "src", "frontend")


def b64_data_uri(path, mime):
    with open(path, "rb") as f:
        return f"data:{mime};base64," + base64.b64encode(f.read()).decode("ascii")


def main():
    with open(os.path.join(FRONT, "index.html"), encoding="utf-8") as f:
        html = f.read()
    with open(os.path.join(FRONT, "style.css"), encoding="utf-8") as f:
        css = f.read()
    with open(os.path.join(FRONT, "app.js"), encoding="utf-8") as f:
        js = f.read()
    with open(os.path.join(FRONT, "assets", "tree_1_0.json"), encoding="utf-8") as f:
        tree_json = f.read()

    skills_uri = b64_data_uri(os.path.join(FRONT, "assets", "skills.webp"), "image/webp")
    skills_dis_uri = b64_data_uri(os.path.join(FRONT, "assets", "skills-disabled.webp"), "image/webp")
    frame_uri = b64_data_uri(os.path.join(FRONT, "assets", "frame.webp"), "image/webp")
    group_bg_uri = b64_data_uri(os.path.join(FRONT, "assets", "group-background.webp"), "image/webp")

    inline_assets = (
        f"<script>\n"
        f"window.__INLINE_TREE_DATA__ = {tree_json};\n"
        f"window.__INLINE_SKILLS_WEBP__ = {skills_uri!r};\n"
        f"window.__INLINE_SKILLS_DISABLED_WEBP__ = {skills_dis_uri!r};\n"
        f"window.__INLINE_FRAME_WEBP__ = {frame_uri!r};\n"
        f"window.__INLINE_GROUP_BG_WEBP__ = {group_bg_uri!r};\n"
        f"</script>\n"
    )

    out_html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>")
    # Inline any modular frontend scripts under src/frontend/js/*.js before app.js
    js_dir = os.path.join(FRONT, "js")
    if os.path.isdir(js_dir):
        for fname in sorted(os.listdir(js_dir)):
            if not fname.endswith(".js"):
                continue
            tag = f'<script src="js/{fname}"></script>'
            if tag in out_html:
                with open(os.path.join(js_dir, fname), encoding="utf-8") as mf:
                    mod_js = mf.read()
                out_html = out_html.replace(tag, f"<script>\n/* module: js/{fname} */\n{mod_js}\n</script>")
    out_html = out_html.replace('<script src="app.js"></script>', f"{inline_assets}<script>\n{js}\n</script>")

    pos_args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dst = pos_args[0] if pos_args else os.path.join(ROOT, "index.html")
    with open(dst, "w", encoding="utf-8") as f:
        f.write(out_html)
    print(f"Built standalone HTML: {dst} ({os.path.getsize(dst)/1024/1024:.2f} MB)")

    if "--sync-headless" in sys.argv[1:]:
        sync_ps1 = r"f:\GPT\tools\poe-kit\passive-solver\sync.ps1"
        print(f"Syncing headless CLI via {sync_ps1} ...")
        subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", sync_ps1],
            check=True,
        )
    else:
        print("Tip: Run ./tools/poe-kit/passive-solver/sync.ps1 (or pass --sync-headless) to sync & test the headless CLI.")


if __name__ == "__main__":
    main()
