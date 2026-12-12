import { MarkdownIt, katex } from '../vendor/note-format.min.js';

const markdown = new MarkdownIt({ html: false, breaks: true }).use(katex, {
  delimiters: 'all',
  mathFence: true,
  output: 'mathml',
  trust: false,
  maxSize: 20,
  maxExpand: 500,
  logger: () => 'ignore',
});

// 批注可以来自 AI 或导入。图片保留替代文字，避免渲染时访问图片地址。
markdown.renderer.rules.image = (tokens, index, options, env, renderer) =>
  markdown.utils.escapeHtml(renderer.renderInlineAsText(tokens[index].children, options, env));
markdown.validateLink = (url) => /^(https?:\/\/|mailto:)/i.test(url);
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  tokens[index].attrSet('target', '_blank');
  tokens[index].attrSet('rel', 'noopener noreferrer');
  return renderer.renderToken(tokens, index, options);
};

export function renderNoteMarkdown(text) {
  return markdown.render(String(text ?? ''));
}
