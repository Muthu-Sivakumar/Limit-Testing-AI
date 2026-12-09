// Entry point. Replace with the game.
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 960;
canvas.height = 540;
ctx.fillStyle = '#fff';
ctx.font = '16px monospace';
ctx.fillText('scaffold ready', 20, 30);
