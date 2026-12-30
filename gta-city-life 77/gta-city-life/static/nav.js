// Navigator: shows only your surroundings, turns with the camera and draws the road route.
function route(from, to) { // shortest path between towns (Dijkstra)
  const best = TOWNS.map(() => Infinity), back = [], left = new Set(TOWNS.keys());
  best[from] = 0;
  while (left.size) {
    let i = -1;
    for (const n of left) if (i < 0 || best[n] < best[i]) i = n;
    left.delete(i);
    TOWNS.forEach((t, j) => {
      if (!links[i].includes(j) && !links[j].includes(i)) return;
      const d = best[i] + dist(TOWNS[i], t);
      if (d < best[j]) { best[j] = d; back[j] = i; }
    });
  }
  const path = [TOWNS[to]];
  for (let n = to; back[n] !== undefined; n = back[n]) path.unshift(TOWNS[back[n]]);
  return path;
}

function drawNav(m) {
  const size = 300, mid = size / 2;
  if ($("mini").classList.contains("big")) { // tap the navigator to see the whole map
    const k = size / SIZE;
    m.drawImage(mapImage, 0, 0, size, size);
    m.fillStyle = "#fff"; m.fillRect(player.x * k - 4, player.y * k - 4, 8, 8);
    return;
  }
  const up = player.car ? player.car.a + orbit : yaw, k = mid / 700, cos = Math.cos(up), sin = Math.sin(up);
  const at = p => { // world position to navigator position, with the camera direction at the top
    const dx = p.x - player.x, dy = p.y - player.y;
    return [mid + (-dx * sin + dy * cos) * k, mid - (dx * cos + dy * sin) * k];
  };
  const line = (points, color, width, close) => {
    m.beginPath();
    points.forEach((p, i) => m[i ? "lineTo" : "moveTo"](...at(p)));
    if (close) m.closePath();
    m.strokeStyle = color; m.lineWidth = width; m.stroke();
  };
  const dot = (p, color, r) => { m.beginPath(); m.arc(...at(p), r, 0, 7); m.fillStyle = color; m.fill(); };
  m.fillStyle = "#12324d"; m.fillRect(0, 0, size, size);
  line(LAND, "#8fd3ff", 3, true); m.fillStyle = "#4d6b45"; m.fill();
  m.lineCap = m.lineJoin = "round";
  roads.forEach(r => line(r, "#d8d8d8", 7));
  const goal = target();
  if (goal) {
    const nearest = TOWNS.reduce((best, t, i) => dist(t, player) < dist(TOWNS[best], player) ? i : best, 0);
    let path = route(nearest, TOWNS.indexOf(goal));
    if (path.length > 1 && dist(player, path[1]) < dist(path[0], path[1])) path = path.slice(1);
    line([player, ...path], "#ffd400", 5);
  }
  buildings.forEach(b => { if (dist(b, player) < 1000) dot(b, "#b9a58c", 4); });
  cash.forEach(c => { if (!player.got.includes(c.id)) dot(c, "#4cff7a", 4); });
  cars.forEach(c => dot(c, "#3fb6ff", 5));
  police.forEach(p => dot(p, "#ff3030", 6));
  m.font = "bold 17px sans-serif"; m.textAlign = "center";
  m.lineWidth = 4; m.strokeStyle = "#000"; m.fillStyle = "#fff";
  TOWNS.forEach(t => {
    if (dist(t, player) > 900) return;
    const [x, y] = at(t);
    m.strokeText(t.name, x, y - 8); m.fillText(t.name, x, y - 8);
  });
  if (goal) { // goal marker stays on the edge when far away, with its distance
    let [x, y] = at(goal);
    const r = Math.hypot(x - mid, y - mid), edge = mid - 24;
    if (r > edge) { x = mid + (x - mid) * edge / r; y = mid + (y - mid) * edge / r; }
    m.fillStyle = "#ffd400"; m.beginPath(); m.arc(x, y, 9, 0, 7); m.fill();
    const label = `${goal.name} ${Math.round(dist(player, goal) / 4)} m`;
    m.fillStyle = "#000c"; m.fillRect(0, size - 26, size, 26);
    m.fillStyle = "#ffd400"; m.fillText(label, mid, size - 7);
  }
  const face = (player.car ? player.car.a : player.a) - up; // your arrow
  m.save(); m.translate(mid, mid); m.rotate(face);
  m.beginPath(); m.moveTo(0, -13); m.lineTo(9, 10); m.lineTo(0, 5); m.lineTo(-9, 10); m.closePath();
  m.fillStyle = "#fff"; m.fill(); m.lineWidth = 2; m.stroke();
  m.restore();
}
