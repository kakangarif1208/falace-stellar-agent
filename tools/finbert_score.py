"""FinBERT companion scorer for the Stellar sentiment layer (READ-ONLY).

Scores real-article RSS headlines with ProsusAI/finbert, locally on CPU.
Runs under the test venv (tools/finbert-test/venv) so the system python
never needs torch. The model weights are already cached in
tools/finbert-test/.cache — nothing is downloaded (HF_HUB_OFFLINE=1).

Reads a JSON list of {"title", "url", "source", "pubDate"} on stdin,
writes one JSON object to stdout:
  {"model", "score", "label", "headlines", "sources", "perHeadline",
   "loadSeconds", "inferenceSeconds", "peakRssMB"}

Aggregate score = mean over headlines of (P(positive) - P(negative)) * 100,
the same formula as the 23 Dec 2026 FinBERT test (tools/finbert-test/).
Aggregate label thresholds: score >= 15 bullish, <= -15 bearish,
else neutral. Per-headline label is the argmax probability.

RAM NOTE (measured in the test, 23 Dec 2026): peak RSS ~736 MB.
That is tight on the planned 1 GB VPS (Rp 25rb) — load-test there
before moving this layer to the VPS.

Exit 0 on success; on any error print the error to stderr and exit 1 —
the caller (tools/sentiment.py) treats that as "finbert unavailable"
and keeps going. This script never writes any file.
"""

import json
import os
import resource
import sys
import time
from pathlib import Path

# Use the cached model from the FinBERT test — never re-download.
# (Set before importing transformers so it picks the cache up.)
_TEST_DIR = Path(__file__).resolve().parent / "finbert-test"
os.environ.setdefault("HF_HOME", str(_TEST_DIR / ".cache"))
os.environ["HF_HUB_OFFLINE"] = "1"

import torch  # noqa: E402
from transformers import AutoModelForSequenceClassification, AutoTokenizer  # noqa: E402

MODEL = "ProsusAI/finbert"


def label_for(score):
    if score >= 15:
        return "bullish"
    if score <= -15:
        return "bearish"
    return "neutral"


def main():
    try:
        items = json.load(sys.stdin)
    except Exception as exc:
        print(f"bad stdin JSON: {exc}", file=sys.stderr)
        return 1
    items = [it for it in items if (it.get("title") or "").strip()]
    if not items:
        print("no headlines to score", file=sys.stderr)
        return 1
    torch.set_num_threads(2)
    t_load0 = time.perf_counter()
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    model = AutoModelForSequenceClassification.from_pretrained(MODEL)
    model.eval()
    load_s = time.perf_counter() - t_load0
    t_inf0 = time.perf_counter()
    per_headline = []
    for it in items:
        text = it["title"].strip()
        enc = tokenizer(text, return_tensors="pt", truncation=True, max_length=512)
        with torch.no_grad():
            logits = model(**enc).logits
        probs = torch.softmax(logits, dim=-1)[0].tolist()
        # FinBERT label order: 0=positive, 1=negative, 2=neutral
        pos, neg, neu = probs[0], probs[1], probs[2]
        score = (pos - neg) * 100
        prob_map = {"positive": pos, "negative": neg, "neutral": neu}
        per_headline.append({
            "title": text,
            "url": it.get("url", ""),
            "source": it.get("source", ""),
            "pubDate": it.get("pubDate", ""),
            "positive": round(pos, 4),
            "negative": round(neg, 4),
            "neutral": round(neu, 4),
            "score": round(score, 2),
            "label": max(prob_map, key=prob_map.get),
        })
    inf_s = time.perf_counter() - t_inf0
    agg = sum(h["score"] for h in per_headline) / len(per_headline)
    out = {
        "model": MODEL,
        "score": round(agg, 2),
        "label": label_for(agg),
        "headlines": len(per_headline),
        "sources": sorted({h["source"] for h in per_headline if h["source"]}),
        "perHeadline": per_headline,
        "loadSeconds": round(load_s, 2),
        "inferenceSeconds": round(inf_s, 2),
        "peakRssMB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1),
    }
    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
