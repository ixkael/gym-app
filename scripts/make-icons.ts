import sharp from 'sharp'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#16181a"/>
<g fill="none" stroke-linecap="round"><path d="M168 0V212M344 0V212" stroke="#f4f1e8" stroke-width="22"/>
<circle cx="168" cy="292" r="68" stroke="#f0b23c" stroke-width="30"/><circle cx="344" cy="292" r="68" stroke="#f0b23c" stroke-width="30"/></g></svg>`
for (const n of [180, 512]) await sharp(Buffer.from(svg)).resize(n, n).png().toFile(`public/icon-${n}.png`)
