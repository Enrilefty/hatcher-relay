# Independent Linux checks

The server polls the public Git endpoint for main. It tests a detached checkout of the exact commit, skips a previously passing SHA and retries a failed SHA on the next timer tick. It never writes to GitHub or deploys anything. No GitHub Actions runner, package installation or personal token is involved. Access to GitHub's Git endpoint is still required.

For a one-off check on Linux with Bash, Node 22+, Git and flock, run these from the root of Relay.

```sh
bash ci/test-main.sh hatcher-relay
bash ci/test-main.sh agent-skills
```

For continuous checks use a separate disposable Linux build host with systemd. Only install after reviewing the script and trusting both repositories' main branches. Commits run code, including tests. Do not run these on a production host, as root or alongside credentials. The service uses a dynamic account, private temporary storage, a read-only system and resource limits. Install Node on the system PATH, outside any user home directory.

```sh
sudo install -Dm755 ci/test-main.sh /opt/hatcher-check/test-main.sh
sudo install -m644 ci/hatcher-check@.service ci/hatcher-check@.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now hatcher-check@agent-skills.timer hatcher-check@hatcher-relay.timer
journalctl -u hatcher-check@hatcher-relay.service -n 30
journalctl -u hatcher-check@agent-skills.service -n 30
```

The last successful SHA is stored in /var/lib/hatcher-check-PROJECT/passed. Compare with main or check the journal after failures. To stop polling, disable the two timers with systemctl disable --now. Adding another project requires an explicit allowlist entry and a test command for that stack. Windows desktop integration tests and packaging run on Windows separately.
