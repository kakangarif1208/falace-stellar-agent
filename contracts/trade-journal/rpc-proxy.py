"""Tiny forward proxy: Stellar CLI -> localhost:8899 -> Soroban testnet RPC.

The Stellar CLI cannot reach the egress proxy on this server, and Python's
urllib gets its upstream connection dropped for larger RPC payloads. This
proxy shells out to `curl` (proven to work through the egress proxy) for
each forwarded request. Testnet only. No secrets involved.
"""
import http.server
import subprocess

UPSTREAM = "https://soroban-testnet.stellar.org"


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length) if length else b""
        proc = subprocess.run(
            [
                "curl", "-s", "-m", "120", "-X", "POST", UPSTREAM,
                "-H", "Content-Type: application/json",
                "-H", "User-Agent: curl/8.5.0",
                "--data-binary", "@-",
            ],
            input=body,
            capture_output=True,
            timeout=130,
        )
        data = proc.stdout
        status = 200 if proc.returncode == 0 and data else 502
        if status == 502:
            data = b'{"jsonrpc":"2.0","id":0,"error":{"code":-32000,"message":"proxy upstream failed"}}'
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", 8899), Handler).serve_forever()
