import { parseOutline, serializeOutline } from '../../src/index';
import { b, edit, featurePage, outlineOf } from '../outlineDemo';

const WITH_UNKNOWN = '{\n  "version": "1.0.0",\n  "id": "d",\n  "앱이 모르는 칸": {\n    "값": true\n  },\n  "title": "남의 것",\n  "rootNodes": [\n    {\n      "text": "글",\n      "id": "n",\n      "색": "빨강",\n      "children": []\n    }\n  ],\n  "createdAt": 1,\n  "updatedAt": 2\n}';

export default featurePage({
  order: 8,
  title: '파일 지키기',
  does: '.outline 파일을 읽고 씁니다. 옵시디언의 Gaeddong Outliner와 같은 파일입니다.',
  cannot: '디스크에 직접 쓰지 않습니다. 저장은 앱이 local-store로 합니다. 다른 형식(OPML 등)은 읽지 않습니다.',
  ours: 'parseOutline · serializeOutline · createOutlineModel',
  original: 'Gaeddong Outliner의 parseProjectFile, outlineSchema',
  document: () => outlineOf('파일', b('첫 줄'), b('둘째 줄')),
  checks: [
    {
      title: '열었다 저장해도 글자 하나 바뀌지 않는다',
      steps: '모르는 칸이 있고 칸의 순서도 다른 파일을 읽어 그대로 다시 쓴다.',
      async run(t) {
        const parsed = parseOutline(WITH_UNKNOWN);
        await t.expect('원래 글자와 똑같다', () => parsed.success && serializeOutline(parsed.document) === WITH_UNKNOWN);
      },
    },
    {
      title: '고쳐도 모르는 칸은 남는다',
      steps: '같은 파일을 열어 글자를 고친다.',
      async run(t) {
        const parsed = parseOutline(WITH_UNKNOWN);
        await t.code('그 파일로 바꾸기', () => t.demo.model.replace((parsed as Extract<typeof parsed, { success: true }>).document));
        await edit(t, 'n');
        await t.type('을 고침');
        await t.expect('고친 글자가 들어간다', () => t.text('[data-testid=file]'), (s) => s.includes('"글을 고침"'));
        await t.expect('불릿의 모르는 칸이 남는다', () => t.text('[data-testid=file]').includes('"색": "빨강"'));
        await t.expect('문서의 모르는 칸도 남는다', () => t.text('[data-testid=file]').includes('앱이 모르는 칸'));
      },
    },
    {
      title: '열 수 없는 파일은 까닭을 알려 준다',
      steps: '깨진 글자, 아웃라인이 아닌 파일, 더 새로운 버전의 파일을 읽는다.',
      async run(t) {
        const why = (text: string) => JSON.stringify(parseOutline(text));
        await t.expect('깨진 글자', () => why('{"id":'), (s) => s.includes('parse-error'));
        await t.expect('아웃라인이 아니면 어디가 어긋났는지', () => why('{"id":"a","title":"","rootNodes":[{"id":"x","children":[]}]}'), (s) => s.includes('not-an-outline') && s.includes('rootNodes.0.text'));
        await t.expect('더 새로운 버전', () => why('{"version":"9.0.0"}'), (s) => s.includes('unsupported-version'));
        await t.expect('빈 파일은 새 문서로 연다', () => parseOutline('', '새 문서').success);
      },
    },
    {
      title: '밖에서 파일이 바뀌면 따라가고, 옛 내용으로 되돌리지 않는다',
      steps: '글을 고친 뒤, 다른 앱이 고친 파일이 들어온다. 이어서 되돌리기를 부른다.',
      async run(t) {
        await edit(t, '첫 줄');
        await t.type(' 고침');
        await t.code('다른 앱이 고친 내용으로 바꾸기', () => t.demo.model.replace(outlineOf('파일', b('밖에서 쓴 줄'))));
        await t.expect('새 내용이 보인다', () => t.text('.dd-outline-text'), (s) => s === '밖에서 쓴 줄');
        await t.expect('되돌려도 옛 내용으로 덮지 않는다', () => t.demo.store.getState().undo(), (v) => !v);
      },
    },
  ],
});
