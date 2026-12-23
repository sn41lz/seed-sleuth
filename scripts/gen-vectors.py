"""Write reference vectors from the real NumPy and CPython generators.

Usage: python3 scripts/gen-vectors.py
Output: test/vectors/numpy.json and test/vectors/r-rebuilt.json
json.dumps uses repr(), which round-trips every float64 exactly.
"""
import json
import math
import pathlib
import platform
import random
from statistics import NormalDist

import numpy as np

SEEDS = [0, 1, 42, 123, 1023, 123456]
# 1500 draws forces the 624-word state to be regenerated several times.
N = 1500
KEEP = 40
OUT = pathlib.Path(__file__).resolve().parent.parent / "test" / "vectors"
PLATFORM = (f"numpy {np.__version__}, CPython {platform.python_version()}, "
            f"{platform.system()} {platform.machine()}")


def pick(values):
    """First KEEP draws plus the last KEEP, which sit past several state refills."""
    values = [float(v) for v in values]
    return {"head": values[:KEEP], "tail": values[-KEEP:]}


def write(name, data):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(data, indent=1) + "\n")
    print("wrote", OUT / name)


def randn_unfused(seed, n):
    """NumPy's legacy polar method with x1*x1 + x2*x2 rounded at each step.

    On arm64 the C compiler fuses that sum into one multiply-add, so NumPy's own
    randn() differs in the last bits between Apple Silicon and x86-64. This is
    the unfused form, which JavaScript (it has no fused multiply-add) can match.
    """
    state = np.random.RandomState(seed)
    out = []
    while len(out) < n:
        while True:
            x1 = 2.0 * state.random_sample() - 1.0
            x2 = 2.0 * state.random_sample() - 1.0
            r2 = x1 * x1 + x2 * x2
            if 0.0 < r2 < 1.0:
                break
        f = math.sqrt(-2.0 * math.log(r2) / r2)
        out += [f * x2, f * x1]
    return out[:n]


numpy_out = {"source": PLATFORM, "n": N, "rand": {}, "randn": {}, "randn_unfused": {}, "python_random": {}}
for seed in SEEDS:
    numpy_out["randn_unfused"][seed] = pick(randn_unfused(seed, N))
    np.random.seed(seed)
    numpy_out["rand"][seed] = pick(np.random.rand(N))
    np.random.seed(seed)
    numpy_out["randn"][seed] = pick(np.random.randn(N))
    random.seed(seed)
    numpy_out["python_random"][seed] = pick([random.random() for _ in range(N)])

# The README example: scaled, shifted and rounded exactly as a table would be.
np.random.seed(42)
numpy_out["sample_seed42"] = [f"{v:.2f}" for v in 100 + 15 * np.random.randn(48)]

# Clean sequences from a different generator family (PCG64), for calibration.
clean = np.random.default_rng(20261223)
numpy_out["clean"] = [[float(f"{v:.3f}") for v in clean.normal(50, 8, 40)] for _ in range(40)]
write("numpy.json", numpy_out)


# --- R, rebuilt without R -------------------------------------------------
# R's documented algorithm on top of NumPy's MT19937 and CPython's AS 241.
# It checks the JavaScript independently, but it is not output from R itself.
# scripts/gen-vectors.R produces that, and CI compares against it.
def r_words(seed, count):
    s = seed & 0xFFFFFFFF
    for _ in range(51):  # 50 warm-up steps, then the slot R overwrites with 624
        s = (69069 * s + 1) & 0xFFFFFFFF
    key = []
    for _ in range(624):
        s = (69069 * s + 1) & 0xFFFFFFFF
        key.append(s)
    bits = np.random.MT19937()
    bits.state = {"bit_generator": "MT19937",
                  "state": {"key": np.array(key, dtype=np.uint32), "pos": 624}}
    return [int(w) for w in bits.random_raw(count)]


def r_runif(seed, n):
    return [w * 2.3283064365386963e-10 for w in r_words(seed, n)]


def r_rnorm(seed, n):
    u = r_runif(seed, 2 * n)
    big = 134217728
    inverse = NormalDist().inv_cdf
    return [inverse((int(big * u[2 * i]) + u[2 * i + 1]) / big) for i in range(n)]


P = [1e-300, 1e-20, 1e-10, 1e-5, 0.01, 0.074, 0.075, 0.076, 0.3, 0.5, 0.7, 0.925, 0.99, 0.99999]
write("r-rebuilt.json", {
    "source": "R algorithm rebuilt on " + PLATFORM,
    "n": N,
    "runif": {s: pick(r_runif(s, N)) for s in SEEDS},
    "rnorm": {s: pick(r_rnorm(s, N)) for s in SEEDS},
    "qnorm_p": P,
    "qnorm_x": [NormalDist().inv_cdf(p) for p in P],
    "sample_seed123": [f"{7.4 + 0.35 * v:.3f}" for v in r_rnorm(123, 40)],
})
