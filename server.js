
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static("public"));

const players = new Map();

const prices = {
  common: 100,
  golden: 500,
  crystal: 1000,
  lava: 2500
};

function send(ws, type, message) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, message }));
  }
}

function notice(ws, message) {
  send(ws, "notice", message);
}

function error(ws, message) {
  send(ws, "error", message);
}

function broadcast() {
  const state = {
    type: "state",
    players: [...players.values()].map(p => ({
      id: p.id,
      name: p.name,
      coins: p.coins,
      eggs: [...p.eggs],
      pets: [...p.pets],
      locked: Date.now() < p.lockedUntil
    }))
  };

  for (const ws of wss.clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(state));
    }
  }
}

wss.on("connection", ws => {
  if (players.size >= 7) {
    send(ws, "error", "Server is full! Maximum 7 players.");
    ws.close();
    return;
  }

  const id = crypto.randomUUID();

  const player = {
    id,
    name: "Player",
    coins: 1000,
    eggs: [],
    pets: [],
    lockedUntil: 0
  };

  players.set(id, player);

  send(ws, "welcome", JSON.stringify({ id }));
  notice(ws, "Welcome to Egg World!");
  broadcast();

  ws.on("message", raw => {
    let data;

    try {
      data = JSON.parse(raw.toString());
    } catch {
      error(ws, "Invalid message.");
      return;
    }

    const p = players.get(id);
    if (!p) return;

    switch (data.action) {
      case "rename": {
        if (typeof data.name !== "string") return;
        const name = data.name.trim().slice(0, 16);
        if (name.length < 1) {
          error(ws, "Enter a valid name.");
          return;
        }
        p.name = name;
        notice(ws, "Name changed!");
        break;
      }

      case "buyEgg": {
        const egg = data.eggId;
        if (!Object.hasOwn(prices, egg)) {
          error(ws, "Invalid egg.");
          return;
        }

        if (p.coins < prices[egg]) {
          error(ws, "Not enough coins!");
          return;
        }

        p.coins -= prices[egg];
        p.eggs.push(egg);
        notice(ws, "You bought a " + egg + " egg!");
        break;
      }

      case "hatch": {
        if (!p.eggs.length) {
          error(ws, "You don't have an egg!");
          return;
        }

        const egg = p.eggs.shift();
        const petNames = {
          common: ["Dog", "Cat", "Bunny"],
          golden: ["Golden Dragon", "Gold Phoenix"],
          crystal: ["Crystal Unicorn", "Diamond Fox"],
          lava: ["Lava Dragon", "Fire Phoenix"]
        };

        const options = petNames[egg];
        const pet = options[Math.floor(Math.random() * options.length)];

        p.pets.push(pet);
        notice(ws, "You hatched: " + pet + "!");
        break;
      }

      case "lockBase": {
        p.lockedUntil = Date.now() + 10000;
        notice(ws, "Your base is locked for 10 seconds!");
        break;
      }

      case "steal": {
        const target = players.get(data.targetId);

        if (!target || target.id === id) {
          error(ws, "Invalid target.");
          return;
        }

        if (Date.now() < target.lockedUntil) {
          error(ws, "That player's base is locked!");
          return;
        }

        if (!target.eggs.length) {
          error(ws, "That player has no eggs!");
          return;
        }

        const egg = target.eggs.shift();
        p.eggs.push(egg);

        notice(ws, "You stole a " + egg + " egg!");
        for (const client of wss.clients) {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            send(client, "notice", p.name + " stole an egg!");
          }
        }
        break;
      }

      default:
        error(ws, "Unknown action.");
        return;
    }

    broadcast();
  });

  ws.on("close", () => {
    players.delete(id);
    broadcast();
  });
});

app.get("/health", (req, res) => {
  res.json({ online: true, players: players.size });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Egg World server running on port " + PORT);
});
      
