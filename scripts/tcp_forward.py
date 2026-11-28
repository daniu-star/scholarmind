"""Minimal TCP forwarder: 0.0.0.0:LISTEN -> 127.0.0.1:TARGET.

Used so the WSL-hosted cloudflared can reach the Windows-bound backend
(127.0.0.1:8020) through the WSL virtual switch gateway address.

Usage: python scripts/tcp_forward.py [--listen-host 0.0.0.0] [--listen-port 8021] [--target-port 8020]
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import logging

LOGGER = logging.getLogger("tcp_forward")


async def _pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except (ConnectionResetError, BrokenPipeError, asyncio.IncompleteReadError):
        pass
    finally:
        with contextlib.suppress(Exception):
            writer.close()


async def _handle(client_reader: asyncio.StreamReader, client_writer: asyncio.StreamWriter, target: str, port: int) -> None:
    try:
        upstream_reader, upstream_writer = await asyncio.open_connection(target, port)
    except OSError as exc:
        LOGGER.warning("upstream connect failed: %s", exc)
        client_writer.close()
        return
    await asyncio.gather(
        _pipe(client_reader, upstream_writer),
        _pipe(upstream_reader, client_writer),
        return_exceptions=True,
    )
    with contextlib.suppress(Exception):
        client_writer.close()


async def serve(listen_host: str, listen_port: int, target: str, target_port: int) -> None:
    server = await asyncio.start_server(
        lambda r, w: _handle(r, w, target, target_port), listen_host, listen_port
    )
    LOGGER.info("forwarding %s:%s -> %s:%s", listen_host, listen_port, target, target_port)
    async with server:
        await server.serve_forever()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--listen-host", default="0.0.0.0")
    parser.add_argument("--listen-port", type=int, default=8021)
    parser.add_argument("--target-host", default="127.0.0.1")
    parser.add_argument("--target-port", type=int, default=8020)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    asyncio.run(serve(args.listen_host, args.listen_port, args.target_host, args.target_port))


if __name__ == "__main__":
    main()
