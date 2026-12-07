/* 再捞我一下 · 统一扁平几何学科矢量图（供首页 Bento 方块背景动效与转场复用） */

export const SUBJECT_ART_IDS = ['infectious', 'urogenital', 'digestive', 'cardiovascular'];

export function subjectArtUrl(id) {
  return `/brand/subjects/${SUBJECT_ART_IDS.includes(id) ? id : 'default'}.svg`;
}

const ART_LAYERS = {
  cardiovascular: `
    <path class="svg-plane" d="M48 77C32 65 18 52 18 35.5 18 24.5 26 17 36 17c5.5 0 9.5 3 12 8 2.5-5 6.5-8 12-8 10 0 18 7.5 18 18.5C78 52 64 65 48 77z"/>
    <path class="svg-plane" d="M43 21c0-8.5 7-13 15-13 6 0 11 4 12 10H43z"/>
    <path class="svg-main" pathLength="100" d="M48 77C32 65 18 52 18 35.5 18 24.5 26 17 36 17c5.5 0 9.5 3 12 8 2.5-5 6.5-8 12-8 10 0 18 7.5 18 18.5C78 52 64 65 48 77z"/>
    <path class="svg-main" pathLength="100" d="M43 21c0-8.5 7-13 15-13 6 0 11 4 12 10"/>
    <path class="svg-detail" pathLength="100" d="M24 46h11l4-10 5 21 6-26 5 20 4-5h13"/>
    <path class="svg-detail" pathLength="100" d="M49 10.5V5M56 8V3M63 10l3-4.5M35 17c-2-5-6-7-11-7"/>
    <circle class="svg-node" cx="15" cy="24" r="2"/>
    <circle class="svg-node" cx="81" cy="60" r="2"/>
    <circle class="svg-node" cx="56" cy="3" r="1.6"/>`,

  urogenital: `
    <path class="svg-plane" d="M29 16c-11 0-17 8.5-17 20s6.5 20 16 20c5.5 0 8.5-3.5 8.5-9 0-4.5-3.5-7-3.5-11s3.5-6.5 3.5-11c0-5.5-2.5-9-7.5-9z"/>
    <path class="svg-plane" d="M67 16c11 0 17 8.5 17 20s-6.5 20-16 20c-5.5 0-8.5-3.5-8.5-9 0-4.5 3.5-7 3.5-11s-3.5-6.5-3.5-11c0-5.5 2.5-9 7.5-9z"/>
    <path class="svg-plane" d="M35 72c0-6 5.5-9 13-9s13 3 13 9-5.5 11-13 11-13-4.5-13-11z"/>
    <path class="svg-main" pathLength="100" d="M29 16c-11 0-17 8.5-17 20s6.5 20 16 20c5.5 0 8.5-3.5 8.5-9 0-4.5-3.5-7-3.5-11s3.5-6.5 3.5-11c0-5.5-2.5-9-7.5-9z"/>
    <path class="svg-main" pathLength="100" d="M67 16c11 0 17 8.5 17 20s-6.5 20-16 20c-5.5 0-8.5-3.5-8.5-9 0-4.5 3.5-7 3.5-11s-3.5-6.5-3.5-11c0-5.5 2.5-9 7.5-9z"/>
    <path class="svg-main" pathLength="100" d="M35 72c0-6 5.5-9 13-9s13 3 13 9-5.5 11-13 11-13-4.5-13-11z"/>
    <path class="svg-detail" pathLength="100" d="M31 36l-9-8M31 36H20M31 36l-9 8M65 36l9-8M65 36h11M65 36l9 8"/>
    <path class="svg-detail" pathLength="100" d="M35 43c0 12 4 19 7 25M61 43c0 12-4 19-7 25M42 70h12l-6 8z"/>
    <circle class="svg-node" cx="48" cy="14" r="2"/>
    <circle class="svg-node" cx="12" cy="60" r="1.7"/>
    <circle class="svg-node" cx="84" cy="60" r="1.7"/>`,

  digestive: `
    <path class="svg-plane" d="M38 24c-12 0-19 9-19 22 0 14 11 23 26 23 11.5 0 19-7 20-16 1-7-4-12-10-12-4.5 0-7.5 2.5-7.5 6 0-8.5-2.5-15.5-6.5-20-1.5-1.5-2-3-3-3z"/>
    <path class="svg-main" pathLength="100" d="M38 11v13c-12 0-19 9-19 22 0 14 11 23 26 23 11.5 0 19-7 20-16"/>
    <path class="svg-main" pathLength="100" d="M45 11v12c0 7 3 12 6 16 3 3.5 8 4 12 8"/>
    <path class="svg-detail" pathLength="100" d="M65 53c7 0 11 5 10 12-1 7-8 11-17 11"/>
    <path class="svg-detail" pathLength="100" d="M28 40c-1 8 3 15 11 18M35 35c-1 7 2 13 9 16M27 77c-4 3-3 8 3 9h38c7 0 11-5 10-12"/>
    <circle class="svg-node" cx="75" cy="24" r="2"/>
    <circle class="svg-node" cx="15" cy="64" r="1.7"/>`,

  infectious: `
    <path class="svg-plane" d="M48 26l19 11v22L48 70 29 59V37z"/>
    <circle class="svg-plane" cx="48" cy="48" r="10.5"/>
    <path class="svg-main" pathLength="100" d="M48 26l19 11v22L48 70 29 59V37z"/>
    <circle class="svg-main" pathLength="100" cx="48" cy="48" r="10.5"/>
    <path class="svg-detail" pathLength="100" d="M48 26V15M48 70v11M29 48H15M67 48h14M34 34l-9-9M62 34l9-9M34 62l-9 9M62 62l9 9"/>
    <path class="svg-detail" pathLength="100" d="M21 23a36 36 0 0 1 54 0M75 73a36 36 0 0 1-54 0"/>
    <circle class="svg-node" cx="48" cy="13" r="2.4"/>
    <circle class="svg-node" cx="48" cy="83" r="2.4"/>
    <circle class="svg-node" cx="13" cy="48" r="2.4"/>
    <circle class="svg-node" cx="83" cy="48" r="2.4"/>
    <circle class="svg-node" cx="23" cy="23" r="2"/>
    <circle class="svg-node" cx="73" cy="23" r="2"/>
    <circle class="svg-node" cx="23" cy="73" r="2"/>
    <circle class="svg-node" cx="73" cy="73" r="2"/>`,

  default: `
    <path class="svg-plane" d="M18 22h24c3.5 0 6 2.5 6 6v45c0-3.5-2.5-6-6-6H18z"/>
    <path class="svg-plane" d="M78 22H54c-3.5 0-6 2.5-6 6v45c0-3.5 2.5-6 6-6h24z"/>
    <path class="svg-main" pathLength="100" d="M18 22h24c3.5 0 6 2.5 6 6v45c0-3.5-2.5-6-6-6H18z"/>
    <path class="svg-main" pathLength="100" d="M78 22H54c-3.5 0-6 2.5-6 6v45c0-3.5 2.5-6 6-6h24z"/>
    <path class="svg-detail" pathLength="100" d="M25 34h15M25 42h15M25 50h11M56 34h15M56 42h15M56 50h10"/>
    <path class="svg-detail" pathLength="100" d="M58 67v12l4-4 4 4V67"/>
    <circle class="svg-node" cx="13" cy="17" r="1.8"/>
    <circle class="svg-node" cx="83" cy="77" r="1.8"/>`,
};

export function subjectArtSvg(id) {
  const key = SUBJECT_ART_IDS.includes(id) ? id : 'default';
  return `<svg class="tile-svg" viewBox="0 0 96 96" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART_LAYERS[key]}</svg>`;
}
