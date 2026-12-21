"""LLM sentiment layer (READ-ONLY, advisory) for falace-stellar-agent.

Reads recent XLM/crypto market news (DuckDuckGo Lite, free, no key) plus the
live XLM price, asks one free OpenRouter LLM call to score market sentiment,
and writes logs/sentiment.json for the dashboards to display.

SAFETY — this is the "safe version" Kakang approved:
- It ONLY writes logs/sentiment.json (+ its own usage counter).
- The trading agent NEVER reads sentiment.json. No signal, no trade, no
  journal entry, no risk limit is ever changed by this script.
- On any failure (no news, LLM error, rate limit) it writes an
  "unavailable" entry and exits 0 — it never breaks anything else.

Budget: OpenRouter free tier is 50 req/day shared with the Metaculus bot.
This script caps itself at 20 req/day and checks the Metaculus bot's own
daily usage first, keeping the combined total under 45/day. A 429 just
means "skip this hour".

Usage:
  python3 tools/sentiment.py
"""

import html as html_mod
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import dynamic_credential_entry

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "logs" / "sentiment.json"
STATE = ROOT / "logs" / "sentiment-state.json"
METACULUS_STATE = Path.home() / "workspace" / "metaculus-bot" / "data" / "state.json"

OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
MODEL_CHAIN = [
    # openrouter/free (the auto-router) first: it worked when the named
    # free models were rate-limited upstream, and it costs 1 call per run
    # instead of burning the budget on 4 failing attempts.
    "openrouter/free",
    "z-ai/glm-5.3:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "prime-intellect/intellect-4:free",
]
DAILY_CAP = 20
COMBINED_CAP = 45
QUERIES = ["Stellar XLM news", "cryptocurrency market news"]


def now_wib():
    return datetime.now(ZoneInfo("Asia/Jakarta"))


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return default


def save_json(path, data):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(data, indent=2), encoding="utf-8")


def search_news(query, max_snippets=4):
    """DuckDuckGo Lite search, same parsing as the Metaculus bot's research."""
    url = "https://lite.duckduckgo.com/lite/?" + urllib.parse.urlencode({"q": query})
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        page = resp.read().decode("utf-8", errors="ignore")
    pattern = re.compile(
        r'<a[^>]*href=(?:"([^"]+)"|\'([^\']+)\')[^>]*'
        r'class=\\?[\'"]?result-link[^>]*>(.*?)</a.*?'
        r'class=\\?[\'"]?result-snippet[^>]*>(.*?)</td>',
        re.DOTALL | re.IGNORECASE)
    results = []
    for href1, href2, title, snippet in pattern.findall(page)[:max_snippets]:
        href = href1 or href2
        m = re.search(r"[?&]uddg=([^&]+)", href)
        if m:
            href = urllib.parse.unquote(m.group(1))
        title = html_mod.unescape(re.sub(r"<[^>]+>", "", title)).strip()
        snippet = html_mod.unescape(re.sub(r"<[^>]+>", "", snippet)).strip()
        if title and snippet:
            results.append({"title": title, "url": html_mod.unescape(href), "snippet": snippet})
    return results


def fetch_price():
    url = "https://data-api.binance.vision/api/v3/ticker/24hr?symbol=XLMUSDT"
    req = urllib.request.Request(url, headers={"User-Agent": "falace-stellar-agent"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        d = json.load(resp)
    return {"xlm": float(d["lastPrice"]), "change24hPct": float(d["priceChangePercent"])}


def list_free_models():
    req = urllib.request.Request(OPENROUTER_MODELS_URL, headers={"User-Agent": "falace-stellar-agent"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.load(resp)
    free = set()
    for m in data.get("data", []):
        p = m.get("pricing") or {}
        try:
            if float(p.get("prompt", 1)) == 0 and float(p.get("completion", 1)) == 0:
                free.add(m["id"])
        except (TypeError, ValueError):
            continue
    return free


def pick_model():
    try:
        free = list_free_models()
    except Exception:
        return MODEL_CHAIN[0]
    for model in MODEL_CHAIN:
        if model in free:
            return model
    return MODEL_CHAIN[0]


def call_llm(api_key, prompt, model):
    body = {
        "model": model,
        "temperature": 0.3,
        "messages": [
            {"role": "system",
             "content": "You are a careful market-sentiment analyst. Answer ONLY with the requested JSON object."},
            {"role": "user", "content": prompt},
        ],
    }
    req = urllib.request.Request(
        OPENROUTER_CHAT_URL,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {api_key}",
                 "Content-Type": "application/json",
                 "HTTP-Referer": "https://github.com/kakangarif1208/falace-stellar-agent",
                 "X-Title": "falace-stellar-agent-sentiment"},
        method="POST")
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.load(resp)
    return data["choices"][0]["message"]["content"]


def budget_ok():
    today = time.strftime("%Y-%m-%d", time.gmtime())
    state = load_json(STATE, {})
    usage = state.get("llm_daily_usage") or {}
    used = usage.get(today, 0)
    if used >= DAILY_CAP:
        return False, f"sentiment daily cap reached ({used}/{DAILY_CAP})"
    meta = load_json(METACULUS_STATE, {})
    meta_used = (meta.get("llm_daily_usage") or {}).get(today, 0)
    if used + meta_used >= COMBINED_CAP:
        return False, f"combined OpenRouter budget reached ({used}+{meta_used}/{COMBINED_CAP})"
    return True, ""


def record_call():
    today = time.strftime("%Y-%m-%d", time.gmtime())
    state = load_json(STATE, {})
    usage = state.get("llm_daily_usage") or {}
    usage[today] = usage.get(today, 0) + 1
    state["llm_daily_usage"] = usage
    save_json(STATE, state)


def write_unavailable(reason, price=None, headlines=None):
    save_json(OUT, {
        "asOf": now_wib().strftime("%Y-%m-%d %H:%M WIB"),
        "asOfUtc": datetime.now(timezone.utc).isoformat(),
        "sentiment": "unavailable",
        "score": 0,
        "summary": "Sentiment unavailable this hour.",
        "drivers": [],
        "headlines": headlines or [],
        "price": price,
        "model": None,
        "advisory": True,
        "note": f"LLM sentiment is read-only and never affects trades. Reason unavailable: {reason}",
    })


def main():
    price = None
    try:
        price = fetch_price()
    except Exception as exc:
        print(f"price fetch failed (continuing without it): {exc}", file=sys.stderr)
    news = []
    ok, reason = budget_ok()
    if not ok:
        write_unavailable(reason, price, news)
        print(json.dumps({"status": "skipped", "reason": reason}, indent=2))
        return 0
    for q in QUERIES:
        try:
            news.extend(search_news(q))
        except Exception as exc:
            print(f"news search failed for {q!r}: {exc}", file=sys.stderr)
    if not news:
        write_unavailable("no news results", price, news)
        print(json.dumps({"status": "unavailable", "reason": "no news results"}, indent=2))
        return 0
    lines = []
    for i, r in enumerate(news, 1):
        lines.append(f"[{i}] {r['title']} — {r['snippet']} ({r['url']})")
    price_line = (
        f"XLM price now: ${price['xlm']:.4f} ({price['change24hPct']:+.2f}% in 24h)."
        if price else "XLM price unavailable."
    )
    prompt = (
        "You analyse market sentiment for Stellar (XLM) and the crypto market.\n"
        f"{price_line}\n\nRecent headlines:\n" + "\n".join(lines) + "\n\n"
        "Return ONLY this JSON object (no other text):\n"
        '{"sentiment": "bullish" | "bearish" | "neutral", '
        '"score": <integer -100 (very bearish) to 100 (very bullish)>, '
        '"summary": "<one or two sentences in English>", '
        '"drivers": ["<short driver 1>", "<short driver 2>", "<short driver 3>"]}'
    )
    try:
        entry = dynamic_credential_entry("custom.openrouter")
        api_key = str(entry["surrogate"]).strip()
        if not api_key.startswith("hsurr:"):
            raise RuntimeError("invalid OpenRouter surrogate")
    except Exception as exc:
        write_unavailable(str(exc)[:200], price, news)
        print(json.dumps({"status": "unavailable", "reason": str(exc)[:200]}, indent=2))
        return 0
    # Try the model chain in order: a free model can be rate-limited upstream
    # (HTTP 429 from its provider) even when our key is fine — fall through.
    preferred = pick_model()
    chain = [preferred] + [m for m in MODEL_CHAIN if m != preferred]
    raw, model, last_error = None, None, None
    for candidate in chain:
        try:
            raw = call_llm(api_key, prompt, candidate)
            record_call()  # failed requests count toward quota too
            model = candidate
            break
        except Exception as exc:
            record_call()
            last_error = exc
            print(f"model {candidate} failed: {exc}", file=sys.stderr)
            time.sleep(2)
    if raw is None:
        write_unavailable(f"all models failed: {str(last_error)[:200]}", price, news)
        print(json.dumps({"status": "unavailable", "reason": "all models failed"}, indent=2))
        return 0
    try:
        parsed = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])
        sentiment = parsed["sentiment"].lower()
        if sentiment not in ("bullish", "bearish", "neutral"):
            raise ValueError(f"bad sentiment {sentiment!r}")
        score = max(-100, min(100, int(parsed["score"])))
        summary = str(parsed["summary"]).strip()
        drivers = [str(d).strip() for d in (parsed.get("drivers") or [])[:3] if str(d).strip()]
    except Exception as exc:
        write_unavailable(f"could not parse LLM answer: {exc}", price, news)
        print(json.dumps({"status": "unavailable", "reason": "unparsable LLM answer"}, indent=2))
        return 0
    save_json(OUT, {
        "asOf": now_wib().strftime("%Y-%m-%d %H:%M WIB"),
        "asOfUtc": datetime.now(timezone.utc).isoformat(),
        "sentiment": sentiment,
        "score": score,
        "summary": summary,
        "drivers": drivers,
        "headlines": news,
        "price": price,
        "model": model,
        "advisory": True,
        "note": "LLM sentiment is read-only and advisory only. It never changes a signal, a trade, or any risk rule.",
    })
    print(json.dumps({"status": "ok", "sentiment": sentiment, "score": score, "model": model}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
