import { AddFileButton } from '@blocknote/react';
import type { DocumentEditor } from '../common/DocumentEditor';

/** 주소가 아직 없는 블록의 자리. 누르면 파일 창이 열린다 (BlockNote의 파일 버튼) */
export const AddressButton = ({ block, editor }: { block: object; editor: DocumentEditor }) => <AddFileButton {...({ block, editor } as unknown as Parameters<typeof AddFileButton>[0])} />;

/** 주소로 채우는 블록을 다른 프로그램에 붙이면 링크가 된다. 주소가 없으면 빠진다 */
export const AddressHtml = ({ block: { props } }: { block: { props: { url: string } } }) => (props.url ? <a href={props.url}>{props.url}</a> : null);
