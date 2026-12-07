/* 再捞我一下 · 12 门医学学科扁平器官写生矢量体系（Editorial Anatomical Series · 120×120）
   支持：首页 Swiss Bento 卡片、Hero FLIP 展开转场、悬停三阶描边绘制动效、未来新学科自动匹配 */

export const SUBJECT_ART_IDS = [
  'cardiovascular',
  'urogenital',
  'digestive',
  'infectious',
  'respiratory',
  'hematology',
  'neurology',
  'musculoskeletal',
  'endocrine',
  'immunology',
  'obstetrics',
];

export const SUBJECT_META = {
  cardiovascular:  { color: '#C44D4B', label: '心血管系统' },
  urogenital:      { color: '#2B7A78', label: '泌尿系统' },
  digestive:       { color: '#B5653B', label: '消化系统' },
  infectious:      { color: '#2F7D63', label: '传染病学' },
  respiratory:     { color: '#3A7CA5', label: '呼吸系统' },
  hematology:      { color: '#A63446', label: '血液系统' },
  neurology:       { color: '#5356C8', label: '神经系统' },
  musculoskeletal: { color: '#4A6572', label: '运动系统' },
  endocrine:       { color: '#B07D2B', label: '内分泌系统' },
  immunology:      { color: '#6C5CE7', label: '免疫系统' },
  obstetrics:      { color: '#B85D7B', label: '妇产科学' },
  default:         { color: '#5A63C4', label: '通用医学存档' },
};

const SUBJECT_MATCHERS = [
  ['cardiovascular',  /cardio|heart|循环|心血管|心脏|心衰|冠心|心律/i],
  ['urogenital',      /uro|renal|nephr|kidney|泌尿|肾脏|肾病|生殖/i],
  ['digestive',       /digest|gastro|gi\b|肝胆|消化|胃肠|胰腺/i],
  ['infectious',      /infect|microb|virus|传染|感染|病原|微生物/i],
  ['respiratory',     /respir|pulm|lung|呼吸|肺|支气管|哮喘|慢阻肺/i],
  ['hematology',      /hemat|haemat|blood|血液|贫血|白血病|凝血|骨髓/i],
  ['neurology',       /neuro|brain|神经|脑血管|癫痫|脊髓|中枢/i],
  ['musculoskeletal', /musculo|ortho|bone|skeletal|运动|骨科|骨骼|关节|肌肉|脊柱/i],
  ['endocrine',       /endocrin|thyroid|diabet|内分泌|代谢|甲状腺|垂体|糖尿病/i],
  ['immunology',      /immun|rheum|autoimmun|免疫|风湿|变态反应|抗体|结缔组织/i],
  ['obstetrics',      /obstet|gynec|obgyn|uter|妇产|妇科|产科|妊娠|分娩|子宫|卵巢/i],
];

export function resolveSubjectKey(id, title = '') {
  const rawId = String(id || '').trim().toLowerCase();
  if (SUBJECT_ART_IDS.includes(rawId)) return rawId;
  const hay = `${rawId} ${String(title || '')}`;
  for (const [key, re] of SUBJECT_MATCHERS) {
    if (re.test(hay)) return key;
  }
  return 'default';
}

export function subjectArtUrl(id, title = '') {
  return `/brand/subjects/${resolveSubjectKey(id, title)}.svg`;
}

export function subjectArtColor(id, title = '') {
  const key = resolveSubjectKey(id, title);
  return (SUBJECT_META[key] || SUBJECT_META.default).color;
}

const ART_LAYERS = {
  cardiovascular: `
    <path class="svg-plane" d="M37 46c-11 6-14 21-8 34 7 15 24 23 40 24 10 .5 18-6 18-17 0-14-7-28-18-37-9-7-22-9-32-4z"/>
    <path class="svg-plane-2" d="M51 42c0-15 9-23 20-21 9 1.5 15 9 15 19v7H76v-5c0-5-3-9-8-10-5-1-8 3-8 10z"/>
    <path class="svg-plane-2" d="M53 53c3-11 13-17 26-17h12v10H79c-8 0-14 4-16 11z"/>
    <path class="svg-main" pathLength="100" d="M35 23v21M45 23v18"/>
    <ellipse class="svg-main" pathLength="100" cx="40" cy="23" rx="5" ry="2.1"/>
    <path class="svg-main" pathLength="100" d="M51 42c0-15 9-23 20-21 7 1.2 12.5 6 14.3 13.5"/>
    <path class="svg-main" pathLength="100" d="M60 41c0-6.5 3.6-10.5 8.2-9.8 3.2.5 5.4 2.6 6.4 5.5"/>
    <path class="svg-main" pathLength="100" d="M57 22l-1.8-7.5M61 21l-1.5-7M66 20.5v-7.5M70 21v-7.5M74.5 22.5l2.2-7M78.2 24.5l2.2-6.8"/>
    <path class="svg-detail" pathLength="100" d="M55.2 14.5l4.3-.5M66 13h4M76.7 15.5l3.7 2.2"/>
    <path class="svg-main" pathLength="100" d="M53 53c3-11 13-17 26-17h12M63 57c2-7 8-11 16-11h12"/>
    <ellipse class="svg-main" pathLength="100" cx="91" cy="41" rx="2.2" ry="5"/>
    <path class="svg-main" pathLength="100" d="M35 44c-11 6-14 21-8 34 7 15 25 24 41 25 11 .5 19-6.5 19-18 0-11-4.5-22-11-31"/>
    <path class="svg-detail" pathLength="100" d="M32 61c11 4 24 3 36-3"/>
    <path class="svg-detail" pathLength="100" d="M57 59c3 11 8 22 14 33"/>
    <path class="svg-detail" pathLength="100" d="M60 69c-8 4-15 7-22 8M64 78c-7 3-13 6-18 8M62 72c6-1 12-1 17 1M67 83c5-1 10 0 14 2"/>
    <path class="svg-detail" pathLength="100" d="M35 47c4 2 8 2 12 0"/>`,

  urogenital: `
    <path class="svg-plane" d="M35 25c-10 0-17 9-17 21s7 21 17 21c6 0 10-4 10-10 0-4-3-6-3-11s3-7 3-11c0-6-4-10-10-10z"/>
    <path class="svg-plane" d="M85 21c10 0 17 9 17 21s-7 21-17 21c-6 0-10-4-10-10 0-4 3-6 3-11s-3-7-3-11c0-6 4-10 10-10z"/>
    <path class="svg-plane-2" d="M45 83c0-4 6-7 15-7s15 3 15 7c0 10-6 18-15 20-9-2-15-10-15-20z"/>
    <path class="svg-main" pathLength="100" d="M35 25c-10 0-17 9-17 21s7 21 17 21c6 0 10-4 10-10 0-4-3-6-3-11s3-7 3-11c0-6-4-10-10-10z"/>
    <path class="svg-main" pathLength="100" d="M85 21c10 0 17 9 17 21s-7 21-17 21c-6 0-10-4-10-10 0-4 3-6 3-11s-3-7-3-11c0-6 4-10 10-10z"/>
    <path class="svg-detail" pathLength="100" d="M41 46h-8l-5-8M33 46h-7M33 46l-5 9"/>
    <path class="svg-detail" pathLength="100" d="M79 42h8l5-8M87 42h7M87 42l5 9"/>
    <path class="svg-detail" pathLength="100" d="M26 33c-3 4-4 8-4 13s1 9 4 13M94 29c3 4 4 8 4 13s-1 9-4 13"/>
    <path class="svg-guide" d="M60 18v38"/>
    <path class="svg-detail" pathLength="100" d="M43 43h17M60 39h17"/>
    <path class="svg-main" pathLength="100" d="M42 48c7 3 10 12 10 22v8"/>
    <path class="svg-main" pathLength="100" d="M78 44c-7 3-10 13-10 26v8"/>
    <path class="svg-main" pathLength="100" d="M45 83c0-4 6-7 15-7s15 3 15 7c0 10-6 18-15 20-9-2-15-10-15-20z"/>
    <path class="svg-detail" pathLength="100" d="M51 85c3 2 15 2 18 0"/>
    <path class="svg-main" pathLength="100" d="M60 103v5"/>`,

  digestive: `
    <path class="svg-plane" d="M48 31c10-9 29-8 36 4 7 12 3 28-10 35-11 6-26 5-35-3-6-5-6-11-1-15 6-4 11-2 12-7 1-5-1-10-2-14z"/>
    <rect class="svg-plane-2" x="27" y="74" width="66" height="11" rx="5.5"/>
    <rect class="svg-plane-2" x="31" y="88" width="58" height="11" rx="5.5"/>
    <path class="svg-main" pathLength="100" d="M45 14v18M52 14v15"/>
    <path class="svg-main" pathLength="100" d="M52 29c10-9 28-8 35 4 7 13 3 29-11 36-11 6-26 5-36-2-6-4-7-11-2-15 6-4 11-2 12-7 1-4 0-8-5-13"/>
    <path class="svg-detail" pathLength="100" d="M62 30c9 1 15 8 14 17-1 8-8 13-18 14"/>
    <path class="svg-detail" pathLength="100" d="M58 40c6 1 9 5 7 11-2 4-7 7-14 6"/>
    <path class="svg-detail" pathLength="100" d="M69 28c6 4 9 10 9 18"/>
    <path class="svg-main" pathLength="100" d="M38 68c-8 1-11 5-11 11 0 6 5 9 11 9h44c6 0 11-3 11-7.5S88 74 82 74H43"/>
    <path class="svg-main" pathLength="100" d="M36 88c-5 0-8 2.5-8 6s3 6 8 6h46c5 0 8-2.5 8-6s-3-6-8-6"/>
    <path class="svg-main" pathLength="100" d="M60 100v7"/>
    <path class="svg-detail" pathLength="100" d="M45 77v5M58 77v5M71 77v5M43 91v5M56 91v5M69 91v5"/>`,

  infectious: `
    <circle class="svg-plane" cx="53" cy="65" r="24"/>
    <circle class="svg-plane-2" cx="53" cy="65" r="15.5"/>
    <path class="svg-plane-2" d="M84 21l15 11a7 7 0 0 1-8.4 11.2L75.6 32.2A7 7 0 0 1 84 21z"/>
    <circle class="svg-main" pathLength="100" cx="53" cy="65" r="24"/>
    <circle class="svg-detail" pathLength="100" cx="53" cy="65" r="17.5"/>
    <path class="svg-detail" pathLength="100" d="M41 64c2-5.5 6.5-5.5 8.5 0s6.5 5.5 8.5 0 6.5-5.5 8.5 0"/>
    <path class="svg-detail" pathLength="100" d="M44 56c3-2.8 6-2.8 9 0s6 2.8 9 0M44 74c3-2.8 6-2.8 9 0s6 2.8 9 0"/>
    <path class="svg-main" pathLength="100" d="M53 41v-7.5M49.5 31a3.5 2.6 0 1 1 7 0c0 1.6-1.6 2.6-3.5 2.6s-3.5-1-3.5-2.6z"/>
    <path class="svg-main" pathLength="100" d="M53 89v7.5M49.5 99a3.5 2.6 0 1 1 7 0c0 1.6-1.6 2.6-3.5 2.6s-3.5-1-3.5-2.6z"/>
    <path class="svg-main" pathLength="100" d="M29 65h-7.5M19 61.5a2.6 3.5 0 1 1 0 7c-1.6 0-2.6-1.6-2.6-3.5s1-3.5 2.6-3.5z"/>
    <path class="svg-main" pathLength="100" d="M77 65h7.5M87 61.5a2.6 3.5 0 1 1 0 7c-1.6 0-2.6-1.6-2.6-3.5s1-3.5 2.6-3.5z"/>
    <path class="svg-main" pathLength="100" d="M36 48l-5.5-5.5M70 48l5.5-5.5M36 82l-5.5 5.5M70 82l5.5 5.5"/>
    <circle class="svg-main" pathLength="100" cx="28.3" cy="40.3" r="3"/>
    <circle class="svg-main" pathLength="100" cx="77.7" cy="40.3" r="3"/>
    <circle class="svg-main" pathLength="100" cx="28.3" cy="89.7" r="3"/>
    <circle class="svg-main" pathLength="100" cx="77.7" cy="89.7" r="3"/>
    <path class="svg-main" pathLength="100" d="M84 21l15 11a7 7 0 0 1-8.4 11.2L75.6 32.2A7 7 0 0 1 84 21z"/>
    <path class="svg-detail" pathLength="100" d="M82 28.5c2 2.5 5 1 7 3.5 2 2 3.5 1 5 2"/>
    <path class="svg-detail" pathLength="100" d="M98.5 39c3 2.5 5 1 7.5 3.5M76 23l-3.5-2.5M97 25.5l3.5-2.5"/>`,

  respiratory: `
    <path class="svg-plane" d="M52 38c-12-3-25 5-30 22-4 14-5 28 0 36 3 5 11 6 19 4 8-2 11-6 11-12z"/>
    <path class="svg-plane" d="M68 38c12-3 25 5 30 22 4 14 5 28 0 36-3 5-11 6-19 4-4-1.2-7-4-9-8-4-7-2-14-2-54z"/>
    <path class="svg-plane-2" d="M56 15h8v30h-8z"/>
    <path class="svg-main" pathLength="100" d="M56 15v32M64 15v32"/>
    <path class="svg-detail" pathLength="100" d="M56 20h8M56 25.5h8M56 31h8M56 36.5h8M56 42h8"/>
    <path class="svg-main" pathLength="100" d="M52 39c-13-3-25 6-30 22-4 14-5 28 0 36 3 5 11 6 19 4 8-2 11-6 11-12V55"/>
    <path class="svg-main" pathLength="100" d="M68 39c13-3 25 6 30 22 4 14 5 28 0 36-3 5-11 6-19 4-5-1.5-8.5-5-10-10-1.5-5 1.5-10 1.5-17 0-6-2.5-10-2.5-19"/>
    <path class="svg-guide" d="M23 64c9 2 18 1 28-2M22 84c11-4 20-10 29-18M98 83c-10-4-19-10-28-18"/>
    <path class="svg-main" pathLength="100" d="M56 47L42 61M64 47l14 14"/>
    <path class="svg-detail" pathLength="100" d="M42 61l-11 11M42 61l-2 17M42 61l-12-5M36 67l-8 16M31 72l-4 9"/>
    <path class="svg-detail" pathLength="100" d="M78 61l11 11M78 61l2 17M78 61l12-5M84 67l8 16M89 72l4 9"/>`,

  hematology: `
    <ellipse class="svg-plane" cx="46" cy="64" rx="28" ry="20" transform="rotate(-18 46 64)"/>
    <ellipse class="svg-plane-2" cx="45" cy="63" rx="13" ry="8" transform="rotate(-18 45 63)"/>
    <ellipse class="svg-main" pathLength="100" cx="46" cy="64" rx="28" ry="20" transform="rotate(-18 46 64)"/>
    <path class="svg-main" pathLength="100" d="M32 64c4-6 17-9 25-5"/>
    <path class="svg-detail" pathLength="100" d="M34 69c7 4 19 1 25-6"/>
    <path class="svg-detail" pathLength="100" d="M24 68c4 8 15 12 28 9"/>
    <ellipse class="svg-plane" cx="84" cy="86" rx="16" ry="10.5" transform="rotate(22 84 86)"/>
    <ellipse class="svg-main" pathLength="100" cx="84" cy="86" rx="16" ry="10.5" transform="rotate(22 84 86)"/>
    <path class="svg-detail" pathLength="100" d="M76 84c4-2 11-1 15 3M77 88c4 2 10 2 14-1"/>
    <circle class="svg-plane" cx="82" cy="36" r="19"/>
    <circle class="svg-main" pathLength="100" cx="82" cy="36" r="19"/>
    <path class="svg-plane-2" d="M73 30c-3 2-3 8 1 10 3 1.5 6 0 7.5-2.5 1-1.5 2.5-1 3 .5 1 2.5-2 4.5-4 6-2.5 2-2 6 1.5 7 4 1 8.5-2 8.5-6 0-2.5-1.5-4.5-3-5.5-1.2-.8-1-2.5.4-3.2 2.8-1.4 5-4 4-7.3-1-3.3-5.5-4.5-8.4-2.5-2 1.3-2.5 3.5-4 4-1.5.5-2.5-1.2-6.5-.5z"/>
    <path class="svg-main" pathLength="100" d="M73 30c-3 2-3 8 1 10 3 1.5 6 0 7.5-2.5 1-1.5 2.5-1 3 .5 1 2.5-2 4.5-4 6-2.5 2-2 6 1.5 7 4 1 8.5-2 8.5-6 0-2.5-1.5-4.5-3-5.5-1.2-.8-1-2.5.4-3.2 2.8-1.4 5-4 4-7.3-1-3.3-5.5-4.5-8.4-2.5-2 1.3-2.5 3.5-4 4-1.5.5-2.5-1.2-6.5-.5z"/>
    <circle class="svg-node" cx="70" cy="43" r="1.3"/>
    <circle class="svg-node" cx="95" cy="40" r="1.3"/>
    <circle class="svg-plane-2" cx="35" cy="33" r="5"/>
    <path class="svg-main" pathLength="100" d="M35 28c3 0 5 2 5 5s-2 5-5 5-5-2-5-5 2-5 5-5z"/>
    <path class="svg-detail" pathLength="100" d="M35 28v-4.5M40 31l4-2M39 36.5l3.5 3M31 36.5l-3.5 2.5M30.5 31l-4-1.5"/>
    <circle class="svg-node" cx="24" cy="93" r="2.2"/>`,

  neurology: `
    <path class="svg-plane" d="M23 57c-3-16 8-34 28-37 19-3 40 4 47 19 6 12 4 27-5 34-6 5-15 6-23 5-5-.5-10-3-16-3-13 0-28-4-31-18z"/>
    <path class="svg-plane-2" d="M67 77c9 2 20 0 25-7 4 7 2 16-6 21-8 5-18 3-22-4z"/>
    <path class="svg-plane" d="M56 76c4 9 7 19 8 29h11c-2-10-5-19-8-27z"/>
    <path class="svg-main" pathLength="100" d="M55 75c-13 1-29-4-32-18-3-16 8-34 28-37 19-3 40 4 47 19 6 12 4 27-5 34-5 4-13 6-21 5"/>
    <path class="svg-main" pathLength="100" d="M92 70c4 7 2 16-6 21-8 5-17 3-21-4"/>
    <path class="svg-main" pathLength="100" d="M55 75c4 9 7 19 8 30M67 78c3 8 6 16 8 27"/>
    <path class="svg-main" pathLength="100" d="M32 54c11 4 24 2 35-7"/>
    <path class="svg-detail" pathLength="100" d="M57 21c-2 9-4 18-1 26"/>
    <path class="svg-detail" pathLength="100" d="M26 44c6-2 12 0 15 5 2 3 6 4 10 2"/>
    <path class="svg-detail" pathLength="100" d="M35 30c6 2 11 7 10 13-1 5-6 7-11 5"/>
    <path class="svg-detail" pathLength="100" d="M64 25c3 6 9 9 15 8 5-1 7-4 6-7"/>
    <path class="svg-detail" pathLength="100" d="M67 45c7-3 15-2 20 3 4 4 4 10 0 15"/>
    <path class="svg-detail" pathLength="100" d="M77 35c5 2 10 1 14-2"/>
    <path class="svg-detail" pathLength="100" d="M31 61c5 5 13 7 20 5 5-1 9-4 13-8"/>
    <path class="svg-detail" pathLength="100" d="M58 63c6 5 15 6 23 2"/>
    <path class="svg-detail" pathLength="100" d="M70 79c7 1 14 0 19-3M69 84c7 1 14 0 19-3M71 89c5 1 11 0 15-2"/>`,

  musculoskeletal: `
    <path class="svg-plane" d="M47 14h22l1 22c0 5 7 9 7 16 0 7-5 11-11 11-4 0-6-2-8-4-2 2-4 4-8 4-6 0-11-4-11-11 0-7 7-11 7-16z"/>
    <path class="svg-plane" d="M40 70c0-3 6-4 18-4s18 1 18 4c0 5-5 10-7 16l-1 20H48l-1-20c-2-6-7-11-7-16z"/>
    <path class="svg-plane-2" d="M78 75c0-4 3-6 6-6s5 3 5 7c0 4-2 7-3 11v19h-6V86c0-4-2-7-2-11z"/>
    <path class="svg-main" pathLength="100" d="M47 14l-1 22c0 5-7 9-7 16 0 7 5 11 11 11 4 0 6-2 8-4 2 2 4 4 8 4 6 0 11-4 11-11 0-7-7-11-7-16l-1-22"/>
    <path class="svg-detail" pathLength="100" d="M39 64c6 2 12 2 17 0M60 64c5 2 11 2 17 0"/>
    <path class="svg-main" pathLength="100" d="M40 70c0-3 6-4 18-4s18 1 18 4c0 5-5 10-7 16l-1 20M48 106l-1-20c-2-6-7-11-7-16"/>
    <path class="svg-main" pathLength="100" d="M78 75c0-4 3-6 6-6s5 3 5 7c0 4-2 7-3 11v19M80 106V86c0-4-2-7-2-11"/>
    <path class="svg-detail" pathLength="100" d="M51 22v22M65 22v22M46 53c3-3 8-3 10 0M60 53c3-3 8-3 10 0"/>
    <path class="svg-detail" pathLength="100" d="M58 72v26M48 73c3 2 17 2 20 0"/>
    <ellipse class="svg-guide" cx="58" cy="49" rx="10" ry="11.5"/>`,

  endocrine: `
    <path class="svg-plane" d="M50 22h20v82H50z"/>
    <path class="svg-plane-2" d="M53 56c-3-12-10-21-17-20-9 1-14 14-12 28 2 14 10 23 19 22 6-1 9-6 10-12h14c1 6 4 11 10 12 9 1 17-8 19-22 2-14-3-27-12-28-7-1-14 8-17 20z"/>
    <path class="svg-main" pathLength="100" d="M46 21c4.5-1.5 9.5-.5 14 2.5 4.5-3 9.5-4 14-2.5l-2.5 14H48.5z"/>
    <path class="svg-detail" pathLength="100" d="M49 35h22"/>
    <path class="svg-main" pathLength="100" d="M50 35v15M70 35v15M50 75v29M70 75v29"/>
    <path class="svg-detail" pathLength="100" d="M50 41h20M50 46.5h20M50 81h20M50 87h20M50 93h20M50 99h20"/>
    <path class="svg-main" pathLength="100" d="M53 56c-3-12-10-21-17-20-9 1-14 14-12 28 2 14 10 23 19 22 6-1 9-6 10-12h14c1 6 4 11 10 12 9 1 17-8 19-22 2-14-3-27-12-28-7-1-14 8-17 20l-2-10-3 10z"/>
    <path class="svg-detail" pathLength="100" d="M36 45c-4 8-5 18-2 27M43 52c-2 7-2 14 0 21"/>
    <path class="svg-detail" pathLength="100" d="M84 45c4 8 5 18 2 27M77 52c2 7 2 14 0 21"/>
    <path class="svg-detail" pathLength="100" d="M53 64h14"/>
    <circle class="svg-node" cx="38" cy="48" r="1.7"/>
    <circle class="svg-node" cx="41" cy="77" r="1.7"/>
    <circle class="svg-node" cx="82" cy="48" r="1.7"/>
    <circle class="svg-node" cx="79" cy="77" r="1.7"/>`,

  immunology: `
    <path class="svg-plane" d="M60 15l37 11v28c0 24-15 41-37 51-22-10-37-27-37-51V26z"/>
    <path class="svg-guide" d="M60 15l37 11v28c0 24-15 41-37 51-22-10-37-27-37-51V26z"/>
    <path class="svg-plane-2" d="M50.5 87V60L33 42.5a3.5 3.5 0 0 1 5-5L57.5 57v30a3.5 3.5 0 0 1-7 0z"/>
    <path class="svg-plane-2" d="M69.5 87V60L87 42.5a3.5 3.5 0 0 0-5-5L62.5 57v30a3.5 3.5 0 0 0 7 0z"/>
    <path class="svg-main" pathLength="100" d="M50.5 87V60L33 42.5a3.5 3.5 0 0 1 5-5L57.5 57v30a3.5 3.5 0 0 1-7 0z"/>
    <path class="svg-main" pathLength="100" d="M69.5 87V60L87 42.5a3.5 3.5 0 0 0-5-5L62.5 57v30a3.5 3.5 0 0 0 7 0z"/>
    <path class="svg-main" pathLength="100" d="M40.5 60.5L26 46a3.1 3.1 0 0 1 4.4-4.4l14.5 14.5a3.1 3.1 0 0 1-4.4 4.4z"/>
    <path class="svg-main" pathLength="100" d="M79.5 60.5L94 46a3.1 3.1 0 0 0-4.4-4.4L75.1 56.1a3.1 3.1 0 0 0 4.4 4.4z"/>
    <path class="svg-main" pathLength="100" d="M57.5 63h5M57.5 68.5h5"/>
    <path class="svg-detail" pathLength="100" d="M50.5 75h7M62.5 75h7M43 52l4.5-4.5M77 52l-4.5-4.5"/>
    <circle class="svg-plane-2" cx="27" cy="35" r="4.8"/>
    <circle class="svg-main" pathLength="100" cx="27" cy="35" r="4.8"/>
    <circle class="svg-plane-2" cx="93" cy="35" r="4.8"/>
    <circle class="svg-main" pathLength="100" cx="93" cy="35" r="4.8"/>
    <circle class="svg-node" cx="27" cy="35" r="1.7"/>
    <circle class="svg-node" cx="93" cy="35" r="1.7"/>`,

  obstetrics: `
    <path class="svg-plane" d="M60 28c14 0 21 8 19 22-2 13-9 22-12 31v15H53V81c-3-9-10-18-12-31-2-14 5-22 19-22z"/>
    <path class="svg-plane-2" d="M49 41c4-3 18-3 22 0-3 11-7 21-11 32-4-11-8-21-11-32z"/>
    <ellipse class="svg-plane-2" cx="27" cy="60" rx="8.5" ry="5.5" transform="rotate(-18 27 60)"/>
    <ellipse class="svg-plane-2" cx="93" cy="60" rx="8.5" ry="5.5" transform="rotate(18 93 60)"/>
    <path class="svg-main" pathLength="100" d="M43 37c4-6 10-9 17-9s13 3 17 9"/>
    <path class="svg-main" pathLength="100" d="M41 47c1 14 9 23 12 34v16M79 47c-1 14-9 23-12 34v16"/>
    <path class="svg-main" pathLength="100" d="M53 97c3 2.5 11 2.5 14 0"/>
    <path class="svg-detail" pathLength="100" d="M49 41c4-3 18-3 22 0-3 11-7 21-11 31-4-10-8-20-11-31z"/>
    <path class="svg-detail" pathLength="100" d="M60 72v24"/>
    <path class="svg-main" pathLength="100" d="M43 37c-13-6-27-1-30 11-1 5 1 9 5 10"/>
    <path class="svg-main" pathLength="100" d="M41 44c-10-4-19-1-22 6"/>
    <path class="svg-detail" pathLength="100" d="M18 58l-4 4M19 54l-5 1M21 51l-3-3"/>
    <path class="svg-main" pathLength="100" d="M77 37c13-6 27-1 30 11 1 5-1 9-5 10"/>
    <path class="svg-main" pathLength="100" d="M79 44c10-4 19-1 22 6"/>
    <path class="svg-detail" pathLength="100" d="M102 58l4 4M101 54l5 1M99 51l3-3"/>
    <ellipse class="svg-main" pathLength="100" cx="27" cy="60" rx="8.5" ry="5.5" transform="rotate(-18 27 60)"/>
    <ellipse class="svg-main" pathLength="100" cx="93" cy="60" rx="8.5" ry="5.5" transform="rotate(18 93 60)"/>
    <path class="svg-detail" pathLength="100" d="M35 58l10-3M85 58l-10-3"/>
    <circle class="svg-node" cx="25" cy="60" r="1.6"/>
    <circle class="svg-node" cx="95" cy="60" r="1.6"/>`,

  default: `
    <circle class="svg-plane" cx="84" cy="64" r="18"/>
    <circle class="svg-plane-2" cx="84" cy="64" r="12.5"/>
    <path class="svg-main" pathLength="100" d="M35 20h-4c-3.5 0-6 2.8-6 6.5v17.5c0 15 11 26 25 26s25-11 25-26V26.5c0-3.7-2.5-6.5-6-6.5h-4"/>
    <path class="svg-detail" pathLength="100" d="M31 44c2 11 9.5 18 19 18s17-7 19-18"/>
    <rect class="svg-plane-2" x="34" y="17" width="6.5" height="6" rx="3"/>
    <rect class="svg-main" pathLength="100" x="34" y="17" width="6.5" height="6" rx="3"/>
    <rect class="svg-plane-2" x="59.5" y="17" width="6.5" height="6" rx="3"/>
    <rect class="svg-main" pathLength="100" x="59.5" y="17" width="6.5" height="6" rx="3"/>
    <path class="svg-main" pathLength="100" d="M50 70v14c0 11 7.5 18 17 18s17-7 17-18v-7.5"/>
    <path class="svg-detail" pathLength="100" d="M46 70h8M50 74v10c0 7.5 5 12.5 12.5 13.5"/>
    <circle class="svg-main" pathLength="100" cx="84" cy="64" r="12.5"/>
    <circle class="svg-detail" pathLength="100" cx="84" cy="64" r="7.5"/>
    <circle class="svg-node" cx="84" cy="64" r="2.5"/>`,
};

export function subjectArtSvg(id, title = '') {
  const key = resolveSubjectKey(id, title);
  return `<svg class="tile-svg" viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART_LAYERS[key]}</svg>`;
}
