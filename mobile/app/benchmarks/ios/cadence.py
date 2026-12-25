"""Cadencia de cambios visibles durante un gesto, en la grabación local de CoreSimulator."""
import argparse
import json
import os
from pathlib import Path
import re
import signal
import statistics
import subprocess
import time

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("device", help="UDID del simulador con Mi OE instalada y sesión de pruebas")
parser.add_argument("destination", type=Path)
parser.add_argument("--axe", default=os.environ.get("AXE", "axe"))
args = parser.parse_args()
args.destination.mkdir(exist_ok=True, parents=True)

def command(*words):
    return subprocess.run(words, check=True, text=True, capture_output=True).stdout

def ui(*words):
    return command(args.axe, *words, "--udid", args.device)

def elements():
    def children(node):
        yield node
        for child in node.get("children", []):
            yield from children(child)
    return list(children(json.loads(ui("describe-ui"))[0]))

command("xcrun", "simctl", "launch", args.device, "com.oeeafit.mioe")
for _ in range(100):
    if any(node.get("AXUniqueId") == "tab-User" for node in elements()):
        break
    time.sleep(.2)
ui("tap", "--id", "tab-User", "--post-delay", ".8")
items = elements()
frame = next(node["frame"] for node in items if node.get("type") == "Application")
x = str(round(frame["width"] * .64))
upper, lower = (str(round(frame["height"] * y)) for y in (.33, .74))
results = []
for iteration in range(3):
    high, low = (lower, upper) if iteration % 2 == 0 else (upper, lower)
    time.sleep(1)
    clip = args.destination / ("gesto-" + str(iteration + 1) + ".mp4")
    recorder = subprocess.Popen(["xcrun", "simctl", "io", args.device, "recordVideo", "--codec=h264",
                                "--force", str(clip)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        deadline = time.monotonic() + 8
        while not clip.exists() and time.monotonic() < deadline:
            time.sleep(.05)
        time.sleep(.3)
        ui("drag", "--start-x", x, "--start-y", high, "--end-x", x, "--end-y", low,
           "--duration", "1.4", "--steps", "84", "--hold", ".03", "--post-delay", ".6")
    finally:
        recorder.send_signal(signal.SIGINT)
        _, diagnostics = recorder.communicate(timeout=15)
    if not clip.stat().st_size:
        raise RuntimeError(diagnostics.decode())
    # La banda central excluye reloj, navegación e indicador de desplazamiento. mpdecimate
    # conserva cambios de contenido. El primer frame corresponde a la vista aún en reposo.
    report = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(clip), "-an", "-vf",
                             "crop=iw*0.70:ih*0.56:iw*0.20:ih*0.23,scale=320:-2,mpdecimate,showinfo",
                             "-f", "null", "-"], check=True, capture_output=True, text=True)
    changed = [float(value) for value in re.findall(r"\bpts_time:\s*([\d.]+)", report.stderr)][1:]
    if len(changed) < 12:
        raise RuntimeError("El gesto no produjo suficiente movimiento dentro de la lista.")
    intervals = [1000*(b-a) for a,b in zip(changed, changed[1:])]
    results.append({"video":clip.name, "frames_with_change":len(changed),
                    "duration_seconds":changed[-1]-changed[0],
                    "median_interval_ms":statistics.median(intervals),
                    "p95_interval_ms":statistics.quantiles(intervals, n=100, method="inclusive")[94],
                    "max_interval_ms":max(intervals)})
out = args.destination/"cadencia.json"
out.write_text(json.dumps(results,indent=2)+"\n")
print(out)
