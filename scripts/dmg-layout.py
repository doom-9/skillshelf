"""dmgbuild reads these settings in a separate packaging environment."""

from pathlib import Path

app = Path(defines["app"])
format = "UDZO"
filesystem = "HFS+"
files = [str(app)]
symlinks = {"Applications": "/Applications"}
icon = str(app / "Contents/Resources/SkillShelf.icns")
background = str(app.parent / "install.png")
window_rect = ((200, 160), (660, 410))
icon_size = 112
text_size = 14
icon_locations = {app.name: (165, 214), "Applications": (495, 214)}
default_view = "icon-view"
show_toolbar = False
show_pathbar = False
show_status_bar = False
show_sidebar = False
show_icon_preview = False
arrange_by = None
