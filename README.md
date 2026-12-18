# Elemental Arena

The browser game is published at <https://maltcevms.github.io/game/>.

## Multiplayer signaling

The game uses a PeerJS signaling server hosted separately from GitHub Pages. The Render blueprint in `render.yaml` deploys the pinned PeerJS server image and allows the GitHub Pages origin.

Deploy it from [Render](https://render.com/deploy?repo=https://github.com/MaltcevMS/game). After the service is live, both players can use the game link above. The default service hostname is `maltcevms-elemental-arena-peer.onrender.com`. If Render assigns a different hostname, add it to the game URL as `?peerServer=your-service.onrender.com`.

The Render free plan may spin down while idle, so the first connection after inactivity can take a little longer.

For multiplayer, one player hosts and keeps that browser tab open while every other player joins using the current room code. The host automatically reconnects to the signaling server if its connection drops. If the host closes or refreshes the tab, the old room code expires; host again and share the new code.

## Scenes

Any player can open the **Scenes** explorer to search and switch the game area. In solo play, scene changes apply locally; in a multiplayer room, clients request the change and the host broadcasts it to everyone, so the group transitions together without reconnecting. Scene definitions are listed in `SCENES` in `index.html`; add a scene there and handle its appearance in `draw()` to extend the explorer. The center boss tracks players with its eye, uses a petrifying cone and rotating laser when players are in range, and fires a tracking laser at distant players. Elemental projectiles disappear when they hit the boss and show a brief matching-color “1” damage indicator; boss health is unchanged.

Element charge reaches maximum in 0.4 seconds.
