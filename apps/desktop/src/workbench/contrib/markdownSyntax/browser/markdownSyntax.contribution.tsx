import './markdownSyntax.css';
import { lazy } from 'react';
import { registerSettingPage } from '../../../common/settingPages';

// 편집기를 함께 불러오므로 이 쪽을 열 때만 읽는다
const Page = lazy(async () => {
  const [{ markdownSyntax }, { SyntaxPage }] = await Promise.all([import('editor-blocknote'), import('./syntaxPage')]);
  return { default: () => <SyntaxPage all={markdownSyntax} /> };
});
registerSettingPage({ id: 'markdownSyntax', title: '문법 계약', order: 90, isDeveloperOnly: true, component: Page });
