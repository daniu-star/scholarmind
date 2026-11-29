"""Measure resident memory of the backend import graph.

Run with the project venv:

    .venv/Scripts/python.exe tools/mem_probe.py

It reports the working set after importing the app factory, and the delta that
each optional subsystem (vector search, data notes, celery, sklearn) adds.
"""

from __future__ import annotations

import ctypes
import json
import os
import subprocess
import sys
import textwrap
from ctypes import wintypes

_PRELUDE = r"""
import ctypes, json, os
from ctypes import wintypes

class PMC(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t),
    ]

def rss_mb():
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x0400 | 0x0010, False, os.getpid())
    p = PMC(); p.cb = ctypes.sizeof(PMC)
    ctypes.windll.psapi.GetProcessMemoryInfo(h, ctypes.byref(p), p.cb)
    k.CloseHandle(h)
    return round(p.WorkingSetSize / 1048576, 1)

BASE = rss_mb()
"""

_TAIL = r"""
print('RESULT=' + json.dumps({'base': BASE, 'now': rss_mb(), 'peak': rss_mb()}))
"""

CASES: dict[str, str] = {
    "import:numpy": "import numpy",
    "import:pandas": "import pandas",
    "import:matplotlib": "import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt",
    "import:sklearn.cluster": "from sklearn.cluster import KMeans",
    "app:factory_only": (
        "os.environ.setdefault('DISABLE_VECTOR_PREWARM', 'true');"
        "from src.backend.app import create_app; create_app()"
    ),
    "app:with_vector": "from src.backend.app import create_app; create_app()",
    "app:with_data_notes": (
        "from src.backend.app import create_app; create_app();"
        "import src.backend.research.data_note_service"
    ),
    "app:with_celery": (
        "from src.backend.app import create_app; create_app();"
        "import src.backend.scheduler.celery_app"
    ),
}


def measure(code: str, env: dict[str, str] | None = None) -> dict[str, float | str]:
    script = _PRELUDE + "\n" + textwrap.dedent(code) + _TAIL
    proc = subprocess.run(
        [sys.executable, "-c", script],
        capture_output=True,
        text=True,
        cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        env={**os.environ, **(env or {})},
    )
    line = next((ln for ln in proc.stdout.splitlines() if ln.startswith("RESULT=")), "")
    if not line:
        return {"error": proc.stderr.strip()[-400:]}
    return json.loads(line[len("RESULT=") :])


def main() -> int:
    rows = {}
    for name, code in CASES.items():
        rows[name] = measure(code)
        print(f"{name:24s} {rows[name]}", flush=True)
    print("\nsummary")
    for name, row in rows.items():
        if "now" in row:
            print(f"  {name:24s} +{row['now'] - row['base']:6.1f} MB  (total {row['now']:.1f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
