"""Bridge one SSH command and its binary streams to the local ccd process."""
import hashlib
import json
from pathlib import Path
import sys
from threading import Thread

import paramiko


class PinHostKey(paramiko.MissingHostKeyPolicy):
    def __init__(self, folder):
        self.folder = Path(folder)

    def missing_host_key(self, client, hostname, key):
        identity = hashlib.sha256(hostname.encode()).hexdigest()
        self.folder.mkdir(parents=True, exist_ok=True)
        pin = self.folder / identity
        value = f"{key.get_name()} {key.get_base64()}"
        try:
            with pin.open("x", encoding="ascii") as file:
                file.write(value)
        except FileExistsError:
            if pin.read_text(encoding="ascii") != value:
                raise paramiko.SSHException("Remote SSH host key changed")


def send_input(channel, source):
    try:
        while chunk := source.read(65536):
            channel.sendall(chunk)
    except (OSError, EOFError, paramiko.SSHException):
        pass
    finally:
        channel.shutdown_write()


def copy_output(read, destination, failures):
    try:
        while chunk := read(65536):
            destination.write(chunk)
            destination.flush()
    except (OSError, EOFError, paramiko.SSHException) as exc:
        failures.append(exc)


def main():
    source = sys.stdin.buffer.raw
    cfg = json.loads(source.readline())
    with paramiko.SSHClient() as client:
        client.load_system_host_keys()
        client.set_missing_host_key_policy(PinHostKey(cfg["pins"]))
        client.connect(cfg["host"], port=cfg["port"], username=cfg["user"] or None,
                       password=cfg["password"], allow_agent=False, look_for_keys=False,
                       timeout=5, banner_timeout=5, auth_timeout=5)
        transport = client.get_transport()
        transport.set_keepalive(30)
        with transport.open_session(timeout=5) as channel:
            channel.exec_command(cfg["command"])
            Thread(target=send_input, args=(channel, source), daemon=True).start()
            failures = []
            readers = [
                Thread(target=copy_output, args=(read, destination, failures))
                for read, destination in [
                    (channel.recv, sys.stdout.buffer), (channel.recv_stderr, sys.stderr.buffer)
                ]
            ]
            for reader in readers:
                reader.start()
            for reader in readers:
                reader.join()
            code = channel.recv_exit_status()
            return 255 if failures or code < 0 else code


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        # Protocol/authentication messages may include remote-controlled text.
        print(f"[gpu] password SSH failed ({type(error).__name__})", file=sys.stderr)
        sys.exit(255)
