
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static("."));

const rooms = new Map();

function makeRoomId() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function getPlayers(room) {
  const data = rooms.get(room);
  if (!data) return [];

  return [...data.players.entries()].map(([id,p]) => ({
    id,
    name: p.name,
    x: p.x,
    z: p.z,
    angle: p.angle,
    speed: p.speed,
    color: p.color,
    car: p.car
  }));
}

function broadcastPlayers(room) {
  if (!rooms.has(room)) return;
  io.to(room).emit("players", getPlayers(room));
}

io.on("connection", socket => {
  console.log("Player connected:", socket.id);

  socket.on("createRoom", (input, callback) => {
    const room = makeRoomId();

    rooms.set(room, { players: new Map() });

    enterRoom(socket, room, input.name);

    if (typeof callback === "function") {
      callback({ ok:true, room });
    }
  });

  socket.on("joinRoom", (input, callback) => {
    const room = String(input.room || "").trim().toUpperCase();

    if (!rooms.has(room)) {
      callback?.({ ok:false, message:"Room not found." });
      return;
    }

    if (rooms.get(room).players.size >= 8) {
      callback?.({ ok:false, message:"Room is full." });
      return;
    }

    enterRoom(socket, room, input.name);

    callback?.({ ok:true, room });
  });

  socket.on("updatePosition", data => {
    const room = String(data.room || "");
    const current = socket.data.room;

    if (!current || current !== room || !rooms.has(room)) return;

    const p = rooms.get(room).players.get(socket.id);
    if (!p) return;

    const safeNumber = (v, fallback=0) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(-1000,Math.min(1000,n)) : fallback;
    };

    p.x = safeNumber(data.x);
    p.z = safeNumber(data.z);
    p.angle = safeNumber(data.angle);
    p.speed = safeNumber(data.speed);
    p.color = safeNumber(data.color,0xe52626);
    p.car = String(data.car || "Sports Car").slice(0,30);

    broadcastPlayers(room);
  });

  socket.on("disconnect", () => {
    leaveRoom(socket);
    console.log("Player disconnected:", socket.id);
  });
});

function enterRoom(socket, room, name) {
  leaveRoom(socket);

  const data = rooms.get(room);
  if (!data) return;

  data.players.set(socket.id, {
    name: String(name || "Driver").slice(0,16),
    x: 0,
    z: 0,
    angle: 0,
    speed: 0,
    color: 0x168bff,
    car: "Sports Car"
  });

  socket.data.room = room;
  socket.join(room);

  broadcastPlayers(room);
}

function leaveRoom(socket) {
  const room = socket.data.room;
  if (!room) return;

  const data = rooms.get(room);

  if (data) {
    data.players.delete(socket.id);
    socket.to(room).emit("players",getPlayers(room));

    if (data.players.size === 0) {
      rooms.delete(room);
    }
  }

  socket.leave(room);
  socket.data.room = null;
}

app.get("/", (req,res) => {
  res.sendFile(__dirname + "/index.html");
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("Open World Drive running on port " + PORT);
});
