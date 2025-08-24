const { randomUUID } = require('node:crypto');
const n = Number(process.env.N || 10000);
for (let i = 0; i < n; i++) console.log(randomUUID());
