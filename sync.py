#!/usr/bin/env python3
"""把已安装的 T3 网页资源和独立侧栏组合到一个外部前端目录。"""
import argparse
import ctypes
import fcntl
import filecmp
import hashlib
import json
import os
import plistlib
import pwd
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.parsers.expat import ExpatError

from single_diff import install_panel

BASE = Path(__file__).resolve().parent
DEST = BASE / "frontend"
SOURCE = BASE / "ui"
ROOT = "apps/server/dist/client"
STAMP = "sidebar/build.json"
STATUS = "sidebar/update.json"
VERSION = "0.13.5"


def local_display_name():
    # 仅供本机桌面端离线时显示，随每次同步重新读取，不写入构建清单。
    try:
        user = pwd.getpwuid(os.getuid())
        return user.pw_gecos.split(",", 1)[0].strip() or user.pw_name
    except (KeyError, OSError):
        return ""


def application_path(bundle_id):
    # 通过系统登记的应用标识查找，不启动应用。
    script = ('ObjC.import("AppKit"); '
              f'$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier({json.dumps(bundle_id)}).path.js')
    result = subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-e", script],
                            text=True, capture_output=True)
    path = Path(result.stdout.strip())
    return path if result.returncode == 0 and path.is_absolute() and path.is_dir() else None


def installed_app():
    path = application_path("com.t3tools.t3code")
    require(path is not None, "未找到已安装的 T3 Code")
    return path


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def walk(node, parent=Path()):
    for name, child in node["files"].items():
        require(name not in ("", ".", "..") and "/" not in name, "前端资源路径异常")
        path = parent / name
        if "files" in child:
            yield from walk(child, path)
        else:
            require("link" not in child, f"前端含无法复制的链接 {path}")
            yield path, child


def signature(contents):
    try:
        with (contents / "Info.plist").open("rb") as stream:
            plist = plistlib.load(stream)
        require(plist["CFBundleIdentifier"] == "com.t3tools.t3code", "请选择 T3 Code 的应用包")
        return plist["CFBundleShortVersionString"], plist["ElectronAsarIntegrity"]["Resources/app.asar"]["hash"]
    except (ExpatError, plistlib.InvalidFileException, KeyError, TypeError) as error:
        raise ValueError("T3 的应用信息不完整") from error


def extract(contents, stage, expected):
    archive = contents / "Resources/app.asar"
    unpacked = archive.with_suffix(".asar.unpacked") / ROOT
    written = set()
    found = {}
    with archive.open("rb") as stream:
        _, size, _, length = struct.unpack("<4I", stream.read(16))
        header = stream.read(length)
        require(digest(header) == expected, "安装包正在变化或索引不完整")
        node = json.loads(header)
        for part in ROOT.split("/"):
            node = node["files"][part]
        for path, item in walk(node):
            if item.get("unpacked"):
                data = (unpacked / path).read_bytes()
            else:
                stream.seek(8 + size + int(item["offset"]))
                data = stream.read(item["size"])
            require(len(data) == item["size"] and digest(data) == item["integrity"]["hash"],
                    f"前端资源校验失败 {path}")
            dest = stage / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            name = path.as_posix()
            written.add(name)
            if path.parent == Path("assets") and path.suffix == ".js":
                inspect_module(found, "/" + name, data)
    manifest = json.loads((stage / ".vite/manifest.json").read_bytes())
    for entry in manifest.values():
        for file in [entry["file"], *entry.get("css", []), *entry.get("assets", [])]:
            require(file in written, f"前端资源缺失 {file}")
    require({"runtime", "client", "content"} <= found.keys(), "当前 T3 的模块结构有变化，已停止同步，请先用内置前端")
    return "/" + manifest["index.html"]["file"], len(written), found


def inspect_module(found, url, data):
    # 按职责定位官方模块，文件名与导出别名会随 Nightly 变化。
    # Nightly 既有把图标放在主模块里的版本，也有单独分包的版本。
    if b"file-tree-builtin-image" in data and b"file-tree-icon-file" in data:
        found["icons"] = url
    if b"setLogicalProjectDraftThreadId:" in data and b"carrySourceDraftId:" in data and b"handleNewThread:" in data:
        found["newThread"] = url
    if b"setSidebarProjectScopeKeys:" in data and b"environment-data:projects:list-entries" in data:
        found["client"] = url
        script = data.decode()
        # 沿用同版 T3 文件面板的浅色、深色图标表。解析失败时仍能使用原生图形。
        pair = r'''[,{]([\w-]+):\[[`'"](#[0-9a-fA-F]{6})[`'"],[`'"](#[0-9a-fA-F]{6})[`'"]\]'''
        colors = {key: [light, dark] for key, light, dark in re.findall(pair, script)}
        if {"default", "markdown", "typescript"} <= colors.keys():
            found["fileColors"] = colors
        match = re.search(r'([\w$]+)\s*=\s*[\w$]+\([^,()]+,\s*\{\s*label:\s*[`"\']environment-data:projects:search-contents', script)
        if match:
            name = re.escape(match[1])
            exports = script[script.rfind("export{"):]
            alias = re.search(r'(?:\{|,)\s*' + name + r'(?:\s+as\s+([\w$]+))?\s*[,}]', exports)
            if alias:
                found["content"] = alias[1] or match[1]
    if b"getDraftSessionByLogicalProjectKey:" in data and b"threadShellsForProjectRefsAtom:" in data:
        found["runtime"] = url


def generate(contents, stage):
    version, header = signature(contents)
    entry, count, modules = extract(contents, stage, header)
    winc = "com.deeix.winc"
    if application_path(winc):
        modules["wincBundle"] = winc
    meta = dict(sidebar=VERSION, version=version, archive=header, entry=entry, modules=modules, files=count)
    index = stage / "index.html"
    html = index.read_text(encoding="utf-8")
    html = install_panel(stage, html, modules)
    source = f'src="{entry}"'
    require(html.count(source) == 1, "T3 入口与清单不一致")
    target = stage / "sidebar" / "ui"
    shutil.copytree(SOURCE, target)
    require((target / "glass.bundle.js").is_file(), "侧栏缺少玻璃组件，请检查同步工具是否完整")
    boot = target / "start.js"
    config = json.dumps(meta, ensure_ascii=False, sort_keys=True)
    script = boot.read_text(encoding="utf-8")
    script, replacements = re.subn(r"/\*BUILD\*/\s*null", lambda _: config, script)
    require(replacements == 1, "侧栏入口不完整")
    script = script.replace("/*LOCAL_USER*/ null", json.dumps(local_display_name()))
    boot.write_text(script, encoding="utf-8")
    # T3 监听 index.html。整组侧栏资源共用内容指纹，相对导入的脚本和样式也会一起换地址。
    assets = {p.relative_to(target).as_posix(): digest(p.read_bytes()) for p in target.rglob("*") if p.is_file()}
    revision = digest(json.dumps(assets, sort_keys=True).encode())[:16]
    target.rename(target.with_name(revision))
    index.write_text(html.replace(source, f'src="/sidebar/{revision}/start.js"'), encoding="utf-8")
    (stage / STAMP).write_text(config + "\n", encoding="utf-8")
    (stage / STATUS).write_text(json.dumps({"version": version}), encoding="utf-8")
    require(signature(contents) == (version, header), "检测到 T3 正在更新，未切换目录")
    return meta


def identical(stage, dest):
    # T3 会监听入口变化。内容一致时保留原文件和修改时间，避免重载窗口。
    return dest.is_dir() and all(
        (dest / src.relative_to(stage)).is_file()
        and filecmp.cmp(src, dest / src.relative_to(stage), shallow=False)
        for src in stage.rglob("*") if src.is_file()
    )


def empty_folder(path):
    # 访达可能在刚选中的空文件夹中写入视图设置。
    return all(p.name == ".DS_Store" and p.is_file() and not p.is_symlink() for p in path.iterdir())


def exchange(left, right):
    # macOS 的 RENAME_SWAP 一次交换两个目录，T3 始终能打开入口文件。
    if ctypes.CDLL(None, use_errno=True).renamex_np(os.fsencode(left), os.fsencode(right), 2):
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def install(app, dest, expected=None):
    previous = dest.with_name(dest.name + ".previous")
    require(not dest.is_symlink() and not previous.is_symlink(), "请使用独立的真实目录")
    for path in [dest, previous]:
        if path.exists() and not empty_folder(path):
            stamp = path / STAMP
            require(stamp.is_file() and json.loads(stamp.read_bytes()).get("sidebar"),
                    f"保留已有目录，未覆盖 {path}")
    with tempfile.TemporaryDirectory(prefix=".sidebar-", dir=dest.parent) as tmp:
        stage = Path(tmp) / "frontend"
        stage.mkdir(mode=0o700)
        info = generate(app / "Contents", stage)
        if expected is not None:
            require((info["version"], info["archive"]) == expected, "安装包再次变化，已取消替换")
        print(f"T3 Code {info['version']}，已校验 {info['files']} 个原版资源。")
        # 自动更新在持锁后已排除同版。手动同步仍需识别仅侧栏内容有变的情况。
        if expected is None and identical(stage, dest):
            print("侧栏已是同一版，未改动现有前端。")
            return
        if (dest / STAMP).is_file():
            exchange(stage, dest)
            try:
                if previous.exists():
                    exchange(stage, previous)
                else:
                    stage.rename(previous)
            except OSError:
                exchange(stage, dest)
                raise
            return
        # 首次选择空文件夹时，不把它当作上一版，保留已有的备份。
        backup = Path(tmp) / "empty"
        if dest.exists():
            dest.rename(backup)
        try:
            if backup.exists():
                require(empty_folder(backup), "生成期间文件夹里新增了内容，已保留原目录")
                if (backup / ".DS_Store").is_file():
                    shutil.copy2(backup / ".DS_Store", stage)
            stage.rename(dest)
        except (OSError, ValueError):
            if backup.exists() and not dest.exists():
                backup.rename(dest)
            raise


def sync(app, dest, expected=None):
    dest = dest.absolute()
    output = dest.resolve()
    require(app.resolve() not in (output, *output.parents), "输出目录不能放在 T3 应用包内")
    # 整目录轮换只针对生成物，不能把项目本身或源码误当成输出。
    require(output not in (BASE, *BASE.parents) and (BASE not in output.parents or output == DEST),
            "项目内只能输出到 frontend 子目录")
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock = os.open(dest.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if expected is not None:
            current = json.loads((dest / STAMP).read_bytes())
            if (current["version"], current["archive"]) == expected:
                return
        install(app, dest, expected)
    finally:
        os.close(lock)
    print(f"前端目录\n{dest}")
    if expected is None:
        print("首次使用请在 T3 的「查看 → 使用自定义前端…」选择这个目录。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", type=Path, help="指定 T3 Code 应用，默认由 macOS 查找")
    parser.add_argument("--output", type=Path, default=DEST, help="指定生成目录，默认相对于同步工具")
    args = parser.parse_args()
    try:
        sync(args.app.expanduser() if args.app else installed_app(), args.output.expanduser())
    except (OSError, ValueError, KeyError, struct.error) as error:
        sys.exit(f"同步未完成，请保留内置前端。{error}")
