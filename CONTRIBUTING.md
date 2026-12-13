# Contributing

Issues and pull requests are welcome in English or Turkish. / Türkçe yazabilirsiniz.

## Reporting a bug

Use the bug report form and include your app version, device and steps to reproduce.

**Never post playlist links, server addresses, usernames or passwords.** Most IPTV links contain the account's password. Check logs and screenshots before attaching them.

Requests for channels, playlists or accounts will be closed. EA Player is only a player.

## Making a change

1. Fork the repository and create a branch.
2. Run `npm install`, then `npm start`.
3. Use the mock server instead of a real account: `node tools/mock/server.js`, then add `http://127.0.0.1:8099` with user `test` and password `test`.
4. Run `npm test`. Add a test when you change playlist, guide or subtitle parsing, or log masking.
5. Open a pull request that says what changed and which devices you tried it on.

Set the `NOVA_USERDATA=<folder>` environment variable to keep test data apart from your own profile.

## Things to keep in mind

- Playlist content is untrusted. Escape text with `esc()` and check addresses with `net.assertHttp`.
- Many accounts allow a single connection. Do not open a second stream in the background.
- The renderer uses classic scripts, not ES modules.
- For a larger change, open an issue first so we can agree on the approach.
