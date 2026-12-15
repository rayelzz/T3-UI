"""T3 本地前端的按需检查，以及用户手动打开的启停入口。"""
import argparse
import json
import os
import plistlib
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import sync

LABEL = "local.t3ui.sidebar.sync"
DOMAIN = f"gui/{os.getuid()}"
PLIST = Path.home() / "Library/LaunchAgents" / (LABEL + ".plist")
LOG = Path.home() / "Library/Logs" / (LABEL + ".log")
SCRIPT = Path(__file__).resolve()
READY = "前端检查完成"
REQUIREMENT = ('anchor apple generic and identifier "com.t3tools.t3code" '
               'and certificate leaf[subject.OU] = "ARK85ZXQ4Z"')


def check(app, dest):
    """收到变动立即检查，只在安装包还没就绪时退避重试。"""
    meta = json.loads((dest / sync.STAMP).read_bytes())
    current = meta["version"], meta["archive"]
    contents = app / "Contents"
    started = time.monotonic()
    deadline = started + 24
    delay = 0
    while time.monotonic() < deadline:
        if delay:
            time.sleep(delay)
        delay = min(delay * 2, 2) if delay else 0.2
        try:
            version = sync.signature(contents)
            if version == current:
                return "版本和资源均未变化"
            (contents / "Resources/app.asar").stat()
        except (OSError, ValueError):
            continue
        signed = subprocess.run(
            ["/usr/bin/codesign", "--verify", "--strict", "-R=" + REQUIREMENT, str(app)],
            capture_output=True,
        )
        if signed.returncode:
            continue
        verified = time.monotonic()
        try:
            sync.sync(app, dest, expected=version)
        except (OSError, ValueError):
            # 生成期间若安装包又换了一次，重新验签。稳定版本的错误直接报告。
            try:
                latest = sync.signature(contents)
            except (OSError, ValueError):
                continue
            if latest == version:
                raise
            continue
        return (f"已同步 T3 {version[0]}，检查及验签 {verified - started:.2f} 秒，"
                f"生成和切换 {time.monotonic() - verified:.2f} 秒")
    raise ValueError("T3 安装尚未稳定或签名未通过，已保留原前端")


def report_failure(app, dest):
    # 等待页只接收本次失败的版本与时间，不把本机路径或错误详情交给页面。
    try:
        status = dest / sync.STATUS
        version, _ = sync.signature(app / "Contents")
        if not status.is_file() or json.loads((dest / sync.STAMP).read_bytes())["version"] == version:
            return
        with tempfile.NamedTemporaryFile(mode="w", dir=status.parent, delete=False) as stream:
            temp = Path(stream.name)
            json.dump({"failedVersion": version, "at": int(time.time() * 1000)}, stream)
        try:
            temp.replace(status)
        finally:
            temp.unlink(missing_ok=True)
    except (OSError, ValueError, KeyError, TypeError):
        pass


def definition(app):
    # 整包替换会更换目录本身，原地更新则可能只修改包内文件。
    return {
        "Label": LABEL,
        "ProgramArguments": ["/usr/bin/python3", "-ESB", str(SCRIPT), "--check", str(app)],
        "WatchPaths": [str(app.parent), str(app / "Contents/Info.plist"), str(app / "Contents/Resources/app.asar")],
        "RunAtLoad": True,
        "ProcessType": "Standard",
        "ThrottleInterval": 1,
        "StandardOutPath": str(LOG),
        "StandardErrorPath": str(LOG),
    }


def control(*args):
    return subprocess.run(["/bin/launchctl", *args], text=True, capture_output=True)


def loaded():
    return control("print", f"{DOMAIN}/{LABEL}").returncode == 0


def write_config(data):
    PLIST.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=PLIST.parent, delete=False) as stream:
        temp = Path(stream.name)
        stream.write(data)
    try:
        temp.replace(PLIST)
    finally:
        temp.unlink(missing_ok=True)


def stop():
    result = control("bootout", f"{DOMAIN}/{LABEL}")
    sync.require(result.returncode == 0, f"无法停用自动同步。{result.stderr.strip()}")


def enable(config, original, running):
    # 仅由用户主动运行启用入口时注册。首次检查必须由系统实际执行成功。
    sync.require(SCRIPT.is_file() and (sync.DEST / sync.STAMP).is_file(), "请先生成完整的 T3 前端")
    LOG.parent.mkdir(parents=True, exist_ok=True)
    LOG.touch(mode=0o600, exist_ok=True)
    offset = LOG.stat().st_size
    if running:
        stop()
    try:
        write_config(plistlib.dumps(config))
        result = control("bootstrap", DOMAIN, str(PLIST))
        sync.require(result.returncode == 0, f"系统未能启用自动同步。{result.stderr.strip()}")
        with LOG.open("rb") as stream:
            stream.seek(offset)
            for _ in range(180):
                output = stream.readline().decode(errors="replace")
                if READY in output and loaded():
                    print("自动同步已启用。", output.strip())
                    return
                if "Operation not permitted" in output or "Permission denied" in output:
                    raise ValueError("后台无法访问前端文件夹，请在系统设置中检查“文件与文件夹”权限")
                if "检查失败" in output:
                    raise ValueError(output.strip())
                time.sleep(0.25)
        raise ValueError(f"未收到首次检查结果，请查看 {LOG}")
    except (OSError, ValueError, KeyboardInterrupt):
        if loaded():
            stop()
        if original is None:
            PLIST.unlink(missing_ok=True)
        else:
            write_config(original)
            if running:
                control("bootstrap", DOMAIN, str(PLIST))
        raise


def configure():
    sync.require(not PLIST.is_symlink(), "自动同步配置不能是符号链接")
    original = PLIST.read_bytes() if PLIST.exists() else None
    running = loaded()
    if original is not None:
        saved = plistlib.loads(original)
        sync.require(saved.get("Label") == LABEL and saved.get("StandardOutPath") == str(LOG),
                     "已有其他同名配置，已保留")
    else:
        sync.require(not running, "已有同名系统任务，已保留")
    if original is not None:
        print("自动同步已启用。" if running else "自动同步已配置，但当前未加载。")
        choice = input("直接回车保持不变。输入「停用」移除，输入「更新」重新登记当前位置。\n").strip()
        if choice == "停用":
            if running:
                stop()
            PLIST.unlink()
            print("自动同步已停用，手动同步仍可使用。")
            return
        if choice != "更新":
            return
    enable(definition(sync.installed_app()), original, running)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", type=Path, metavar="APP", help="检查本机 T3，变化时同步一次")
    args = parser.parse_args()
    try:
        if args.check:
            message = check(args.check, sync.DEST)
            print(time.strftime("%Y-%m-%d %H:%M:%S"), READY, message)
        else:
            configure()
    except (OSError, ValueError, KeyError, TypeError, struct.error, plistlib.InvalidFileException) as error:
        if args.check:
            report_failure(args.check, sync.DEST)
        sys.exit(f"检查失败。{error}")
