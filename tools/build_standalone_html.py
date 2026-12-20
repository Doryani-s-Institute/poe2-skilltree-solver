import base64
import os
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
    out_html = out_html.replace('<script src="app.js"></script>', f"{inline_assets}<script>\n{js}\n</script>")

    pos_args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dst = pos_args[0] if pos_args else os.path.join(ROOT, "index.html")
    with open(dst, "w", encoding="utf-8") as f:
        f.write(out_html)
    print(f"Built standalone HTML: {dst} ({os.path.getsize(dst)/1024/1024:.2f} MB)")


if __name__ == "__main__":
    main()
