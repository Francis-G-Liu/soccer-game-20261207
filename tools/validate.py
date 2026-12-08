#!/usr/bin/env python3
"""Playwright validation for Aurora League: self-tests, full-match simulation, screenshots."""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.path.join(ROOT, "game")
SHOTS = os.path.join(ROOT, "screenshots")
PORT = 8931


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=GAME)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd


def main():
    sys.path.insert(0, os.path.expanduser("~/workspace/makefun/.pylibs"))
    from playwright.sync_api import sync_playwright

    httpd = serve()
    base = f"http://127.0.0.1:{PORT}"
    errors = []
    report = {"console_errors": errors, "self_tests": [], "match": {}, "screenshots": []}

    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))

        # 1) Self-tests (rules: offside, cards, substitution, shootout, halves)
        page.goto(f"{base}/index.html?autotest=1&seed=20261208")
        page.wait_for_timeout(1200)
        results = page.evaluate("window.__testResults")
        report["self_tests"] = results
        print("SELF-TESTS:", json.dumps(results, indent=1))

        # 2) Real menu flow: click Play, simulate a full match to completion
        page.goto(f"{base}/index.html?seed=20261208")
        page.wait_for_timeout(600)
        page.click("#playBtn")
        page.wait_for_timeout(800)
        state = page.evaluate("window.__game.getState()")
        print("AFTER PLAY CLICK:", state)
        assert state and state["phase"] in ("kickoff", "play"), "match did not start"

        # Keyboard play: move + pass + charged shot
        page.keyboard.down("d")
        page.wait_for_timeout(500)
        page.keyboard.up("d")
        page.keyboard.press("j")
        page.wait_for_timeout(600)
        page.keyboard.down("l")
        page.wait_for_timeout(450)
        page.keyboard.up("l")
        page.wait_for_timeout(800)

        # Fast-forward through the whole match with the built-in bot player
        # (halves, golden goal and the shootout path are all exercised).
        page.evaluate("""() => {
          const g = window.__game;
          for (let round = 0; round < 40; round++) {
            if (g.getState().phase === 'fulltime') break;
            g.fastForward(30);
          }
        }""")
        page.wait_for_timeout(600)
        final = page.evaluate("window.__game.getState()")
        print("FINAL STATE:", final)
        report["match"] = final

        # 3) Screenshots: wide live cover, title menu, goal moment, trophy result
        os.makedirs(SHOTS, exist_ok=True)
        scenes = [("cover", "1-cover.jpg"), ("title", "2-title.jpg"), ("goal", "3-goal.jpg"), ("trophy", "4-trophy.jpg")]
        for scene, name in scenes:
            page.goto(f"{base}/index.html?shot={scene}&seed=20261208")
            page.wait_for_timeout(1100)
            path = os.path.join(SHOTS, name)
            page.screenshot(path=path, type="jpeg", quality=82)
            size = os.path.getsize(path)
            report["screenshots"].append({"file": name, "bytes": size})
            print(f"SHOT {name}: {size} bytes")

        # Extra visual checks (not deliverable screenshots): title menu + shootout
        page.goto(f"{base}/index.html?seed=20261208")
        page.wait_for_timeout(700)
        menu_text = page.inner_text("#menu")
        assert "PLAY MATCH" in menu_text and "Aurora League" in menu_text, "title menu incomplete"
        page.screenshot(path="/tmp/soccer-v6-menu.jpg", type="jpeg", quality=82)
        page.goto(f"{base}/index.html?shot=shootout&seed=20261208")
        page.wait_for_timeout(900)
        page.screenshot(path="/tmp/soccer-v6-shootout.jpg", type="jpeg", quality=82)
        page.goto(f"{base}/index.html?shot=play&seed=20261208")
        page.wait_for_timeout(900)
        page.screenshot(path="/tmp/soccer-v6-play.jpg", type="jpeg", quality=82)
        print("MENU + SHOOTOUT SCENES OK")

        browser.close()
    httpd.shutdown()

    report["console_error_count"] = len(errors)
    passed = sum(1 for r in report["self_tests"] if r["pass"])
    print(f"SELF-TEST SUMMARY: {passed}/{len(report['self_tests'])} passed")
    print(f"CONSOLE ERRORS: {len(errors)}")
    for e in errors[:20]:
        print("  ERR:", e)
    out = os.path.join(ROOT, "tools", "validation-report.json")
    with open(out, "w") as f:
        json.dump(report, f, indent=1)
    match_done = report["match"].get("phase") == "fulltime"
    print("MATCH COMPLETED TO FULL TIME:", match_done)
    ok = len(errors) == 0 and all(r["pass"] for r in report["self_tests"]) and match_done
    print("VALIDATION:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
