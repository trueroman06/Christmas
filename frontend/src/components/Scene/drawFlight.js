const ink = '#321e37';
const cream = '#fff0d9';
const gold = '#ffcf77';
const darkGold = '#9f5b3a';
const sleighScale = .74;
const sleighX = 26;
const sleighY = 23;

const pairs = [0, 1, 2, 3, 4].map((index) => 224 + index * 80);
const outlines = new Map();

function shape(context, path, fill, border, width = 1.6) {
  let outline = path;
  if (typeof path === 'string') {
    if (!outlines.has(path)) outlines.set(path, new Path2D(path));
    outline = outlines.get(path);
  }
  if (fill) {
    context.fillStyle = fill;
    context.fill(outline);
  }
  if (border) {
    context.strokeStyle = border;
    context.lineWidth = width;
    context.stroke(outline);
  }
}

function dot(context, x, y, radius, color) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function drawGift(context, x, y, width, height, box, ribbon) {
  context.save();
  context.translate(x, y);
  const left = -width / 2;
  context.fillStyle = ink;
  context.fillRect(left - 1, -1, width + 2, height + 2);
  context.fillStyle = box;
  context.fillRect(left, 0, width, height);
  context.fillStyle = ribbon;
  context.fillRect(-1.5, -1, 3, height + 1);
  context.fillRect(left, 3, width, 2);
  shape(context, 'M 0 0 C -11 -3 -6 -11 0 0 C 6 -11 11 -3 0 0', null, ribbon, 1.8);
  context.restore();
}

function drawSantaFace(context, time) {
  context.save();
  context.translate(94, 53);
  context.rotate(Math.sin(time * 2.6) * .055);
  context.translate(-94, -53);

  shape(context, 'M78 43 C73 36 77 31 83 34 C86 25 103 24 111 32 C119 39 117 51 111 57 C104 66 86 65 80 55 Z', '#ffd5ac', '#754252', 1.7);
  shape(context, 'M79 45 C76 42 78 37 82 40 M88 36 Q91 33 94 35 M103 34 Q106 32 109 35', null, '#b77a70', 1.45);
  dot(context, 88.5, 46, 3.7, '#f3a096');
  dot(context, 112, 45, 2.9, '#f3a096');

  if (time % 4.8 > 4.65) {
    shape(context, 'M89 40 Q91 42 93.5 40 M104 39.5 Q106 41.5 108.5 39.5', null, '#523340', 1.65);
  } else {
    dot(context, 91.7, 40, 1.75, '#47313b');
    dot(context, 106, 39.5, 1.75, '#47313b');
    dot(context, 92.2, 39.45, .58, cream);
    dot(context, 106.5, 38.95, .58, cream);
  }

  shape(context, 'M83 47 Q81 51 86 54 Q89 49 98 50 Q107 48 111 50 Q115 48 115 47 Q120 52 115 57 Q116 62 110 64 Q107 70 101 68 Q96 73 90 68 Q84 68 83 63 Q76 61 79 55 Q76 51 83 47 Z', '#f4dece', '#9b6d74', 1.35);
  shape(context, 'M87 58 Q91 65 98 64 Q104 67 110 60', null, '#d6b2aa', 1.3);
  shape(context, 'M94 52 Q99 55 105 51 Q103 58 98 58 Q96 57 94 52 Z', '#8f483f');
  shape(context, 'M98 55.5 Q100 57.5 102 55', null, '#efa094', .95);
  shape(context, 'M99 47 Q93 44 89 50 Q94 53 99 50 Q104 53 109 49 Q105 45 101 47 Z', cream, '#bd958a', .95);
  dot(context, 100, 45.6, 3.3, '#ec9e86');
  dot(context, 99.1, 44.45, 1.1, '#ffdcc2');

  shape(context, 'M78 34 Q75 23 85 16 Q96 7 107 16 Q116 19 119 26 Q112 23 108 27 L109 32 Z', '#e34553', '#753248', 2);
  shape(context, 'M82 23 Q91 14 101 17', null, '#ff8490', 1.7);
  shape(context, 'M79 32 Q92 27 107 30', null, '#c48d84', 8.5);
  shape(context, 'M79 31 Q92 26 107 29', null, cream, 6.2);
  dot(context, 119, 25, 5.1, '#c48d84');
  dot(context, 119, 24.5, 4.2, cream);
  context.restore();
}

function drawSleigh(context, lift, time) {
  context.save();
  context.translate(sleighX, sleighY + lift);
  context.scale(sleighScale, sleighScale);

  // Golden runners and braces.
  shape(context, 'M26 103 19 116 M111 99 106 116 M12 115 Q17 121 35 121 H131 Q151 121 157 106 Q162 95 154 93', null, ink, 7);
  shape(context, 'M26 103 19 116 M111 99 106 116 M12 115 Q17 121 35 121 H131 Q151 121 157 106 Q162 95 154 93', null, gold, 4);
  shape(context, 'M30 120 H132 Q145 119 152 111', null, cream, 1.1);

  // Gift sack and packages at the back.
  shape(context, 'M18 80 Q1 66 15 50 Q26 40 39 37 L30 26 Q42 27 55 24 L51 38 Q68 46 72 68 L62 88 Z', '#cb9356', ink, 2.5);
  shape(context, 'M19 61 Q24 49 39 43 M36 36 Q43 40 52 34 L60 33 M49 73 Q52 64 48 57', null, '#f6bf76', 2.1);
  drawGift(context, 27, 65, 16, 15, '#2eaa85', gold);
  drawGift(context, 41, 58, 19, 24, '#6c70b8', '#e8a8df');
  drawGift(context, 57, 71, 17, 17, '#d9515c', gold);

  // The raised arm pivots around Santa's shoulder.
  shape(context, 'M62 88 Q62 62 72 55 Q82 45 96 51 Q110 54 114 68 L119 85 Z', '#d63853', ink, 2.5);
  context.save();
  context.translate(74, 55);
  context.rotate(Math.sin(time * 4) * .22);
  context.translate(-74, -55);
  shape(context, 'M72 61 Q63 63 57 46 L52 35 Q51 30 56 29 Q60 28 64 35 L71 46 Q77 49 82 51', '#eb475b', ink, 2);
  shape(context, 'M50 35 Q45 33 43 29 Q42 26 44 25 Q46 24 49 28 L46 21 Q44 16 48 16 Q51 14 54 19 L59 26 Q62 29 59 33 Z', '#337663', ink);
  shape(context, 'M52 37 61 33', null, cream, 5);
  context.restore();
  drawSantaFace(context, time);
  shape(context, 'M99 64 Q105 61 117 65 L126 62 130 68 116 73 Q103 74 97 69 Z', '#e8485b', ink, 2);
  shape(context, 'M123 62 126 70', null, cream, 4);
  shape(context, 'M129 62 Q134 59 139 62 Q143 66 136 69 L130 69 Z', '#295a53', ink);

  // Painted sleigh front, trim and small decorative star.
  shape(context, 'M13 75 Q23 89 56 88 L98 85 Q124 85 137 68 Q146 57 153 58 Q159 58 155 65 Q144 69 142 88 Q138 102 119 107 H36 Q20 104 13 75 Z', '#912641', ink, 2.8);
  shape(context, 'M19 84 Q34 93 56 92 L105 89 Q130 86 144 69 M28 100 Q87 106 123 99', null, gold, 2.2);
  shape(context, 'M48 96 Q66 93 81 96 M104 94 Q118 93 128 85', null, '#d26065', 2);
  shape(context, 'M91 89 93 94 99 96 93 97 91 102 89 97 84 96 89 94 Z', cream);
  context.restore();
}

function drawDeer(context, x, y, gait, far, leader = false) {
  context.save();
  context.translate(x, y);
  const coat = far ? '#ae735d' : '#c98d64';
  const fur = far ? '#edc296' : '#ffe0ab';

  // The rear legs are staggered against the near legs through each stride.
  const stride = Math.sin(gait) * 7;
  const rearLegs = new Path2D();
  rearLegs.moveTo(-16, 5);
  rearLegs.quadraticCurveTo(-15, 13, -20, 16);
  rearLegs.lineTo(-16 + stride, 24);
  rearLegs.moveTo(8, 5);
  rearLegs.quadraticCurveTo(12, 12, 9, 16);
  rearLegs.lineTo(16 - stride, 23);
  shape(context, rearLegs, null, '#77465a', 3.4);
  shape(context, 'M-23 -3 Q-33 -11 -32 -3 Q-30 3 -23 5', coat, ink, 1.6);
  shape(context, 'M-25 0 Q-22 -11 -9 -10 Q2 -11 10 -8 Q16 -11 17 -19 L22 -24 Q28 -27 35 -23 L41 -19 Q43 -16 39 -14 L29 -13 Q24 -14 22 -9 Q20 3 12 6 Q-2 12 -17 7 Q-22 6 -25 0 Z', coat, ink, 2);
  shape(context, 'M10 -7 Q15 -9 18 -16 L25 -14 Q21 -10 21 -4 Q18 5 11 7 L5 6 Q12 2 10 -7 Z', fur);
  shape(context, 'M-21 -4 Q-14 -11 -3 -7 M-15 4 Q-4 6 4 3', null, fur, 1.5);
  shape(context, 'M21 -22 Q14 -24 13 -30 Q19 -31 25 -25 M30 -24 Q32 -30 36 -32 Q38 -29 34 -25', coat, ink, 1.6);
  shape(context, 'M23 -24 Q18 -31 18 -41 M19 -35 Q13 -39 13 -44 M18 -39 Q23 -42 23 -45 M29 -26 Q30 -33 28 -41 M29 -35 Q35 -36 37 -43 M34 -38 34 -43', null, ink, 3.5);
  shape(context, 'M23 -24 Q18 -31 18 -41 M19 -35 Q13 -39 13 -44 M18 -39 Q23 -42 23 -45 M29 -26 Q30 -33 28 -41 M29 -35 Q35 -36 37 -43 M34 -38 34 -43', null, fur, 1.7);
  dot(context, 31, -21, 1.65, ink);
  dot(context, 31.4, -21.5, .5, cream);

  const frontLegs = new Path2D();
  frontLegs.moveTo(-19, 4);
  frontLegs.quadraticCurveTo(-23, 12, -24, 15);
  frontLegs.lineTo(-29 - stride, 22);
  frontLegs.moveTo(13, 3);
  frontLegs.quadraticCurveTo(13, 11, 17, 13);
  frontLegs.lineTo(23 + stride, 20);
  shape(context, frontLegs, null, cream, 3.5);
  shape(context, frontLegs, null, coat, 2.5);
  dot(context, -29 - stride, 22, 1.9, ink);
  dot(context, 23 + stride, 20, 1.9, ink);

  shape(context, 'M15 -14 Q19 -11 23 -12 M12 -10 Q16 -5 19 -4', null, '#9b2a43', 3.4);
  dot(context, 21, -8, 2.3, gold);
  if (leader) {
    const glow = context.createRadialGradient(41, -17, 1, 41, -17, 13);
    glow.addColorStop(0, '#ff7b5cdd');
    glow.addColorStop(1, '#ff5f6b00');
    dot(context, 41, -17, 13, glow);
    dot(context, 41, -17, 3.3, '#ff6c70');
    dot(context, 42, -18, 1.2, cream);
  } else {
    dot(context, 40, -18, 2, ink);
  }
  context.restore();
}

function trail(context, time) {
  for (let index = 0; index < 14; index++) {
    const x = 40 - index * 9;
    const y = 107 + Math.sin(index * 1.5 + time * 2) * 7 + index * .4;
    context.globalAlpha = (1 - index / 14) * (.38 + Math.sin(time * 3 + index) * .2);
    dot(context, x, y, index % 4 === 0 ? 2.4 : 1.2, index % 3 === 0 ? cream : gold);
  }
  context.globalAlpha = 1;
}

export function drawFlight(context, width, height, time, still) {
  const scale = Math.min(width / 740, height / 147, 1.3);
  const craftWidth = 702 * scale;
  const distance = width + craftWidth + 38;
  const center = (width - craftWidth) / 2;
  let x = center;
  if (!still) {
    x = width < 600
      ? center + Math.sin(time * 1.1) * center * .6
      : ((center + craftWidth + 16 + time * 55) % distance) - craftWidth - 16;
  }
  const float = Math.sin(time * 2.1) * 3;
  const sleighLift = Math.sin(time * 2.8 - 1.3) * 3;
  const bob = (index) => Math.sin(time * 2.8 + index * .55) * 4;

  context.save();
  context.translate(x, (height - 137 * scale) / 2 + float);
  context.scale(scale, scale);
  context.lineCap = 'round';
  context.lineJoin = 'round';

  trail(context, time);
  const reinsX = sleighX + 136 * sleighScale;
  const reinsY = sleighY + 64 * sleighScale + sleighLift;
  const farRein = new Path2D();
  farRein.moveTo(reinsX, reinsY);
  farRein.bezierCurveTo(250, 57, 460, 32, 664, 48 + bob(5));
  shape(context, farRein, null, darkGold, 2.5);
  const nearRein = new Path2D();
  nearRein.moveTo(reinsX, reinsY + 1);
  nearRein.bezierCurveTo(245, 75, 525, 92, 664, 49 + bob(5));
  shape(context, nearRein, null, gold, 1.3);

  pairs.forEach((position, index) => drawDeer(context, position + 11, 49 + bob(index), time * 8 + index * .5, true));
  drawDeer(context, 649, 57 + bob(5), time * 8 + 2.5, false, true);
  pairs.forEach((position, index) => drawDeer(context, position, 82 + bob(index), time * 8 + index * .5 + 1, false));
  drawSleigh(context, sleighLift, time);
  context.restore();
}
